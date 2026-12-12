import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const configSource = await readFile(new URL('../src/game/config.ts', import.meta.url), 'utf8');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { KILL_PROFICIENCY_POINTS } = await server.ssrLoadModule('/src/game/config.ts');

  assert.equal(KILL_PROFICIENCY_POINTS, 1.1);
  assert.match(configSource, /export const KILL_PROFICIENCY_POINTS = 1\.1;/);
  assert.doesNotMatch(engineSource, /recordWeaponProficiencyHit/,
    'não pode existir crédito de proficiência de arma por hit');
  assert.match(engineSource, /for \(const enemy of damageTargets\.filter\(e => e\.hp <= 0\)\) this\.killEnemy\(enemy\.id, true, 'player', 'espada'\)/,
    'golpe normal e onda do terceiro golpe devem creditar a espada no abate');
  assert.match(engineSource, /if \(target\.hp <= 0\) this\.killEnemy\(target\.id, true, 'player', shot\.weapon\)/,
    'flecha e projétil devem creditar a arma registrada no disparo');
  assert.match(engineSource, /for \(const enemy of \[target, \.\.\.hits\]\.filter\(enemy => enemy\.hp <= 0\)\) this\.killEnemy\(enemy\.id, true, 'player', shot\.weapon\)/,
    'alvos eliminados pela explosão devem creditar a arma do projétil');
  assert.match(engineSource, /target\.poisonSource = 'bastao'/,
    'o veneno deve guardar sua arma de origem');
  assert.match(engineSource, /enemy\.poisonSource \?\? 'bastao'/,
    'o tick letal do veneno deve usar a arma persistida');
  assert.match(engineSource, /target\.poisonSource = source\.poisonSource \?\? 'bastao'/,
    'a propagação de contágio deve preservar a origem');
  assert.match(engineSource, /private killEnemy\(id: number, countForDruidHealingOrb = true, killer: 'player' \| 'wolf' = 'player', creditedWeapon\?: WeaponId\)/);

  function enemy(id, animalKind) {
    return { id, x: 500 + id, y: 500, hp: 0, hitWait: 0, wobble: 0, ...(animalKind ? { animalKind } : {}) };
  }
  function create(seed) {
    const game = new GameEngine(() => {}, { seed, headless: true });
    const events = [];
    game.onProficiencyEvent = event => events.push(event);
    return { game, events };
  }
  const first = create(0x51a7);
  const firstKill = enemy(1);
  first.game.state.enemies.push(firstKill);
  first.game.killEnemy(firstKill.id, true, 'player', 'espada');
  assert.ok(Math.abs(first.game.weaponKillProficiencyRemainders.espada - 0.1) < 1e-9,
    'o décimo de ponto deve permanecer no acumulador após o primeiro abate');
  for (let id = 2; id <= 10; id++) {
    const target = enemy(id);
    first.game.state.enemies.push(target);
    first.game.killEnemy(target.id, true, 'player', 'espada');
  }
  assert.ok(first.events.length > 0, 'os abates devem emitir eventos de proficiência');
  assert.ok(first.events.every(event => event.key === 'espada' && Number.isInteger(event.amount) && event.amount > 0),
    'cada evento deve conter a chave espada e uma quantidade inteira positiva');
  assert.equal(first.events.reduce((total, event) => total + event.amount, 0), 11,
    'a soma dos eventos dos 10 abates deve ser exatamente 11 pontos');
  assert.ok(Math.abs(first.game.weaponKillProficiencyRemainders.espada) < 1e-9,
    'o resto deve ser consumido ao completar os 11 pontos');

  const reset = create(0x51a7);
  const beforeRestart = enemy(19);
  reset.game.state.enemies.push(beforeRestart);
  reset.game.killEnemy(beforeRestart.id, true, 'player', 'arco');
  assert.ok(Math.abs(reset.game.weaponKillProficiencyRemainders.arco - 0.1) < 1e-9);
  reset.game.restart();
  assert.equal(reset.game.weaponKillProficiencyRemainders.arco, undefined,
    'o resto fracionário pertence à partida e deve ser zerado no restart');

  const weaponCases = [
    ['arco', 'arco'], ['cajado', 'cajado'], ['bastao', 'bastao_natureza'],
  ];
  for (const [weapon, expectedKey] of weaponCases) {
    const isolated = create(0x51a7);
    const target = enemy(20);
    isolated.game.state.enemies.push(target);
    isolated.game.killEnemy(target.id, true, 'player', weapon);
    assert.ok(isolated.events.length > 0 && isolated.events.every(event =>
      event.key === expectedKey && Number.isInteger(event.amount) && event.amount > 0),
      weapon + ' deve emitir somente eventos inteiros positivos na chave correta');
    assert.equal(isolated.events.reduce((total, event) => total + event.amount, 0), 1,
      weapon + ' deve conceder exatamente um ponto neste abate');
  }
  const animals = create(0x51a7);
  for (const [id, kind] of [[100, 'wolf'], [101, 'chicken']]) {
    const target = enemy(id, kind);
    animals.game.state.enemies.push(target);
    animals.game.killEnemy(target.id, false, 'player', 'arco');
  }
  assert.deepEqual(animals.events, [], 'lobo e galinha não concedem proficiência de arma');

  const repeated = create(0x51a7);
  for (let id = 1; id <= 10; id++) {
    const target = enemy(id);
    repeated.game.state.enemies.push(target);
    repeated.game.killEnemy(target.id, true, 'player', 'espada');
  }
  assert.deepEqual(repeated.events, first.events, 'mesma semente e mesmas ações devem produzir o mesmo resultado');
  assert.equal(first.game.state.kills, 10);
  console.log('PASS: crédito por arma no abate, fontes de dano, veneno persistente, fauna excluída, frações e determinismo.');
} finally {
  await server.close();
}
