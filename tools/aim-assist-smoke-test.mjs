import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const classes = ['guerreiro', 'mago', 'arqueiro'];
  const hashes = {};
  for (const classId of classes) {
    const engine = new GameEngine(() => {}, {
      seed: 0xA1A1A1,
      headless: true,
      houseInventory: [],
    });
    engine.setClass(classId);
    engine.state.player.hp = 1_000_000;
    engine.hordeTarget = 150;
    engine.hordeSpawned = 0;
    for (let index = 0; index < 150; index++) {
      assert.equal(engine.spawnHordeEnemy(), true, 'A simulação precisa começar com 150 slimes.');
    }
    assert.equal(engine.state.enemies.filter(enemy => !enemy.animalKind).length, 150);
    for (let frame = 0; frame < 20 * 60; frame++) engine.step(1 / 60);
    const snapshot = {
      player: {
        x: engine.state.player.x,
        y: engine.state.player.y,
        hp: engine.state.player.hp,
      },
      enemies: engine.state.enemies.map(enemy => ({
        id: enemy.id, x: enemy.x, y: enemy.y, hp: enemy.hp,
        hitWait: enemy.hitWait, wobble: enemy.wobble, animalKind: enemy.animalKind ?? null,
      })),
      shots: engine.state.shots.map(shot => ({
        x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy,
        damage: shot.damage, targetId: shot.targetId, weapon: shot.weapon,
      })),
      kills: engine.state.kills,
      elapsed: engine.state.elapsed,
    };
    hashes[classId] = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    engine.stop();
  }
  console.log('A1 baseline hashes (sem mira, 20s, 150 slimes):');
  for (const [classId, hash] of Object.entries(hashes)) console.log(`  ${classId}: ${hash}`);
  console.log('Aim assist baseline harness: OK');
} finally {
  await server.close();
}
