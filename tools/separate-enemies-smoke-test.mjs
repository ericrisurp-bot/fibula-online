import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

const CELL_SIZE = 64;
const STEPS = 600;
const CHECK_EVERY = 100;
const SEEDS = 20;
const SIZES = [35, 80, 150];
const SCENARIOS = ['spread', 'clustered'];

function legacySeparateEnemies(engine) {
  const state = engine.state;
  const world = engine.world;
  const { minDistance, iterations } = engine.constructorConfig?.enemy?.separation ?? { minDistance: 18, iterations: 2 };
  const radius = 9;
  const wall = 24;
  const minX = wall + radius;
  const maxX = world - wall - radius;
  const minY = minX;
  const maxY = maxX;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  for (let iteration = 0; iteration < iterations; iteration++) {
    const hostiles = state.enemies.filter(enemy => !enemy.animalKind);
    const grid = new Map();
    const cellKey = (cellX, cellY) => (cellX + 512) * 1024 + (cellY + 512);
    for (const enemy of hostiles) {
      const key = cellKey(Math.floor(enemy.x / CELL_SIZE), Math.floor(enemy.y / CELL_SIZE));
      const cell = grid.get(key);
      if (cell) cell.push(enemy);
      else grid.set(key, [enemy]);
    }

    const cellReach = Math.ceil(minDistance / CELL_SIZE);
    for (const enemy of hostiles) {
      const cellX = Math.floor(enemy.x / CELL_SIZE);
      const cellY = Math.floor(enemy.y / CELL_SIZE);
      for (let offsetY = -cellReach; offsetY <= cellReach; offsetY++) {
        for (let offsetX = -cellReach; offsetX <= cellReach; offsetX++) {
          const neighbors = grid.get(cellKey(cellX + offsetX, cellY + offsetY));
          if (!neighbors) continue;
          for (const other of neighbors) {
            if (other.id <= enemy.id) continue;
            let dx = other.x - enemy.x;
            let dy = other.y - enemy.y;
            let distance = Math.hypot(dx, dy);
            if (distance >= minDistance) continue;
            if (distance === 0) {
              const angle = ((enemy.id * 31 + other.id * 17) % 360) * Math.PI / 180;
              dx = Math.cos(angle);
              dy = Math.sin(angle);
              distance = 1;
            }
            const overlap = minDistance - distance;
            const pushX = (dx / distance) * overlap / 2;
            const pushY = (dy / distance) * overlap / 2;
            enemy.x = clamp(enemy.x - pushX, minX, maxX);
            enemy.y = clamp(enemy.y - pushY, minY, maxY);
            other.x = clamp(other.x + pushX, minX, maxX);
            other.y = clamp(other.y + pushY, minY, maxY);
          }
        }
      }
    }
  }
}

function makeRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function makeEnemies(seed, count, scenario, world) {
  const random = makeRandom(seed);
  const centerX = world / 2;
  const centerY = world / 2;
  return Array.from({ length: count }, (_, index) => {
    const spread = scenario === 'spread' ? world * 0.44 : 34;
    const x = centerX + (random() - 0.5) * spread;
    const y = centerY + (random() - 0.5) * spread;
    return {
      id: index + 1,
      x: scenario === 'clustered' && index % 5 === 0 ? centerX : x,
      y: scenario === 'clustered' && index % 5 === 0 ? centerY : y,
      hp: 100,
      hitWait: 0,
      wobble: 0,
    };
  });
}

function comparePositions(reference, optimized, label) {
  assert.equal(reference.length, optimized.length, label + ': quantidade de inimigos divergiu');
  for (let index = 0; index < reference.length; index++) {
    assert.equal(reference[index].id, optimized[index].id, label + ': ordem/ID divergiu');
    assert.ok(Math.abs(reference[index].x - optimized[index].x) <= 1e-9,
      label + ': x divergiu para id ' + reference[index].id + ': ' + reference[index].x + ' vs ' + optimized[index].x);
    assert.ok(Math.abs(reference[index].y - optimized[index].y) <= 1e-9,
      label + ': y divergiu para id ' + reference[index].id + ': ' + reference[index].y + ' vs ' + optimized[index].y);
  }
}

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const configModule = await server.ssrLoadModule('/src/game/config.ts');
  const minDistance = configModule.CONFIG.enemy.separation.minDistance;
  const iterations = configModule.CONFIG.enemy.separation.iterations;
  assert.equal(iterations, 2, 'O teste espera a configuração atual de duas iterações.');

  for (let seed = 1; seed <= SEEDS; seed++) {
    const referenceEngine = new GameEngine(() => {}, { seed, headless: true });
    const optimizedEngine = new GameEngine(() => {}, { seed, headless: true });
    for (const count of SIZES) {
      for (const scenario of SCENARIOS) {
        const initial = makeEnemies(seed * 7919 + count * 101 + (scenario === 'clustered' ? 1 : 0), count, scenario, optimizedEngine.world);
        referenceEngine.state.enemies = initial.map(enemy => ({ ...enemy }));
        optimizedEngine.state.enemies = initial.map(enemy => ({ ...enemy }));
        for (let step = 1; step <= STEPS; step++) {
          legacySeparateEnemies(referenceEngine);
          optimizedEngine['separateEnemies']();
          if (step % CHECK_EVERY === 0) {
            comparePositions(referenceEngine.state.enemies, optimizedEngine.state.enemies,
              'seed=' + seed + ', count=' + count + ', scenario=' + scenario + ', step=' + step);
          }
        }
      }
    }
  }

  function runBenchmark(engine, count, implementation, ticks = 3000) {
    const enemies = makeEnemies(123456 + count, count, 'clustered', engine.world);
    engine.state.enemies = enemies;
    for (let warmup = 0; warmup < 300; warmup++) implementation(engine);
    global.gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    let peakHeap = heapBefore;
    const startedAt = performance.now();
    for (let tick = 0; tick < ticks; tick++) {
      implementation(engine);
      if ((tick & 63) === 0) peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
    }
    const elapsedMs = performance.now() - startedAt;
    global.gc?.();
    const heapAfter = process.memoryUsage().heapUsed;
    return {
      ticks,
      totalMs: Number(elapsedMs.toFixed(3)),
      msPerTick: Number((elapsedMs / ticks).toFixed(6)),
      heapDeltaBytesAfterGc: heapAfter - heapBefore,
      peakHeapDeltaBytes: peakHeap - heapBefore,
    };
  }

  const benchmarkRows = [];
  for (const count of [35, 150]) {
    const oldEngine = new GameEngine(() => {}, { seed: 777, headless: true });
    const newEngine = new GameEngine(() => {}, { seed: 777, headless: true });
    const before = runBenchmark(oldEngine, count, legacySeparateEnemies);
    const after = runBenchmark(newEngine, count, engine => engine['separateEnemies']());
    benchmarkRows.push({ slimes: count, before, after });
  }

  console.log('separateEnemies: equivalência exata dentro de 1e-9 aprovada (' +
    SEEDS + ' sementes × ' + SIZES.join('/') + ' slimes × ' + SCENARIOS.join('/') +
    ' × ' + STEPS + ' passos; comparação a cada ' + CHECK_EVERY + ').');
  console.log('Benchmark separateEnemies (3000 ticks; heapUsed é delta/variação observada, não contagem exata de alocações):');
  console.log(JSON.stringify(benchmarkRows, null, 2));
  console.log('Separate enemies smoke test: OK');
} finally {
  await server.close();
}
