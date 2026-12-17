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
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const createRefinery = seed => {
    const engine = new GameEngine(() => {}, { seed, headless: true, houseInventory: [] });
    engine.state.refinery.built = true;
    engine.state.refinery.x = 1800;
    engine.state.refinery.y = 1800;
    engine.state.player.x = 1800;
    engine.state.player.y = 1800 - CONFIG.player.footOffset;
    engine.state.cart.x = 2600;
    engine.state.cart.y = 2600;
    engine.state.cart.carried = false;
    engine.state.inventory = [];
    engine.state.cart.inventory = [];
    return engine;
  };

  // Slot vazio aceita madeira e bloqueia carvão sem alterar a mochila.
  const woodFirst = createRefinery(0x5f100001);
  assert.equal(woodFirst.getRefineryFuelKind(), null);
  woodFirst.state.inventory = [
    { itemId: 'wood', quantity: 2 },
    { itemId: 'charcoal', quantity: 1 },
  ];
  assert.deepEqual(woodFirst.loadRefineryWoodFromBag(0), { ok: true, moved: 2 });
  assert.equal(woodFirst.getRefineryFuelKind(), 'wood');
  const charcoalBagBefore = [{ itemId: 'charcoal', quantity: 1 }];
  woodFirst.state.inventory = charcoalBagBefore;
  assert.deepEqual(woodFirst.loadRefineryCharcoalFromBag(0), { ok: false, moved: 0, reason: 'mixed' });
  assert.deepEqual(woodFirst.state.inventory, charcoalBagBefore,
    'Recusar carvão em um slot com madeira não pode mover nem consumir itens da mochila.');
  assert.equal(woodFirst.state.refinery.woodStock, 2);
  assert.equal(woodFirst.state.refinery.charcoalStock, 0);

  // Slot vazio aceita carvão e bloqueia madeira sem alterar a mochila.
  const charcoalFirst = createRefinery(0x5f100002);
  assert.equal(charcoalFirst.getRefineryFuelKind(), null);
  charcoalFirst.state.inventory = [{ itemId: 'charcoal', quantity: 1 }];
  assert.deepEqual(charcoalFirst.loadRefineryCharcoalFromBag(0), { ok: true, moved: 1 });
  assert.equal(charcoalFirst.getRefineryFuelKind(), 'charcoal');
  const woodBagBefore = [{ itemId: 'wood', quantity: 2 }];
  charcoalFirst.state.inventory = woodBagBefore;
  assert.deepEqual(charcoalFirst.loadRefineryWoodFromBag(0), { ok: false, moved: 0, reason: 'mixed' });
  assert.deepEqual(charcoalFirst.state.inventory, woodBagBefore,
    'Recusar madeira em um slot com carvão não pode mover nem consumir itens da mochila.');
  assert.equal(charcoalFirst.state.refinery.charcoalStock, 1);
  assert.equal(charcoalFirst.state.refinery.woodStock, 0);

  // Quando o carvão e as cargas abertas acabam, o slot volta a ficar vazio.
  charcoalFirst.state.refinery.charcoalStock = 0;
  charcoalFirst.state.refinery.charcoalCharges = 0;
  assert.equal(charcoalFirst.getRefineryFuelKind(), null);
  charcoalFirst.state.inventory = [{ itemId: 'wood', quantity: 2 }];
  assert.deepEqual(charcoalFirst.loadRefineryWoodFromBag(0), { ok: true, moved: 2 });
  assert.equal(charcoalFirst.getRefineryFuelKind(), 'wood');

  // O getter prioriza carvão em estado legado com os dois estoques preenchidos.
  const legacyBoth = createRefinery(0x5f100003);
  legacyBoth.state.refinery.woodStock = 2;
  legacyBoth.state.refinery.charcoalStock = 1;
  assert.equal(legacyBoth.getRefineryFuelKind(), 'charcoal');
  legacyBoth.state.refinery.charcoalStock = 0;
  legacyBoth.state.refinery.charcoalCharges = 2;
  assert.equal(legacyBoth.getRefineryFuelKind(), 'charcoal');
  legacyBoth.state.refinery.charcoalCharges = 0;
  assert.equal(legacyBoth.getRefineryFuelKind(), 'wood');
  legacyBoth.state.refinery.woodStock = 0;
  assert.equal(legacyBoth.getRefineryFuelKind(), null);

  // A carroça não pode completar um slot de carvão com madeira.
  const charcoalCart = createRefinery(0x5f100004);
  charcoalCart.state.refinery.charcoalStock = 1;
  charcoalCart.state.cart.stage = 'built';
  charcoalCart.state.cart.x = 1800;
  charcoalCart.state.cart.y = 1800;
  charcoalCart.state.cart.inventory = [
    { itemId: 'stone', quantity: CONFIG.refinery.stonesPerBatch },
    { itemId: 'wood', quantity: CONFIG.refinery.woodPerBatch },
  ];
  assert.deepEqual(charcoalCart.startRefineryCartAutomation(), { ok: true });
  charcoalCart.refineryProcessTimer = CONFIG.refinery.batchInterval - 0.04;
  charcoalCart.step(0.04);
  assert.equal(charcoalCart.state.cart.inventory.find(stack => stack.itemId === 'wood')?.quantity,
    CONFIG.refinery.woodPerBatch,
    'A automação deve deixar a madeira na carroça enquanto o slot selecionado for carvão.');
  assert.equal(charcoalCart.state.refinery.woodStock, 0);
  assert.equal(charcoalCart.state.refinery.charcoalStock, 0);
  charcoalCart.stop();


  // (f) Uma madeira solta não ocupa o slot e permite carregar carvão.
  const looseWoodForCharcoal = createRefinery(0x5f100005);
  looseWoodForCharcoal.state.refinery.woodStock = 1;
  looseWoodForCharcoal.state.inventory = [{ itemId: 'charcoal', quantity: 1 }];
  assert.equal(looseWoodForCharcoal.getRefineryFuelKind(), null);
  assert.deepEqual(looseWoodForCharcoal.loadRefineryCharcoalFromBag(0), { ok: true, moved: 1 });
  assert.equal(looseWoodForCharcoal.getRefineryFuelKind(), 'charcoal');
  assert.equal(looseWoodForCharcoal.state.refinery.woodStock, 1);

  // (g) Uma madeira solta pode ser completada pela mochila.
  const looseWoodForWood = createRefinery(0x5f100006);
  looseWoodForWood.state.refinery.woodStock = 1;
  looseWoodForWood.state.inventory = [{ itemId: 'wood', quantity: 1 }];
  assert.equal(looseWoodForWood.getRefineryFuelKind(), null);
  assert.deepEqual(looseWoodForWood.loadRefineryWoodFromBag(0), { ok: true, moved: 1 });
  assert.equal(looseWoodForWood.state.refinery.woodStock, 2);
  assert.equal(looseWoodForWood.getRefineryFuelKind(), 'wood');

  // (m) Slot vazio prioriza carvão e preserva madeira enquanto houver carvão.
  const emptySlotCart = createRefinery(0x5f100007);
  emptySlotCart.state.cart.stage = 'built';
  emptySlotCart.state.cart.x = 1800;
  emptySlotCart.state.cart.y = 1800;
  emptySlotCart.state.cart.inventory = [
    { itemId: 'stone', quantity: CONFIG.refinery.stonesPerBatch },
    { itemId: 'charcoal', quantity: 1 },
    { itemId: 'wood', quantity: CONFIG.refinery.woodPerBatch },
  ];
  assert.deepEqual(emptySlotCart.startRefineryCartAutomation(), { ok: true });
  emptySlotCart.step(0.04);
  assert.equal(emptySlotCart.getRefineryFuelKind(), 'charcoal');
  assert.equal(emptySlotCart.state.refinery.charcoalStock, 1);
  assert.equal(emptySlotCart.state.cart.inventory.find(stack => stack.itemId === 'wood')?.quantity,
    CONFIG.refinery.woodPerBatch);
  emptySlotCart.stop();

  // (l) Slot com madeira não recebe carvão; ao esvaziar, a automação pode abastecer com carvão
  const woodSlotCart = createRefinery(0x5f100008);
  woodSlotCart.state.refinery.woodStock = CONFIG.refinery.woodPerBatch;
  woodSlotCart.state.cart.stage = 'built';
  woodSlotCart.state.cart.x = 1800;
  woodSlotCart.state.cart.y = 1800;
  woodSlotCart.state.cart.inventory = [
    { itemId: 'stone', quantity: CONFIG.refinery.stonesPerBatch * 2 },
    { itemId: 'charcoal', quantity: 1 },
  ];
  assert.deepEqual(woodSlotCart.startRefineryCartAutomation(), { ok: true });
  woodSlotCart.refineryProcessTimer = CONFIG.refinery.batchInterval - 0.04;
  woodSlotCart.step(0.04);
  assert.equal(woodSlotCart.state.refinery.woodStock, 0);
  assert.equal(woodSlotCart.state.refinery.charcoalStock, 0);
  assert.equal(woodSlotCart.state.refinery.charcoalCharges, 0);
  assert.equal(woodSlotCart.state.cart.inventory.find(stack => stack.itemId === 'charcoal')?.quantity, 1);
  assert.equal(
    woodSlotCart.state.refinery.woodStock > 0
      && (woodSlotCart.state.refinery.charcoalStock > 0 || woodSlotCart.state.refinery.charcoalCharges > 0),
    false,
    'Madeira e carvão nunca podem ocupar o slot simultaneamente.',
  );

  woodSlotCart.refineryProcessTimer = CONFIG.refinery.batchInterval - 0.04;
  woodSlotCart.step(0.04);
  assert(
    woodSlotCart.state.refinery.charcoalStock === 1 || woodSlotCart.state.refinery.charcoalCharges > 0,
    'Depois que a madeira sai do slot, a automação pode abastecer com carvão.',
  );
  assert.equal(woodSlotCart.state.refinery.woodStock, 0);
  assert.equal(woodSlotCart.isCartAutomationRunning(), true);
  assert.equal(
    woodSlotCart.state.refinery.woodStock > 0
      && (woodSlotCart.state.refinery.charcoalStock > 0 || woodSlotCart.state.refinery.charcoalCharges > 0),
    false,
    'Madeira e carvão nunca podem ocupar o slot simultaneamente.',
  );
  woodSlotCart.stop();

  // (k) Ao esgotar as cargas do carvão, a automação continua com madeira.
  const charcoalThenWoodCart = createRefinery(0x5f100010);
  charcoalThenWoodCart.state.cart.stage = 'built';
  charcoalThenWoodCart.state.cart.x = 1800;
  charcoalThenWoodCart.state.cart.y = 1800;
  charcoalThenWoodCart.state.cart.inventory = [
    { itemId: 'stone', quantity: 30 },
    { itemId: 'charcoal', quantity: 1 },
    { itemId: 'wood', quantity: 6 },
  ];
  assert.deepEqual(charcoalThenWoodCart.startRefineryCartAutomation(), { ok: true });
  const charcoalBatchCount = CONFIG.refinery.charcoalCyclesPerUnit;
  const stonesBeforeWood = charcoalBatchCount * CONFIG.refinery.stonesPerBatch;
  for (let tick = 0; tick < 3000
    && charcoalThenWoodCart.state.refinery.stonesProcessed < stonesBeforeWood; tick += 1) {
    charcoalThenWoodCart.step(0.04);
    const refinery = charcoalThenWoodCart.state.refinery;
    assert(!(refinery.charcoalStock > 0 || refinery.charcoalCharges > 0)
      || refinery.woodStock === 0,
    'Carvão e madeira não podem ficar preenchidos simultaneamente no slot.');
  }
  assert.equal(charcoalThenWoodCart.state.refinery.stonesProcessed, stonesBeforeWood,
    'A automação deve consumir todas as cargas de carvão.');
  assert.equal(charcoalThenWoodCart.state.refinery.charcoalStock, 0);
  assert.equal(charcoalThenWoodCart.state.refinery.charcoalCharges, 0);
  // O próximo lote deve voltar a considerar o slot vazio e escolher madeira.
  charcoalThenWoodCart.step(0.04);
  assert.equal(charcoalThenWoodCart.state.refinery.woodStock, CONFIG.refinery.woodPerBatch);
  assert.equal(charcoalThenWoodCart.state.cart.inventory.find(stack => stack.itemId === 'wood')?.quantity, 4);
  assert.equal(charcoalThenWoodCart.isCartAutomationRunning(), true);
  assert.equal(charcoalThenWoodCart.getRefineryFuelKind(), 'wood');
  charcoalThenWoodCart.stop();

  // (j) O estado legado com os dois combustíveis continua priorizando carvão.
  const legacyMixed = createRefinery(0x5f100009);
  legacyMixed.state.refinery.woodStock = CONFIG.refinery.woodPerBatch;
  legacyMixed.state.refinery.charcoalStock = 1;
  assert.equal(legacyMixed.getRefineryFuelKind(), 'charcoal');

  console.log('Refinery single fuel slot smoke test passed.');
} finally {
  await server.close();
}
