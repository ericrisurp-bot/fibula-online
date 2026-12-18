import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const {
    createDonkeyCartState,
    constructDonkeyCart,
    damageDonkeyCart,
    getDonkeyCartConstructionCost,
  } = await server.ssrLoadModule('/src/game/donkeyCart.ts');

  const [{ GameEngine }, config] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
  ]);
  const { CONFIG, CART_LEVEL, getCartLimits, CART_REPAIR_WOOD, CART_REPAIR_COTTON, CAMP_CHEST_WOOD, clampGuideWoodRemaining } = config;
  const { addToCartInventory, addToInventory, normalizeCartInventory } = await server.ssrLoadModule('/src/game/inventory.ts');
  const { getCartLoadFraction } = await server.ssrLoadModule('/src/game/cart.ts');
  const { computeHouseDelta } = await server.ssrLoadModule('/src/game/persistence.ts');
  const {
    getCartIndicatorState,
    resolveCartIndicatorState,
    shouldDrawCartFlagEdgeIndicator,
    shouldDrawCartStatusAtEdge,
    getCartStatusColor,
  } = await server.ssrLoadModule('/src/game/initialFlags.ts');
  assert.equal(getCartIndicatorState(true, false, false, false), 'stopped');
  assert.equal(getCartIndicatorState(true, false, false, true), 'moving');
  assert.equal(getCartIndicatorState(true, false, true, false), 'working');
  assert.equal(getCartIndicatorState(false, false, true, true), null);
  assert.equal(getCartIndicatorState(true, true, true, true), null);
  assert.equal(shouldDrawCartFlagEdgeIndicator(true, true, false), true,
    'bandeira deve continuar apontando para carroça fora da tela');
  assert.equal(shouldDrawCartStatusAtEdge(true, true, false, false), false,
    'bolinha de status não aparece quando a carroça está visível');
  assert.equal(shouldDrawCartStatusAtEdge(true, true, false, true), true,
    'bolinha de status acompanha o indicador de borda quando a carroça está fora da visão');
  assert.equal(shouldDrawCartStatusAtEdge(true, false, false, true), false,
    'bolinha não aparece antes da primeira construção');
  assert.equal(shouldDrawCartStatusAtEdge(true, true, true, true), false,
    'bolinha não aparece enquanto a carroça está carregada');
  assert.equal(shouldDrawCartStatusAtEdge(false, true, false, true), false,
    'bandeiras não ligadas à carroça não exibem status');
  assert.equal(getCartStatusColor('working'), '#a855f7');
  assert.equal(getCartStatusColor('moving'), '#39d878');
  assert.equal(getCartStatusColor('stopped'), '#ff4d4d');
  assert.equal(resolveCartIndicatorState('stopped', 'working', 239), 'stopped');
  assert.equal(resolveCartIndicatorState('stopped', 'working', 240), 'working');
  assert.equal(CART_REPAIR_WOOD, 10, 'custo central de madeira da carroça deve ser 10');
  assert.equal(CART_REPAIR_COTTON, 10, 'custo central de algodão para reparo deve ser 10');
  assert.equal(CONFIG.dayNight.cycle, 120, 'ciclo completo deve refletir 90 s de dia e 30 s de noite');
  assert.equal(CONFIG.dayNight.dayDuration, 90, 'dia deve durar 90 segundos');
  assert.equal(CONFIG.dayNight.nightSpawnDuration, 30, 'duração da noite permanece em 30 segundos');
  assert.equal(CAMP_CHEST_WOOD, 15, 'custo central do baú deve ser o novo valor');
  assert.equal(CONFIG.campChest.woodCost, CAMP_CHEST_WOOD, 'custo real do baú deve usar a constante');
  assert.equal(CART_LEVEL, 1, 'nível atual da carroça permanece fixo em 1');
  assert.deepEqual(getCartLimits(1), { slots: 5, capacity: 300 }, 'tabela de níveis define 5 slots e 300 unidades');
  assert.equal('capacitySlots' in CONFIG.cart, false, 'carroça não mantém o limite antigo de slots');
  assert.equal('maxPerSlot' in CONFIG.cart, false, 'carroça não mantém limite individual por stack');
  assert.equal(getCartLoadFraction([{ quantity: 150 }]), 0.5, 'fração de carga usa unidades/capacidade total');
  assert.equal(getCartLoadFraction([{ quantity: 400 }]), 1, 'fração visual limita a carga em 100%');
  const oldCartStacks = normalizeCartInventory([
    { itemId: 'wood', quantity: 8 }, { itemId: 'wood', quantity: 8 }, { itemId: 'wood', quantity: 8 },
    { itemId: 'wood:rare', quantity: 8 },
  ]);
  assert.deepEqual(oldCartStacks, [{ itemId: 'wood', quantity: 24 }, { itemId: 'wood:rare', quantity: 8 }], 'stacks antigos são agrupados por itemId exato sem perder unidades');
  const legacyCartState = createDonkeyCartState(120, 240, 75, [
    { itemId: 'wood', quantity: 8 }, { itemId: 'wood', quantity: 8 }, { itemId: 'wood:rare', quantity: 8 },
  ]);
  assert.deepEqual(legacyCartState.inventory, [{ itemId: 'wood', quantity: 16 }, { itemId: 'wood:rare', quantity: 8 }],
    'leitura/criação do estado antigo da carroça normaliza stacks sem perder unidades');
  const groupedCart = addToCartInventory([{ itemId: 'wood', quantity: 100 }], 'wood', 100, { maxSlots: 5, maxTotal: 300 });
  assert.equal(groupedCart.added, 100);
  assert.deepEqual(groupedCart.inventory, [{ itemId: 'wood', quantity: 200 }], '200 unidades do mesmo tipo ocupam um slot');
  const rarityCart = addToCartInventory(groupedCart.inventory, 'wood:rare', 10, { maxSlots: 5, maxTotal: 300 });
  assert.deepEqual(rarityCart.inventory, [{ itemId: 'wood', quantity: 200 }, { itemId: 'wood:rare', quantity: 10 }], 'raridades diferentes ocupam slots distintos');
  const fullCart = addToCartInventory([{ itemId: 'wood', quantity: 250 }], 'stone', 100, { maxSlots: 5, maxTotal: 300 });
  assert.equal(fullCart.added, 50, 'entrada parcial respeita capacidade total');
  assert.deepEqual(fullCart.inventory, [{ itemId: 'wood', quantity: 250 }, { itemId: 'stone', quantity: 50 }]);
  const sixTypes = ['wood', 'stone', 'cotton', 'charcoal', 'wolf_hide'].map(itemId => ({ itemId, quantity: 1 }));
  const fiveSlotCart = addToCartInventory(sixTypes, 'wolf_meat', 1, { maxSlots: 5, maxTotal: 300 });
  assert.equal(fiveSlotCart.added, 0, 'sexto tipo deve ser recusado');
  assert.equal(fiveSlotCart.inventory.length, 5);
  const overCapacity = addToCartInventory([{ itemId: 'wood', quantity: 305 }], 'wood', 1, { maxSlots: 5, maxTotal: 300 });
  assert.equal(overCapacity.added, 0, 'carga antiga acima de 300 é preservada e bloqueia novas entradas');
  assert.equal(overCapacity.inventory[0].quantity, 305);
  const bagStacking = addToInventory([], 'wood', 12, { maxSlots: 5, maxPerSlot: 8 });
  assert.deepEqual(bagStacking.inventory, [{ itemId: 'wood', quantity: 8 }, { itemId: 'wood', quantity: 4 }], 'addToInventory da mochila mantém o comportamento antigo');
  assert.equal(clampGuideWoodRemaining(99, CART_REPAIR_WOOD), CART_REPAIR_WOOD, 'progresso antigo da carroça deve ser limitado ao novo total');
  assert.equal(clampGuideWoodRemaining(99, CAMP_CHEST_WOOD), CAMP_CHEST_WOOD, 'progresso antigo do baú deve ser limitado ao novo total');
  assert.equal(clampGuideWoodRemaining(6, CAMP_CHEST_WOOD), 6, 'progresso válido deve ser preservado');
  assert.equal(clampGuideWoodRemaining(-3, CAMP_CHEST_WOOD), 0, 'progresso negativo deve ser normalizado');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const controlsSource = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
  const cartSource = await readFile(new URL('../src/game/donkeyCart.ts', import.meta.url), 'utf8');
  assert.match(cartSource, /wood:\s*CART_REPAIR_WOOD/);
  assert.match(appSource, /quantity:\s*CART_REPAIR_WOOD/);
  assert.match(appSource, /collected\.mission1Wood\s*>=\s*CART_REPAIR_WOOD/);
  assert.match(appSource, /CART_REPAIR_WOOD\s*-\s*Math\.min\(CART_REPAIR_WOOD, collected\.mission1Wood\)/);
  assert.match(controlsSource, /total:\s*CART_REPAIR_WOOD/);
  assert.match(appSource, /collected\.mission4Wood\s*>=\s*CAMP_CHEST_WOOD/);
  assert.match(appSource, /CAMP_CHEST_WOOD\s*-\s*Math\.min\(CAMP_CHEST_WOOD, collected\.mission4Wood\)/);
  assert.match(controlsSource, /total:\s*CAMP_CHEST_WOOD/);
  assert.match(appSource, /mission4WoodRemaining:\s*completedMissions\.includes\(4\) \|\| saved\.mission4WoodCollected === true/);
  assert.match(appSource, /mission4WoodRemaining:\s*completedMissions\.includes\(4\) \|\| savedObjectives\.mission4WoodCollected === true/);
  assert.match(appSource, /woodRemaining:\s*clampGuideWoodRemaining\(savedObjectives\.woodRemaining, CART_REPAIR_WOOD\)/);
  assert.match(appSource, /mission4WoodRemaining:\s*completedMissions\.includes\(4\) \|\| savedObjectives\.mission4WoodCollected === true[\s\S]*?clampGuideWoodRemaining\(savedObjectives\.mission4WoodRemaining, CAMP_CHEST_WOOD\)/);
  const engine = new GameEngine(() => {}, { headless: true, seed: 20261103 });
  const cart = engine.state.cart;
  assert.deepEqual(engine.state.inventory, [], 'jogador deve iniciar sem madeira');
  assert.ok(Math.hypot(engine.state.player.x - cart.x, engine.state.player.y - cart.y) >= CONFIG.house.playerClearRadius, 'carroça deve nascer afastada do jogador');
  const brokenStart = { x: cart.x, y: cart.y, wheelPhase: cart.wheelPhase };
  for (let i = 0; i < 10; i++) engine.step(0.04);
  assert.deepEqual({ x: cart.x, y: cart.y, wheelPhase: cart.wheelPhase }, brokenStart, 'conjunto quebrado deve permanecer parado');
  engine.state.trees = []; engine.state.rocks = []; engine.state.cottonPlants = [];
  engine.state.house.x = 300; engine.state.house.y = 300;
  engine.state.refinery.x = 300; engine.state.refinery.y = engine.world - 300;
  engine.state.tecelaria.x = engine.world - 300; engine.state.tecelaria.y = 300;
  engine.state.player.x = engine.world / 2; engine.state.player.y = engine.world / 2;
  engine.phase = 'day'; engine.phaseElapsed = 0; engine.state.dayNight = 'day';
  const feetY = engine.state.player.y + CONFIG.player.footOffset;
  cart.stage = 'built'; cart.carried = false; cart.angle = Math.PI; cart.following = true;
  // Fora do alcance, a mesma ordem chama o burrinho mesmo além da visão normal.
  cart.x = engine.state.player.x + CONFIG.donkey.cartDistance + CONFIG.donkey.visionRange + 10; cart.y = feetY;
  const farCallStart = { x: cart.x, y: cart.y };
  engine.toggleCart();
  assert.equal(cart.following, true, 'chamar de longe deve ativar o acompanhamento');
  engine.step(0.04);
  assert.ok(cart.x < farCallStart.x, 'o burrinho deve se aproximar mesmo além do limite de visão');
  cart.x = engine.state.player.x + CONFIG.donkey.cartDistance;
  engine.toggleCart();
  assert.equal(cart.following, false, 'ordem próxima deve mandar o burrinho ficar');
  const parked = { x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase };
  engine.state.player.x -= 180;
  engine.step(0.2);
  assert.deepEqual({ x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase }, parked, 'burrinho parado não deve acompanhar o jogador');
  engine.state.player.x += 180;
  engine.toggleCart();
  assert.equal(cart.following, true, 'aproximar e interagir deve chamar o burrinho para seguir');
  cart.x = engine.state.player.x + 270; cart.y = feetY; cart.wheelPhase = 0;
  const donkeyBefore = { x: cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance, y: cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance };
  const distanceBefore = Math.hypot(engine.state.player.x - donkeyBefore.x, feetY - donkeyBefore.y);
  engine.step(0.04);
  const donkeyAfter = { x: cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance, y: cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance };
  const traveled = Math.hypot(donkeyAfter.x - donkeyBefore.x, donkeyAfter.y - donkeyBefore.y);
  assert.ok(traveled > 0 && traveled <= CONFIG.cart.unloadedPullSpeed * CONFIG.donkey.idleSpeedFactor * 0.04, 'burrinho parado deve acelerar suavemente até 50% da velocidade de galope');
  assert.ok(Math.hypot(engine.state.player.x - donkeyAfter.x, feetY - donkeyAfter.y) < distanceBefore, 'burrinho deve aproximar-se do jogador');
  assert.ok(Math.abs(Math.hypot(donkeyAfter.x - cart.x, donkeyAfter.y - cart.y) - CONFIG.donkey.cartDistance) < 1e-6, 'carroça deve manter distância rígida');
  assert.ok(cart.wheelPhase > 0, 'rodas devem girar com o deslocamento');
  cart.angle = Math.PI; cart.x = engine.state.player.x + CONFIG.donkey.cartDistance - CONFIG.donkey.playerStopDistance; cart.y = feetY;
  const stopped = { x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase };
  engine.step(0.04);
  assert.ok(Math.hypot(cart.x - stopped.x, cart.y - stopped.y) < 1e-6 && cart.angle === stopped.angle, 'dentro de playerStopDistance o conjunto deve permanecer estacionado');
  // Se o personagem se aproxima para dentro de playerStopDistance, o burrinho não recua.
  cart.x = engine.state.player.x + CONFIG.donkey.cartDistance - 20; cart.y = feetY; cart.angle = Math.PI;
  const closeRange = { x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase };
  engine.step(0.04);
  assert.deepEqual({ x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase }, closeRange, 'dentro de playerStopDistance o burrinho não deve recuar');
  cart.x = engine.state.player.x + CONFIG.donkey.visionRange + CONFIG.donkey.cartDistance + 10; cart.y = feetY; cart.angle = Math.PI;
  const outOfSight = { x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase };
  engine.step(0.04);
  assert.deepEqual({ x: cart.x, y: cart.y, angle: cart.angle, wheelPhase: cart.wheelPhase }, outOfSight, 'fora dos 300 de visão deve parar');
  engine.stop();

  assert.equal(CONFIG.donkey.playerStopDistance, 30, 'burrinho deve manter 30 unidades de distância do jogador');
  assert.equal(CONFIG.donkey.obstacleClearance, 100, 'rota deve preservar 100 unidades de folga dos obstáculos');

  const obstacleEngine = new GameEngine(() => {}, { headless: true, seed: 20261104 });
  obstacleEngine.phase = 'day'; obstacleEngine.phaseElapsed = 0; obstacleEngine.state.dayNight = 'day';
  obstacleEngine.hordeTarget = 0;
  obstacleEngine.state.trees = []; obstacleEngine.state.rocks = []; obstacleEngine.state.cottonPlants = [];
  obstacleEngine.state.house.x = 1100; obstacleEngine.state.house.y = 1000;
  obstacleEngine.state.house.built = true;
  obstacleEngine.state.refinery.x = 300; obstacleEngine.state.refinery.y = 300;
  obstacleEngine.state.tecelaria.x = obstacleEngine.world - 300; obstacleEngine.state.tecelaria.y = obstacleEngine.world - 300;
  obstacleEngine.state.player.x = 1700; obstacleEngine.state.player.y = 960;
  obstacleEngine.state.cart.x = 840; obstacleEngine.state.cart.y = 1000;
  obstacleEngine.state.cart.angle = 0; obstacleEngine.state.cart.stage = 'built';
  obstacleEngine.state.cart.health = 75; obstacleEngine.state.cart.following = false; obstacleEngine.state.cart.carried = false;
  obstacleEngine.toggleCart();
  const obstacleCartStart = { x: obstacleEngine.state.cart.x, y: obstacleEngine.state.cart.y };
  const obstacleFeetStart = { x: obstacleEngine.state.player.x, y: obstacleEngine.state.player.y + CONFIG.player.footOffset };
  const obstacleDonkeyStart = {
    x: obstacleEngine.state.cart.x + Math.cos(obstacleEngine.state.cart.angle) * CONFIG.donkey.cartDistance,
    y: obstacleEngine.state.cart.y + Math.sin(obstacleEngine.state.cart.angle) * CONFIG.donkey.cartDistance,
  };
  const donkeyPlayerDistanceStart = Math.hypot(obstacleDonkeyStart.x - obstacleFeetStart.x, obstacleDonkeyStart.y - obstacleFeetStart.y);
  for (let frame = 0; frame < 40; frame++) obstacleEngine.step(0.04);
  const obstacleDonkeyX = obstacleEngine.state.cart.x + Math.cos(obstacleEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
  const obstacleDonkeyY = obstacleEngine.state.cart.y + Math.sin(obstacleEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
  assert.ok(Math.hypot(obstacleEngine.state.cart.x - obstacleCartStart.x, obstacleEngine.state.cart.y - obstacleCartStart.y) > 1, 'carroça deve continuar avançando e contornando a casinha em vez de travar no primeiro bloqueio');
  assert.ok(Math.abs(Math.hypot(obstacleDonkeyX - obstacleEngine.state.cart.x, obstacleDonkeyY - obstacleEngine.state.cart.y) - CONFIG.donkey.cartDistance) < 1e-6, 'manobra deve preservar o engate rígido do burrinho');
  const donkeyHouseRigidClearance = Math.hypot(obstacleDonkeyX - obstacleEngine.state.house.x, obstacleDonkeyY - obstacleEngine.state.house.y) - CONFIG.donkey.collisionRadius - 38;
  const cartHouseRigidClearance = Math.hypot(obstacleEngine.state.cart.x - obstacleEngine.state.house.x, obstacleEngine.state.cart.y - obstacleEngine.state.house.y) - CONFIG.cart.collisionRadius - 38;
  assert.ok(donkeyHouseRigidClearance >= 0, 'burrinho deve respeitar somente a zona rígida da casinha');
  assert.ok(cartHouseRigidClearance >= 0, 'carroça deve respeitar somente a zona rígida da casinha');
  const donkeyPlayerDistanceEnd = Math.hypot(obstacleDonkeyX - obstacleFeetStart.x, obstacleDonkeyY - obstacleFeetStart.y);
  assert.ok(donkeyPlayerDistanceEnd < donkeyPlayerDistanceStart, 'burrinho deve aproximar-se dos pés do jogador ao seguir em linha reta');
  obstacleEngine.stop();

  const houseBuildEngine = new GameEngine(() => {}, { headless: true, seed: 20261104 });
  houseBuildEngine.hordeTarget = 0;
  houseBuildEngine.state.house.built = false;
  houseBuildEngine.state.house.woodDelivered = 0;
  houseBuildEngine.state.house.x = houseBuildEngine.state.player.x + 50;
  houseBuildEngine.state.house.y = houseBuildEngine.state.player.y + CONFIG.player.footOffset;
  houseBuildEngine.state.player.x = houseBuildEngine.state.house.x - 50;
  houseBuildEngine.state.player.y = houseBuildEngine.state.house.y - CONFIG.player.footOffset;
  houseBuildEngine.state.inventory = [];
  houseBuildEngine.state.cart.stage = 'built';
  houseBuildEngine.state.cart.carried = false;
  houseBuildEngine.state.cart.x = houseBuildEngine.state.house.x + CONFIG.house.cartDeliveryRadius - 1;
  houseBuildEngine.state.cart.y = houseBuildEngine.state.house.y;
  houseBuildEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 200 }];
  houseBuildEngine.buildHouse();
  assert.equal(houseBuildEngine.state.house.built, true, 'materiais da carroça devem construir a casa dentro do alcance ampliado de entrega');
  assert.deepEqual(houseBuildEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 200 - CONFIG.house.buildCost }], 'consumo do acampamento aceita stack grande e retira somente o custo');
  houseBuildEngine.state.house.built = false;
  houseBuildEngine.state.house.woodDelivered = 0;
  houseBuildEngine.state.cart.x = houseBuildEngine.state.house.x + CONFIG.house.cartDeliveryRadius + 1;
  houseBuildEngine.state.cart.inventory = [{ itemId: 'wood', quantity: CONFIG.house.buildCost }];
  houseBuildEngine.buildHouse();
  assert.equal(houseBuildEngine.state.house.built, false, 'carroça além do alcance de entrega não deve fornecer materiais');
  assert.equal(houseBuildEngine.state.cart.inventory[0].quantity, CONFIG.house.buildCost, 'materiais fora do alcance devem permanecer na carroça');
  houseBuildEngine.stop();

  const storeAllEngine = new GameEngine(() => {}, { headless: true, seed: 20261213 });
  storeAllEngine.state.cart.stage = 'built';
  storeAllEngine.state.cart.x = storeAllEngine.state.player.x;
  storeAllEngine.state.cart.y = storeAllEngine.state.player.y + CONFIG.player.footOffset;
  storeAllEngine.state.inventory = [
    { itemId: 'wood', quantity: 200 },
    { itemId: 'stone', quantity: 100 },
    { itemId: 'cotton', quantity: 50 },
  ];
  storeAllEngine.storeAllBagToCart();
  assert.deepEqual(storeAllEngine.state.cart.inventory, [
    { itemId: 'wood', quantity: 200 }, { itemId: 'stone', quantity: 100 },
  ], 'guardar tudo agrupa tipos e respeita as 300 unidades totais');
  assert.deepEqual(storeAllEngine.state.inventory, [{ itemId: 'cotton', quantity: 50 }],
    'o excedente do guardar tudo permanece na mochila');
  storeAllEngine.stop();

  const chestDeliveryEngine = new GameEngine(() => {}, { headless: true, seed: 20261214 });
  chestDeliveryEngine.state.house.built = true;
  chestDeliveryEngine.state.house.x = chestDeliveryEngine.state.player.x;
  chestDeliveryEngine.state.house.y = chestDeliveryEngine.state.player.y + CONFIG.player.footOffset;
  chestDeliveryEngine.state.cart.x = chestDeliveryEngine.state.house.x + 100;
  chestDeliveryEngine.state.cart.y = chestDeliveryEngine.state.house.y;
  chestDeliveryEngine.state.cart.inventory = [
    { itemId: 'wood', quantity: 200 },
    { itemId: 'stone', quantity: 100 },
  ];
  const cargoBeforeChest = chestDeliveryEngine.state.cart.inventory.reduce((sum, stack) => sum + stack.quantity, 0);
  chestDeliveryEngine.storeAllBagToHouse();
  assert.deepEqual(chestDeliveryEngine.state.cart.inventory, [], 'descarga no Baú esvazia exatamente a carga da carroça');
  assert.deepEqual(chestDeliveryEngine.state.house.inventory, [
    { itemId: 'wood', quantity: 200 },
    { itemId: 'stone', quantity: 100 },
  ], 'Baú recebe os dois tipos sem limitar stack grande');
  const chestDelta = computeHouseDelta([], chestDeliveryEngine.state.house.inventory);
  assert.equal(chestDelta.reduce((sum, entry) => sum + entry.quantity, 0), cargoBeforeChest,
    'delta positivo do Baú deve corresponder exatamente às 300 unidades retiradas da carroça');
  assert.ok(chestDelta.every(entry => entry.quantity > 0 && entry.quantity <= 3000),
    'cada entrada enviada ao servidor fica dentro do limite de 3000 unidades por operação');
  assert.equal(cargoBeforeChest, 300);
  assert.ok(cargoBeforeChest <= 3000, 'descarga cheia cabe no limite positivo de 3000 unidades por operação do Baú');
  assert.ok(cargoBeforeChest <= 10000, 'descarga cheia cabe no limite de 10000 unidades por hora do Baú');
  chestDeliveryEngine.stop();
  const workingChestEngine = new GameEngine(() => {}, { headless: true, seed: 20261216 });
  workingChestEngine.state.house.built = true;
  workingChestEngine.state.house.x = workingChestEngine.state.player.x;
  workingChestEngine.state.house.y = workingChestEngine.state.player.y + CONFIG.player.footOffset;
  workingChestEngine.state.cart.stage = 'built';
  workingChestEngine.state.cart.x = workingChestEngine.state.house.x + 100;
  workingChestEngine.state.cart.y = workingChestEngine.state.house.y;
  workingChestEngine.state.inventory = [{ itemId: 'stone', quantity: 5 }];
  workingChestEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 40 }];
  // Simula um ciclo de refinaria em andamento, que é o estado roxo da carroça.
  workingChestEngine.refineryCartAutomation = true;
  workingChestEngine.refineryProcessTimer = 1;
  assert.equal(workingChestEngine.isCartAutomationWorking(), true,
    'fixture deve representar a carroça efetivamente trabalhando');
  workingChestEngine.storeAllBagToHouse();
  assert.deepEqual(workingChestEngine.state.inventory, [],
    'B deve continuar guardando a mochila durante a automação');
  assert.deepEqual(workingChestEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 40 }],
    'B não deve retirar materiais da carroça enquanto ela estiver trabalhando');
  assert.deepEqual(workingChestEngine.state.house.inventory, [{ itemId: 'stone', quantity: 5 }],
    'durante a automação, somente os itens da mochila devem ir para o baú');
  workingChestEngine.stop();


  const deathCargoEngine = new GameEngine(() => {}, { headless: true, seed: 20261215 });
  deathCargoEngine.state.cart.stage = 'built';
  deathCargoEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 300 }];
  deathCargoEngine.state.player.hp = 0;
  deathCargoEngine.step(0.04);
  assert.equal(deathCargoEngine.state.dead, true, 'cenário deve encerrar por morte');
  assert.deepEqual(deathCargoEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 300 }],
    'morrer não transfere nem persiste automaticamente a carga da carroça');
  assert.deepEqual(deathCargoEngine.state.house.inventory, [], 'carga não guardada continua ausente do Baú');
  deathCargoEngine.restart();
  assert.deepEqual(deathCargoEngine.state.cart.inventory, [], 'ao iniciar nova partida a carga não persistida é perdida como antes');
  assert.deepEqual(deathCargoEngine.state.house.inventory, [], 'reiniciar não cria itens no Baú');
  deathCargoEngine.stop();

  const initial = createDonkeyCartState(120, 240, 75, [{ itemId: 'stone', quantity: 2 }, { itemId: 'wood', quantity: 1 }]);
  assert.equal(initial.stage, 'broken');
  assert.equal(initial.health, 0);
  assert.equal(initial.everBuilt, false);
  assert.equal(initial.maxHealth, 75);
  assert.deepEqual(getDonkeyCartConstructionCost(initial), { wood: CART_REPAIR_WOOD, cotton: 0 });
  const firstBuild = constructDonkeyCart(initial, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
  ]);
  assert.equal(firstBuild.built, true);
  assert.deepEqual(firstBuild.inventory, []);
  assert.equal(firstBuild.state.health, 75);
  assert.deepEqual(firstBuild.state.inventory, [{ itemId: 'stone', quantity: 2 }, { itemId: 'wood', quantity: 1 }]);

  let damaged = firstBuild.state;
  for (let hit = 0; hit < 74; hit++) damaged = damageDonkeyCart(damaged);
  assert.equal(damaged.stage, 'built', '74 impactos não devem quebrar a carroça');
  assert.equal(damaged.health, 1, 'cada impacto deve remover exatamente 1 ponto');

  const broken = damageDonkeyCart(damaged);
  assert.equal(broken.stage, 'broken');
  assert.equal(broken.health, 0);
  assert.equal(broken.carried, false);
  assert.equal(broken.following, false, 'carroça quebrada deve parar de seguir');
  assert.deepEqual(broken.inventory, [{ itemId: 'stone', quantity: 2 }, { itemId: 'wood', quantity: 1 }], 'todos os itens devem permanecer na carroça ao quebrar');
  assert.deepEqual(getDonkeyCartConstructionCost(broken), { wood: CART_REPAIR_WOOD, cotton: CART_REPAIR_COTTON });

  const missingRepairMaterials = constructDonkeyCart(broken, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD - 1 },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON },
  ]);
  assert.equal(missingRepairMaterials.built, false, 'conserto exige 10 madeiras comuns');
  assert.deepEqual(missingRepairMaterials.inventory, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD - 1 },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON },
  ]);

  const missingCottonRepairMaterials = constructDonkeyCart(broken, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON - 1 },
  ]);
  assert.equal(missingCottonRepairMaterials.built, false, 'conserto exige 10 algodões comuns');

  const rarityOnlyRepair = constructDonkeyCart(broken, [
    { itemId: 'wood:rare', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton:rare', quantity: CART_REPAIR_COTTON },
  ]);
  assert.equal(rarityOnlyRepair.built, false, 'madeira e algodão raros não podem substituir os comuns');
  assert.deepEqual(rarityOnlyRepair.inventory, [
    { itemId: 'wood:rare', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton:rare', quantity: CART_REPAIR_COTTON },
  ], 'raridades devem permanecer intactas quando o reparo é recusado');

  const rebuilt = constructDonkeyCart(broken, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON },
    { itemId: 'wood:rare', quantity: 3 },
    { itemId: 'cotton:rare', quantity: 2 },
  ]);
  assert.equal(rebuilt.built, true);
  assert.equal(rebuilt.state.stage, 'built');
  assert.equal(rebuilt.state.health, 75);
  assert.equal(rebuilt.state.following, true);
  assert.deepEqual(rebuilt.inventory, [
    { itemId: 'wood:rare', quantity: 3 },
    { itemId: 'cotton:rare', quantity: 2 },
  ], 'reparo consome somente os 10 materiais comuns e preserva as raridades');

  const alreadyBuilt = constructDonkeyCart(rebuilt.state, [{ itemId: 'wood', quantity: 1 }]);
  assert.equal(alreadyBuilt.built, false);
  assert.deepEqual(alreadyBuilt.inventory, [{ itemId: 'wood', quantity: 1 }]);

  const engineCart = engine.state.cart;
  engineCart.stage = 'built'; engineCart.health = 75; engineCart.maxHealth = 75; engineCart.everBuilt = true; engineCart.following = true;
  engineCart.inventory = [{ itemId: 'stone', quantity: 2 }, { itemId: 'wood', quantity: 1 }];
  for (let hit = 0; hit < 75; hit++) engine.damageCartFromEnemyHit();
  assert.equal(engine.state.cart.stage, 'broken', '75 impactos do engine devem quebrar a carroça');
  assert.equal(engine.state.cart.health, 0);
  assert.equal(engine.state.cart.following, false);
  assert.deepEqual(engine.state.cart.inventory, [{ itemId: 'stone', quantity: 2 }, { itemId: 'wood', quantity: 1 }]);

  engine.state.player.x = engine.state.cart.x;
  engine.state.player.y = engine.state.cart.y - CONFIG.player.footOffset;
  engine.state.inventory = [{ itemId: 'wood', quantity: 10 }, { itemId: 'cotton', quantity: 1 }];
  engine.storeAllBagToCart();
  assert.deepEqual(engine.state.inventory, [{ itemId: 'wood', quantity: 10 }, { itemId: 'cotton', quantity: 1 }], 'não pode guardar itens na carroça quebrada');
  engine.transferBagToCart(0);
  assert.deepEqual(engine.state.inventory, [{ itemId: 'wood', quantity: 10 }, { itemId: 'cotton', quantity: 1 }], 'transferência individual também deve ser bloqueada com a carroça quebrada');

  const transferEngine = new GameEngine(() => {}, { headless: true, seed: 20261206 });
  transferEngine.hordeTarget = 0;
  transferEngine.state.cart.stage = 'built';
  transferEngine.state.cart.health = 75;
  transferEngine.state.cart.maxHealth = 75;
  transferEngine.state.cart.x = transferEngine.state.player.x;
  transferEngine.state.cart.y = transferEngine.state.player.y + CONFIG.player.footOffset;
  transferEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 7 }];
  transferEngine.state.inventory = [
    { itemId: 'stone', quantity: 3 },
    { itemId: 'cotton', quantity: 2 },
    { itemId: 'wood', quantity: 3 },
  ];
  transferEngine.transferBagToCart(2);
  assert.deepEqual(transferEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 10 }],
    'transferência agrupa o mesmo tipo em um único stack sem limite individual');
  assert.deepEqual(transferEngine.state.inventory, [
    { itemId: 'stone', quantity: 3 },
    { itemId: 'cotton', quantity: 2 },
  ], 'transferência remove da mochila somente a quantidade acomodada');
  transferEngine.transferBagToCart(1);
  assert.deepEqual(transferEngine.state.cart.inventory, [
    { itemId: 'wood', quantity: 10 },
    { itemId: 'cotton', quantity: 2 },
  ], 'tipo diferente ocupa outro slot');
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'stone', quantity: 3 }]);

  transferEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 250 }];
  transferEngine.state.inventory = [{ itemId: 'stone', quantity: 100 }];
  transferEngine.transferBagToCart(0);
  assert.deepEqual(transferEngine.state.cart.inventory, [
    { itemId: 'wood', quantity: 250 }, { itemId: 'stone', quantity: 50 },
  ], 'transferência parcial respeita as 300 unidades totais');
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'stone', quantity: 50 }],
    'restante recusado continua na mochila');

  transferEngine.state.cart.inventory = sixTypes;
  transferEngine.state.inventory = [{ itemId: 'wolf_meat', quantity: 2 }];
  transferEngine.transferBagToCart(0);
  assert.equal(transferEngine.state.cart.inventory.length, 5, 'carroça não aceita um sexto tipo');
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'wolf_meat', quantity: 2 }],
    'sexto tipo recusado permanece na mochila');

  transferEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 200 }];
  transferEngine.state.inventory = [];
  transferEngine.transferCartToBag(0);
  assert.deepEqual(transferEngine.state.inventory, Array.from(
    { length: CONFIG.inventory.maxSlots },
    () => ({ itemId: 'wood', quantity: CONFIG.inventory.maxPerSlot }),
  ), 'retirada parcial de stack grande preenche os slots disponíveis da mochila');
  assert.deepEqual(transferEngine.state.cart.inventory, [{
    itemId: 'wood', quantity: 200 - CONFIG.inventory.maxSlots * CONFIG.inventory.maxPerSlot,
  }], 'a retirada deixa na carroça somente o excedente que não coube na mochila');
  transferEngine.state.inventory = [];
  transferEngine.state.cart.inventory = oldCartStacks;
  transferEngine.transferCartToBag(0);
  assert.deepEqual(transferEngine.state.cart.inventory, [
    { itemId: 'wood', quantity: 24 - CONFIG.inventory.maxSlots * CONFIG.inventory.maxPerSlot }, { itemId: 'wood:rare', quantity: 8 },
  ], 'primeira retirada também normaliza stacks antigos antes de acessar os slots');
  transferEngine.state.inventory = [];
  transferEngine.state.cart.inventory = [{ itemId: 'stone', quantity: 3 }];
  transferEngine.transferCartToBag(0);
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'stone', quantity: 3 }],
    'retirada total remove o stack pequeno da carroça');
  assert.deepEqual(transferEngine.state.cart.inventory, []);

  transferEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 299 }];
  transferEngine.state.inventory = [{ itemId: 'wood', quantity: 5 }];
  transferEngine.transferBagToCart(0);
  assert.deepEqual(transferEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 300 }],
    'soma de uma carroça nova nunca ultrapassa 300 unidades');
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'wood', quantity: 4 }],
    'inserção parcial mantém o restante na mochila');

  transferEngine.state.cart.inventory = [];
  transferEngine.state.inventory = [{ itemId: 'far-item', quantity: 2 }];
  transferEngine.state.cart.x += CONFIG.cart.interactRadius + 1;
  transferEngine.transferBagToCart(0);
  assert.deepEqual(transferEngine.state.cart.inventory, [], 'transferência longe do carrinho não deve guardar itens');
  assert.deepEqual(transferEngine.state.inventory, [{ itemId: 'far-item', quantity: 2 }], 'transferência longe deve manter o item na mochila');
  const chestWithdrawEngine = new GameEngine(() => {}, { headless: true, seed: 20261216 });
  chestWithdrawEngine.hordeTarget = 0;
  chestWithdrawEngine.state.house.built = true;
  chestWithdrawEngine.state.house.x = chestWithdrawEngine.state.player.x;
  chestWithdrawEngine.state.house.y = chestWithdrawEngine.state.player.y + CONFIG.player.footOffset;
  chestWithdrawEngine.state.cart.stage = 'built';
  chestWithdrawEngine.state.cart.x = chestWithdrawEngine.state.house.x;
  chestWithdrawEngine.state.cart.y = chestWithdrawEngine.state.house.y;
  chestWithdrawEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 299 }];
  chestWithdrawEngine.state.house.inventory = [{ itemId: 'wood', quantity: 3 }];
  chestWithdrawEngine.state.inventory = [];
  const chestToCart = chestWithdrawEngine.transferHouseToBag('wood');
  assert.deepEqual(chestToCart, { ok: true, moved: 1 }, 'retirada do Baú deve transferir uma unidade por clique');
  assert.deepEqual(chestWithdrawEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 300 }],
    'com burrinho próximo, a retirada do Baú prioriza a carroça');
  assert.deepEqual(chestWithdrawEngine.state.inventory, [], 'a mochila não recebe o item enquanto a carroça comportar');
  assert.deepEqual(chestWithdrawEngine.state.house.inventory, [{ itemId: 'wood', quantity: 2 }],
    'Baú perde somente a unidade efetivamente transferida');
  assert.equal(chestWithdrawEngine.getAuthorizedHouseWithdrawals().wood, 1,
    'retirada para a carroça também registra autorização de sincronização do Baú');

  chestWithdrawEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 300 }];
  chestWithdrawEngine.state.inventory = [];
  chestWithdrawEngine.state.house.inventory = [{ itemId: 'wood', quantity: 2 }];
  const chestToBagFallback = chestWithdrawEngine.transferHouseToBag('wood');
  assert.deepEqual(chestToBagFallback, { ok: true, moved: 1 },
    'quando a carroça está cheia, a retirada deve usar a mochila como alternativa');
  assert.deepEqual(chestWithdrawEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 300 }]);
  assert.deepEqual(chestWithdrawEngine.state.inventory, [{ itemId: 'wood', quantity: 1 }],
    'item recusado pela carroça deve entrar na mochila');
  assert.deepEqual(chestWithdrawEngine.state.house.inventory, [{ itemId: 'wood', quantity: 1 }]);

  chestWithdrawEngine.state.cart.inventory = [{ itemId: 'wood', quantity: 300 }];
  chestWithdrawEngine.state.inventory = Array.from({ length: CONFIG.inventory.maxSlots }, () => ({
    itemId: 'stone', quantity: CONFIG.inventory.maxPerSlot,
  }));
  chestWithdrawEngine.state.house.inventory = [{ itemId: 'wood', quantity: 1 }];
  const fullChestWithdraw = chestWithdrawEngine.transferHouseToBag('wood');
  assert.deepEqual(fullChestWithdraw, { ok: false, moved: 0, reason: 'full' },
    'se carroça e mochila estiverem cheias, a retirada deve ser recusada');
  assert.deepEqual(chestWithdrawEngine.state.house.inventory, [{ itemId: 'wood', quantity: 1 }],
    'quando nenhum inventário comporta, o item permanece no Baú');

  chestWithdrawEngine.state.cart.x += CONFIG.cart.interactRadius + 10;
  chestWithdrawEngine.state.inventory = [];
  chestWithdrawEngine.state.house.inventory = [{ itemId: 'wood', quantity: 1 }];
  const distantCartFallback = chestWithdrawEngine.transferHouseToBag('wood');
  assert.deepEqual(distantCartFallback, { ok: true, moved: 1 },
    'com burrinho fora do alcance, Baú mantém retirada direta para a mochila');
  assert.deepEqual(chestWithdrawEngine.state.inventory, [{ itemId: 'wood', quantity: 1 }]);
  assert.deepEqual(chestWithdrawEngine.state.cart.inventory, [{ itemId: 'wood', quantity: 300 }],
    'carroça distante não deve ser alterada pela retirada do Baú');
  chestWithdrawEngine.stop();

  transferEngine.stop();
  engine.state.inventory = [];
  engine.buildCart();
  assert.equal(engine.state.cart.stage, 'broken', 'itens dentro da carroça não podem consertá-la');
  engine.transferCartToBag(1);
  assert.deepEqual(engine.state.inventory, [{ itemId: 'wood', quantity: 1 }], 'jogador deve retirar madeira da carroça quebrada');
  engine.transferCartToBag(0);
  assert.deepEqual(engine.state.inventory, [{ itemId: 'wood', quantity: 1 }, { itemId: 'stone', quantity: 2 }], 'jogador pode retirar itens da carroça quebrada');
  engine.state.inventory = [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON - 5 },
  ];
  engine.state.cart.inventory = [{ itemId: 'stone', quantity: 2 }];
  engine.buildCart();
  assert.equal(engine.state.cart.stage, 'broken', 'reparo deve ser recusado sem 10 algodões comuns');
  assert.deepEqual(engine.state.inventory, [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON - 5 },
  ], 'tentativa incompleta não deve consumir materiais');
  engine.state.inventory = [
    { itemId: 'wood', quantity: CART_REPAIR_WOOD },
    { itemId: 'cotton', quantity: CART_REPAIR_COTTON },
    { itemId: 'wood:legendary', quantity: 2 },
    { itemId: 'cotton:rare', quantity: 3 },
  ];
  engine.buildCart();
  assert.equal(engine.state.cart.stage, 'built', 'reparo deve aceitar 10 madeiras e 10 algodões comuns');
  assert.deepEqual(engine.state.inventory, [
    { itemId: 'wood:legendary', quantity: 2 },
    { itemId: 'cotton:rare', quantity: 3 },
  ], 'reparar deve consumir somente madeira e algodão comuns');
  assert.equal(engine.state.cart.health, 75);
  assert.deepEqual(engine.state.cart.inventory, [{ itemId: 'stone', quantity: 2 }], 'reparo não deve apagar os itens que ficaram na carroça');

  const prepareEnemyCartScenario = (following, enemyX) => {
    const testEngine = new GameEngine(() => {}, { headless: true, seed: 20261103 });
    testEngine.hordeTarget = 0;
    testEngine.state.trees = [];
    testEngine.state.rocks = [];
    testEngine.state.cottonPlants = [];
    testEngine.state.house.x = 300; testEngine.state.house.y = 300;
    testEngine.state.refinery.x = 300; testEngine.state.refinery.y = testEngine.world - 300;
    testEngine.state.tecelaria.x = testEngine.world - 300; testEngine.state.tecelaria.y = 300;
    testEngine.state.player.x = 1670;
    testEngine.state.player.y = 1460; // pés em y=1500
    testEngine.state.cart.x = 1500;
    testEngine.state.cart.y = 1500;
    testEngine.state.cart.angle = 0; // burrinho à direita, em direção ao jogador
    testEngine.state.cart.stage = 'built';
    testEngine.state.cart.health = 75;
    testEngine.state.cart.maxHealth = 75;
    testEngine.state.cart.following = following;
    testEngine.state.cart.carried = false;
    testEngine.state.enemies = [{ id: 9001, x: enemyX, y: 1500, hp: 30, hitWait: 0, wobble: 0 }];
    return testEngine;
  };

  const movingCartEngine = prepareEnemyCartScenario(true, 1540);
  movingCartEngine.randomState = 0x12345678; // valor determinístico acima do limiar de 10%
  const movingCartStartX = movingCartEngine.state.enemies[0].x;
  movingCartEngine.step(0.04);
  assert.equal(movingCartEngine.state.enemies[0].cartTarget, false, 'este slime deve permanecer no grupo de 90% focado no jogador');
  assert.equal(movingCartEngine.state.cart.health, 74, 'até um slime focado no jogador pode causar contato incidental com a carroça');
  assert.ok(movingCartEngine.state.enemies[0].x > movingCartStartX, 'slime dos 90% deve continuar se deslocando em direção ao jogador');
  movingCartEngine.stop();

  const cartTargetEngine = prepareEnemyCartScenario(true, 1540);
  cartTargetEngine.randomState = 1; // primeiro valor pseudoaleatório fica abaixo de 10%
  const cartTargetStartX = cartTargetEngine.state.enemies[0].x;
  cartTargetEngine.step(0.04);
  assert.equal(cartTargetEngine.state.enemies[0].cartTarget, true, 'um sorteio de 10% deve selecionar a carroça como alvo');
  assert.equal(cartTargetEngine.state.cart.health, 74, 'slime selecionado deve causar 1 ponto de dano ao alcançar a carroça');
  assert.ok(cartTargetEngine.state.enemies[0].x < cartTargetStartX, 'slime selecionado deve se mover em direção à carroça, não ao jogador');
  cartTargetEngine.stop();

  const cartTargetPriorityEngine = prepareEnemyCartScenario(true, 1638);
  cartTargetPriorityEngine.randomState = 1;
  const playerHealthBeforeCartTarget = cartTargetPriorityEngine.state.player.hp;
  const cartTargetPriorityStartX = cartTargetPriorityEngine.state.enemies[0].x;
  cartTargetPriorityEngine.step(0.04);
  assert.equal(cartTargetPriorityEngine.state.enemies[0].cartTarget, true, 'slime sorteado deve manter o foco na carroça mesmo ao passar perto do jogador');
  assert.equal(cartTargetPriorityEngine.state.player.hp, playerHealthBeforeCartTarget, 'slime focado na carroça não deve atacar o personagem');
  assert.ok(cartTargetPriorityEngine.state.enemies[0].x < cartTargetPriorityStartX, 'slime focado na carroça deve se afastar do jogador em direção à carroça');
  cartTargetPriorityEngine.stop();

  const probabilityProbe = new GameEngine(() => {}, { headless: true, seed: 20261104 });
  probabilityProbe.randomState = 0x12345678;
  let cartSelections = 0;
  for (let sample = 0; sample < 1000; sample++) {
    if (probabilityProbe.random() < 0.1) cartSelections += 1;
  }
  assert.ok(cartSelections >= 70 && cartSelections <= 130, 'a seleção deve ficar próxima de 10% em uma amostra de 1000 sorteios');
  probabilityProbe.stop();

  const parkedCartEngine = prepareEnemyCartScenario(false, 1540);
  parkedCartEngine.step(0.04);
  assert.equal(parkedCartEngine.state.cart.health, 75, 'carroça parada pelo botão não pode receber dano');
  parkedCartEngine.stop();

  const distantFollowingCartEngine = prepareEnemyCartScenario(true, 1540);
  distantFollowingCartEngine.randomState = 0x12345678;
  distantFollowingCartEngine.state.player.x = 2050; // jogador longe: burrinho não começa a seguir
  distantFollowingCartEngine.step(0.04);
  assert.equal(distantFollowingCartEngine.state.cart.health, 75, 'carroça em seguir, mas longe do jogador, não pode ser alvo');
  distantFollowingCartEngine.state.player.x = 1670; // aproximação ativa o deslocamento do burrinho
  distantFollowingCartEngine.state.enemies[0].x = 1540;
  distantFollowingCartEngine.state.enemies[0].cartTarget = false;
  distantFollowingCartEngine.step(0.04);
  assert.equal(distantFollowingCartEngine.state.cart.health, 74, 'ao se aproximar e o burrinho começar a seguir, a carroça volta a ser alvo secundário');
  distantFollowingCartEngine.stop();

  const playerPriorityEngine = prepareEnemyCartScenario(true, 1638);
  playerPriorityEngine.randomState = 0x12345678;
  const playerPriorityStartX = playerPriorityEngine.state.enemies[0].x;
  playerPriorityEngine.step(0.04);
  assert.equal(playerPriorityEngine.state.enemies[0].cartTarget, false, 'slime não sorteado mantém o jogador como alvo');
  assert.equal(playerPriorityEngine.state.cart.health, 75, 'quando o slime alcança o jogador, a carroça não recebe o impacto');
  assert.ok(playerPriorityEngine.state.enemies[0].x > playerPriorityStartX, 'movimento do slime deve continuar orientado ao jogador');
  assert.ok(playerPriorityEngine.state.enemies[0].hitWait > 0, 'contato com o jogador mantém o cooldown normal do slime');
  playerPriorityEngine.stop();

  const brokenCartEngine = prepareEnemyCartScenario(true, 1540);
  brokenCartEngine.state.cart.stage = 'broken';
  brokenCartEngine.state.cart.health = 0;
  brokenCartEngine.step(0.04);
  assert.equal(brokenCartEngine.state.cart.health, 0, 'carroça quebrada não pode receber novos impactos');
  brokenCartEngine.stop();

  const callEngine = new GameEngine(() => {}, { headless: true, seed: 20261208 });
  callEngine.hordeTarget = 0;
  callEngine.state.trees = []; callEngine.state.rocks = []; callEngine.state.cottonPlants = [];
  callEngine.state.house.x = 300; callEngine.state.house.y = 300;
  callEngine.state.refinery.x = 300; callEngine.state.refinery.y = callEngine.world - 300;
  callEngine.state.tecelaria.x = callEngine.world - 300; callEngine.state.tecelaria.y = 300;
  callEngine.state.player.x = callEngine.world / 2; callEngine.state.player.y = callEngine.world / 2;
  callEngine.phase = 'day'; callEngine.phaseElapsed = 0; callEngine.state.dayNight = 'day';
  const callFeetY = callEngine.state.player.y + CONFIG.player.footOffset;
  callEngine.state.cart.stage = 'built';
  callEngine.state.cart.health = callEngine.state.cart.maxHealth;
  callEngine.state.cart.following = false;
  callEngine.state.cart.carried = false;
  callEngine.state.cart.angle = 0;
  callEngine.state.cart.x = callEngine.state.player.x - CONFIG.donkey.cartDistance - 800;
  callEngine.state.cart.y = callFeetY;
  const callSounds = [];
  callEngine.onSound = event => callSounds.push(event);
  const callDonkeyStart = callEngine.state.cart.x;
  assert.equal(callEngine.callCart(), true, 'chamada distante deve ser aceita');
  assert.equal(callEngine.state.cart.following, true, 'chamada ativa o modo de acompanhamento');
  assert.equal(callSounds.filter(event => event.type === 'cartCall').length, 1, 'chamada toca um som curto');
  assert.equal(callEngine.callCart(), false, 'cooldown impede chamadas repetidas imediatas');
  assert.equal(callSounds.filter(event => event.type === 'cartCall').length, 1, 'cooldown não repete o som');
  callEngine.step(0.04);
  assert.ok(callEngine.state.cart.x > callDonkeyStart, 'chamada a 800 unidades ignora o limite de visão e move na direção do jogador');
  assert.ok(callEngine.state.cart.x - callDonkeyStart <= CONFIG.cart.unloadedPullSpeed * CONFIG.donkey.idleSpeedFactor * 0.04, 'chamada mantém o limite de velocidade normal do burrinho parado');
  for (let frame = 0; frame < Math.ceil(CONFIG.donkey.callCooldown / 0.04); frame++) callEngine.step(0.04);
  assert.equal(callEngine.callCart(), true, 'chamada pode ser repetida após 2 segundos');
  assert.equal(callSounds.filter(event => event.type === 'cartCall').length, 2, 'nova chamada após cooldown toca novamente');
  callEngine.state.cart.carried = true;
  callEngine.step(0.04);
  const carriedCartX = callEngine.state.cart.x;
  callEngine.state.cart.carried = false;
  callEngine.state.cart.following = true;
  callEngine.step(0.04);
  assert.equal(callEngine.state.cart.x, carriedCartX, 'ao carregar a carroça, o estado chamado é limpo e ela não continua vindo de longe');
  callEngine.stop();

  assert.equal(CONFIG.donkey.callCooldown, 2, 'cooldown do chamado deve ser de dois segundos');
  assert.match(appSource, /if \(k === 'y' && !e\.repeat\) \{\s*engine\.toggleCart\(\);/);
  assert.match(appSource, /cartActionVisible = state\.cart\.stage === 'built' && !state\.cart\.carried/);
  assert.match(controlsSource, /cartNeedsCall \? 'Chamar burrinho'/);
  assert.match(appSource, /cartNeedsCall=\{cartNeedsCall\}/);
  assert.match(await readFile(new URL('../src/audio/types.ts', import.meta.url), 'utf8'), /type: 'cartCall'/);
  assert.match(await readFile(new URL('../src/audio/combatSounds.ts', import.meta.url), 'utf8'), /audioManager\.register\('cartCall'/);


  const prepareCallPhaseEngine = (phase, following = false, distance = 800) => {
    const testEngine = new GameEngine(() => {}, { headless: true, seed: 20261209 });
    testEngine.hordeTarget = 0;
    testEngine.cooperativeOptions = { waitForNightRelease: true };
    testEngine.state.trees = []; testEngine.state.rocks = []; testEngine.state.cottonPlants = []; testEngine.state.vegetablePlants = [];
    testEngine.state.lake.rx = 0; testEngine.state.lake.ry = 0;
    testEngine.state.house.x = 300; testEngine.state.house.y = 300;
    testEngine.state.refinery.x = 300; testEngine.state.refinery.y = testEngine.world - 300;
    testEngine.state.tecelaria.x = testEngine.world - 300; testEngine.state.tecelaria.y = 300;
    testEngine.state.player.x = testEngine.world / 2;
    testEngine.state.player.y = testEngine.world / 2;
    testEngine.phase = phase;
    testEngine.phaseElapsed = 0;
    testEngine.state.dayNight = phase;
    testEngine.state.cart.stage = 'built';
    testEngine.state.cart.health = testEngine.state.cart.maxHealth;
    testEngine.state.cart.carried = false;
    testEngine.state.cart.following = following;
    testEngine.state.cart.angle = 0;
    testEngine.state.cart.x = testEngine.state.player.x - CONFIG.donkey.cartDistance - distance;
    testEngine.state.cart.y = testEngine.state.player.y + CONFIG.player.footOffset;
    return testEngine;
  };

  const dayCallEngine = prepareCallPhaseEngine('day');
  const dayCallSounds = [];
  dayCallEngine.onSound = event => dayCallSounds.push(event);
  assert.equal(dayCallEngine.callCart(), true, 'chamado distante durante o dia deve ser aceito');
  assert.equal(dayCallEngine.donkeyCalled, true, 'chamado diurno deve marcar donkeyCalled');
  assert.equal(dayCallEngine.state.cart.following, true, 'chamado diurno deve ativar o acompanhamento');
  const playerCallLabel = dayCallEngine.state.floatingDamage.find(label => label.label === 'Vem!');
  assert.ok(playerCallLabel, 'chamado diurno deve mostrar Vem! sobre o personagem');
  assert.equal(playerCallLabel.x, dayCallEngine.state.player.x);
  assert.equal(playerCallLabel.y, dayCallEngine.state.player.y - CONFIG.player.radius * 1.8);
  assert.equal(playerCallLabel.color, '#f5b82e');
  assert.equal(dayCallSounds.filter(event => event.type === 'cartCall').length, 1);
  let donkeyAtNeigh = null;
  let neighLabel = null;
  for (let frame = 0; frame < 25 && !neighLabel; frame++) {
    donkeyAtNeigh = {
      x: dayCallEngine.state.cart.x + Math.cos(dayCallEngine.state.cart.angle) * CONFIG.donkey.cartDistance,
      y: dayCallEngine.state.cart.y + Math.sin(dayCallEngine.state.cart.angle) * CONFIG.donkey.cartDistance,
    };
    dayCallEngine.step(0.04);
    neighLabel = dayCallEngine.state.floatingDamage.find(label => label.label === 'Iiirrr!') ?? null;
  }
  assert.ok(neighLabel, 'após 0,7 s o burrinho deve relinchar');
  assert.ok(donkeyAtNeigh, 'posição do burrinho deve ser capturada no frame do relincho');
  assert.equal(neighLabel.x, donkeyAtNeigh.x, 'relincho deve aparecer sobre a posição do burrinho no frame em que dispara');
  assert.equal(neighLabel.y, donkeyAtNeigh.y - 42);
  assert.equal(neighLabel.color, '#d7b66e');
  dayCallEngine.stop();

  const nightCallEngine = prepareCallPhaseEngine('night');
  const nightCallSounds = [];
  nightCallEngine.onSound = event => nightCallSounds.push(event);
  const nightCartStart = { x: nightCallEngine.state.cart.x, y: nightCallEngine.state.cart.y };
  assert.equal(nightCallEngine.callCart(), false, 'chamado distante durante a noite deve ser recusado');
  assert.equal(nightCallEngine.donkeyCalled, false, 'chamado noturno não deve marcar donkeyCalled');
  assert.equal(nightCallEngine.state.cart.following, false, 'chamado noturno não deve alterar following');
  assert.equal(nightCallEngine.callCart(), false, 'cooldown deve bloquear uma segunda chamada noturna imediata');
  assert.equal(nightCallSounds.filter(event => event.type === 'cartCall').length, 1, 'segunda chamada bloqueada não deve repetir o som');
  assert.equal(nightCallEngine.donkeyCallCooldownUntil, nightCallEngine.elapsed + CONFIG.donkey.callCooldown, 'chamado noturno deve aplicar cooldown');
  assert.equal(nightCallSounds.filter(event => event.type === 'cartCall').length, 1, 'chamado noturno deve tocar cartCall');
  const nightPlayerLabel = nightCallEngine.state.floatingDamage.find(label => label.label === 'Vem!');
  assert.ok(nightPlayerLabel, 'chamado noturno deve mostrar Vem! sobre o personagem');
  assert.equal(nightPlayerLabel.x, nightCallEngine.state.player.x);
  assert.equal(nightPlayerLabel.y, nightCallEngine.state.player.y - CONFIG.player.radius * 1.8);
  for (let frame = 0; frame < 125; frame++) nightCallEngine.step(0.04);
  assert.deepEqual({ x: nightCallEngine.state.cart.x, y: nightCallEngine.state.cart.y }, nightCartStart, 'chamado noturno não deve mover a carroça em 5 segundos');
  assert.equal(nightCallEngine.donkeyCalled, false);
  assert.equal(nightCallEngine.state.floatingDamage.some(label => label.label === 'Iiirrr!'), false, 'chamado noturno nunca deve gerar relincho');
  assert.equal(nightCallSounds.filter(event => event.type === 'cartCall').length, 1, 'cooldown noturno deve impedir outro som imediato');
  nightCallEngine.stop();

  const duskCancelEngine = prepareCallPhaseEngine('day');
  assert.equal(duskCancelEngine.callCart(), true);
  assert.ok(duskCancelEngine.donkeyNeighAt !== null, 'chamado diurno deve agendar relincho');
  const duskCartStart = { x: duskCancelEngine.state.cart.x, y: duskCancelEngine.state.cart.y };
  duskCancelEngine.phase = 'night';
  duskCancelEngine.state.dayNight = 'night';
  duskCancelEngine.step(0.04);
  assert.equal(duskCancelEngine.donkeyCalled, false, 'anoitecer deve cancelar chamado em andamento');
  assert.equal(duskCancelEngine.donkeyNeighAt, null, 'anoitecer deve limpar relincho pendente');
  assert.deepEqual({ x: duskCancelEngine.state.cart.x, y: duskCancelEngine.state.cart.y }, duskCartStart, 'burrinho chamado não pode continuar avançando após anoitecer');
  assert.equal(duskCancelEngine.state.floatingDamage.some(label => label.label === 'Iiirrr!'), false);
  duskCancelEngine.stop();

  const nightFollowingNearEngine = prepareCallPhaseEngine('night', true, 100);
  const nearFollowingStart = nightFollowingNearEngine.state.cart.x;
  nightFollowingNearEngine.step(0.04);
  assert.ok(nightFollowingNearEngine.state.cart.x > nearFollowingStart, 'à noite, burrinho já seguindo deve continuar dentro da visionRange');
  nightFollowingNearEngine.stop();

  const nightFollowingFarEngine = prepareCallPhaseEngine('night', true, CONFIG.donkey.visionRange + 50);
  nightFollowingFarEngine.donkeySpeed = 20;
  const farFollowingStart = { x: nightFollowingFarEngine.state.cart.x, y: nightFollowingFarEngine.state.cart.y };
  nightFollowingFarEngine.step(0.04);
  assert.deepEqual({ x: nightFollowingFarEngine.state.cart.x, y: nightFollowingFarEngine.state.cart.y }, farFollowingStart, 'à noite, burrinho já seguindo deve parar fora da visionRange');
  assert.equal(nightFollowingFarEngine.state.cart.moving, false, 'à noite fora da visionRange deve indicar parado mesmo com velocidade residual');
  nightFollowingFarEngine.stop();


  assert.equal(dayCallEngine.state.cart.moving, true, 'chamado diurno em deslocamento deve marcar moving');
  const stoppedMovingEngine = prepareCallPhaseEngine('day', false, 800);
  assert.equal(stoppedMovingEngine.state.cart.moving, false, 'burrinho parado deve iniciar com moving false');
  stoppedMovingEngine.step(0.04);
  assert.equal(stoppedMovingEngine.state.cart.moving, false, 'burrinho parado deve manter moving false');
  stoppedMovingEngine.stop();

  const hysteresisEngine = prepareCallPhaseEngine('day', false, 800);
  hysteresisEngine.donkeySpeed = 7;
  hysteresisEngine.updateDonkeyMoving();
  assert.equal(hysteresisEngine.state.cart.moving, true, 'velocidade acima de 6 px/s deve ligar moving');
  hysteresisEngine.donkeySpeed = 0;
  hysteresisEngine.elapsed = 0.39;
  hysteresisEngine.updateDonkeyMoving();
  assert.equal(hysteresisEngine.state.cart.moving, true, 'histerese deve manter moving por 0,4 s simulados');
  hysteresisEngine.elapsed = 0.41;
  hysteresisEngine.updateDonkeyMoving();
  assert.equal(hysteresisEngine.state.cart.moving, false, 'histerese deve desligar moving após 0,4 s');
  hysteresisEngine.stop();

  const arrivalEngine = prepareCallPhaseEngine('day', true, CONFIG.donkey.playerStopDistance + 100);
  arrivalEngine.donkeySpeed = 30;
  let arrivalDetected = false;
  for (let frame = 0; frame < 150; frame++) {
    arrivalEngine.step(0.04);
    const donkeyX = arrivalEngine.state.cart.x + Math.cos(arrivalEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
    const donkeyY = arrivalEngine.state.cart.y + Math.sin(arrivalEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
    const feet = { x: arrivalEngine.state.player.x, y: arrivalEngine.state.player.y + CONFIG.player.footOffset };
    if (Math.hypot(feet.x - donkeyX, feet.y - donkeyY) <= CONFIG.donkey.playerStopDistance) {
      arrivalDetected = true;
      for (let settleFrame = 0; settleFrame < 13 && arrivalEngine.state.cart.moving; settleFrame++) arrivalEngine.step(0.04);
      assert.equal(arrivalEngine.state.cart.moving, false, 'ao chegar ao jogador o burrinho deve indicar parado em até 0,5 s');
      break;
    }
  }
  assert.equal(arrivalDetected, true, 'o cenário deve alcançar a distância de parada em tempo simulado');
  arrivalEngine.stop();

  const stalledMovingEngine = prepareCallPhaseEngine('day', true, 800);
  stalledMovingEngine.donkeySpeed = 20;
  stalledMovingEngine.donkeyStalled = true;
  stalledMovingEngine.donkeyStallDistance = 800;
  stalledMovingEngine.step(0.04);
  assert.equal(stalledMovingEngine.state.cart.moving, false, 'burrinho preso deve indicar parado imediatamente');
  stalledMovingEngine.stop();

  const carriedMovingEngine = prepareCallPhaseEngine('day', true, 800);
  carriedMovingEngine.donkeySpeed = 20;
  carriedMovingEngine.state.cart.carried = true;
  carriedMovingEngine.step(0.04);
  assert.equal(carriedMovingEngine.state.cart.moving, false, 'carroça carregada deve indicar parado');
  carriedMovingEngine.stop();

  const brokenMovingEngine = prepareCallPhaseEngine('day', true, 800);
  brokenMovingEngine.donkeySpeed = 20;
  brokenMovingEngine.state.cart.stage = 'broken';
  brokenMovingEngine.step(0.04);
  assert.equal(brokenMovingEngine.state.cart.moving, false, 'carroça quebrada deve indicar parado');
  brokenMovingEngine.stop();

  const nightMovingEngine = prepareCallPhaseEngine('night', true, CONFIG.donkey.visionRange + 50);
  nightMovingEngine.donkeySpeed = 20;
  nightMovingEngine.step(0.04);
  assert.equal(nightMovingEngine.state.cart.moving, false, 'à noite fora da visionRange deve indicar parado');
  nightMovingEngine.stop();


  const nightStoppedOutsideEngine = prepareCallPhaseEngine('night', false, CONFIG.donkey.visionRange + 50);
  nightStoppedOutsideEngine.donkeySpeed = 20;
  nightStoppedOutsideEngine.step(0.04);
  assert.equal(nightStoppedOutsideEngine.state.cart.moving, false, 'à noite fora da visão deve permanecer vermelho mesmo quando following já está desligado');
  nightStoppedOutsideEngine.stop();

  const arrivedStoppedEngine = prepareCallPhaseEngine('day', false, CONFIG.donkey.playerStopDistance - 1);
  arrivedStoppedEngine.donkeySpeed = 20;
  arrivedStoppedEngine.step(0.04);
  assert.equal(arrivedStoppedEngine.state.cart.moving, false, 'proximidade do jogador deve prevalecer sobre a histerese mesmo com following desligado');
  arrivedStoppedEngine.stop();

  assert.equal(CONFIG.donkey.ghostProgressPx, 8);
  assert.equal(CONFIG.donkey.ghostStuckSeconds, 3);
  assert.equal(CONFIG.donkey.ghostVisibilityMargin, 120);

  const ghostEngine = prepareCallPhaseEngine('day', true, 1900);
  ghostEngine.donkeyCalled = true;
  ghostEngine.state.player.x = 3000;
  ghostEngine.state.player.y = 1900;
  ghostEngine.state.cart.x = 1040;
  ghostEngine.state.cart.y = 1940;
  ghostEngine.state.cart.angle = 0;
  ghostEngine.state.house.x = 1500;
  ghostEngine.state.house.y = 1940;
  ghostEngine.state.house.built = true;
  ghostEngine.state.player.moving = true;
  for (let frame = 0; frame < 90; frame++) {
    ghostEngine.state.player.x += 87 * 0.04;
    ghostEngine.updateDonkeyCart(0.04);
  }
  assert.ok(ghostEngine.ghostDonkeyEntriesForTests > 0, 'carroça sem progresso por 3 s fora da visão deve entrar em modo fantasma mesmo com jogador andando');
  assert.equal(ghostEngine.state.cart.moving, true, 'modo fantasma deve manter indicador da carroça em movimento/verde');
  for (let frame = 0; frame < 700; frame++) ghostEngine.updateDonkeyCart(0.04);
  const ghostArrivalDonkeyX = ghostEngine.state.cart.x + Math.cos(ghostEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
  const ghostArrivalDonkeyY = ghostEngine.state.cart.y + Math.sin(ghostEngine.state.cart.angle) * CONFIG.donkey.cartDistance;
  assert.ok(Math.hypot(ghostEngine.state.player.x - ghostArrivalDonkeyX, ghostEngine.state.player.y + CONFIG.player.footOffset - ghostArrivalDonkeyY)
    <= CONFIG.donkey.playerStopDistance + 5, 'após destravar, carroça deve alcançar o jogador dentro do tempo de travessia');
  ghostEngine.stop();

  const visibleGhostEngine = prepareCallPhaseEngine('day', true, 500);
  visibleGhostEngine.donkeyCalled = true;
  visibleGhostEngine.state.player.x = 2600;
  visibleGhostEngine.state.player.y = 1900;
  visibleGhostEngine.state.cart.x = 2040;
  visibleGhostEngine.state.cart.y = 1940;
  visibleGhostEngine.state.cart.angle = 0;
  visibleGhostEngine.state.house.x = 2300;
  visibleGhostEngine.state.house.y = 1940;
  visibleGhostEngine.state.house.built = true;
  visibleGhostEngine.state.player.moving = true;
  for (let frame = 0; frame < 100; frame++) visibleGhostEngine.updateDonkeyCart(0.04);
  assert.equal(visibleGhostEngine.ghostDonkeyEntriesForTests, 0, 'carroça dentro da área visível nunca deve entrar em modo fantasma');
  assert.equal(visibleGhostEngine.donkeyGhostModeForTests, false);
  visibleGhostEngine.stop();

  const nightGhostEngine = prepareCallPhaseEngine('night', true, CONFIG.donkey.visionRange + 50);
  nightGhostEngine.donkeySpeed = 0;
  for (let frame = 0; frame < 100; frame++) nightGhostEngine.updateDonkeyCart(0.04);
  assert.equal(nightGhostEngine.ghostDonkeyEntriesForTests, 0, 'parada noturna além da visionRange não pode ativar modo fantasma');
  assert.equal(nightGhostEngine.donkeyGhostModeForTests, false);
  nightGhostEngine.stop();

  const intentionalStopGhostEngine = prepareCallPhaseEngine('day', true, 800);
  intentionalStopGhostEngine.donkeyCalled = true;
  intentionalStopGhostEngine.donkeyStalled = true;
  intentionalStopGhostEngine.donkeyStallDistance = 800;
  for (let frame = 0; frame < 100; frame++) intentionalStopGhostEngine.updateDonkeyCart(0.04);
  assert.equal(intentionalStopGhostEngine.ghostDonkeyEntriesForTests, 0, 'parada intencional já existente não pode ativar modo fantasma');
  intentionalStopGhostEngine.stop();

  const exitGhostEngine = prepareCallPhaseEngine('day', true, 1900);
  exitGhostEngine.donkeyCalled = true;
  exitGhostEngine.state.player.x = 3000;
  exitGhostEngine.state.player.y = 1900;
  exitGhostEngine.state.cart.x = 1040;
  exitGhostEngine.state.cart.y = 1940;
  exitGhostEngine.state.cart.angle = 0;
  exitGhostEngine.state.house.x = 1500;
  exitGhostEngine.state.house.y = 1940;
  exitGhostEngine.state.house.built = true;
  exitGhostEngine.state.player.moving = true;
  for (let frame = 0; frame < 90; frame++) {
    exitGhostEngine.state.player.x += 87 * 0.04;
    exitGhostEngine.updateDonkeyCart(0.04);
  }
  assert.equal(exitGhostEngine.donkeyGhostModeForTests, true, 'fixture deve entrar no modo fantasma antes de testar a saída');
  exitGhostEngine.state.cart.x = exitGhostEngine.state.player.x - CONFIG.donkey.cartDistance - 100;
  exitGhostEngine.state.cart.y = exitGhostEngine.state.player.y + CONFIG.player.footOffset;
  exitGhostEngine.state.cart.angle = 0;
  exitGhostEngine.updateDonkeyCart(0.04);
  assert.equal(exitGhostEngine.donkeyGhostModeForTests, false, 'ao entrar na área visível deve sair imediatamente do modo fantasma');
  exitGhostEngine.stop();

  const controlsSourceForMoving = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
  const appSourceForMoving = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const styleSourceForMoving = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(controlsSourceForMoving, /cartMoving\s*\?\s*'game-action-status is-moving'\s*:\s*'game-action-status is-stopped'/);
  assert.match(appSourceForMoving, /cartMoving=\{state\.cart\.moving\}/);
  assert.match(styleSourceForMoving, /game-action-status\.is-moving\{background:#7bd65a\}/);
  assert.match(styleSourceForMoving, /game-action-status\.is-stopped\{background:#ff6b5e\}/);
  assert.doesNotMatch(controlsSourceForMoving, /className=\{cartFollowing\s*\?/);

  console.log('OK: durabilidade, reparo, inventário, seguir/parar, chamado a distância, cooldown, som, obstáculos, velocidade/proficiência, vínculo rígido e alvos 90/10 dos slimes.');
} finally {
  await server.close();
}
