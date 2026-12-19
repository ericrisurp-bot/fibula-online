import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const orbSource = await readFile(new URL('../src/game/orbSpriteCache.ts', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const configSource = await readFile(new URL('../src/game/config.ts', import.meta.url), 'utf8');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { audioManager } = await server.ssrLoadModule('/src/audio/audioManager.ts');
  assert.deepEqual(CONFIG.orbs, { orbVisualScale: 0.85, healChance: 0.10, healFractionOfMissing: 0.08, healCapPercentMaxHp: 0.06 });
  assert.equal(CONFIG.xp.radius, 7, 'raio de coleta/atração permanece inalterado');
  assert.match(configSource, /orbs:\s*\{\s*orbVisualScale:\s*0\.85/);
  assert.match(orbSource, /\$\{kind\}:\$\{radius\}:\$\{normalizedFrame\}/, 'cache do sprite usa kind, raio e frame');
  assert.match(orbSource, /FRAME_HALO_INTENSITY = \[0\.7, 1, 0\.7\]/);
  assert.match(orbSource, /if \(darkness <= 0\) return false/, 'halo noturno não desenha sem escuridão');
  assert.match(appSource, /nearestOrbGlowCandidates: OrbGlowCandidate\[\] = Array\.from\(\{ length: 40 \}/);
  assert.match(appSource, /ORB_GLOW_CANDIDATE_REFRESH_SECONDS = 0\.12/, 'seleção dos halos é cacheada por 120 ms');
  assert.match(appSource, /s\.elapsed - lastOrbGlowCandidateRefresh >= ORB_GLOW_CANDIDATE_REFRESH_SECONDS/);
  assert.match(appSource, /playerMoved\s*\|\|\s*s\.xpOrbs\.length\s*!==\s*lastOrbGlowCandidateCount/,
    'movimento relevante e mudanças na quantidade de orbes antecipam a atualização');
  const orbDrawStart = appSource.indexOf('// Recalcula os 40 orbes próximos');
  const orbDrawEnd = appSource.indexOf('for (const effect of s.explosions)', orbDrawStart);
  assert.ok(orbDrawStart >= 0 && orbDrawEnd > orbDrawStart, 'bloco de desenho dos halos deve existir');
  const orbDrawBlock = appSource.slice(orbDrawStart, orbDrawEnd);
  assert.doesNotMatch(orbSource + orbDrawBlock, /shadowBlur|\bfilter\s*=/, 'desenho de bolinhas não usa shadowBlur nem filter');
  assert.match(orbDrawBlock, /if \(darkness > 0\)/, 'halo extra só é selecionado com escuridão ativa');
  assert.match(engineSource, /const orbKind: Orb\['kind'\] = this\.random\(\) < CONFIG\.orbs\.healChance/);
  assert.ok(engineSource.indexOf('this.state.coreDrops.push') < engineSource.indexOf('const orbKind: Orb'));
  assert.match(engineSource, /this\.onSound\?\.\(\{ type: 'orbHeal' \}\)/);
  assert.match(engineSource, /this\.onSound\?\.\(\{ type: 'orbXp' \}\)/);

  const enemy = (id, animalKind) => ({ id, x: 500 + id % 100, y: 500, hp: 0, hitWait: 0, wobble: 0, ...(animalKind ? { animalKind } : {}) });
  const create = seed => new GameEngine(() => {}, { seed, headless: true });
  const runKills = seed => {
    const game = create(seed);
    for (let id = 1; id <= 20_000; id++) { const enemyId = 100_000 + id; game.state.enemies.push(enemy(enemyId)); game.killEnemy(enemyId); }
    const orbs = game.state.xpOrbs;
    assert.equal(orbs.length, 20_000, 'cada slime deve gerar exatamente uma bolinha');
    const heals = orbs.filter(orb => orb.kind === 'cura').length;
    const fraction = heals / orbs.length;
    assert.ok(fraction >= 0.092 && fraction <= 0.108, `fração de cura fora de 9,2%-10,8%: ${(fraction * 100).toFixed(3)}%`);
    assert.ok(orbs.filter(orb => orb.kind === 'cura').every(orb => orb.value === 0), 'cura não carrega XP');
    assert.ok(orbs.filter(orb => orb.kind === 'xp').every(orb => orb.value === 1), 'XP vale 1');
    game.stop();
    return orbs.map(orb => orb.kind);
  };
  assert.deepEqual(runKills(0x0B5EED), runKills(0x0B5EED), 'mesma semente reproduz os mesmos tipos');

  const animals = create(0xA11A1);
  for (const [id, kind] of [[100_001, 'wolf'], [100_002, 'chicken']]) { animals.state.enemies.push(enemy(id, kind)); animals.killEnemy(id); }
  assert.equal(animals.state.xpOrbs.length, 0, 'animais não geram bolinhas');
  animals.stop();

  const healCase = (hp, expected) => {
    const game = create(0xC0FFEE);
    const p = game.state.player; p.maxHp = 150; p.hp = hp; p.xp = 0;
    const events = []; game.onSound = event => events.push(event.type);
    game.state.xpOrbs.push({ id: 999001, x: p.x, y: p.y, value: 0, age: 0, kind: 'cura', trail: [] });
    game.collectXp(0.016, 0);
    assert.ok(Math.abs(p.hp - Math.min(150, hp + expected)) < 1e-9, `cura incorreta para HP ${hp}: ${p.hp}`);
    assert.equal(p.xp, 0, 'cura não soma XP');
    assert.deepEqual(events, ['orbHeal']);
    if (Math.round(expected) >= 1) {
      assert.equal(game.state.floatingDamage.at(-1)?.label, `+${Math.round(expected)}`);
      assert.equal(game.state.floatingDamage.at(-1)?.color, '#4dff82');
    } else assert.equal(game.state.floatingDamage.length, 0, 'não deve mostrar +0');
    game.stop();
  };
  healCase(150, 0);
  healCase(75, 6);
  healCase(15, 9);
  healCase(149.5, 0.04);
  const capped = create(0xC0FFEE);
  capped.state.player.maxHp = 150; capped.state.player.hp = 0;
  capped.state.xpOrbs.push({ id: 999002, x: capped.state.player.x, y: capped.state.player.y, value: 0, age: 0, kind: 'cura' });
  capped.collectXp(0.016, 0);
  assert.equal(capped.state.player.hp, 9, 'teto atual de 6% da vida máxima equivale a 9 HP');
  assert.ok(capped.state.player.hp <= capped.state.player.maxHp, 'cura nunca ultrapassa maxHp');
  capped.stop();

  const xp = create(0xC0FFEE), xpEvents = [];
  xp.onSound = event => xpEvents.push(event.type);
  xp.state.xpOrbs.push({ id: 999003, x: xp.state.player.x, y: xp.state.player.y, value: 1, age: 0, kind: 'xp' });
  const beforeXp = xp.state.player.xp; xp.collectXp(0.016, 0);
  assert.equal(xp.state.player.xp, beforeXp + 1);
  assert.deepEqual(xpEvents, ['orbXp']);
  xp.stop();

  const attraction = create(0xA77A);
  const attractedOrb = { id: 999004, x: attraction.state.player.x + 300, y: attraction.state.player.y, value: 1, age: 0, kind: 'xp', trail: [] };
  attraction.state.xpOrbs.push(attractedOrb);
  attraction.collectXp(0.5, 0);
  assert.equal(attractedOrb.x, attraction.state.player.x + 300, 'a pausa original de 1 s deve ser preservada');
  assert.equal(attractedOrb.trail.length, 0, 'bolinha parada não deve ter rastro');
  for (let index = 0; index < 16; index++) attraction.collectXp(0.1, 0);
  assert.equal(attractedOrb.trail.length, 5, 'atração deve guardar no máximo as cinco últimas posições');
  assert.ok(attractedOrb.x < attraction.state.player.x + 300, 'a atração global deve começar após a pausa');
  attraction.stop();

  const druid = create(0xD12D); druid.state.classId = 'druida';
  for (let id = 1; id <= 4; id++) { const enemyId = 100_000 + id; druid.state.enemies.push(enemy(enemyId)); druid.killEnemy(enemyId); }
  assert.equal(druid.state.healingOrbs.length, 1, 'quatro abates seguem gerando a HealingOrb original');
  assert.equal(druid.state.healingOrbs[0].value, 14, 'valor original do Druida permanece 14');
  assert.equal(druid.state.xpOrbs.length, 4, 'esferas novas coexistem sem substituir healingOrbs');
  druid.stop();

  assert.doesNotThrow(() => { audioManager.play({ type: 'orbHeal' }); audioManager.play({ type: 'orbXp' }); },
    'audioManager deve ignorar eventos sem handler');
  console.log('OK: esferas, proporção determinística, cura, XP, animais, Druida e eventos sem handler.');
} finally { await server.close(); }
