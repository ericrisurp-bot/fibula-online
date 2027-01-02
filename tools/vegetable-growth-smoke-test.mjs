import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const [{ GameEngine }, { CONFIG }] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
  ]);

  const makeWorld = (seed) => {
    const engine = new GameEngine(() => {}, { seed, headless: true, houseInventory: [] });
    engine.state.vegetablePlants = [];
    engine.resourceGrowthQueue.clear();
    engine.growthResourceById.clear();
    return engine;
  };

  const makePlant = (id, kind, x, y, size = 'small') => ({
    id, kind, x, y, size, hits: CONFIG.vegetables.hitsToBreak[size], grownAt: 0,
  });

  const findLargeSafePosition = (engine, plant) => {
    for (let x = 350; x < engine.world - 350; x += 37) {
      for (let y = 350; y < engine.world - 350; y += 41) {
        if (!engine.isShoreVegetable({ ...plant, x, y })
          && engine.validCottonPosition(x, y, 'large', 0, true, plant.id, true)
          && !engine.isVegetablePositionTooClose(x, y, 'large', false, plant.id)) {
          return { x, y };
        }
      }
    }
    assert.fail('O cenário de teste precisa ter uma posição livre para porte grande.');
  };

  // Diagnóstico reproduzível: o espaço do pequeno passa, mas o porte grande
  // fica bloqueado pela distância mínima de outro vegetal.
  {
    const engine = makeWorld(8101);
    const minSpacing = CONFIG.vegetables.minSpacing;
    const gap = minSpacing + 12 + 12 + 5;
    const blocked = makePlant(8102, 'herbs', 0, 0);
    const safe = findLargeSafePosition(engine, blocked);
    blocked.x = safe.x;
    blocked.y = safe.y;
    const neighbor = makePlant(8103, 'tomato', safe.x + gap, safe.y);
    blocked.reservedByChickenId = 999;
    engine.state.vegetablePlants.push(blocked, neighbor);
    engine.scheduleResourceGrowth('vegetable', blocked);
    engine.scheduleResourceGrowth('vegetable', neighbor);

    assert.equal(engine.validCottonPosition(blocked.x, blocked.y, 'small', 0, true, blocked.id, true), true);
    assert.equal(engine.isVegetablePositionTooClose(blocked.x, blocked.y, 'small', false, blocked.id), false);
    assert.equal(engine.isVegetablePositionTooClose(blocked.x, blocked.y, 'large', false, blocked.id), true);
    assert.equal(engine.growthResourceById.get(blocked.id), blocked);

    const original = { x: blocked.x, y: blocked.y };
    engine.elapsed = CONFIG.growth.smallToMediumSeconds;
    engine.processResourceGrowthTick();
    assert.equal(blocked.size, 'medium', 'O broto bloqueado é reposicionado e cresce.');
    assert.notDeepEqual({ x: blocked.x, y: blocked.y }, original, 'O broto sai da posição que não comportava o porte grande.');
    assert.equal(blocked.reservedByChickenId, 999, 'A reserva não impede o crescimento nem é apagada pelo reposicionamento.');
    assert.equal(engine.growthResourceById.get(blocked.id), blocked, 'O índice continua apontando para a planta reposicionada.');
    engine.stop();
  }

  // Small → medium → large respeita os dois tempos configurados para os três vegetais.
  for (const kind of ['herbs', 'tomato', 'cabbage']) {
    const engine = makeWorld(8200 + kind.length);
    const plant = makePlant(8210, kind, 0, 0);
    const safe = findLargeSafePosition(engine, plant);
    plant.x = safe.x;
    plant.y = safe.y;
    engine.state.vegetablePlants.push(plant);
    engine.scheduleResourceGrowth('vegetable', plant);

    engine.elapsed = CONFIG.growth.smallToMediumSeconds;
    engine.processResourceGrowthTick();
    assert.equal(plant.size, 'medium', `${kind}: cresce de pequeno para médio no tempo configurado.`);

    engine.elapsed += CONFIG.growth.mediumToLargeSeconds;
    engine.processResourceGrowthTick();
    assert.equal(plant.size, 'large', `${kind}: cresce de médio para grande no tempo configurado.`);
    engine.stop();
  }

  // Todo nascimento novo já deve caber no porte grande.
  for (let seed = 8300; seed < 8320; seed++) {
    const engine = makeWorld(seed);
    const spawned = engine.spawnVegetable();
    if (spawned) {
      const plant = engine.state.vegetablePlants[0];
      assert.equal(engine.validCottonPosition(plant.x, plant.y, 'large', 0, true, plant.id, true), true);
      assert.equal(engine.isVegetablePositionTooClose(plant.x, plant.y, 'large', engine.isShoreVegetable(plant), plant.id), false);
    }
    engine.stop();
  }

  console.log('PASS: diagnóstico de bloqueio, reposicionamento, crescimento dos três vegetais e spawn seguro.');
} finally {
  await server.close();
}
