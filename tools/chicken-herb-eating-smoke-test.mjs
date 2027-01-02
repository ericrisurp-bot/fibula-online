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
  const makeWorld = (seed = 0x51f1b1a) => {
    const engine = new GameEngine(() => {}, { seed, headless: true, houseInventory: [] });
    engine.state.enemies = [];
    engine.state.vegetablePlants = [];
    engine.resourceGrowthQueue.clear();
    engine.growthResourceById.clear();
    engine.state.player.x = 2000;
    engine.state.player.y = 2000;
    return engine;
  };
  const chicken = (id, x = 500, y = 500) => ({
    id, x, y, hp: 12, hitWait: 0, wobble: 0, animalKind: 'chicken',
    wanderAngle: 0, wanderTimer: 100,
  });
  const plant = (id, kind = 'herbs', size = 'small', x = 520, y = 500) => ({
    id, x, y, kind, size, hits: 5, grownAt: 0,
  });
  const tick = (engine, birds, wolves = [], dt = 0.1) => {
    for (const bird of birds) engine.moveWildlife(bird, dt, [], birds, wolves);
  };
  const advance = (engine, birds, seconds, wolves = [], dt = 0.1) => {
    const steps = Math.ceil(seconds / dt);
    for (let i = 0; i < steps; i++) tick(engine, birds, wolves, Math.min(dt, seconds - i * dt));
  };
  const addChicken = (engine, bird) => engine.state.enemies.push(bird);
  const advanceStationary = (engine, birds, seconds, dt = 0.1) => {
    const positions = birds.map(bird => ({ x: bird.x, y: bird.y }));
    const steps = Math.ceil(seconds / dt);
    for (let i = 0; i < steps; i++) {
      tick(engine, birds, [], Math.min(dt, seconds - i * dt));
      for (let j = 0; j < birds.length; j++) {
        birds[j].x = positions[j].x;
        birds[j].y = positions[j].y;
      }
    }
  };
  const addPlant = (engine, sprout) => {
    engine.state.vegetablePlants.push(sprout);
    engine.scheduleResourceGrowth('vegetable', sprout);
  };

  // Broto elegível: caminhada curta, três segundos de bicada e remoção sem drops.
  {
    const engine = makeWorld(101);
    const bird = chicken(1);
    const sprout = plant(101);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    assert.equal(bird.eatTargetPlantId, sprout.id, 'A galinha reserva o broto pequeno mais próximo.');
    assert.equal(sprout.reservedByChickenId, bird.id);
    advance(engine, [bird], 2.8);
    assert.ok(engine.state.vegetablePlants.includes(sprout), 'O broto não some antes de completar a bicada.');
    advance(engine, [bird], 0.4);
    assert.equal(engine.state.vegetablePlants.includes(sprout), false, 'O broto some após caminhada e cerca de três segundos de bicada.');
    assert.equal(engine.state.vegetableDrops.length, 0, 'Comer não gera drops.');
    assert.equal(engine.growthResourceById.has(sprout.id), false, 'A planta sai do índice de crescimento.');
    assert.equal(engine.resourceGrowthQueue.peek()?.id === sprout.id, false, 'O agendamento da planta é cancelado.');
    engine.stop();
  }


  // Diagnóstico reproduzível: com os obstáculos reais, o broto bloqueia a aproximação.
  {
    const engine = makeWorld(102);
    const bird = chicken(11);
    const sprout = plant(111, 'herbs', 'small', 520, 500);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    const stepWithWorldCollisions = () => engine.moveWildlife(bird, 0.1, engine.obstacleCircles(false), [bird], []);
    for (let i = 0; i < 120; i++) stepWithWorldCollisions();
    const distance = Math.hypot(sprout.x - bird.x, sprout.y - bird.y);
    assert.equal(bird.eatTargetPlantId, sprout.id, 'A reserva permanece ativa: não é um ciclo de liberação/re-reserva.');
    assert.ok(distance > 18, 'A galinha fica além do limite de bicada atual (13 + 5).');
    assert.ok(distance >= 24.9 && distance <= 25.1, 'A colisão mantém a galinha a 13 + 12 = 25 unidades do centro do broto.');
    assert.ok(engine.state.vegetablePlants.includes(sprout), 'A galinha não chega a iniciar a bicada.');
    engine.stop();
  }

  // Somente herbs small são elegíveis.
  for (const [kind, size] of [
    ['tomato', 'small'],
    ['cabbage', 'small'],
    ['herbs', 'medium'],
    ['herbs', 'large'],
  ]) {
    const engine = makeWorld(200 + kind.length + size.length);
    const bird = chicken(2);
    const sprout = plant(202, kind, size);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    advance(engine, [bird], 1.2);
    assert.ok(engine.state.vegetablePlants.includes(sprout), `Não deve comer ${kind} ${size}.`);
    assert.equal(bird.eatTargetPlantId, undefined);
    engine.stop();
  }

  // Fuga do lobo cancela a reserva imediatamente.
  {
    const engine = makeWorld(301);
    const bird = chicken(3);
    const sprout = plant(303);
    const wolf = { id: 304, x: 530, y: 500, hp: 34, hitWait: 0, wobble: 0, animalKind: 'wolf', wanderAngle: 0, wanderTimer: 100 };
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    assert.equal(sprout.reservedByChickenId, bird.id);
    tick(engine, [bird], [wolf]);
    assert.equal(bird.eatTargetPlantId, undefined);
    assert.equal(sprout.reservedByChickenId, undefined);
    assert.equal(bird.fleeing, true);
    engine.stop();
  }

  // Fuga do jogador também cancela a reserva.
  {
    const engine = makeWorld(302);
    const bird = chicken(4);
    const sprout = plant(305);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    engine.state.player.x = bird.x;
    engine.state.player.y = bird.y - 40;
    tick(engine, [bird]);
    assert.equal(bird.eatTargetPlantId, undefined);
    assert.equal(sprout.reservedByChickenId, undefined);
    assert.equal(bird.fleeing, true);
    engine.stop();
  }

  // Uma reserva impede que uma segunda galinha escolha o mesmo broto.
  {
    const engine = makeWorld(401);
    const first = chicken(5, 500, 500);
    const second = chicken(6, 510, 500);
    const sprout = plant(406, 'herbs', 'small', 520, 500);
    addChicken(engine, first);
    addChicken(engine, second);
    addPlant(engine, sprout);
    tick(engine, [first, second]);
    assert.equal(sprout.reservedByChickenId, first.id);
    assert.equal(first.eatTargetPlantId, sprout.id);
    assert.equal(second.eatTargetPlantId, undefined);
    engine.stop();
  }

  // Depois de comer, a galinha respeita os vinte segundos de descanso.
  {
    const engine = makeWorld(501);
    const bird = chicken(7);
    const firstSprout = plant(507);
    addChicken(engine, bird);
    addPlant(engine, firstSprout);
    tick(engine, [bird]);
    advance(engine, [bird], 3.5);
    assert.equal(engine.state.vegetablePlants.includes(firstSprout), false);
    assert.ok(bird.eatCooldownRemaining > 19.4, 'O descanso começa em vinte segundos após comer.');
    const nextSprout = plant(508, 'herbs', 'small', bird.x + 8, bird.y);
    addPlant(engine, nextSprout);
    advanceStationary(engine, [bird], 19.0);
    assert.equal(bird.eatTargetPlantId, undefined, 'Não procura outro broto durante o descanso.');
    advanceStationary(engine, [bird], 1.2);
    assert.equal(bird.eatTargetPlantId, nextSprout.id, 'Volta a procurar depois dos vinte segundos.');
    engine.stop();
  }

  // Morrer também libera a reserva do broto.
  {
    const engine = makeWorld(650);
    const bird = chicken(10);
    const sprout = plant(610);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    assert.equal(sprout.reservedByChickenId, bird.id);
    engine.killEnemy(bird.id, false, 'player');
    assert.equal(sprout.reservedByChickenId, undefined);
    engine.stop();
  }

  // Se o jogador colher durante a bicada, a reserva é liberada sem erro.
  {
    const engine = makeWorld(601);
    const bird = chicken(8);
    const sprout = plant(608);
    sprout.hits = 1;
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    assert.equal(bird.eatTargetPlantId, sprout.id);
    advance(engine, [bird], 0.3);
    assert.ok((bird.eatPeckRemaining ?? 0) > 0, 'A galinha já está bicando antes da colheita.');
    engine.hitVegetable(sprout.id);
    assert.equal(engine.state.vegetablePlants.includes(sprout), false);
    assert.doesNotThrow(() => tick(engine, [bird]));
    assert.equal(bird.eatTargetPlantId, undefined);
    engine.stop();
  }

  // Crescer durante a aproximação ou a bicada invalida o alvo e libera a reserva.
  {
    const engine = makeWorld(701);
    const bird = chicken(9);
    const sprout = plant(709);
    addChicken(engine, bird);
    addPlant(engine, sprout);
    tick(engine, [bird]);
    sprout.size = 'medium';
    assert.doesNotThrow(() => tick(engine, [bird]));
    assert.equal(bird.eatTargetPlantId, undefined);
    assert.equal(sprout.reservedByChickenId, undefined);
    engine.stop();
  }

  console.log('PASS: alimentação de brotos, elegibilidade, fuga, reserva, descanso, colheita e crescimento.');
} finally {
  await server.close();
}
