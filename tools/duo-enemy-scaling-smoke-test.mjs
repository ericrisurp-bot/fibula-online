import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { DuoCycleSync } = await server.ssrLoadModule('/src/game/coop/DuoCycleSync.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { DUO_HORDE_MULTIPLIER } = await server.ssrLoadModule('/src/game/coop/rules.ts');
  const appSource = await readFile('src/App.tsx', 'utf8');
  const engineSource = await readFile('src/game/engine.ts', 'utf8');
  assert.equal(DUO_HORDE_MULTIPLIER, 1.7, 'a quantidade da horda Duo deve continuar em 1,7x');
  assert.match(engineSource, /const speed = \(CONFIG\.enemy\.speed[\s\S]*?\* \(e\.attributeMultiplier \?\? 1\);/,
    'a velocidade deve usar o multiplicador capturado no nascimento do slime');
  assert.match(engineSource, /const waveDamage = \(CONFIG\.enemy\.contactDamage[\s\S]*?\* \(e\.attributeMultiplier \?\? 1\);/,
    'o dano de contato deve usar o multiplicador capturado no nascimento do slime');
  assert.match(appSource, /enemyAttributeMultiplierForNight:\s*night\s*=>\s*night\s*>=\s*duoSoloFromNightRef\.current/,
    'a partida Duo real deve usar o multiplicador definido pela próxima noite solo no estado do servidor');
  assert.match(appSource, /duoSoloFromNightRef\.current\s*=\s*localNight\s*<\s*serverState\.current_night\s*\?\s*serverState\.current_night\s*:\s*serverState\.current_night\s*\+\s*1/,
    'a confirmação de morte deve agendar a nova escala somente para a próxima noite');

  const playerA = 'player-a';
  const playerB = 'player-b';
  const syncA = new DuoCycleSync({ participantIds: [playerA, playerB] });
  const syncB = new DuoCycleSync({ participantIds: [playerA, playerB] });
  const duoOptions = sync => ({
    enemyAttributeMultiplierForNight: () => sync.getSnapshot().participants.filter(player => player.alive).length === 1 ? 1.6 : 1.3,
  });
  const engineA = new GameEngine(() => {}, {
    seed: 0x12345678,
    headless: true,
    houseInventory: [],
    cooperative: duoOptions(syncA),
  });
  const engineB = new GameEngine(() => {}, {
    seed: 0x87654321,
    headless: true,
    houseInventory: [],
    cooperative: duoOptions(syncB),
  });

  // Cada mundo começa com dois participantes vivos: 1,3x nos atributos.
  engineA.beginNight();
  engineB.beginNight();
  engineA.state.enemies = [];
  engineB.state.enemies = [];
  assert.equal(engineA.spawnHordeEnemy(), true);
  assert.equal(engineB.spawnHordeEnemy(), true);
  const slimeA = engineA.state.enemies[0];
  const slimeB = engineB.state.enemies[0];
  assert.equal(slimeA.attributeMultiplier, 1.3);
  assert.equal(slimeB.attributeMultiplier, 1.3);
  assert.equal(slimeA.hp, (CONFIG.enemy.health + (engineA.state.wave - 1) * CONFIG.enemy.healthPerWave) * 1.3);

  // A morte é comunicada aos dois coordenadores, mas não altera slimes já vivos
  // nem os novos nascimentos durante a noite que já estava em andamento.
  const oldHpA = slimeA.hp;
  const oldHpB = slimeB.hp;
  const oldCountA = engineA.state.enemies.length;
  const oldCountB = engineB.state.enemies.length;
  syncA.reportPlayerDeath(playerB, 'defeated', 1);
  syncB.reportPlayerDeath(playerB, 'defeated', 1);
  assert.equal(syncA.reportNightComplete(playerA, 1).nightReleased, true);
  assert.equal(syncB.reportNightComplete(playerA, 1).nightReleased, true);
  assert.equal(slimeA.hp, oldHpA);
  assert.equal(slimeB.hp, oldHpB);
  assert.equal(engineA.spawnHordeEnemy(), true);
  assert.equal(engineB.spawnHordeEnemy(), true);
  assert.equal(engineA.state.enemies[1].attributeMultiplier, 1.3);
  assert.equal(engineB.state.enemies[1].attributeMultiplier, 1.3);

  // Os mundos continuam separados: nenhum slime do parceiro é transferido.
  assert.equal(engineA.state.enemies.length, oldCountA + 1);
  assert.equal(engineB.state.enemies.length, oldCountB + 1);
  assert.notEqual(engineA.state.enemies[0], engineB.state.enemies[0]);

  // Só no começo da noite seguinte o sobrevivente recebe 1,6x.
  engineA.beginNight();
  engineB.beginNight();
  assert.equal(engineA.spawnHordeEnemy(), true);
  assert.equal(engineB.spawnHordeEnemy(), true);
  const nextNightSlimeA = engineA.state.enemies.at(-1);
  const nextNightSlimeB = engineB.state.enemies.at(-1);
  assert.equal(nextNightSlimeA.attributeMultiplier, 1.6);
  assert.equal(nextNightSlimeB.attributeMultiplier, 1.6);
  assert.equal(
    nextNightSlimeA.hp,
    (CONFIG.enemy.health + (engineA.state.wave - 1) * CONFIG.enemy.healthPerWave) * 1.6,
  );

  // Solo não recebe multiplicador Duo.
  const solo = new GameEngine(() => {}, {
    seed: 0xabcdef01,
    headless: true,
    houseInventory: [],
  });
  solo.beginNight();
  solo.state.enemies = [];
  assert.equal(solo.spawnHordeEnemy(), true);
  assert.equal(solo.state.enemies[0].attributeMultiplier, 1);
  assert.equal(
    solo.state.enemies[0].hp,
    CONFIG.enemy.health + (solo.state.wave - 1) * CONFIG.enemy.healthPerWave,
  );

  // A escala é individual por slime: velocidade e dano usam o fator capturado
  // no nascimento, sem recalcular inimigos antigos pela situação atual do Duo.
  assert.equal(slimeA.attributeMultiplier, 1.3);
  assert.equal(nextNightSlimeA.attributeMultiplier, 1.6);

  engineA.stop();
  engineB.stop();
  solo.stop();
  console.log('OK: Solo inalterado, Duo 1,3x/1,6x por noite e mundos independentes.');
} finally {
  await server.close();
}
