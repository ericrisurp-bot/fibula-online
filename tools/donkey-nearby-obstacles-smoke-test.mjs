import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const legacyEnginePath = new URL('../src/game/engine.legacy-donkey-obstacles-smoke.ts', import.meta.url);
// O checkout do Actions pode ser raso e não trazer a ref remota origin/main.
execFileSync('git', ['fetch', '--no-tags', 'origin', 'main'], { stdio: 'ignore' });
const legacySource = execFileSync('git', ['show', 'FETCH_HEAD:src/game/engine.ts'], { encoding: 'utf8' });
await writeFile(legacyEnginePath, legacySource, 'utf8');

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const [{ GameEngine: OptimizedGameEngine }, config, lake] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
    server.ssrLoadModule('/src/game/lake.ts'),
  ]);
  const { GameEngine: LegacyGameEngine } = await server.ssrLoadModule('/src/game/engine.legacy-donkey-obstacles-smoke.ts');
  const { CONFIG } = config;
  const { lakeColliderCircles, lakeSteeringCircles, lakeDetourWaypoint } = lake;

  const center = CONFIG.map.size / 2;
  const seeds = [0x13579bdf, 0x2468ace0, 0x5eed1234];
  const lakeCases = [
    { name: 'lago próximo da casa', offsetX: 300, offsetY: 0 },
    { name: 'lago distante da casa', offsetX: CONFIG.map.size / 2, offsetY: CONFIG.map.size / 2 },
  ];

  function createScenario(Engine, seed, lakeCase) {
    const engine = new Engine(() => {}, { headless: true, seed });
    engine.hordeTarget = 0;
    engine.hordeSpawned = 0;
    engine.hordeScheduled = 0;
    engine.treeSpawnCountdown = 1e9;
    engine.rockSpawnCountdown = 1e9;
    engine.cottonSpawnCountdown = 1e9;
    engine.vegetableSpawnCountdown = 1e9;
    engine.chickenSpawnCountdown = 1e9;
    engine.wolfSpawnCountdown = 1e9;

    const center = CONFIG.map.size / 2;
    engine.state.enemies = [];
    engine.state.house.x = center;
    engine.state.house.y = center;
    engine.state.house.built = true;
    engine.state.refinery.x = 300;
    engine.state.refinery.y = 300;
    engine.state.tecelaria.x = CONFIG.map.size - 300;
    engine.state.tecelaria.y = CONFIG.map.size - 300;

    const lakeState = {
      x: center + lakeCase.offsetX,
      y: center + lakeCase.offsetY,
      rx: 180,
      ry: 140,
      size: 'medium',
    };
    engine.state.lake = lakeState;
    engine.lakeCollisionCircles = lakeColliderCircles(lakeState);
    engine.lakeAvoidanceCircles = lakeSteeringCircles(lakeState);

    engine.state.player.x = center - 300;
    engine.state.player.y = center + 100;
    engine.state.cart.x = center - 550;
    engine.state.cart.y = center + 100;
    engine.state.cart.angle = 0;
    engine.state.cart.stage = 'built';
    engine.state.cart.health = engine.state.cart.maxHealth;
    engine.state.cart.following = true;
    engine.state.cart.carried = false;
    return engine;
  }

  function trajectory(Engine, seed, lakeCase) {
    const engine = createScenario(Engine, seed, lakeCase);
    const result = [];
    const directions = [
      [1, 0], [0, 1], [-1, 0], [0, -1],
    ];
    try {
      for (let step = 0; step < 3000; step++) {
        const [x, y] = directions[Math.floor(step / 250) % directions.length];
        engine.players[0].setMove(x, y);
        engine.step(0.04);
        if ((step + 1) % 10 === 0) {
          const cart = engine.state.cart;
          const feet = { x: engine.state.player.x, y: engine.state.player.y + CONFIG.player.footOffset };
          result.push([
            cart.x,
            cart.y,
            cart.angle,
            cart.wheelPhase,
            cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance,
            cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance,
            feet.x,
            feet.y,
          ]);
        }
      }
      return result;
    } finally {
      engine.stop();
    }
  }

  for (const seed of seeds) {
    for (const lakeCase of lakeCases) {
      const expected = trajectory(LegacyGameEngine, seed, lakeCase);
      const actual = trajectory(OptimizedGameEngine, seed, lakeCase);
      assert.equal(actual.length, 300, 'a trajetória deve registrar 300 amostras em 3.000 passos');
      let comparedSamples = 0;
      for (let sample = 0; sample < expected.length; sample++) {
        const expectedDonkey = { x: expected[sample][4], y: expected[sample][5] };
        const expectedPlayer = { x: expected[sample][6], y: expected[sample][7] };
        if (lakeDetourWaypoint(
          {
            x: center + lakeCase.offsetX, y: center + lakeCase.offsetY, rx: 180, ry: 140, size: 'medium',
          },
          expectedDonkey,
          expectedPlayer,
          CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance,
          1,
        )) {
          // A partir daqui a trajetória nova deve divergir: o burrinho passa a
          // perseguir o waypoint tangente, enquanto a versão legada seguia reto.
          break;
        }
        for (let coordinate = 0; coordinate < 6; coordinate++) {
          assert.ok(
            Math.abs(actual[sample][coordinate] - expected[sample][coordinate]) <= 1e-9,
            `divergência: seed=${seed}, ${lakeCase.name}, amostra=${sample}, coordenada=${coordinate}; legado=${expected[sample][coordinate]}, otimizado=${actual[sample][coordinate]}`,
          );
        }
        comparedSamples += 1;
      }
      assert.ok(comparedSamples > 0, 'deve comparar a trajetória antes de o lago exigir desvio');
      console.log(`OK: ${lakeCase.name}, seed ${seed}, ${comparedSamples} amostras equivalentes antes do desvio do lago.`);
    }
  }
  console.log('OK: filtro de obstáculos próximos preserva a trajetória do burrinho com tolerância de 1e-9.');
} finally {
  await server.close();
  await unlink(legacyEnginePath).catch(() => {});
}
