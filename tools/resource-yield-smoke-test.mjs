import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');

  const resources = [
    {
      name: 'madeira',
      small: { hits: CONFIG.trees.hitsToCut.small, amount: CONFIG.trees.dropAmounts.small },
      medium: { hits: CONFIG.trees.hitsToCut.medium, amount: CONFIG.trees.dropAmounts.mediumLow },
      large: { hits: CONFIG.trees.hitsToCut.large, amount: CONFIG.trees.dropAmounts.largeLow },
    },
    {
      name: 'pedra',
      small: { hits: CONFIG.rocks.hitsToBreak.small, min: CONFIG.rocks.dropAmounts.small[0], max: CONFIG.rocks.dropAmounts.small[1] },
      medium: { hits: CONFIG.rocks.hitsToBreak.medium, min: CONFIG.rocks.dropAmounts.medium[0], max: CONFIG.rocks.dropAmounts.medium[1] },
      large: { hits: CONFIG.rocks.hitsToBreak.large, min: CONFIG.rocks.dropAmounts.large[0], max: CONFIG.rocks.dropAmounts.large[1] },
    },
    {
      name: 'algodão',
      small: { hits: CONFIG.cotton.hitsToBreak.small, amount: CONFIG.cotton.guaranteedDropAmounts.small },
      medium: { hits: CONFIG.cotton.hitsToBreak.medium, amount: CONFIG.cotton.guaranteedDropAmounts.medium },
      large: { hits: CONFIG.cotton.hitsToBreak.large, amount: CONFIG.cotton.guaranteedDropAmounts.large },
    },
    {
      name: 'vegetais',
      small: { hits: CONFIG.vegetables.hitsToBreak.small, amount: CONFIG.vegetables.guaranteedDropAmounts.small },
      medium: { hits: CONFIG.vegetables.hitsToBreak.medium, amount: CONFIG.vegetables.guaranteedDropAmounts.medium },
      large: { hits: CONFIG.vegetables.hitsToBreak.large, amount: CONFIG.vegetables.guaranteedDropAmounts.large },
    },
  ];

  for (const resource of resources) {
    const averageAmount = value => value.amount ?? (value.min + value.max) / 2;
    const smallRate = averageAmount(resource.small) / resource.small.hits;
    const mediumRate = averageAmount(resource.medium) / resource.medium.hits;
    const largeAverageAmount = averageAmount(resource.large);
    const largeRate = largeAverageAmount / resource.large.hits;
    const ratio = largeRate / smallRate;
    assert.ok(mediumRate > smallRate, resource.name + ': médio precisa superar pequeno');
    assert.ok(mediumRate < largeRate, resource.name + ': médio precisa ficar abaixo do grande');
    assert.ok(ratio >= 1.35 && ratio <= 1.5, resource.name + ': grande/pequeno precisa ficar entre 1,35× e 1,5×');
  }

  assert.deepEqual(CONFIG.trees.dropAmounts, {
    small: 1, mediumLowChance: 0.5, mediumLow: 2, mediumHigh: 2,
    largeLowChance: 0.2, largeMiddleChance: 0.5,
    largeLow: 4, largeMiddle: 4, largeHigh: 4,
  }, 'Madeira mantém os mesmos ramos/limiares de sorteio, agora com quantidades centralizadas.');

  const makeDropEngine = () => {
    const instance = Object.create(GameEngine.prototype);
    instance.state = {
      trees: [], woodDrops: [],
      rocks: [], stoneDrops: [],
      cottonPlants: [], cottonDrops: [],
      vegetablePlants: [], vegetableDrops: [],
    };
    instance.nextId = 1;
    instance.growthResourceById = { delete() {} };
    instance.invalidateCampSlotObstructions = () => {};
    instance.treeBase = tree => ({ x: tree.x, y: tree.y });
    instance.rockFootprintRadius = () => 10;
    instance.cottonFootprintRadius = () => 10;
    instance.vegetableFootprintRadius = () => 10;
    instance.rollProficiencyRarityBonus = () => undefined;
    instance.rollProficiencyDropBonus = () => undefined;
    instance.random = () => 0.999;
    return instance;
  };

  for (const size of ['small', 'medium', 'large']) {
    const treeEngine = makeDropEngine();
    treeEngine.state.trees = [{ id: 1, x: 10, y: 20, hits: 0, size, grownAt: 0 }];
    treeEngine.cutTree(1);
    const woodAmount = treeEngine.state.woodDrops[0].amount;
    const expectedWood = size === 'small' ? CONFIG.trees.dropAmounts.small
      : size === 'medium' ? CONFIG.trees.dropAmounts.mediumHigh : CONFIG.trees.dropAmounts.largeHigh;
    assert.equal(woodAmount, expectedWood, 'A quantidade real de madeira deve vir de CONFIG.');
    assert.equal(Number.isInteger(woodAmount), true);

    const rockEngine = makeDropEngine();
    rockEngine.state.rocks = [{ id: 2, x: 10, y: 20, hits: 1, size, clusterId: 1 }];
    rockEngine.hitRock(2);
    const stoneAmount = rockEngine.state.stoneDrops[0].amount;
    const [stoneMin, stoneMax] = CONFIG.rocks.dropAmounts[size];
    assert.ok(stoneAmount >= stoneMin && stoneAmount <= stoneMax, 'A quantidade real de pedra deve respeitar o intervalo CONFIG.');
    assert.equal(Number.isInteger(stoneAmount), true);

    const cottonEngine = makeDropEngine();
    cottonEngine.state.cottonPlants = [{ id: 3, x: 10, y: 20, hits: 1, size, grownAt: 0 }];
    cottonEngine.hitCottonPlant(3);
    assert.equal(cottonEngine.state.cottonDrops.length, CONFIG.cotton.guaranteedDropAmounts[size]);
    assert.ok(cottonEngine.state.cottonDrops.every(drop => Number.isInteger(drop.age)));

    const vegetableEngine = makeDropEngine();
    vegetableEngine.state.vegetablePlants = [{ id: 4, x: 10, y: 20, kind: 'tomato', hits: 1, size, grownAt: 0 }];
    vegetableEngine.hitVegetable(4);
    assert.equal(vegetableEngine.state.vegetableDrops.length, CONFIG.vegetables.guaranteedDropAmounts[size]);
  }

  const engine = Object.create(GameEngine.prototype);
  engine.nightNumber = 30;
  engine.cooperativeOptions = null;
  engine.state = { nightNumber: 30 };

  const rollResource = (size, value, mediumMineral = false) => {
    engine.random = () => value;
    return engine.rollResourceRarity(size, mediumMineral);
  };
  assert.equal(rollResource('large', 0.0005), 'common', 'Chance comum do recurso grande não recebe bônus.');
  assert.equal(rollResource('large', 0.0018), 'uncommon', 'Chance de incomum aumenta somente no grande.');
  assert.equal(rollResource('medium', 0.0018, true), undefined, 'Chance do médio mineral permanece original.');
  let smallRollCalls = 0;
  engine.random = () => { smallRollCalls += 1; return 0.0018; };
  assert.equal(engine.rollResourceRarity('small'), undefined, 'Pequeno mantém a regra de não sortear raridade.');
  assert.equal(smallRollCalls, 0, 'Pequeno não consome rolagem de raridade.');

  const rollVegetable = (size, value) => {
    engine.random = () => value;
    return engine.vegetableRarity(size);
  };
  assert.equal(rollVegetable('small', 0.0020), undefined, 'Chance do vegetal pequeno permanece original.');
  assert.equal(rollVegetable('medium', 0.0020), undefined, 'Chance do vegetal médio permanece original.');
  assert.equal(rollVegetable('large', 0.0020), 'uncommon', 'Chance de vegetal incomum aumenta somente no grande.');
  assert.equal(rollVegetable('large', 0.0010), 'common', 'Chance comum de vegetal grande não recebe bônus.');

  assert.equal(CONFIG.gathering.largeRarityBonus, 1.5);
  console.log('OK: rendimento por golpe e bônus de raridade exclusivo dos recursos grandes.');
} finally {
  await server.close();
}
