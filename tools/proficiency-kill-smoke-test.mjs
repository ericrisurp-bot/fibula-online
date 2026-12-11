
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GameEngine } from '../src/game/engine.ts';
import { KILL_PROFICIENCY_POINTS } from '../src/game/config.ts';

const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
assert.doesNotMatch(engineSource, /recordWeaponProficiencyHit/);
assert.match(engineSource, /this\.killEnemy\(enemy\.id, true, 'player', 'espada'\)/);
assert.match(engineSource, /this\.killEnemy\(target\.id, true, 'player', shot\.weapon\)/);
assert.match(engineSource, /this\.killEnemy\(enemy\.id, true, 'player', shot\.weapon\)/);
assert.match(engineSource, /poisonSource = 'bastao'/);
assert.match(engineSource, /enemy\.poisonSource \?\? 'bastao'/);
assert.match(engineSource, /target\.poisonSource = source\.poisonSource \?\? 'bastao'/);
assert.equal(KILL_PROFICIENCY_POINTS, 1.1);

function makeEnemy(id, animalKind) {
  return { id, x: 500 + id, y: 500, hp: 0, hitWait: 0, wobble: 0, ...(animalKind ? { animalKind } : {}) };
}
function run(seed) {
  const game = new GameEngine(() => {}, { seed, headless: true });
  const events = [];
  game.onProficiencyEvent = event => events.push(event);
  for (let i = 1; i <= 10; i++) {
    const enemy = makeEnemy(i);
    game.state.enemies.push(enemy);
    game.killEnemy(enemy.id, true, 'player', 'espada');
  }
  for (const [i, kind] of ['wolf', 'chicken'].entries()) {
    const animal = makeEnemy(100 + i, kind);
    game.state.enemies.push(animal);
    game.killEnemy(animal.id, false, 'player', 'arco');
  }
  return { events, totals: game.getProficiencyTotals?.(), game };
}
const first = run(0x51a7);
const second = run(0x51a7);
assert.deepEqual(first.events, [{ key: 'espada', amount: 11 }], '10 abates devem emitir 11 pontos inteiros, sem frações; animais não pontuam');
assert.deepEqual(second.events, first.events, 'a mesma semente deve produzir o mesmo resultado');
assert.equal(first.game.weaponKillProficiencyRemainders.espada, 0, '10 × 1,1 deve acumular exatamente 11, sem resto');
assert.equal(first.game.weaponKillProficiencyRemainders.arco, undefined, 'abates de animais não devem acumular pontos');
assert.equal(first.game.state.kills, 10);
assert.equal(KILL_PROFICIENCY_POINTS * 10, 11);
console.log('PASS: crédito por abate, fonte explícita, veneno persistente, animais excluídos, 10 × 1,1 e determinismo.');
