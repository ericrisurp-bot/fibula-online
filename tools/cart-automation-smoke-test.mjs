import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { tryAddCartOutputBatch, calculateCampfireAutomationBatch } from '../src/game/cartAutomation.ts';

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

console.log('Cart automation helper smoke test passed.');

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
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

  const automaticCharcoal = prepareAutomaticCampfire(0xCA4B0010);
  automaticCharcoal.state.cart.inventory = [
    { itemId: 'wood:common', quantity: 5 },
    { itemId: 'wood:uncommon', quantity: 5 },
    { itemId: 'wood:rare', quantity: 5 },
  ];
  assert.deepEqual(automaticCharcoal.startCampfireCartAutomation(), { ok: true });
  assert.deepEqual(automaticCharcoal.state.cart.inventory, [
    { itemId: 'wood:rare', quantity: 3 },
  ], 'Com 15 madeiras, consome 12 e preserva as 3 sobras na carroça.');
  assert.equal(automaticCharcoal.state.campfireProduction.totalSeconds, CONFIG.dayNight.cycle * 3);
  automaticCharcoal.state.player.x = 100;
  automaticCharcoal.state.player.y = 100;
  automaticCharcoal.updateCampfireProduction(CONFIG.dayNight.cycle * 3);
  assert.deepEqual(automaticCharcoal.state.cart.inventory, [
    { itemId: 'wood:rare', quantity: 3 },
    { itemId: 'charcoal', quantity: 6 },
  ], 'Os carvões retornam diretamente à carroça e as sobras continuam lá.');
  assert.equal(automaticCharcoal.state.charcoalDrops.length, 0);
  assert.equal(automaticCharcoal.state.campfireProduction, null);
  automaticCharcoal.stop();

  const automaticCharcoalInsufficient = prepareAutomaticCampfire(0xCA4B0011);
  automaticCharcoalInsufficient.state.cart.inventory = [{ itemId: 'wood', quantity: 3 }];
  assert.deepEqual(automaticCharcoalInsufficient.startCampfireCartAutomation(),
    { ok: false, reason: 'none' });
  assert.deepEqual(automaticCharcoalInsufficient.state.cart.inventory, [{ itemId: 'wood', quantity: 3 }],
    'Menos de quatro madeiras permanecem intactas na carroça.');
  automaticCharcoalInsufficient.stop();

  const automaticCharcoalFull = prepareAutomaticCampfire(0xCA4B0012);
  automaticCharcoalFull.state.cart.inventory = [
    { itemId: 'wood', quantity: 4 },
    { itemId: 'stone', quantity: 1 },
    { itemId: 'cotton', quantity: 1 },
    { itemId: 'linen', quantity: 1 },
    { itemId: 'wolf_hide', quantity: 1 },
  ];
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(), { ok: false, reason: 'full' });
  assert.equal(automaticCharcoalFull.state.campfireProduction, null);
  assert.equal(automaticCharcoalFull.state.cart.inventory[0].quantity, 4);
  automaticCharcoalFull.state.cart.inventory.pop();
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFull.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.equal(automaticCharcoalFull.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), true);
  assert.equal(automaticCharcoalFull.state.charcoalDrops.length, 0);
  automaticCharcoalFull.stop();

  const automaticCharcoalFillsDuringWork = prepareAutomaticCampfire(0xCA4B0014);
  automaticCharcoalFillsDuringWork.state.cart.inventory = [
    { itemId: 'wood', quantity: 4 },
    { itemId: 'stone', quantity: 1 },
  ];
  assert.deepEqual(automaticCharcoalFillsDuringWork.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFillsDuringWork.state.cart.inventory.push(
    { itemId: 'wood', quantity: 4 },
    { itemId: 'cotton', quantity: 1 },
    { itemId: 'linen', quantity: 1 },
    { itemId: 'wolf_hide', quantity: 1 },
    { itemId: 'feather', quantity: 1 },
  );
  automaticCharcoalFillsDuringWork.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.equal(automaticCharcoalFillsDuringWork.state.campfireProduction.elapsedSeconds,
    automaticCharcoalFillsDuringWork.state.campfireProduction.totalSeconds);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), false);
  automaticCharcoalFillsDuringWork.state.cart.inventory.pop();
  assert.deepEqual(automaticCharcoalFillsDuringWork.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFillsDuringWork.updateCampfireProduction(0.01);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), true);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.find(stack => stack.itemId === 'wood')?.quantity, 4,
    'Madeira adicionada depois do início não pode entrar na operação em andamento.');
  assert.equal(automaticCharcoalFillsDuringWork.state.campfireProduction, null,
    'A operação termina após consumir somente a madeira capturada no início.');
  automaticCharcoalFillsDuringWork.stop();

  const automaticCharcoalPause = prepareAutomaticCampfire(0xCA4B0013);
  automaticCharcoalPause.state.cart.inventory = [{ itemId: 'wood', quantity: 4 }];
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(2);
  automaticCharcoalPause.stopCampfireCartAutomation();
  const pausedCampfireElapsed = automaticCharcoalPause.state.campfireProduction.elapsedSeconds;
  automaticCharcoalPause.updateCampfireProduction(5);
  assert.equal(automaticCharcoalPause.state.campfireProduction.elapsedSeconds, pausedCampfireElapsed);
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.deepEqual(automaticCharcoalPause.state.cart.inventory, [{ itemId: 'charcoal', quantity: 2 }]);
  automaticCharcoalPause.stop();

  const controlledAutomation = new GameEngine(() => {}, {
    seed: 0xCA4B0020,
    headless: true,
    houseInventory: [],
  });
  controlledAutomation.setPermanentCamp({ bau: true, refinery: true, tecelaria: true });
  const center = CONFIG.map.size / 2;
  controlledAutomation.state.refinery.built = true;
  controlledAutomation.state.refinery.x = center + 20;
  controlledAutomation.state.refinery.y = center;
  controlledAutomation.state.tecelaria.built = true;
  controlledAutomation.state.tecelaria.x = center + 70;
  controlledAutomation.state.tecelaria.y = center;
  controlledAutomation.state.player.x = center + 20;
  controlledAutomation.state.player.y = center;
  controlledAutomation.state.cart.stage = 'built';
  controlledAutomation.state.cart.carried = false;
  controlledAutomation.state.cart.moving = false;
  controlledAutomation.state.cart.following = true;
  controlledAutomation.state.cart.x = center + 20;
  controlledAutomation.state.cart.y = center;
  controlledAutomation.state.cart.inventory = [
    { itemId: 'stone', quantity: 5 },
    { itemId: 'wood', quantity: 2 },
  ];
  const automationSounds = [];
  controlledAutomation.onSound = event => automationSounds.push(event);

  assert.equal(controlledAutomation.toggleCartConstructionAutomation(), true,
    'Y deve assumir a construção compatível ao alcance.');
  assert.equal(controlledAutomation.getCartAutomationBuilding(), 'refinery',
    'A construção mais próxima deve receber a ordem.');
  assert.equal(controlledAutomation.state.cart.following, false,
    'A carroça deve estacionar ao iniciar o fornecimento.');
  assert.equal(automationSounds.filter(event => event.type === 'cartCall').length, 1,
    'O burrinho deve relinchar ao aceitar a ordem.');

  controlledAutomation.refineryProcessTimer = 1.25;
  controlledAutomation.pendingRefineryAutomationOutputs = [{ itemId: 'tin', quantity: 1 }];
  assert.equal(controlledAutomation.isCartAutomationWorking(), true,
    'O marcador roxo deve representar um ciclo que está avançando.');
  assert.equal(controlledAutomation.toggleCartConstructionAutomation(), true,
    'Y deve pausar a automação ativa.');
  assert.equal(controlledAutomation.getCartAutomationBuilding(), 'refinery',
    'A pausa deve manter a construção selecionada para retomada.');
  assert.equal(controlledAutomation.isCartAutomationWorking(), false,
    'A pausa não deve continuar exibindo o estado de produção.');
  assert.equal(controlledAutomation.refineryProcessTimer, 1.25,
    'A pausa deve preservar o tempo já acumulado.');
  assert.deepEqual(controlledAutomation.pendingRefineryAutomationOutputs, [{ itemId: 'tin', quantity: 1 }],
    'A pausa deve preservar o resultado aleatório já calculado.');
  assert.equal(controlledAutomation.toggleCartConstructionAutomation(), true,
    'Y deve retomar a mesma automação pausada.');
  assert.equal(controlledAutomation.getCartAutomationBuilding(), 'refinery',
    'A retomada não pode trocar para outra construção próxima.');
  assert.equal(controlledAutomation.refineryProcessTimer, 1.25,
    'A retomada deve continuar do mesmo ponto do lote.');
  assert.deepEqual(controlledAutomation.pendingRefineryAutomationOutputs, [{ itemId: 'tin', quantity: 1 }],
    'A retomada não pode sortear novamente o lote pendente.');
  controlledAutomation.stop();

} finally {
  await server.close();
}

console.log('Campfire cart automation engine smoke test passed.');

