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
  const createEngine = seed => new GameEngine(() => {}, { seed, headless: true, houseInventory: [] });
  const makeRefineryEngine = seed => {
    const engine = createEngine(seed);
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
  const advanceRefinery = (engine, seconds) => {
    const steps = Math.ceil(seconds / 0.04);
    for (let index = 0; index < steps; index += 1) engine.step(0.04);
  };
  const makeTecelariaEngine = seed => {
    const engine = createEngine(seed);
    engine.state.tecelaria.built = true;
    engine.state.tecelaria.x = 1800;
    engine.state.tecelaria.y = 1800;
    engine.state.player.x = 1800;
    engine.state.player.y = 1800 - CONFIG.player.footOffset;
    engine.state.cart.x = 2600;
    engine.state.cart.y = 2600;
    engine.state.cart.carried = false;
    engine.state.inventory = [];
    engine.state.cart.inventory = [];
    return engine;
  };
  const advanceTecelaria = (engine, seconds) => {
    const steps = Math.ceil(seconds / 0.04);
    for (let index = 0; index < steps; index += 1) engine.step(0.04);
  };

  // Refinaria automática: retira insumos da carroça e devolve o lote diretamente nela.
  const refineryCartAutomation = makeRefineryEngine(0x3c000010);
  try {
    refineryCartAutomation.state.cart.stage = 'built';
    refineryCartAutomation.state.cart.x = 1800;
    refineryCartAutomation.state.cart.y = 1800;
    refineryCartAutomation.state.cart.inventory = [
      { itemId: 'stone', quantity: 5 },
      { itemId: 'wood', quantity: 2 },
    ];
    refineryCartAutomation.random = () => 0.99;
    assert.deepEqual(refineryCartAutomation.startRefineryCartAutomation(), { ok: true });
    advanceRefinery(refineryCartAutomation, CONFIG.refinery.batchInterval + 0.1);
    assert.deepEqual(refineryCartAutomation.state.cart.inventory, [
      { itemId: 'tin', quantity: 1 },
    ]);
    assert.equal(refineryCartAutomation.state.refinery.stonesProcessed, 5);
    assert.equal(refineryCartAutomation.state.refinery.woodStock, 0);
    assert.equal(refineryCartAutomation.state.refinery.stoneStock, 0);
    assert.equal(refineryCartAutomation.state.refinery.outputInventory.length, 0);
  } finally {
    refineryCartAutomation.stop();
  }
  console.log('PASS: refineryCartAutomation');

  // A saída superior da refinaria não pode virar insumo da mesma operação.
  const refineryNoChain = makeRefineryEngine(0x3c000030);
  try {
    refineryNoChain.state.cart.stage = 'built';
    refineryNoChain.state.cart.x = 1800;
    refineryNoChain.state.cart.y = 1800;
    refineryNoChain.state.cart.inventory = [
      { itemId: 'stone', quantity: 5 },
      { itemId: 'wood', quantity: 2 },
    ];
    refineryNoChain.productionMilestoneProgress.refineryStones = 40;
    refineryNoChain.random = () => 0.99;
    assert.deepEqual(refineryNoChain.startRefineryCartAutomation(), { ok: true });
    advanceRefinery(refineryNoChain, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryNoChain.state.refinery.stonesProcessed, 5);
    assert.equal(refineryNoChain.state.cart.inventory.some(stack => stack.itemId === 'stone:common'), true,
      'A pedra superior deve voltar à carroça como resultado, não como novo insumo.');
    advanceRefinery(refineryNoChain, CONFIG.refinery.batchInterval * 2);
    assert.equal(refineryNoChain.state.refinery.stonesProcessed, 5,
      'A pedra produzida não pode iniciar outro lote na mesma operação.');
  } finally {
    refineryNoChain.stop();
  }
  console.log('PASS: refineryNoChain');

  // O algodão superior da tecelaria também fica fora do orçamento da operação atual.
  const tecelariaNoChain = makeTecelariaEngine(0x3c000031);
  try {
    tecelariaNoChain.state.cart.stage = 'built';
    tecelariaNoChain.state.cart.x = 1800;
    tecelariaNoChain.state.cart.y = 1800;
    tecelariaNoChain.state.cart.inventory = [{ itemId: 'cotton', quantity: 3 }];
    tecelariaNoChain.productionMilestoneProgress.tecelariaCotton = 42;
    tecelariaNoChain.random = () => 0.99;
    assert.deepEqual(tecelariaNoChain.startTecelariaCartAutomation(), { ok: true });
    advanceTecelaria(tecelariaNoChain, CONFIG.tecelaria.cottonProcessInterval + 0.1);
    assert.equal(tecelariaNoChain.state.tecelaria.linenProduced, 1);
    assert.equal(tecelariaNoChain.state.cart.inventory.some(stack => stack.itemId === 'cotton:common'), true,
      'O algodão superior deve voltar à carroça como resultado.');
    advanceTecelaria(tecelariaNoChain, CONFIG.tecelaria.cottonProcessInterval * 2);
    assert.equal(tecelariaNoChain.state.tecelaria.linenProduced, 1,
      'O algodão produzido não pode ser refinado na mesma operação.');
  } finally {
    tecelariaNoChain.stop();
  }
  console.log('PASS: tecelariaNoChain');

  // Com cinco slots ocupados, a automação usa somente o orçamento capturado da carroça.
  // O reservatório já contém 5 pedras raras; a carroça fornece 10 pedras comuns e 4 madeiras.
  // Após um lote, as 5 pedras raras pré-existentes precisam continuar intactas.
  const refineryCartBudget = makeRefineryEngine(0x3c000011);
  try {
    refineryCartBudget.state.cart.stage = 'built';
    refineryCartBudget.state.cart.x = 1800;
    refineryCartBudget.state.cart.y = 1800;
    refineryCartBudget.state.cart.inventory = [
      { itemId: 'stone', quantity: 10 },
      { itemId: 'wood', quantity: 4 },
      { itemId: 'tin', quantity: 1 },
      { itemId: 'cotton', quantity: 1 },
      { itemId: 'wolf_hide', quantity: 1 },
    ];
    refineryCartBudget.state.refinery.stoneBuffer = [{ itemId: 'stone:rare', quantity: 5 }];
    refineryCartBudget.state.refinery.stoneStock = 5;
    refineryCartBudget.state.refinery.woodStock = 0;
    refineryCartBudget.random = () => 0.99;

    const cartStoneBefore = refineryCartBudget.state.cart.inventory.find(stack => stack.itemId === 'stone').quantity;
    const reservoirStoneBefore = refineryCartBudget.state.refinery.stoneBuffer
      .reduce((total, stack) => total + stack.quantity, 0);
    const cartWoodBefore = refineryCartBudget.state.cart.inventory.find(stack => stack.itemId === 'wood').quantity;
    const totalInputBefore = cartStoneBefore + reservoirStoneBefore + cartWoodBefore
      + refineryCartBudget.state.refinery.woodStock;

    assert.deepEqual(refineryCartBudget.startRefineryCartAutomation(), { ok: true });
    assert.equal(refineryCartBudget.isCartAutomationRunning(), true,
      'A automação deve permanecer ligada após ser iniciada.');
    advanceRefinery(refineryCartBudget, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryCartBudget.isCartAutomationRunning(), true,
      'Com orçamento restante de pedra e combustível, a automação deve continuar ligada.');
    assert.equal(refineryCartBudget.state.refinery.stonesProcessed, 5,
      'Um lote deve consumir somente as 5 pedras comuns autorizadas da carroça.');
    assert.deepEqual(refineryCartBudget.state.refinery.stoneBuffer, [
      { itemId: 'stone:rare', quantity: 5 },
      { itemId: 'stone', quantity: 5 },
    ], 'As 5 pedras raras pré-existentes devem permanecer intactas, separadas da carga da carroça.');
    assert.equal(refineryCartBudget.state.refinery.stoneStock, 10);
    assert.equal(refineryCartBudget.state.refinery.woodStock, 2);
    assert.equal(refineryCartBudget.state.cart.inventory.length, 3,
      'A saída de estanho deve agrupar no slot que já existia na carroça.');
    assert.deepEqual(refineryCartBudget.state.cart.inventory, [
      { itemId: 'tin', quantity: 2 },
      { itemId: 'cotton', quantity: 1 },
      { itemId: 'wolf_hide', quantity: 1 },
    ], 'A segunda leva de insumos também deve sair da carroça sem consumir a pedra rara do reservatório.');
    const stoneAfter = refineryCartBudget.state.refinery.stoneBuffer
      .reduce((total, stack) => total + stack.quantity, 0);
    const woodAfter = refineryCartBudget.state.cart.inventory
      .filter(stack => stack.itemId === 'wood').reduce((total, stack) => total + stack.quantity, 0)
      + refineryCartBudget.state.refinery.woodStock;
    const processedStone = refineryCartBudget.state.refinery.stonesProcessed;
    const consumedWood = totalInputBefore - (cartStoneBefore + reservoirStoneBefore + cartWoodBefore)
      + (cartWoodBefore - refineryCartBudget.state.cart.inventory
        .filter(stack => stack.itemId === 'wood').reduce((total, stack) => total + stack.quantity, 0)
        - refineryCartBudget.state.refinery.woodStock);
    assert.equal(cartStoneBefore + reservoirStoneBefore,
      stoneAfter + processedStone,
      'Pedras antes = pedras ainda no reservatório + pedras efetivamente processadas.');
    assert.equal(cartWoodBefore, woodAfter + CONFIG.refinery.woodPerBatch,
      'Madeira da carroça = madeira ainda disponível + combustível consumido no lote.');
    assert.equal(refineryCartBudget.state.refinery.tinProduced, 1,
      'O lote deve produzir exatamente um estanho.');
    assert.equal(refineryCartBudget.state.cart.inventory.find(stack => stack.itemId === 'tin')?.quantity, 2,
      'O estanho produzido deve ser acrescentado à pilha que já existia.');
    assert.equal(consumedWood, CONFIG.refinery.woodPerBatch,
      'A conservação da madeira deve contabilizar exatamente o combustível consumido.');
  } finally {
    refineryCartBudget.stop();
  }
  console.log('PASS: refineryCartBudget — reserva pré-existente preservada durante automação ativa');

  // Quando falta pedra na carroça, a automação encerra; no passo seguinte o modo manual
  // pode consumir o reservatório já existente. Esse comportamento não perde nem duplica itens.
  const refineryManualFallback = makeRefineryEngine(0x3c000012);
  try {
    refineryManualFallback.state.cart.stage = 'built';
    refineryManualFallback.state.cart.x = 1800;
    refineryManualFallback.state.cart.y = 1800;
    refineryManualFallback.state.cart.inventory = [
      { itemId: 'wood', quantity: 1 },
      { itemId: 'cotton', quantity: 1 },
      { itemId: 'wolf_hide', quantity: 1 },
      { itemId: 'linen', quantity: 1 },
      { itemId: 'charcoal', quantity: 1 },
    ];
    refineryManualFallback.state.refinery.stoneBuffer = [{ itemId: 'stone:rare', quantity: 5 }];
    refineryManualFallback.state.refinery.stoneStock = 5;
    refineryManualFallback.state.refinery.woodStock = 2;
    refineryManualFallback.random = () => 0.99;
    const cartBefore = structuredClone(refineryManualFallback.state.cart.inventory);
    const reservoirUnitsBefore = refineryManualFallback.state.refinery.stoneStock
      + refineryManualFallback.state.refinery.woodStock;

    assert.deepEqual(refineryManualFallback.startRefineryCartAutomation(), { ok: true });
    assert.equal(refineryManualFallback.isCartAutomationRunning(), true);
    advanceRefinery(refineryManualFallback, CONFIG.refinery.batchInterval + 0.2);
    assert.equal(refineryManualFallback.isCartAutomationRunning(), false,
      'Sem pedra na carroça, a automação deve desligar antes do processamento manual.');
    assert.equal(refineryManualFallback.state.refinery.stonesProcessed, 5,
      'O processamento manual deve refinar as pedras que já estavam no reservatório.');
    assert.equal(refineryManualFallback.state.refinery.stoneStock, 0);
    assert.equal(refineryManualFallback.state.refinery.woodStock, 0);
    assert.deepEqual(refineryManualFallback.state.cart.inventory, cartBefore,
      'A carga da carroça não deve ser consumida pelo processamento manual.');
    assert.equal(reservoirUnitsBefore,
      refineryManualFallback.state.refinery.stoneStock
        + refineryManualFallback.state.refinery.woodStock
        + refineryManualFallback.state.refinery.stonesProcessed
        + CONFIG.refinery.woodPerBatch,
      'Unidades do reservatório antes = unidades restantes + pedras processadas + combustível consumido.');
    assert.deepEqual(refineryManualFallback.state.refinery.outputInventory, [
      { itemId: 'tin:rare', quantity: 1 },
    ], 'O processamento manual deve gerar somente o estanho da raridade da pedra, sem duplicação.');
  } finally {
    refineryManualFallback.stop();
  }
  console.log('PASS: refineryManualFallback — após desligar, processamento manual consome o reservatório sem perda/duplicação');

  // Carroça cheia: a refinaria retém o lote completo sem duplicar saída no armazenamento manual.
  const refineryCartFull = makeRefineryEngine(0x3c000034);
  try {
    refineryCartFull.state.cart.stage = 'built';
    refineryCartFull.state.cart.x = 1800;
    refineryCartFull.state.cart.y = 1800;
    refineryCartFull.state.cart.inventory = [
      { itemId: 'stone:rare', quantity: 10 },
      { itemId: 'tin:rare', quantity: 1 },
      { itemId: 'wood', quantity: 1 },
      { itemId: 'cotton', quantity: 1 },
      { itemId: 'wolf_hide', quantity: 1 },
    ];
    refineryCartFull.state.refinery.charcoalStock = 1;
    refineryCartFull.setProductionMilestoneProgress({ refineryStones: 40 });
    refineryCartFull.random = () => 0.99;
    assert.deepEqual(refineryCartFull.startRefineryCartAutomation(), { ok: true });
    advanceRefinery(refineryCartFull, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryCartFull.state.cart.inventory.length, 5,
      'A carroça deve continuar com os mesmos cinco slots ocupados enquanto o lote aguarda espaço.');
    assert.equal(refineryCartFull.state.refinery.stoneBuffer.reduce((sum, stack) => sum + stack.quantity, 0), 5,
      'As cinco pedras do lote devem permanecer retidas no reservatório.');
    assert.equal(refineryCartFull.state.refinery.stonesProcessed, 0);
    assert.equal(refineryCartFull.state.refinery.tinProduced, 0);
    assert.equal(refineryCartFull.state.refinery.outputInventory.length, 0,
      'O caminho manual não pode receber uma cópia do lote pendente.');
    assert.deepEqual(refineryCartFull.pendingRefineryAutomationOutputs, [
      { itemId: 'tin:rare', quantity: 1 },
      { itemId: 'stone:legendary', quantity: 1 },
    ], 'A saída sorteada deve permanecer retida até a carroça ter espaço.');
    refineryCartFull.state.cart.inventory.pop();
    assert.deepEqual(refineryCartFull.startRefineryCartAutomation(), { ok: true },
      'Após liberar espaço, Y deve retomar o lote pendente sem sortear novamente.');
    advanceRefinery(refineryCartFull, 0.08);
    assert.equal(refineryCartFull.state.refinery.stonesProcessed, 5);
    assert.equal(refineryCartFull.state.refinery.tinProduced, 1);
    assert.equal(refineryCartFull.state.refinery.outputInventory.length, 0);
    assert.equal(refineryCartFull.state.cart.inventory
      .filter(stack => stack.itemId === 'tin:rare')
      .reduce((total, stack) => total + stack.quantity, 0), 2,
    'O estanho raro deve ter a unidade original mais exatamente uma saída do lote.');
    assert.equal(refineryCartFull.state.cart.inventory
      .filter(stack => stack.itemId === 'stone:legendary')
      .reduce((total, stack) => total + stack.quantity, 0), 1,
    'A pedra lendária do marco deve voltar à carroça exatamente uma vez.');
  } finally {
    refineryCartFull.stop();
  }
  console.log('PASS: refineryCartFull');

  // Tecelaria automática: algodão e couro saem da carroça; produtos voltam diretamente para ela.
  const tecelariaCartCotton = makeTecelariaEngine(0x3c000031);
  try {
    tecelariaCartCotton.state.cart.stage = 'built';
    tecelariaCartCotton.state.cart.x = tecelariaCartCotton.state.tecelaria.x;
    tecelariaCartCotton.state.cart.y = tecelariaCartCotton.state.tecelaria.y;
    tecelariaCartCotton.state.cart.inventory = [{ itemId: 'cotton:rare', quantity: 3 }];
    tecelariaCartCotton.random = () => 0.99;
    assert.deepEqual(tecelariaCartCotton.startTecelariaCartAutomation(), { ok: true });
    advanceTecelaria(tecelariaCartCotton, CONFIG.tecelaria.cottonProcessInterval + 0.1);
    assert.deepEqual(tecelariaCartCotton.state.cart.inventory, [{ itemId: 'linen:rare', quantity: 1 }]);
    assert.equal(tecelariaCartCotton.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecelariaCartCotton.state.tecelaria.linenProduced, 1);
    assert.equal(tecelariaCartCotton.state.tecelaria.cottonBuffer.length, 0);
    assert.equal(tecelariaCartCotton.state.tecelaria.outputInventory.length, 0);
  } finally {
    tecelariaCartCotton.stop();
  }
  console.log('PASS: tecelariaCartCotton');

  const tecelariaCartHide = makeTecelariaEngine(0x3c000032);
  try {
    tecelariaCartHide.state.cart.stage = 'built';
    tecelariaCartHide.state.cart.x = tecelariaCartHide.state.tecelaria.x;
    tecelariaCartHide.state.cart.y = tecelariaCartHide.state.tecelaria.y;
    tecelariaCartHide.state.cart.inventory = [{ itemId: 'wolf_hide:uncommon', quantity: 3 }];
    tecelariaCartHide.random = () => 0.99;
    assert.deepEqual(tecelariaCartHide.startTecelariaCartAutomation(), { ok: true });
    advanceTecelaria(tecelariaCartHide, CONFIG.tecelaria.hideProcessInterval + 0.1);
    assert.deepEqual(tecelariaCartHide.state.cart.inventory, [{ itemId: 'refined_leather:uncommon', quantity: 1 }]);
    assert.equal(tecelariaCartHide.state.tecelaria.hideProcessed, 3);
    assert.equal(tecelariaCartHide.state.tecelaria.refinedLeatherProduced, 1);
    assert.equal(tecelariaCartHide.state.tecelaria.hideBuffer.length, 0);
    assert.equal(tecelariaCartHide.state.tecelaria.outputInventory.length, 0);
  } finally {
    tecelariaCartHide.stop();
  }
  console.log('PASS: tecelariaCartHide');

  // Carroça cheia: o lote de tecelaria fica retido e não pode ser processado manualmente em duplicidade.
  const tecelariaCartFull = makeTecelariaEngine(0x3c000033);
  try {
    tecelariaCartFull.state.cart.stage = 'built';
    tecelariaCartFull.state.cart.x = tecelariaCartFull.state.tecelaria.x;
    tecelariaCartFull.state.cart.y = tecelariaCartFull.state.tecelaria.y;
    tecelariaCartFull.state.cart.inventory = [
      { itemId: 'wood', quantity: 1 },
      { itemId: 'stone', quantity: 1 },
      { itemId: 'charcoal', quantity: 1 },
      { itemId: 'linen:rare', quantity: 1 },
      { itemId: 'cotton:rare', quantity: 7 },
    ];
    tecelariaCartFull.setProductionMilestoneProgress({ tecelariaCotton: 42 });
    tecelariaCartFull.random = () => 0.99;
    assert.deepEqual(tecelariaCartFull.startTecelariaCartAutomation(), { ok: true });
    advanceTecelaria(tecelariaCartFull, CONFIG.tecelaria.cottonProcessInterval + 0.1);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonProcessed, 0);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonBuffer[0].quantity, 3);
    assert.equal(tecelariaCartFull.state.tecelaria.outputInventory.length, 0);
    assert.equal(tecelariaCartFull.getProductionMilestoneProgress().tecelariaCotton, 42);
    assert.equal(tecelariaCartFull.state.cart.inventory.length, 5);
    tecelariaCartFull.state.cart.inventory.pop();
    assert.deepEqual(tecelariaCartFull.startTecelariaCartAutomation(), { ok: true },
      'Após liberar espaço, novo comando deve retomar o mesmo lote pendente.');
    advanceTecelaria(tecelariaCartFull, 0.08);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecelariaCartFull.getProductionMilestoneProgress().tecelariaCotton, 0,
      'O marco deve avançar somente 3 unidades pelo lote retomado.');
    assert.equal(tecelariaCartFull.state.tecelaria.outputInventory.length, 0);
    const legendaryCottonInCart = tecelariaCartFull.state.cart.inventory
      .filter(stack => stack.itemId === 'cotton:legendary')
      .reduce((total, stack) => total + stack.quantity, 0);
    const legendaryCottonInStorage = tecelariaCartFull.state.tecelaria.outputInventory
      .filter(stack => stack.itemId === 'cotton:legendary')
      .reduce((total, stack) => total + stack.quantity, 0);
    assert.equal(legendaryCottonInCart + legendaryCottonInStorage, 1,
      'A garantia de algodão lendário deve existir exatamente uma vez entre carroça e armazenamento.');
    assert.equal(tecelariaCartFull.state.cart.inventory
      .some(stack => stack.itemId === 'linen:rare'), true);
  } finally {
    tecelariaCartFull.stop();
  }
  console.log('PASS: tecelariaCartFull');

  // Controle Y, indicador roxo, pausa e retomada da automação da construção.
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
    { itemId: 'stone', quantity: 50 },
    { itemId: 'wood', quantity: 20 },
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

  assert.equal(controlledAutomation.toggleCartConstructionAutomation(), true,
    'Pausar antes dos 0,7 s deve cancelar o relincho visual pendente.');
  assert.equal(controlledAutomation.donkeyWorkNeighAt, null,
    'A pausa deve limpar o relincho visual ainda não disparado.');
  for (let frame = 0; frame < 18; frame++) controlledAutomation.step(0.04);
  assert.equal(controlledAutomation.state.floatingDamage.some(label => label.label === 'Iiirrr!'), false,
    'Uma automação cancelada antes do disparo não deve exibir o relincho.');

  assert.equal(controlledAutomation.toggleCartConstructionAutomation(), true,
    'Retomar deve iniciar novamente a automação.');
  assert.equal(automationSounds.filter(event => event.type === 'cartCall').length, 2,
    'A retomada manual recebe um único chamado sonoro.');
  for (let frame = 0; frame < 18; frame++) controlledAutomation.step(0.04);
  assert.equal(controlledAutomation.state.floatingDamage.filter(label => label.label === 'Iiirrr!').length, 1,
    'A retomada deve exibir exatamente um relincho visual após 0,7 s.');
  for (let frame = 0; frame < 250; frame++) controlledAutomation.step(0.04);
  assert.equal(automationSounds.filter(event => event.type === 'cartCall').length, 2,
    'A continuidade dos lotes não deve repetir o chamado sonoro.');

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
  console.log('PASS: controlledAutomation — Y, indicador roxo, pausa e retomada');

  // Depois de parar a produção da fogueira, o Y seguinte deve voltar a chamar
  // o burrinho em vez de consumir o comando tentando retomar o lote pausado.
  const pausedCampfire = createEngine(0xCA4B0021);
  const campfireCenter = CONFIG.map.size / 2;
  pausedCampfire.state.campfire = { x: campfireCenter, y: campfireCenter };
  pausedCampfire.state.house.built = true;
  pausedCampfire.state.refinery.built = true;
  pausedCampfire.state.refinery.x = campfireCenter + 1000;
  pausedCampfire.state.refinery.y = campfireCenter;
  pausedCampfire.state.tecelaria.built = true;
  pausedCampfire.state.tecelaria.x = campfireCenter + 2000;
  pausedCampfire.state.tecelaria.y = campfireCenter;
  pausedCampfire.state.player.x = campfireCenter;
  pausedCampfire.state.player.y = campfireCenter - CONFIG.player.footOffset;
  pausedCampfire.state.cart.stage = 'built';
  pausedCampfire.state.cart.carried = false;
  pausedCampfire.state.cart.moving = false;
  pausedCampfire.state.cart.following = false;
  pausedCampfire.state.cart.x = campfireCenter;
  pausedCampfire.state.cart.y = campfireCenter;
  pausedCampfire.state.cart.inventory = [{ itemId: 'wood', quantity: 4 }];

  const controllerY = () => {
    if (!pausedCampfire.toggleCartConstructionAutomation()) pausedCampfire.toggleCart();
  };
  controllerY();
  assert.equal(pausedCampfire.getCartAutomationBuilding(), 'campfire',
    'O primeiro Y deve iniciar a produção automática na fogueira.');
  assert.equal(pausedCampfire.isCartAutomationRunning(), true);
  assert.notEqual(pausedCampfire.state.campfireProduction, null);

  controllerY();
  assert.equal(pausedCampfire.isCartAutomationRunning(), false,
    'O segundo Y deve parar a automação.');
  assert.equal(pausedCampfire.getCartAutomationBuilding(), 'campfire',
    'O lote pausado continua identificado até o próximo comando.');

  controllerY();
  assert.equal(pausedCampfire.getCartAutomationBuilding(), null,
    'O lote pausado deve deixar de interceptar o comando Y.');
  assert.equal(pausedCampfire.state.cart.following, true,
    'O terceiro Y deve chamar o burrinho como no teclado.');
  assert.equal(pausedCampfire.campfireCartProductionMode, false,
    'A produção restante deve ser liberada para o processamento manual da fogueira.');
  assert.notEqual(pausedCampfire.state.campfireProduction, null,
    'Liberar o chamado não pode descartar o lote de produção já iniciado.');
  pausedCampfire.stop();
  console.log('PASS: pausedCampfireYFallback — após parar, Y chama o burrinho sem perder o lote');

  const prepareCampfireEngine = seed => {
    const engine = createEngine(seed);
    const center = CONFIG.map.size / 2;
    engine.state.campfire = { x: center, y: center };
    engine.state.house.built = true;
    engine.state.refinery.built = true;
    engine.state.refinery.x = center + 1000;
    engine.state.refinery.y = center;
    engine.state.tecelaria.built = true;
    engine.state.tecelaria.x = center + 2000;
    engine.state.tecelaria.y = center;
    engine.state.player.x = center;
    engine.state.player.y = center - CONFIG.player.footOffset;
    engine.state.cart.stage = 'built';
    engine.state.cart.carried = false;
    engine.state.cart.moving = false;
    engine.state.cart.following = false;
    engine.state.cart.x = center;
    engine.state.cart.y = center;
    return engine;
  };
  const advanceCampfire = (engine, seconds) => {
    const steps = Math.round(seconds * 25);
    for (let index = 0; index < steps; index += 1) {
      engine.state.player.hp = engine.state.player.maxHp;
      engine.state.enemies = [];
      engine.step(0.04);
    }
  };
  for (const seed of [4, 5, 8]) {
    const noSelfFeed = prepareCampfireEngine(seed);
    try {
      noSelfFeed.state.cart.inventory = [{ itemId: 'wood', quantity: 240 }];
      assert.deepEqual(noSelfFeed.startCampfireCartAutomation(), { ok: true });
      advanceCampfire(noSelfFeed, 1400);
      const charcoal = noSelfFeed.state.cart.inventory
        .filter(stack => stack.itemId === 'charcoal')
        .reduce((total, stack) => total + stack.quantity, 0);
      assert.equal(charcoal, 120, `seed ${seed}: 240 madeiras devem render exatamente 120 carvões.`);
      assert.equal(noSelfFeed.state.cart.inventory.some(stack => stack.itemId === 'wood'), false,
        `seed ${seed}: não deve sobrar madeira comum.`);
      assert.equal(noSelfFeed.state.cart.inventory.some(stack => stack.itemId.startsWith('wood:')), true,
        `seed ${seed}: a madeira superior devolvida deve permanecer na carroça.`);
    } finally {
      noSelfFeed.stop();
    }
  }
  console.log('PASS: campfireNoSelfFeed — seeds 4, 5 e 8 processam somente a madeira carregada');

  const campfireFillDuringWork = prepareCampfireEngine(4);
  try {
    campfireFillDuringWork.state.cart.inventory = [{ itemId: 'wood', quantity: 60 }];
    assert.deepEqual(campfireFillDuringWork.startCampfireCartAutomation(), { ok: true });
    advanceCampfire(campfireFillDuringWork, 100);
    const commonWood = campfireFillDuringWork.state.cart.inventory.find(stack => stack.itemId === 'wood');
    if (commonWood) commonWood.quantity += 24;
    else campfireFillDuringWork.state.cart.inventory.push({ itemId: 'wood', quantity: 24 });
    advanceCampfire(campfireFillDuringWork, 1200);
    const charcoal = campfireFillDuringWork.state.cart.inventory
      .filter(stack => stack.itemId === 'charcoal')
      .reduce((total, stack) => total + stack.quantity, 0);
    assert.equal(charcoal, 42, 'A madeira abastecida durante o trabalho também deve ser consumida.');
    assert.equal(campfireFillDuringWork.state.cart.inventory.some(stack => stack.itemId === 'wood'), false,
      'Não deve sobrar madeira comum após consumir a carga inicial e o abastecimento.');
  } finally {
    campfireFillDuringWork.stop();
  }
  console.log('PASS: campfireFillDuringWork — madeira adicionada durante o trabalho é elegível');
} finally {
  await server.close();
}

console.log('Cart automation engine smoke test passed.');
