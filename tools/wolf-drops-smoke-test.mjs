import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const hideAmounts = new Set();
  const meatAmounts = new Set();

  for (let seed = 1; seed <= 256; seed++) {
    const game = new GameEngine(() => {}, { seed, headless: true });
    const enemyId = 1_000_000 + seed;
    game.state.enemies.push({
      id: enemyId,
      x: 500,
      y: 500,
      hp: 0,
      hitWait: 0,
      wobble: 0,
      animalKind: 'wolf',
    });

    game.killEnemy(enemyId, false, 'player');

    const drops = game.state.wildlifeDrops;
    const meat = drops.find(drop => drop.kind === 'wolf_meat');
    const hide = drops.find(drop => drop.kind === 'wolf_hide');

    assert.ok(meat, 'cada lobo deve dropar carne');
    assert.ok(hide, 'cada lobo deve dropar couro');
    assert.ok(meat.amount >= 1 && meat.amount <= 2,
      'a carne do lobo deve continuar entre 1 e 2');
    assert.ok(hide.amount >= 1 && hide.amount <= 3,
      'o couro do lobo deve ficar entre 1 e 3');

    meatAmounts.add(meat.amount);
    hideAmounts.add(hide.amount);
  }

  assert.deepEqual([...meatAmounts].sort(), [1, 2],
    'os dois valores atuais de carne devem ocorrer entre as sementes');
  assert.deepEqual([...hideAmounts].sort(), [1, 2, 3],
    'os três valores de couro devem ocorrer entre as sementes');
  console.log('PASS: couro de lobo entre 1 e 3; carne preservada entre 1 e 2 em 256 sementes.');
} finally {
  await server.close();
}
