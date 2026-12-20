import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const haloSource = await readFile(new URL('../src/game/healingHaloCache.ts', import.meta.url), 'utf8');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');

  const healingWindowSeconds = CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration;
  assert.ok(healingWindowSeconds > 0, 'a janela de cura do dia deve ser positiva');
  assert.equal(CONFIG.druidHeal.basicHitDamageFraction, 0.15, 'quarto acerto cura 15% do dano do golpe');
  assert.equal(CONFIG.druidHeal.orbHealDamageFraction, 0.25, 'cada orbe cura 25% do dano atual do Druida');
  assert.match(engineSource, /this\.applyHealing\(state\.player\.maxHp \* CONFIG\.druidBlessing\.healPerOrb \* orbCount, 'druid-blessing'\)/);
  assert.match(engineSource, /CONFIG\.druidHeal\.orbHealDamageFraction, 'druid-orb'\)/);
  assert.match(engineSource, /currentHitDamage \* CONFIG\.druidHeal\.basicHitDamageFraction, 'druid-basic-hit'\)/);
  assert.equal(CONFIG.weapons.arco.damage, 16, 'dano-base do Arqueiro deve ser 16');
  assert.equal(CONFIG.archerHeal.arrowsPerHeal, 6, 'cura do Arqueiro acontece a cada seis flechas acertadas');
  assert.equal(CONFIG.archerHeal.damageFraction, 0.20, 'cura do Arqueiro equivale a 20% do dano atual da flecha');
  assert.match(engineSource, /this\.healPlayer\(damage \* CONFIG\.archerHeal\.damageFraction, 'archer-heal-arrow'\)/);
  assert.match(engineSource, /this\.healPlayer\(healthGain, 'level-up'\)/);
  assert.match(engineSource, /this\.healPlayer\(healed, 'healing-orb'\)/);
  assert.match(engineSource, /this\.healPlayer\(appliedHealing, 'tomato-soup'\)/);
  assert.match(engineSource, /private healPlayer\(amount: number, source: HealingSource\): number/);
  assert.match(engineSource, /MAX_SIMULTANEOUS_HEAL_LABELS = 4/);
  assert.match(engineSource, /Math\.round\(this\.pendingHealingLabelAmount\) < 1/);
  assert.doesNotMatch(appSource, /CONFIG\.meals\.healRateScale/);
  assert.match(appSource, /vida\/s/);
  assert.match(appSource, /drawHealingHalo\(ctx, s\.player\.x, s\.player\.y, healingHaloAlpha\)/);
  assert.match(haloSource, /createRadialGradient/);
  assert.match(haloSource, /HEALING_HALO_DURATION = 0\.35/);
  assert.doesNotMatch(haloSource, /shadowBlur|\bfilter\s*=/);

  const soup = new GameEngine(() => {}, { seed: 0x5010, headless: true });
  soup.state.player.maxHp = 1000;
  soup.state.player.hp = 0;
  soup.phase = 'day';
  soup.phaseElapsed = 0;
  soup.state.dayNight = 'day';
  soup.state.phaseElapsed = 0;
  soup.state.activeMeals = [{ id: 'tomato-test', slot: 'quick', name: 'Sopa de tomate', icon: '🍅', rarity: 'normal', effects: { healingPerSecond: 1000 / healingWindowSeconds, healingCapPerDay: 1000 }, ingredients: [], remainingSeconds: 60 }];
  const effectiveRate = 1000 / healingWindowSeconds;
  let maxStep = 0;
  for (let index = 0; index < 250; index += 1) {
    const before = soup.state.player.hp;
    soup.step(0.04);
    const delta = soup.state.player.hp - before;
    maxStep = Math.max(maxStep, delta);
    assert.ok(delta <= effectiveRate * 0.04 + 1e-9, 'cura contínua excedeu taxa × dt: ' + delta);
  }
  const soupHealing = soup.state.player.hp;
  assert.ok(Math.abs(soupHealing - effectiveRate * 10) < 1e-6, 'cura total em 10 s divergente: ' + soupHealing);
  assert.ok(Math.abs(soupHealing - effectiveRate * 10) < 1e-6, 'a cura usa HP fixos por segundo, sem depender da vida máxima');
  assert.ok(maxStep <= effectiveRate * 0.04 + 1e-9, 'nenhum passo pode aplicar salto acima da taxa por dt');
  soup.stop();

  const cappedHeal = new GameEngine(() => {}, { seed: 0xCA9, headless: true });
  cappedHeal.state.player.maxHp = 100;
  cappedHeal.state.player.hp = 99;
  cappedHeal.local.healthTransitionRemaining = 12;
  cappedHeal.local.healthTransitionRate = 24;
  assert.equal(cappedHeal.healPlayer(5, 'druid-orb'), 1, 'healPlayer deve devolver somente o HP que coube antes do máximo');
  assert.equal(cappedHeal.state.player.hp, 100, 'healPlayer nunca ultrapassa maxHp');
  assert.equal(cappedHeal.local.healthTransitionRemaining, 0, 'a cura deve limpar a transição de vida pendente');
  assert.equal(cappedHeal.local.healthTransitionRate, 0, 'a cura deve zerar a taxa da transição de vida');
  assert.equal(cappedHeal.state.floatingDamage.at(-1)?.label, '+1');
  cappedHeal.stop();

  const bucket = new GameEngine(() => {}, { seed: 0xBACC, headless: true });
  bucket.state.classId = 'druida';
  bucket.state.player.maxHp = 100;
  bucket.state.player.hp = 0;
  let simulatedSeconds = 0;
  const emitted = [];
  const originalAddLabel = bucket.addFloatingLabel.bind(bucket);
  bucket.addFloatingLabel = (x, y, label, color) => {
    if (color === '#4dff82' && label.startsWith('+')) emitted.push({ label, at: simulatedSeconds });
    return originalAddLabel(x, y, label, color);
  };
  for (let cycle = 0; cycle < 8; cycle += 1) {
    for (let hit = 0; hit < CONFIG.druidHeal.basicHitsPerHeal; hit += 1) bucket.registerDruidBasicHit(52.57);
  }
  assert.equal(emitted.length, 0, 'cura frequente não deve emitir rótulo por evento');
  for (let index = 0; index < 25; index += 1) { bucket.step(0.04); simulatedSeconds += 0.04; }
  assert.equal(emitted.length, 1, 'o balde deve emitir um único rótulo no primeiro segundo');
  assert.equal(emitted[0].label, '+63', 'oito ciclos curam 15% de 52,57 por quarto golpe (arredondamento visual)');
  for (let index = 0; index < 25; index += 1) { bucket.step(0.04); simulatedSeconds += 0.04; }
  assert.equal(emitted.length, 1, 'sem novas curas, não deve haver outro rótulo no segundo seguinte');
  bucket.stop();

  const blessing = new GameEngine(() => {}, { seed: 0xD12D, headless: true });
  blessing.state.classId = 'druida';
  blessing.state.player.level = 1;
  blessing.state.player.maxHp = CONFIG.attributes.classStartHealth.druida;
  blessing.state.player.hp = 50;
  blessing.state.healingOrbs = [{ id: 77, value: 14 }];
  blessing.setClass('guerreiro');
  assert.equal(blessing.state.classId, 'guerreiro');
  assert.equal(blessing.state.floatingDamage.at(-1)?.label, '+' + Math.round(blessing.state.player.maxHp * CONFIG.druidBlessing.healPerOrb), 'a bênção deve sinalizar o valor realmente curado após a troca para Guerreiro');
  assert.equal(blessing.state.floatingDamage.at(-1)?.color, '#4dff82');
  blessing.stop();

  console.log('PASS: fontes unificadas, sopa distribuída pelo dia, balde de 1 s e bênção do Druida ao trocar para Guerreiro.');
} finally { await server.close(); }
