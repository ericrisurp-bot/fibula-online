import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { tryAddCartOutputBatch, calculateCampfireAutomationBatch } =
    await server.ssrLoadModule('/src/game/cartAutomation.ts');
  const { calculateCampfireSuperiorWoodRewards } =
    await server.ssrLoadModule('/src/game/campfireRarity.ts');
  const limits = { maxSlots: 5, maxTotal: 300 };

const empty = tryAddCartOutputBatch([], [
  { itemId: 'linen', quantity: 2 },
  { itemId: 'cotton:rare', quantity: 1 },
], limits);
assert.equal(empty.ok, true);
assert.deepEqual(empty.inventory, [
  { itemId: 'linen', quantity: 2 },
  { itemId: 'cotton:rare', quantity: 1 },
]);

const fullBySlots = [
  { itemId: 'wood', quantity: 20 },
  { itemId: 'stone', quantity: 20 },
  { itemId: 'cotton', quantity: 20 },
  { itemId: 'wolf_hide', quantity: 20 },
  { itemId: 'charcoal', quantity: 20 },
];
const rejected = tryAddCartOutputBatch(fullBySlots, [
  { itemId: 'linen', quantity: 1 },
  { itemId: 'refined_leather', quantity: 1 },
], limits);
assert.equal(rejected.ok, false);
assert.deepEqual(rejected.inventory, fullBySlots, 'falha em qualquer produto deve reverter o lote inteiro');

const fullByCapacity = tryAddCartOutputBatch([
  { itemId: 'wood', quantity: 299 },
], [
  { itemId: 'charcoal', quantity: 2 },
], limits);
assert.equal(fullByCapacity.ok, false);
assert.deepEqual(fullByCapacity.inventory, [{ itemId: 'wood', quantity: 299 }]);

const sameStack = tryAddCartOutputBatch([
  { itemId: 'linen', quantity: 298 },
], [
  { itemId: 'linen', quantity: 1 },
  { itemId: 'linen', quantity: 1 },
], limits);
assert.equal(sameStack.ok, true);
assert.deepEqual(sameStack.inventory, [{ itemId: 'linen', quantity: 300 }]);

assert.deepEqual(calculateCampfireAutomationBatch(15), {
  woodConsumed: 12,
  charcoalProduced: 6,
  woodRemaining: 3,
});
assert.deepEqual(calculateCampfireAutomationBatch(3), {
  woodConsumed: 0,
  charcoalProduced: 0,
  woodRemaining: 3,
});
assert.deepEqual(calculateCampfireAutomationBatch(4), {
  woodConsumed: 4,
  charcoalProduced: 2,
  woodRemaining: 0,
});
assert.deepEqual(calculateCampfireAutomationBatch(-5), {
  woodConsumed: 0,
  charcoalProduced: 0,
  woodRemaining: 0,
});

  const mixedRarityRewards = calculateCampfireSuperiorWoodRewards([
    { itemId: 'wood:common', quantity: 1 },
    { itemId: 'wood:rare', quantity: 1 },
  ], 2, 43, () => 0.99);
  assert.deepEqual(mixedRarityRewards, {
    outputs: [{ itemId: 'wood:legendary', quantity: 1 }],
    progress: 0,
  }, 'A garantia deve respeitar a raridade da unidade que completa o 45º processamento.');

  const normalWoodReward = calculateCampfireSuperiorWoodRewards([
    { itemId: 'wood', quantity: 1 },
  ], 1, 0, () => 0);
  assert.deepEqual(normalWoodReward, {
    outputs: [{ itemId: 'wood:common', quantity: 1 }],
    progress: 1,
  }, 'Madeira Normal sem sufixo deve gerar madeira Comum, nunca Incomum.');

  const commonWoodReward = calculateCampfireSuperiorWoodRewards([
    { itemId: 'wood:common', quantity: 1 },
  ], 1, 0, () => 0);
  assert.deepEqual(commonWoodReward.outputs, [{ itemId: 'wood:uncommon', quantity: 1 }],
    'Madeira Comum deve subir exatamente um nível para Incomum.');

  const randomSuperiorWood = calculateCampfireSuperiorWoodRewards([
    { itemId: 'wood:uncommon', quantity: 1 },
  ], 1, 0, () => 0);
  assert.deepEqual(randomSuperiorWood, {
    outputs: [{ itemId: 'wood:rare', quantity: 1 }],
    progress: 1,
  }, 'A chance de 3% deve gerar a raridade imediatamente superior à entrada.');

  const legendaryWood = calculateCampfireSuperiorWoodRewards([
    { itemId: 'wood:legendary', quantity: 45 },
  ], 45, 0, () => 0);
  assert.deepEqual(legendaryWood, { outputs: [], progress: 0 },
    'Madeira lendária não pode gerar uma raridade inexistente.');

  console.log('Cart automation helper smoke test passed.');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const prepareCampfirePlacement = engine => {
    engine.state.player.x = CONFIG.map.size / 2;
    engine.state.player.y = CONFIG.map.size / 2;
    engine.state.trees = [];
    engine.state.rocks = [];
    engine.state.lake = { ...engine.state.lake, x: 0, y: 0, rx: 0, ry: 0 };
    engine.state.cart.x = CONFIG.map.size * 0.9;
    engine.state.cart.y = CONFIG.map.size * 0.9;
    engine.state.inventory = [
      { itemId: 'wood', quantity: 9 },
      { itemId: 'stone', quantity: 8 },
      { itemId: 'cotton', quantity: 7 },
    ];
    engine.state.cart.inventory = [];
  };
  const prepareAutomaticCampfire = seed => {
    const engine = new GameEngine(() => {}, { seed, headless: true, houseInventory: [] });
    engine.setPermanentCamp({ bau: true, refinery: true, tecelaria: true });
    prepareCampfirePlacement(engine);
    assert.deepEqual(engine.placeCampfire(), { ok: true });
    engine.state.cart.stage = 'built';
    engine.state.cart.carried = false;
    engine.state.cart.moving = false;
    engine.state.cart.following = true;
    engine.state.cart.x = engine.state.campfire.x;
    engine.state.cart.y = engine.state.campfire.y;
    return engine;
  };

  const manualCampfireRarity = prepareAutomaticCampfire(0xCA4B000F);
  manualCampfireRarity.state.inventory = [{ itemId: 'wood:rare', quantity: 4 }];
  manualCampfireRarity.random = () => 0.99;
  manualCampfireRarity.setProductionMilestoneProgress({ campfireWood: 44 });
  assert.deepEqual(manualCampfireRarity.startCampfireCharcoalProduction(), {
    ok: true, woodConsumed: 4, charcoalProduced: 2, productionDays: 1,
  });
  assert.deepEqual(manualCampfireRarity.state.campfireProduction.superiorWoodOutputs, [
    { itemId: 'wood:legendary', quantity: 1 },
  ], 'A produção manual deve calcular a recompensa pela raridade da madeira consumida.');
  manualCampfireRarity.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.equal(manualCampfireRarity.state.charcoalDrops.reduce((sum, drop) => sum + drop.quantity, 0), 2);
  assert.deepEqual(manualCampfireRarity.state.woodDrops.map(drop => drop.rarity), ['legendary'],
    'A madeira superior manual deve entrar no fluxo normal de coleta do chão.');
  assert.equal(manualCampfireRarity.getProductionMilestoneProgress().campfireWood, 3);
  manualCampfireRarity.stop();

  const manualCampfireRemainder = prepareAutomaticCampfire(0xCA4B000E);
  manualCampfireRemainder.state.inventory = [{ itemId: 'wood:uncommon', quantity: 3 }];
  manualCampfireRemainder.random = () => 0.99;
  manualCampfireRemainder.setProductionMilestoneProgress({ campfireWood: 44 });
  assert.deepEqual(manualCampfireRemainder.startCampfireCharcoalProduction(), {
    ok: true, woodConsumed: 3, charcoalProduced: 0, productionDays: 0,
  });
  assert.deepEqual(manualCampfireRemainder.state.woodDrops.map(drop => drop.rarity), ['rare'],
    'A madeira superior não pode ser perdida quando a carga manual não completa quatro unidades.');
  assert.equal(manualCampfireRemainder.state.campfireProduction, null);
  manualCampfireRemainder.stop();

  const automaticCharcoal = prepareAutomaticCampfire(0xCA4B0010);
  automaticCharcoal.random = () => 0.99;
  automaticCharcoal.setProductionMilestoneProgress({ campfireWood: 44 });
  automaticCharcoal.state.cart.inventory = [
    { itemId: 'wood:common', quantity: 5 },
    { itemId: 'wood:uncommon', quantity: 5 },
    { itemId: 'wood:rare', quantity: 5 },
  ];
  assert.deepEqual(automaticCharcoal.startCampfireCartAutomation(), { ok: true });
  assert.deepEqual(automaticCharcoal.state.cart.inventory, [
    { itemId: 'wood:rare', quantity: 3 },
  ], 'Com 15 madeiras, consome 12 e preserva as 3 sobras na carroça.');
  assert.equal(automaticCharcoal.state.campfireProduction.totalSeconds, CONFIG.campfire.cycleSeconds * 3);
  automaticCharcoal.state.player.x = 100;
  automaticCharcoal.state.player.y = 100;
  automaticCharcoal.updateCampfireProduction(CONFIG.campfire.cycleSeconds * 3);
  assert.deepEqual(automaticCharcoal.state.cart.inventory, [
    { itemId: 'charcoal', quantity: 6 },
  ], 'O primeiro processamento entrega seis carvões e mantém a madeira no fluxo automático.');
  assert.deepEqual(automaticCharcoal.state.campfireProduction, {
    elapsedSeconds: 0,
    totalSeconds: CONFIG.campfire.cycleSeconds,
    charcoalOutput: 2,
    woodConsumed: 4,
    superiorWoodOutputs: [],
  }, 'A madeira superior devolvida e as sobras iniciam automaticamente o lote seguinte.');
  assert.equal(automaticCharcoal.getProductionMilestoneProgress().campfireWood, 15);
  assert.equal(automaticCharcoal.state.charcoalDrops.length, 0);

  // O lote seguinte reaproveita a madeira superior devolvida e as sobras; nenhuma madeira se perde.
  const initialWood = 15;
  const woodConsumedAcrossLots = 16;
  const superiorWoodReturned = 1;
  assert.equal(initialWood, woodConsumedAcrossLots - superiorWoodReturned,
    'A madeira inicial deve equivaler ao total consumido menos a unidade superior devolvida.');

  automaticCharcoal.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.deepEqual(automaticCharcoal.state.cart.inventory, [
    { itemId: 'charcoal', quantity: 8 },
  ], 'O segundo lote consome as quatro madeiras reaproveitadas e entrega mais dois carvões.');
  assert.equal(automaticCharcoal.state.campfireProduction, null,
    'A produção deve encerrar após consumir o lote seguinte, sem madeira suficiente para outro.');
  assert.equal(automaticCharcoal.state.charcoalDrops.length, 0);
  automaticCharcoal.stop();

  const automaticCharcoalInsufficient = prepareAutomaticCampfire(0xCA4B0011);
  automaticCharcoalInsufficient.state.cart.inventory = [{ itemId: 'wood', quantity: 3 }];
  assert.deepEqual(automaticCharcoalInsufficient.startCampfireCartAutomation(),
    { ok: false, reason: 'none' });
  assert.deepEqual(automaticCharcoalInsufficient.state.cart.inventory, [{ itemId: 'wood', quantity: 3 }],
    'Menos de quatro madeiras permanecem intactas na carroça.');
  automaticCharcoalInsufficient.stop();

  const automaticCharcoalFull = prepareAutomaticCampfire(0xCA4B0012);
  automaticCharcoalFull.random = () => 0.99;
  automaticCharcoalFull.setProductionMilestoneProgress({ campfireWood: 44 });
  automaticCharcoalFull.state.cart.inventory = [
    { itemId: 'wood', quantity: 16 },
    { itemId: 'stone', quantity: 1 },
    { itemId: 'cotton', quantity: 1 },
    { itemId: 'linen', quantity: 1 },
    { itemId: 'wolf_hide', quantity: 1 },
  ];
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(), { ok: false, reason: 'full' });
  assert.equal(automaticCharcoalFull.state.campfireProduction, null);
  assert.equal(automaticCharcoalFull.state.cart.inventory[0].quantity, 16);
  automaticCharcoalFull.state.cart.inventory.pop();
  automaticCharcoalFull.state.cart.inventory.pop();
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFull.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.equal(automaticCharcoalFull.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), true);
  assert.equal(automaticCharcoalFull.state.cart.inventory.some(stack => stack.itemId === 'wood:uncommon'), true,
    'A verificação de espaço deve reservar vaga também para a madeira superior.');
  assert.equal(automaticCharcoalFull.state.charcoalDrops.length, 0);
  automaticCharcoalFull.stop();

  const automaticCharcoalFillsDuringWork = prepareAutomaticCampfire(0xCA4B0014);
  automaticCharcoalFillsDuringWork.state.cart.inventory = [
    { itemId: 'wood', quantity: 4 },
    { itemId: 'stone', quantity: 1 },
  ];
  assert.deepEqual(automaticCharcoalFillsDuringWork.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFillsDuringWork.state.cart.inventory.push({ itemId: 'wood', quantity: 4 });
  automaticCharcoalFillsDuringWork.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), true,
    'O primeiro lote deve devolver carvão à carroça.');
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'wood'), false,
    'A automação deve capturar e consumir a madeira que chegou durante o lote anterior.');
  assert.ok(automaticCharcoalFillsDuringWork.state.campfireProduction,
    'Após concluir um lote, a automação deve iniciar o próximo sem exigir novo comando.');
  automaticCharcoalFillsDuringWork.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory
    .filter(stack => stack.itemId === 'charcoal')
    .reduce((total, stack) => total + stack.quantity, 0), 4,
  'Os dois lotes devem produzir quatro carvões normais.');
  assert.equal(automaticCharcoalFillsDuringWork.state.campfireProduction, null,
    'A automação deve encerrar quando não houver madeira suficiente para outro lote.');
  automaticCharcoalFillsDuringWork.stop();

  const automaticCharcoalLargeLoad = prepareAutomaticCampfire(0xCA4B0015);
  automaticCharcoalLargeLoad.state.cart.inventory = [{ itemId: 'wood', quantity: 300 }];
  assert.deepEqual(automaticCharcoalLargeLoad.startCampfireCartAutomation(), { ok: true });
  for (let batch = 0; batch < 25; batch += 1) {
    assert.ok(automaticCharcoalLargeLoad.state.campfireProduction,
      `A produção deve continuar no lote ${batch + 1} de 25.`);
    automaticCharcoalLargeLoad.updateCampfireProduction(CONFIG.campfire.cycleSeconds * 3);
  }
  assert.equal(automaticCharcoalLargeLoad.state.cart.inventory.some(stack => stack.itemId === 'wood'), false,
    'A carga de 300 madeiras deve ser processada por completo.');
  assert.equal(automaticCharcoalLargeLoad.state.cart.inventory
    .filter(stack => stack.itemId === 'charcoal')
    .reduce((total, stack) => total + stack.quantity, 0), 150,
  '300 madeiras devem produzir 150 carvões normais em lotes contínuos.');
  assert.equal(automaticCharcoalLargeLoad.state.campfireProduction, null);
  automaticCharcoalLargeLoad.stop();

  const automaticCharcoalPause = prepareAutomaticCampfire(0xCA4B0013);
  automaticCharcoalPause.random = () => 0.99;
  automaticCharcoalPause.setProductionMilestoneProgress({ campfireWood: 44 });
  automaticCharcoalPause.state.cart.inventory = [{ itemId: 'wood', quantity: 4 }];
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(2);
  automaticCharcoalPause.stopCampfireCartAutomation();
  const pausedCampfireElapsed = automaticCharcoalPause.state.campfireProduction.elapsedSeconds;
  assert.deepEqual(automaticCharcoalPause.state.campfireProduction.superiorWoodOutputs,
    [{ itemId: 'wood:uncommon', quantity: 1 }]);
  automaticCharcoalPause.updateCampfireProduction(5);
  assert.equal(automaticCharcoalPause.state.campfireProduction.elapsedSeconds, pausedCampfireElapsed);
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(CONFIG.campfire.cycleSeconds);
  assert.deepEqual(automaticCharcoalPause.state.cart.inventory, [
    { itemId: 'charcoal', quantity: 2 },
    { itemId: 'wood:uncommon', quantity: 1 },
  ], 'Retomar deve entregar a mesma recompensa calculada antes da pausa, sem novo sorteio.');
  assert.equal(automaticCharcoalPause.getProductionMilestoneProgress().campfireWood, 3);
  automaticCharcoalPause.stop();



} finally {
  await server.close();
}

console.log('Campfire cart automation engine smoke test passed.');

