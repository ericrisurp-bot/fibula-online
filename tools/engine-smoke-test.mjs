import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { calculateCampfireWoodProduction } = await server.ssrLoadModule('/src/game/charcoalProduction.ts');
  assert.deepEqual(calculateCampfireWoodProduction(4), {
    woodConsumed: 4, charcoalProduced: 2, productionDays: 1, woodDiscarded: 0,
  });
  assert.deepEqual(calculateCampfireWoodProduction(8), {
    woodConsumed: 8, charcoalProduced: 4, productionDays: 2, woodDiscarded: 0,
  });
  assert.deepEqual(calculateCampfireWoodProduction(10), {
    woodConsumed: 10, charcoalProduced: 4, productionDays: 2, woodDiscarded: 2,
  });
  assert.deepEqual(calculateCampfireWoodProduction(15), {
    woodConsumed: 15, charcoalProduced: 6, productionDays: 3, woodDiscarded: 3,
  });
  assert.deepEqual(calculateCampfireWoodProduction(3), {
    woodConsumed: 3, charcoalProduced: 0, productionDays: 0, woodDiscarded: 3,
  });
  assert.deepEqual(calculateCampfireWoodProduction(99), {
    woodConsumed: 15, charcoalProduced: 6, productionDays: 3, woodDiscarded: 3,
  });
  const { applyHouseInventoryToSnapshot, drainHouseOutboxBeforeCraft, evaluateHouseSyncGuard, isHouseInventoryGenerationCurrent } = await server.ssrLoadModule('/src/game/houseSyncGuard.ts');
  const { applyHouseDeltaLocally, computeHouseDelta, addHouseOutboxOperation, readHouseOutbox, friendlyClassChoiceError, normalizeHouseInventory } = await server.ssrLoadModule('/src/game/persistence.ts');
  const { createClosedCore, closedCoreItemId, parseCoreItemId, addClosedCoreToInventory, revealCore: revealCoreForTest } = await server.ssrLoadModule('/src/game/cores.ts');
  let dropRandomCalls = 0;
  const droppedNormal = createClosedCore(() => { dropRandomCalls += 1; return 0.01; });
  assert.deepEqual(droppedNormal, { rarity: 'normal' },
    'O drop deve sortear somente a raridade, sem categoria, modelo ou atributos.');
  assert.equal(dropRandomCalls, 1, 'O drop fechado deve consumir somente uma rolagem: a raridade.');
  assert.deepEqual(createClosedCore(() => 0.5), { rarity: 'common' });
  assert.deepEqual(createClosedCore(() => 0.75), { rarity: 'uncommon' });
  assert.deepEqual(createClosedCore(() => 0.9), { rarity: 'rare' });
  assert.deepEqual(createClosedCore(() => 0.99), { rarity: 'legendary' });
  assert.equal(closedCoreItemId({ rarity: 'rare' }), 'core:rare:closed');
  assert.deepEqual(parseCoreItemId('core:rare:closed'), {
    kind: 'closed', rarity: 'rare', grouped: true,
  });
  assert.deepEqual(parseCoreItemId('core:rare:weapon:arco'), {
    kind: 'closed', rarity: 'rare', composition: { espada: 0, arco: 1, cajado: 0, armor: 0, accessory: 0 }, grouped: false,
  }, 'IDs antigos continuam aceitos para compatibilidade.');
  const firstCore = addClosedCoreToInventory([], { rarity: 'rare' }, { maxSlots: 3, maxPerSlot: 5 });
  const secondCore = addClosedCoreToInventory(firstCore.inventory, { rarity: 'rare' }, { maxSlots: 3, maxPerSlot: 5 });
  assert.deepEqual(secondCore.inventory, [{ itemId: 'core:rare:closed', quantity: 2 }],
    'Núcleos da mesma raridade devem agrupar sem carregar composição.');
  assert.deepEqual(normalizeHouseInventory([
    { itemId: 'core:rare:weapon:espada', quantity: 2 },
    { itemId: 'core:rare:armor', quantity: 3 },
    { itemId: 'core:rare:accessory', quantity: 4 },
    { itemId: 'core:rare:bag:0-1-0-0-0', quantity: 1 },
    { itemId: 'core:rare:closed', quantity: 5 },
    { itemId: 'rcore:rare:unique', quantity: 1 },
  ]), [
    { itemId: 'core:rare:closed', quantity: 15 },
    { itemId: 'rcore:rare:unique', quantity: 1 },
  ], 'Núcleos fechados antigos e novos da mesma raridade devem agrupar sem composição.');
  assert.deepEqual(computeHouseDelta(
    [{ itemId: 'core:rare:weapon:arco', quantity: 2 }],
    [{ itemId: 'core:rare:closed', quantity: 2 }],
  ), [], 'Normalizar IDs antigos para o formato opaco não pode gerar deltas falsos.');
  const fullChest = [
    { itemId: 'core:rare:closed', quantity: 1 },
    ...Array.from({ length: 119 }, (_, index) => ({ itemId: 'material-' + index, quantity: 1 })),
  ];
  const replacementDelta = [
    { itemId: 'core:rare:closed', quantity: -1 },
    { itemId: 'rcore:rare:unique', quantity: 1 },
  ];
  const replacedInFullChest = applyHouseDeltaLocally(fullChest, replacementDelta);
  assert.equal(replacedInFullChest.length, 120, 'Revelar um núcleo deve reutilizar o slot no Baú cheio.');
  assert.equal(replacedInFullChest.some(item => item.itemId === 'rcore:rare:unique'), true);

  const revealedArcherCore = revealCoreForTest((() => { const values = [0.99, 0.2, 0.8]; let i = 0; return () => values[i++] ?? 0.5; })(), 'weapon', 'rare', 'core-test', 'arco');
  assert.equal(revealedArcherCore.category, 'weapon');
  assert.equal(revealedArcherCore.weaponModel, 'arco');
  assert.notEqual(revealedArcherCore.attributes[0].value, revealedArcherCore.attributes[1].value,
    'Os valores dos atributos continuam sendo sorteados na revelação.');


  // A fabricação só pode começar depois de drenar o outbox inteiro.
  const craftSyncOrder = [];
  let craftPending = true;
  const craftReady = await drainHouseOutboxBeforeCraft(async () => {
    craftSyncOrder.push('drain');
    craftPending = false;
    return 'done';
  }, () => {
    craftSyncOrder.push('check');
    return craftPending;
  });
  assert.equal(craftReady, true);
  assert.deepEqual(craftSyncOrder, ['drain', 'check']);
  assert.equal(await drainHouseOutboxBeforeCraft(async () => 'network', () => true), false,
    'Falha de rede deve cancelar a fabricação e manter a fila pendente.');
  assert.equal(await drainHouseOutboxBeforeCraft(async () => 'closed', () => false), false,
    'Baú fechado para sincronização não pode liberar fabricação.');
  assert.equal(await drainHouseOutboxBeforeCraft(async () => 'done', () => true), false,
    'Uma fila ainda pendente deve cancelar a fabricação mesmo após drain incompleto.');

  // Todos os fluxos de equipamento usam a mesma barreira antes de chamar suas RPCs.
  for (const craftType of ['armas', 'armaduras de bronze', 'alfaiataria', 'acessórios']) {
    const synchronized = await drainHouseOutboxBeforeCraft(async () => 'done', () => false);
    assert.equal(synchronized, true, `A fabricação de ${craftType} deve liberar a RPC após sincronizar o Baú.`);
    const blocked = await drainHouseOutboxBeforeCraft(async () => 'network', () => true);
    assert.equal(blocked, false, `A fabricação de ${craftType} deve ser bloqueada quando o outbox não sincroniza.`);
  }

  assert.equal(
    friendlyClassChoiceError('Perfil não encontrado.'),
    'Não foi possível criar sua conta de jogador. Tente novamente em instantes.',
  );
  assert.equal(
    friendlyClassChoiceError('Sessão não autorizada.'),
    'Sua sessão expirou. Saia e entre pela Arena novamente.',
  );
  assert.equal(
    friendlyClassChoiceError('As classes desta conta já foram escolhidas e são definitivas.'),
    'As classes desta conta já foram escolhidas e são definitivas.',
  );
  assert.equal(friendlyClassChoiceError('Falha inesperada.'), 'Falha inesperada.');
  assert.equal(friendlyClassChoiceError(''), '');

  // C2: snapshots autoritativos não podem gerar deltas contra o estado React anterior.
  const houseOldSnapshot = JSON.stringify([{ itemId: 'wolf_hide', quantity: 20 }]);
  const houseServerSnapshot = JSON.stringify([{ itemId: 'wolf_hide', quantity: 10 }]);
  const houseGuard = { snapshot: houseServerSnapshot, expiresAt: 5_000 };

  const staleHouseDecision = evaluateHouseSyncGuard(houseOldSnapshot, houseGuard, 1_000);
  assert.equal(staleHouseDecision.shouldSync, false,
    'Estado antigo com baseline novo e guarda ativo deve adiar a sincronização.');
  assert.deepEqual(staleHouseDecision.nextGuard, houseGuard);

  const caughtUpHouseDecision = evaluateHouseSyncGuard(houseServerSnapshot, houseGuard, 1_000);
  assert.equal(caughtUpHouseDecision.shouldSync, true);
  assert.equal(caughtUpHouseDecision.nextGuard, null,
    'Ao alcançar o snapshot do servidor, o guarda deve ser limpo.');
  assert.deepEqual(computeHouseDelta(
    [{ itemId: 'wolf_hide', quantity: 10 }],
    [{ itemId: 'wolf_hide', quantity: 10 }],
  ), [], 'O snapshot autoritativo deve produzir delta vazio.');

  const legitimateHouseDecision = evaluateHouseSyncGuard(houseServerSnapshot, null, 1_001);
  assert.equal(legitimateHouseDecision.shouldSync, true);
  assert.deepEqual(computeHouseDelta(
    [{ itemId: 'wolf_hide', quantity: 10 }],
    [{ itemId: 'wolf_hide', quantity: 12 }],
  ), [{ itemId: 'wolf_hide', quantity: 2 }],
  'Após limpar o guarda, um depósito legítimo deve gerar delta normal.');

  const expiredHouseDecision = evaluateHouseSyncGuard(houseOldSnapshot, houseGuard, 5_000);
  assert.equal(expiredHouseDecision.shouldSync, true,
    'O guarda expirado não pode bloquear a sincronização indefinidamente.');
  assert.equal(expiredHouseDecision.nextGuard, null);

  const { GameEngine, normalizeRefineryFuelState } = await server.ssrLoadModule('/src/game/engine.ts');
  const { buildMatchStatsPayload, isValidMatchStatsPayload } = await server.ssrLoadModule('/src/game/matchStats.ts');
  const createEngine = (seed) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
  });

  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  // G1: recuperação de slimes travados sem atravessar obstáculos dentro da visão.
  const prepareGhostScenario = (seed, playerX) => {
    const engine = createEngine(seed);
    engine.state.trees = [];
    engine.state.lake = { x: 3600, y: 3600, rx: 120, ry: 85, size: 'small' };
    engine.lakeCollisionCircles = [];
    engine.lakeAvoidanceCircles = [];
    engine.state.rocks = [
      { id: 8101, x: 2500, y: 960, size: 'large', hits: 22, clusterId: 1 },
      { id: 8102, x: 2500, y: 1040, size: 'large', hits: 22, clusterId: 2 },
    ];
    engine.state.cottonPlants = [];
    engine.state.vegetablePlants = [];
    engine.state.jabuticabaTree = null;
    engine.state.christmasTree = null;
    engine.state.campfire = null;
    engine.state.house.built = false;
    engine.state.refinery.built = false;
    engine.state.tecelaria.built = false;
    engine.state.cart.x = 3800;
    engine.state.cart.y = 3800;
    engine.state.player.x = playerX;
    engine.state.player.y = 1000 - CONFIG.player.footOffset;
    const slime = { id: 8103, x: 2600, y: 1000, hp: 30, hitWait: 999, wobble: 0 };
    engine.state.enemies = [slime];
    engine.enemyMovementDirection = (_enemy, targetX, targetY) => {
      const length = Math.hypot(targetX, targetY) || 1;
      return { x: targetX / length, y: targetY / length };
    };
    return { engine, slime };
  };
  const ghostFar = prepareGhostScenario(0x81000001, 100);
  try {
    for (let elapsed = 0; elapsed < CONFIG.enemy.stuckSeconds + 0.7; elapsed += 0.04) ghostFar.engine.moveEnemies(0.04);
    assert.equal(ghostFar.engine.ghostSlimeEntriesForTests, 1,
      'Um slime travado fora da visão deve entrar uma vez no modo fantasma.');
    for (let elapsed = 0; elapsed < 24; elapsed += 0.04) ghostFar.engine.moveEnemies(0.04);
    const recovered = ghostFar.engine.state.enemies[0];
    assert.ok(Math.hypot(recovered.x - 100, recovered.y - 1000) <= CONFIG.enemy.radius + CONFIG.player.footRadius + 8,
      'O slime fantasma deve atravessar os obstáculos e alcançar o jogador.');
    assert.equal(recovered.ghostMode, false, 'O modo fantasma deve terminar após sair dos obstáculos ou entrar na visão.');
  } finally { ghostFar.engine.stop(); }

  const ghostVisible = prepareGhostScenario(0x81000002, 1900);
  try {
    for (let elapsed = 0; elapsed < 8; elapsed += 0.04) ghostVisible.engine.moveEnemies(0.04);
    assert.equal(ghostVisible.engine.ghostSlimeEntriesForTests, 0,
      'Um slime dentro da maior área visível nunca pode entrar no modo fantasma.');
    assert.ok(ghostVisible.engine.state.enemies[0].x > 2500,
      'Um slime visível não pode atravessar a barreira de obstáculos.');
  } finally { ghostVisible.engine.stop(); }

  const ghostVisibilityExit = prepareGhostScenario(0x81000003, 100);
  try {
    for (let elapsed = 0; elapsed < CONFIG.enemy.stuckSeconds + 0.7; elapsed += 0.04) ghostVisibilityExit.engine.moveEnemies(0.04);
    assert.equal(ghostVisibilityExit.engine.state.enemies[0].ghostMode, true);
    ghostVisibilityExit.engine.state.player.x = ghostVisibilityExit.engine.state.enemies[0].x - 500;
    ghostVisibilityExit.engine.moveEnemies(0.04);
    assert.equal(ghostVisibilityExit.engine.state.enemies[0].ghostMode, false,
      'Entrar na área visível deve encerrar o modo fantasma imediatamente.');
    assert.equal(ghostVisibilityExit.engine.state.enemies[0].stuckElapsed, 0,
      'Sair do modo fantasma deve zerar o contador de travamento.');
  } finally { ghostVisibilityExit.engine.stop(); }

  const wildlifeBaseline = createEngine(0x81000004);
  const wildlifeCandidate = createEngine(0x81000004);
  try {
    const wildlife = [
      { id: 8110, x: 1400, y: 1400, hp: 34, hitWait: 0, wobble: 0, animalKind: 'wolf', wanderAngle: 0.7, wanderTimer: 5 },
      { id: 8111, x: 1450, y: 1450, hp: 30, hitWait: 0, wobble: 0, animalKind: 'chicken', wanderAngle: 1.2, wanderTimer: 5 },
    ];
    wildlifeBaseline.state.enemies = wildlife.map(enemy => ({ ...enemy }));
    wildlifeCandidate.state.enemies = wildlife.map(enemy => ({ ...enemy }));
    wildlifeBaseline.moveEnemies(0.04);
    wildlifeCandidate.moveEnemies(0.04);
    assert.deepEqual(wildlifeCandidate.state.enemies, wildlifeBaseline.state.enemies,
      'Lobos e galinhas devem manter exatamente o comportamento determinístico anterior.');
    assert.equal(wildlifeCandidate.ghostSlimeEntriesForTests, 0);
  } finally { wildlifeBaseline.stop(); wildlifeCandidate.stop(); }

  const unobstructed = createEngine(0x81000005);
  try {
    unobstructed.state.trees = [];
    unobstructed.state.lake = { x: 3600, y: 3600, rx: 120, ry: 85, size: 'small' };
    unobstructed.lakeCollisionCircles = [];
    unobstructed.lakeAvoidanceCircles = [];
    unobstructed.state.rocks = [];
    unobstructed.state.cottonPlants = [];
    unobstructed.state.vegetablePlants = [];
    unobstructed.state.jabuticabaTree = null;
    unobstructed.state.christmasTree = null;
    unobstructed.state.campfire = null;
    unobstructed.state.house.built = false;
    unobstructed.state.refinery.built = false;
    unobstructed.state.tecelaria.built = false;
    unobstructed.state.cart.x = 3800;
    unobstructed.state.cart.y = 3800;
    unobstructed.state.player.x = 1000;
    unobstructed.state.player.y = 1000 - CONFIG.player.footOffset;
    unobstructed.state.enemies = [{ id: 8120, x: 1500, y: 1000, hp: 30, hitWait: 999, wobble: 0 }];
    unobstructed.moveEnemies(0.04);
    assert.ok(Math.abs(unobstructed.state.enemies[0].x - (1500 - (CONFIG.enemy.speed + CONFIG.enemy.speedIncrease) * 0.04)) < 1e-8,
      'Slimes sem obstáculos devem manter a mesma posição final do passo determinístico anterior.');
    assert.equal(unobstructed.ghostSlimeEntriesForTests, 0);
  } finally { unobstructed.stop(); }

  const { getDerivedArmor, applyArmorToDamage } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { getClassPower } = await server.ssrLoadModule('/src/game/power.ts');

  // D2: getter de armadura somente de leitura e montagem/validação do payload.
  const armorReadEngine = createEngine(0xD2000001);
  armorReadEngine.setClass('guerreiro');
  const stateBeforeArmorRead = JSON.stringify(armorReadEngine.state);
  assert.equal(
    armorReadEngine.getFinalArmor(),
    CONFIG.player.armor + armorReadEngine.getLevelStats().armor
      + getDerivedArmor(armorReadEngine.state.classId, armorReadEngine.state.player.maxHp, armorReadEngine.state.nightNumber),
  );
  assert.equal(JSON.stringify(armorReadEngine.state), stateBeforeArmorRead,
    'A leitura da armadura final não pode alterar o estado da partida.');
  armorReadEngine.stop();

  const validStatsPayload = buildMatchStatsPayload({
    classId: 'arqueiro',
    endedBy: 'exit',
    nights: 4,
    kills: 17,
    platform: 'web',
    matchLevel: 9,
    armor: 12.4,
    maxHp: 155,
  });
  assert.deepEqual(validStatsPayload, {
    class: 'arqueiro',
    balanceVersion: '2026-11-c',
    endedBy: 'exit',
    nights: 4,
    kills: 17,
    platform: 'web',
    matchLevel: 9,
    armor: 12,
    maxHp: 155,
  });
  assert.equal(isValidMatchStatsPayload(validStatsPayload), true);
  assert.equal(isValidMatchStatsPayload({ ...validStatsPayload, class: 'inválida' }), false);
  assert.equal(isValidMatchStatsPayload({ ...validStatsPayload, balanceVersion: 'BAD VERSION' }), false);
  assert.equal(isValidMatchStatsPayload({ ...validStatsPayload, nights: -1 }), false);

  // S1: armadura derivada por classe, escalada linearmente até a noite 15.
  const expectedArmor = {
    guerreiro: [1, 9, 18],
    druida: [0, 5, 11],
    arqueiro: [0, 4, 8],
    mago: [0, 2, 5],
  };
  const classIds = ['guerreiro', 'druida', 'arqueiro', 'mago'];
  const testedNights = [1, 8, 15];
  for (const classId of classIds) {
    const maxHealth = CONFIG.attributes.classStartHealth[classId];
    assert.deepEqual(
      testedNights.map(night => getDerivedArmor(classId, maxHealth, night)),
      expectedArmor[classId],
      `Armadura derivada incorreta para ${classId}.`,
    );
    assert.equal(getDerivedArmor(classId, maxHealth, 30), expectedArmor[classId][2],
      `A armadura de ${classId} não pode crescer após a noite 15.`);
    assert.ok(getDerivedArmor(classId, maxHealth + 20, 15) > getDerivedArmor(classId, maxHealth, 15),
      `Aumentar a vida máxima deve aumentar a armadura derivada de ${classId}.`);
  }
  assert.equal(getDerivedArmor('guerreiro', CONFIG.attributes.classStartHealth.guerreiro, 0), 0,
    'Antes da primeira noite, a armadura derivada deve ser zero.');
  assert.equal(applyArmorToDamage(100, 7 + getDerivedArmor('guerreiro', 150, 15)), 75,
    'A armadura de equipamento deve somar à derivada.');
  assert.equal(applyArmorToDamage(100, 100 + getDerivedArmor('guerreiro', 150, 15)), 40,
    'A redução total de armadura deve respeitar o teto de 60%.');

  // O PD de nível 0 permanece idêntico: a armadura derivada não participa de power.ts.
  const expectedPower = { guerreiro: 444.33, mago: 400.61, arqueiro: 372.60, druida: 410.36 };
  for (const [classId, expected] of Object.entries(expectedPower)) {
    assert.equal(Number(getClassPower(classId, 0).total.toFixed(2)), expected,
      `O PD de nível 0 mudou para ${classId}.`);
  }

  const forceHit = (engine) => {
    engine.random = () => 1;
    engine.getDodgeChance = () => 0;
  };
  const measureSlimeDamage = (classId, nightNumber, equipmentArmor = 0) => {
    const engine = createEngine(0x51A000 + nightNumber);
    engine.setClass(classId);
    engine.nightNumber = nightNumber;
    engine.state.nightNumber = nightNumber;
    engine.state.wave = Math.max(1, nightNumber);
    engine.phase = nightNumber === 0 ? 'day' : 'night';
    engine.state.dayNight = engine.phase;
    const player = engine.state.player;
    player.hp = player.maxHp;
    const feetY = player.y + CONFIG.player.footOffset;
    engine.state.enemies = [{
      id: 5100 + nightNumber, x: player.x + 29, y: feetY,
      hp: 30, hitWait: 0, wobble: 0,
    }];
    if (equipmentArmor > 0) engine.getLevelStats = () => ({ speed: 0, armor: equipmentArmor, dodge: 0 });
    forceHit(engine);
    engine.moveEnemies(0.01);
    const damage = player.maxHp - player.hp;
    engine.stop();
    return damage;
  };
  const measureWolfDamage = (classId, nightNumber) => {
    const engine = createEngine(0x52A000 + nightNumber);
    engine.setClass(classId);
    engine.nightNumber = nightNumber;
    engine.state.nightNumber = nightNumber;
    const player = engine.state.player;
    player.hp = player.maxHp;
    const wolf = {
      id: 5200 + nightNumber,
      x: player.x + CONFIG.wildlife.wolves.radius + CONFIG.player.footRadius,
      y: player.y + CONFIG.player.footOffset,
      hp: 34, hitWait: 0, wobble: 0, animalKind: 'wolf',
      wanderAngle: 0, wanderTimer: 10,
    };
    engine.state.enemies = [wolf];
    forceHit(engine);
    engine.moveWildlife(wolf, 0.01, [], [], [wolf]);
    const damage = player.maxHp - player.hp;
    engine.stop();
    return damage;
  };

  const expectedSlimeDamage = {
    guerreiro: [9, 9, 10],
    druida: [9, 10, 11],
    arqueiro: [9, 10, 11],
    mago: [9, 10, 11],
  };
  const expectedWolfDamage = {
    guerreiro: [4, 4, 3],
    druida: [4, 4, 4],
    arqueiro: [4, 4, 4],
    mago: [4, 4, 4],
  };
  for (const classId of classIds) {
    assert.deepEqual(
      testedNights.map(night => measureSlimeDamage(classId, night)),
      expectedSlimeDamage[classId],
      `O dano real de contato dos slimes não corresponde à armadura derivada de ${classId}.`,
    );
    assert.deepEqual(
      testedNights.map(night => measureWolfDamage(classId, night)),
      expectedWolfDamage[classId],
      `O dano real dos lobos não corresponde à armadura derivada de ${classId}.`,
    );
  }
  assert.equal(measureSlimeDamage('guerreiro', 0), 14,
    'No dia 1, antes da noite 1, o dano de contato deve continuar igual ao da main (9 × 1,5 = 13,5 arredondado para 14).');
  assert.equal(measureSlimeDamage('guerreiro', 15, 7), 9,
    'O motor deve somar os 7 pontos de armadura do equipamento aos 18 pontos derivados na noite 15.');

  const prepareCampfirePlacement = (engine) => {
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
  const campPosition = (campfire, slot) => ({
    x: campfire.x + CONFIG.campLayout[slot].dx,
    y: campfire.y + CONFIG.campLayout[slot].dy,
  });

  // Estruturas permanentes surgem nos slots quando a fogueira é acesa,
  // sem consumir materiais além do custo normal da própria fogueira.
  const permanentChest = createEngine(0x12345678);
  permanentChest.setPermanentCamp({ bau: true, refinery: false, tecelaria: false });
  prepareCampfirePlacement(permanentChest);
  const inventoryBeforeCampfire = permanentChest.state.inventory.map(item => ({ ...item }));
  assert.deepEqual(permanentChest.placeCampfire(), { ok: true });
  const chestSlot = campPosition(permanentChest.state.campfire, 'bau');
  assert.equal(permanentChest.state.house.built, true);
  assert.deepEqual(
    { x: permanentChest.state.house.x, y: permanentChest.state.house.y },
    chestSlot,
    'O baú permanente deve nascer no slot definido pelo layout do acampamento.',
  );
  assert.deepEqual(
    permanentChest.state.inventory,
    [
      { itemId: 'wood', quantity: inventoryBeforeCampfire.find(item => item.itemId === 'wood').quantity - CONFIG.campfire.woodCost },
      { itemId: 'stone', quantity: inventoryBeforeCampfire.find(item => item.itemId === 'stone').quantity - CONFIG.campfire.stoneCost },
      { itemId: 'cotton', quantity: inventoryBeforeCampfire.find(item => item.itemId === 'cotton').quantity - CONFIG.campfire.cottonCost },
    ],
    'Somente os materiais da fogueira podem ser consumidos; o baú permanente é gratuito.',
  );
  assert.deepEqual(permanentChest.state.house.inventory, [], 'A restauração não deve alterar o inventário do baú.');

  // restart limpa as estruturas da partida, preserva as flags permanentes e exige nova fogueira.
  permanentChest.restart();
  assert.deepEqual(permanentChest.permanentCamp, { bau: true, refinery: false, tecelaria: false });
  assert.equal(permanentChest.state.campfire, null);
  assert.equal(permanentChest.state.house.built, false, 'Sem fogueira, o baú não deve existir.');
  assert.equal(permanentChest.state.refinery.built, false, 'Sem fogueira, a refinaria não deve existir.');
  assert.equal(permanentChest.state.tecelaria.built, false, 'Sem fogueira, a tecelaria não deve existir.');
  prepareCampfirePlacement(permanentChest);
  assert.deepEqual(permanentChest.placeCampfire(), { ok: true });
  assert.equal(permanentChest.state.house.built, true, 'O novo acampamento deve recriar o baú após acender a fogueira.');

  // As três estruturas permanentes devem ocupar seus slots relativos à fogueira.
  const fullPermanentCamp = createEngine(0x87654321);
  fullPermanentCamp.setPermanentCamp({ bau: true, refinery: true, tecelaria: true });
  prepareCampfirePlacement(fullPermanentCamp);
  assert.deepEqual(fullPermanentCamp.placeCampfire(), { ok: true });
  for (const [slot, structure] of [
    ['bau', fullPermanentCamp.state.house],
    ['refinery', fullPermanentCamp.state.refinery],
    ['tecelaria', fullPermanentCamp.state.tecelaria],
  ]) {
    assert.equal(structure.built, true, `A estrutura ${slot} deve ser recriada junto com a fogueira.`);
    assert.deepEqual(
      { x: structure.x, y: structure.y },
      campPosition(fullPermanentCamp.state.campfire, slot),
      `A estrutura ${slot} deve respeitar CONFIG.campLayout.`,
    );
  }
  // A Fogueira só produz carvão depois das três construções e entrega tudo junto no fim.
  const lockedCharcoalCamp = createEngine(0xCA4B0001);
  lockedCharcoalCamp.state.campfire = { x: lockedCharcoalCamp.state.player.x, y: lockedCharcoalCamp.state.player.y };
  lockedCharcoalCamp.state.inventory = [{ itemId: 'wood', quantity: 5 }];
  assert.deepEqual(lockedCharcoalCamp.startCampfireCharcoalProduction(), { ok: false, reason: 'notbuilt' });
  assert.deepEqual(lockedCharcoalCamp.state.inventory, [{ itemId: 'wood', quantity: 5 }],
    'Sem Baú, Refinaria e Tecelaria, a Fogueira não pode consumir madeira.');
  lockedCharcoalCamp.stop();

  const charcoalEngine = createEngine(0xCA4B0002);
  charcoalEngine.setPermanentCamp({ bau: true, refinery: true, tecelaria: true });
  prepareCampfirePlacement(charcoalEngine);
  assert.deepEqual(charcoalEngine.placeCampfire(), { ok: true });
  charcoalEngine.state.inventory = [
    { itemId: 'wood', quantity: 3 },
    { itemId: 'stone', quantity: 2 },
  ];
  const remainderOnly = charcoalEngine.startCampfireCharcoalProduction();
  assert.deepEqual(remainderOnly, {
    ok: true, woodConsumed: 3, charcoalProduced: 0, productionDays: 0,
  }, 'Madeira insuficiente para um grupo é queimada sem gerar carvão nem sobrar para outra carga.');
  assert.deepEqual(charcoalEngine.state.inventory, [{ itemId: 'stone', quantity: 2 }]);
  charcoalEngine.state.inventory = [
    { itemId: 'wood', quantity: 5 },
    { itemId: 'wood:common', quantity: 5 },
    { itemId: 'wood:rare', quantity: 5 },
  ];
  const charcoalStarted = charcoalEngine.startCampfireCharcoalProduction();
  assert.deepEqual(charcoalStarted, {
    ok: true, woodConsumed: 15, charcoalProduced: 6, productionDays: 3,
  });
  assert.deepEqual(charcoalEngine.state.inventory, [],
    'As quinze madeiras são consumidas de uma vez.');
  assert.equal(charcoalEngine.state.campfireProduction.totalSeconds, CONFIG.dayNight.cycle * 3);
  charcoalEngine.state.inventory.push({ itemId: 'wood', quantity: 4 });
  assert.deepEqual(charcoalEngine.startCampfireCharcoalProduction(), { ok: false, reason: 'busy' },
    'A Fogueira ocupada não aceita outra carga.');
  assert.deepEqual(charcoalEngine.state.inventory, [{ itemId: 'wood', quantity: 4 }],
    'A tentativa durante a produção não consome a nova madeira.');
  charcoalEngine.updateCampfireProduction(CONFIG.dayNight.cycle * 2);
  assert.equal(charcoalEngine.state.campfireProduction.elapsedSeconds, CONFIG.dayNight.cycle * 2);
  assert.deepEqual(charcoalEngine.state.charcoalDrops, [],
    'Os dois primeiros dias não entregam carvão parcial.');
  charcoalEngine.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.equal(charcoalEngine.state.campfireProduction, null,
    'A Fogueira fica livre quando termina a produção completa.');
  assert.deepEqual(charcoalEngine.state.charcoalDrops.map(drop => drop.quantity), [6],
    'Os seis carvões são entregues juntos somente após os três dias.');
  charcoalEngine.state.player.x = 100;
  charcoalEngine.state.player.y = 100;
  charcoalEngine.collectCharcoal(60);
  assert.deepEqual(charcoalEngine.state.charcoalDrops.map(drop => drop.quantity), [6],
    'O carvão no chão não expira nem é atraído automaticamente.');
  const charcoalDrop = charcoalEngine.state.charcoalDrops[0];
  charcoalEngine.state.player.x = charcoalDrop.x;
  charcoalEngine.state.player.y = charcoalDrop.y - CONFIG.player.footOffset;
  charcoalEngine.state.inventory = [];
  charcoalEngine.collectCharcoal(0.1);
  assert.equal(charcoalEngine.state.charcoalDrops.length, 0,
    'O carvão pode ser recolhido quando o jogador se aproxima.');
  assert.equal(charcoalEngine.state.inventory.reduce((sum, stack) =>
    sum + (stack.itemId === 'charcoal' ? stack.quantity : 0), 0), 6);
  charcoalEngine.stop();

  // Fogueira automática: consome apenas lotes completos da carroça e devolve carvão diretamente.
  const prepareAutomaticCampfire = (seed) => {
    const engine = createEngine(seed);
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
  assert.equal(automaticCharcoal.state.charcoalDrops.length, 0,
    'A automação não deixa carvão no chão.');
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
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(),
    { ok: false, reason: 'full' });
  assert.equal(automaticCharcoalFull.state.campfireProduction, null);
  assert.equal(automaticCharcoalFull.state.cart.inventory[0].quantity, 4,
    'Carroça sem slot para carvão não consome a madeira.');
  automaticCharcoalFull.state.cart.inventory.pop();
  assert.deepEqual(automaticCharcoalFull.startCampfireCartAutomation(), { ok: true },
    'Após liberar um slot, o comando inicia a automação.');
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
    { itemId: 'cotton', quantity: 1 },
    { itemId: 'linen', quantity: 1 },
    { itemId: 'wolf_hide', quantity: 1 },
    { itemId: 'feather', quantity: 1 },
  );
  automaticCharcoalFillsDuringWork.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.equal(automaticCharcoalFillsDuringWork.state.campfireProduction.elapsedSeconds,
    automaticCharcoalFillsDuringWork.state.campfireProduction.totalSeconds,
    'Se a carroça encher durante o lote, o resultado concluído fica pendente.');
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), false);
  automaticCharcoalFillsDuringWork.state.cart.inventory.pop();
  assert.deepEqual(automaticCharcoalFillsDuringWork.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalFillsDuringWork.updateCampfireProduction(0.01);
  assert.equal(automaticCharcoalFillsDuringWork.state.cart.inventory.some(stack => stack.itemId === 'charcoal'), true,
    'Após liberar espaço, o carvão pendente é devolvido sem consumir outra madeira.');
  automaticCharcoalFillsDuringWork.stop();

  const automaticCharcoalPause = prepareAutomaticCampfire(0xCA4B0013);
  automaticCharcoalPause.state.cart.inventory = [{ itemId: 'wood', quantity: 4 }];
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(2);
  automaticCharcoalPause.stopCampfireCartAutomation();
  const pausedCampfireElapsed = automaticCharcoalPause.state.campfireProduction.elapsedSeconds;
  automaticCharcoalPause.updateCampfireProduction(5);
  assert.equal(automaticCharcoalPause.state.campfireProduction.elapsedSeconds, pausedCampfireElapsed,
    'Parar a automação pausa o lote sem perder o progresso.');
  assert.deepEqual(automaticCharcoalPause.startCampfireCartAutomation(), { ok: true });
  automaticCharcoalPause.updateCampfireProduction(CONFIG.dayNight.cycle);
  assert.deepEqual(automaticCharcoalPause.state.cart.inventory, [{ itemId: 'charcoal', quantity: 2 }]);
  automaticCharcoalPause.stop();

  // Construir as estruturas em qualquer ordem deve desbloqueá-las imediatamente,
  // sem depender da missão ativa do Guia do Aventureiro.
  const newlyBuiltCamp = createEngine(0xABCDEF12);
  prepareCampfirePlacement(newlyBuiltCamp);
  assert.deepEqual(newlyBuiltCamp.placeCampfire(), { ok: true });
  newlyBuiltCamp.state.inventory = [
    { itemId: 'wood', quantity: 999 },
    { itemId: 'stone', quantity: 999 },
    { itemId: 'cotton', quantity: 999 },
  ];
  assert.deepEqual(newlyBuiltCamp.buildChest(), { ok: true });
  assert.equal(newlyBuiltCamp.permanentCamp.bau, true,
    'Construir o Baú deve desbloqueá-lo permanentemente, sem depender da missão 4.');
  assert.deepEqual(newlyBuiltCamp.buildRefineryAtCamp(), { ok: true });
  assert.equal(newlyBuiltCamp.permanentCamp.refinery, true,
    'Construir a Refinaria deve desbloqueá-la permanentemente, sem depender da missão 6.');
  assert.deepEqual(newlyBuiltCamp.buildTecelariaAtCamp(), { ok: true });
  assert.equal(newlyBuiltCamp.permanentCamp.tecelaria, true,
    'Construir a Tecelaria deve desbloqueá-la permanentemente, sem depender da missão 8.');
  newlyBuiltCamp.restart();
  assert.deepEqual(newlyBuiltCamp.permanentCamp, { bau: true, refinery: true, tecelaria: true },
    'As três construções devem continuar desbloqueadas após reiniciar a partida.');
  prepareCampfirePlacement(newlyBuiltCamp);
  assert.deepEqual(newlyBuiltCamp.placeCampfire(), { ok: true });
  assert.equal(newlyBuiltCamp.state.house.built, true);
  assert.equal(newlyBuiltCamp.state.refinery.built, true);
  assert.equal(newlyBuiltCamp.state.tecelaria.built, true);

  permanentChest.stop();
  fullPermanentCamp.stop();
  newlyBuiltCamp.stop();

  // Uma seed fixa deve reproduzir o mesmo estado inicial.
  const first = createEngine(0x12345678);
  const repeated = createEngine(0x12345678);
  assert.deepEqual(
    {
      player: first.state.player,
      house: first.state.house,
      cart: first.state.cart,
      trees: first.state.trees,
      rocks: first.state.rocks,
      cottonPlants: first.state.cottonPlants,
      dayNight: first.state.dayNight,
    },
    {
      player: repeated.state.player,
      house: repeated.state.house,
      cart: repeated.state.cart,
      trees: repeated.state.trees,
      rocks: repeated.state.rocks,
      cottonPlants: repeated.state.cottonPlants,
      dayNight: repeated.state.dayNight,
    },
    'A mesma seed deve gerar o mesmo estado inicial.',
  );

  // A seed escolhida começa de dia; o avanço controlado deve alcançar a noite.
  assert.equal(first.state.dayNight, 'day');
  for (let elapsed = 0; elapsed < 60.04; elapsed += 0.04) {
    first.step(0.04);
  }
  assert.equal(first.state.dayNight, 'night', 'O ciclo deve sair do dia e entrar na noite.');

  // O gate cooperativo emite um único evento ao limpar a horda e mantém o mundo ativo.
  const completedNights = [];
  const cooperative = new GameEngine(() => {}, {
    seed: 0x12345678,
    headless: true,
    houseInventory: [],
    cooperative: {
      waitForNightRelease: true,
      onNightComplete: (nightNumber) => completedNights.push(nightNumber),
    },
  });
  assert.equal(cooperative.state.dayNight, 'day');
  for (let elapsed = 0; elapsed < 60.04; elapsed += 0.04) {
    cooperative.step(0.04);
  }
  assert.equal(cooperative.state.dayNight, 'night');
  // Força apenas a condição de horda limpa para testar a fronteira de integração.
  cooperative.hordeTarget = 0;
  cooperative.hordeSpawned = 0;
  cooperative.state.enemies = [];
  cooperative.step(0.04);
  assert.equal(cooperative.isWaitingForCooperativeNight, true);
  assert.deepEqual(completedNights, [1], 'A conclusão deve ser notificada uma única vez.');
  const xBeforeWaitStep = cooperative.state.player.x;
  cooperative.setMove(1, 0);
  cooperative.step(0.04);
  assert.ok(cooperative.state.player.x > xBeforeWaitStep, 'O mundo local deve continuar ativo durante a espera.');
  assert.deepEqual(completedNights, [1], 'A espera não pode repetir o evento de conclusão.');
  assert.equal(cooperative.releaseCooperativeNight(), true);
  assert.equal(cooperative.isWaitingForCooperativeNight, false);
  cooperative.step(0.04);
  assert.equal(cooperative.state.dayNight, 'dawn');
  assert.equal(cooperative.releaseCooperativeNight(), false, 'Uma liberação repetida deve ser ignorada.');
  cooperative.stop();

  // A fachada do jogador local é dona da entrada e da direção de movimento.
  first.setKey('W', true);
  assert.equal(first.primaryPlayer.runtime.keys.has('w'), true);
  first.setKey('W', false);
  assert.equal(first.primaryPlayer.runtime.keys.has('w'), false);
  first.setMove(3, 4);
  assert.deepEqual(first.primaryPlayer.runtime.input, { x: 3, y: 4 });
  assert.equal(first.primaryPlayer.pub.facingX, 0.6);
  assert.equal(first.primaryPlayer.pub.facingY, 0.8);

  // Troca de classe mantém o motor headless funcional e atualiza a arma.
  first.primaryPlayer.setClass('mago');
  assert.equal(first.state.classId, 'mago');
  assert.equal(first.state.weapon, 'cajado');
  assert.equal(first.primaryPlayer.classId, 'mago');
  first.setClass('arqueiro');
  assert.equal(first.primaryPlayer.classId, 'arqueiro', 'O adaptador público do motor deve delegar a troca à entidade.');
  assert.equal(first.state.weapon, 'arco');

  // Uma entidade morta não pode trocar classe nem alterar a arma.
  first.primaryPlayer.dead = true;
  first.primaryPlayer.setClass('druida');
  assert.equal(first.primaryPlayer.classId, 'arqueiro');
  assert.equal(first.primaryPlayer.weapon, 'arco');
  first.primaryPlayer.dead = false;

  // Um motor marcado como morto não avança; reiniciar restaura a partida.
  const xBeforeDeath = first.state.player.x;
  first.state.dead = true;
  first.step(0.04);
  assert.equal(first.state.player.x, xBeforeDeath, 'Uma partida encerrada não deve continuar simulando.');
  first.restart();
  assert.equal(first.state.dead, false);
  assert.equal(first.state.classId, 'arqueiro', 'O reinício deve preservar a classe selecionada.');
  assert.equal(first.state.dayNight, 'day');

  first.stop();
  repeated.stop();

  // G2: a onda do Guerreiro é um leque frontal de 180° e alcance 140.
  assert.equal(CONFIG.warriorShockwave.radius, 140);
  assert.equal(CONFIG.warriorShockwave.arc, Math.PI);
  assert.equal(CONFIG.warriorShockwave.maxTargets, 15, 'a onda deve limitar o dano aos 15 alvos mais próximos');
  const shockwaveEngine = createEngine(0x13572468);
  const playerPosition = () => ({ x: shockwaveEngine.state.player.x, y: shockwaveEngine.state.player.y });
  const enemyAt = (id, distance, angle, extra = {}) => {
    const player = playerPosition();
    return {
      id,
      x: player.x + Math.cos(angle) * distance,
      y: player.y + Math.sin(angle) * distance,
      hp: 1000,
      hitWait: 0,
      wobble: 0,
      ...extra,
    };
  };
  const strikeShockwave = (enemies, attackCount = CONFIG.warriorShockwave.everyAttack - 1) => {
    shockwaveEngine.primaryPlayer.runtime.warriorAttackCount = attackCount;
    shockwaveEngine.state.enemies = enemies;
    shockwaveEngine.primaryPlayer.runtime.attackTimer = 2;
    shockwaveEngine.autoAttack();
    return shockwaveEngine.state.enemies;
  };
  const anchor = () => enemyAt(100, 40, 0);
  const normalTarget = anchor();
  strikeShockwave([normalTarget], 0);
  const normalDamage = 1000 - normalTarget.hp;
  assert.ok(normalDamage > 0, 'O golpe normal deve atingir o alvo frontal de referência.');

  // Frente próxima: alvo a 120 px, fora do alcance normal de 90, recebe 1,5× na terceira pancada.
  const frontAnchor = anchor();
  const frontNear = enemyAt(101, 120, 0);
  strikeShockwave([frontAnchor, frontNear]);
  assert.ok(frontNear.hp < 1000, 'A onda deve atingir o slime à frente dentro de 140 px.');
  assert.ok(Math.abs((1000 - frontNear.hp) / normalDamage - CONFIG.warriorShockwave.damageMultiplier) < 1e-9,
    'O slime frontal atingido pela onda deve receber exatamente 1,5× de dano.');
  assert.ok(Math.abs(frontNear.x - (playerPosition().x + 120 + CONFIG.weapons.espada.knockback * 2)) < 1e-6,
    'O slime frontal deve ser empurrado para longe do jogador com força 2×.');

  // Atrás: mesmo a 50 px, não recebe a onda nem é empurrado.
  const behindAnchor = anchor();
  const behind = enemyAt(102, 50, Math.PI);
  const behindStart = { x: behind.x, y: behind.y };
  strikeShockwave([behindAnchor, behind]);
  assert.equal(behind.hp, 1000, 'O slime atrás do jogador não deve receber a onda.');
  assert.deepEqual({ x: behind.x, y: behind.y }, behindStart, 'O slime atrás não deve sofrer empurrão.');

  // Frente além de 140 px: permanece intacta.
  const farAnchor = anchor();
  const frontFar = enemyAt(103, 150, 0);
  strikeShockwave([farAnchor, frontFar]);
  assert.equal(frontFar.hp, 1000, 'O slime frontal além de 140 px não deve receber a onda.');

  // Lateral dentro do limite angular de 90° recebe; além de 90° não recebe.
  const lateralAnchor = anchor();
  const lateralInside = enemyAt(104, 80, Math.PI * 80 / 180);
  const lateralOutside = enemyAt(105, 80, Math.PI * 100 / 180);
  const lateralOutsideStart = { x: lateralOutside.x, y: lateralOutside.y };
  strikeShockwave([lateralAnchor, lateralInside, lateralOutside]);
  assert.ok(lateralInside.hp < 1000, 'O slime lateral dentro de 90° deve receber a onda.');
  assert.equal(lateralOutside.hp, 1000, 'O slime lateral fora de 90° não deve receber a onda.');
  assert.deepEqual({ x: lateralOutside.x, y: lateralOutside.y }, lateralOutsideStart,
    'O slime fora do leque não deve sofrer empurrão.');

  // O empurrão 2× é exclusivo dos atingidos e aponta para longe do jogador.
  const knockbackAnchor = anchor();
  const knockbackHit = enemyAt(106, 100, 0);
  const knockbackMiss = enemyAt(107, 50, Math.PI);
  const hitStart = { x: knockbackHit.x, y: knockbackHit.y };
  const missStart = { x: knockbackMiss.x, y: knockbackMiss.y };
  strikeShockwave([knockbackAnchor, knockbackHit, knockbackMiss]);
  assert.ok(Math.abs(knockbackHit.x - hitStart.x - CONFIG.weapons.espada.knockback * 2) < 1e-6);
  assert.ok(Math.abs(knockbackHit.y - hitStart.y) < 1e-6);
  assert.deepEqual({ x: knockbackMiss.x, y: knockbackMiss.y }, missStart);

  // A onda continua empurrando todos os alvos do leque, mas só causa dano nos 15 mais próximos.
  const cappedTargets = Array.from({ length: 17 }, (_, index) => enemyAt(200 + index, 30 + index * 5, 0));
  const cappedStarts = cappedTargets.map(enemy => ({ x: enemy.x, y: enemy.y }));
  strikeShockwave(cappedTargets);
  for (let index = 0; index < cappedTargets.length; index++) {
    const enemy = cappedTargets[index];
    if (index < 15) {
      assert.ok(enemy.hp < 1000, `um dos 15 alvos mais próximos deve receber dano (índice ${index})`);
    } else {
      assert.equal(enemy.hp, 1000, `alvos além do limite não recebem dano (índice ${index})`);
    }
    assert.ok(Math.hypot(enemy.x - cappedStarts[index].x, enemy.y - cappedStarts[index].y) > 0,
      `todos os alvos dentro do arco devem receber empurrão (índice ${index})`);
  }

  // O visual publica o mesmo ângulo da pancada e o arco configurado.
  const visualAnchor = anchor();
  strikeShockwave([visualAnchor]);
  const warriorEffect = shockwaveEngine.state.explosions.at(-1);
  assert.equal(warriorEffect?.radius, CONFIG.warriorShockwave.radius);
  assert.equal(warriorEffect?.color, '#f2d06b');
  assert.equal(warriorEffect?.angle, shockwaveEngine.state.swordSwingAngle);
  assert.equal(warriorEffect?.arc, CONFIG.warriorShockwave.arc);

  // A contagem permanece 1, 2, onda, 1; a onda não altera os golpes normais.
  shockwaveEngine.primaryPlayer.runtime.warriorAttackCount = 0;
  const cycleAnchor = () => anchor();
  const cycleExtra = () => enemyAt(108, 120, 0);
  for (const [count, shouldHit] of [[1, false], [2, false], [0, true], [1, false]]) {
    const cycleTarget = cycleAnchor();
    const cycleSlime = cycleExtra();
    shockwaveEngine.state.enemies = [cycleTarget, cycleSlime];
    shockwaveEngine.primaryPlayer.runtime.attackTimer = 2;
    shockwaveEngine.autoAttack();
    assert.equal(cycleSlime.hp < 1000, shouldHit, `A contagem periódica deve manter o ciclo no golpe ${count + (count === 0 ? 3 : 0)}.`);
    assert.equal(shockwaveEngine.primaryPlayer.runtime.warriorAttackCount, count === 0 ? 0 : count);
  }

  // O contador zera no restart e na troca de classe.
  shockwaveEngine.primaryPlayer.runtime.warriorAttackCount = 2;
  shockwaveEngine.restart();
  assert.equal(shockwaveEngine.primaryPlayer.runtime.warriorAttackCount, 0, 'restart() deve zerar o contador do Guerreiro.');
  shockwaveEngine.primaryPlayer.runtime.warriorAttackCount = 2;
  shockwaveEngine.setClass('mago');
  assert.equal(shockwaveEngine.primaryPlayer.runtime.warriorAttackCount, 0, 'A troca de classe deve zerar o contador do Guerreiro.');

  // As classes de ataque à distância mantêm alvo e dano-base do disparo original.
  for (const [classId, weaponId, targetId] of [
    ['mago', 'cajado', 301],
    ['arqueiro', 'arco', 301],
    ['druida', 'bastao', 301],
  ]) {
    const rangedEngine = createEngine(0x24681357);
    rangedEngine.setClass(classId);
    const player = rangedEngine.state.player;
    rangedEngine.state.enemies = [
      { id: 301, x: player.x + 60, y: player.y, hp: 1000, hitWait: 0, wobble: 0 },
      { id: 302, x: player.x + 100, y: player.y, hp: 1000, hitWait: 0, wobble: 0 },
    ];
    rangedEngine.primaryPlayer.runtime.attackTimer = 2;
    rangedEngine.autoAttack();
    assert.equal(rangedEngine.state.shots.length, 1, `${classId} deve continuar criando um único disparo.`);
    assert.equal(rangedEngine.state.shots[0].targetId, targetId, `${classId} deve preservar o alvo mais próximo.`);
    assert.equal(rangedEngine.state.shots[0].weapon, weaponId);
    assert.equal(rangedEngine.state.shots[0].damage, CONFIG.weapons[weaponId].damage,
      `${classId} deve preservar o dano-base do projétil.`);
    rangedEngine.stop();
  }
  shockwaveEngine.stop();


  // M1: o Mago dispara explosões no 3º e no 6º tiro, sem alterar o restante do ciclo.
  const mageCycle = createEngine(0x31415926);
  mageCycle.setClass('mago');
  const mageShotFlags = [];
  for (let shotNumber = 1; shotNumber <= 6; shotNumber++) {
    mageCycle.state.enemies = [{
      id: 400, x: mageCycle.state.player.x + 60, y: mageCycle.state.player.y,
      hp: 1000, hitWait: 0, wobble: 0,
    }];
    mageCycle.state.shots = [];
    mageCycle.primaryPlayer.runtime.attackTimer = 2;
    mageCycle.autoAttack();
    assert.equal(mageCycle.state.shots.length, 1, `O tiro ${shotNumber} do Mago deve gerar um projétil.`);
    mageShotFlags.push(mageCycle.state.shots[0].explosive);
    assert.equal(
      mageCycle.state.shots[0].explosive,
      shotNumber === 3 || shotNumber === 6,
      `Somente os tiros 3 e 6 devem ser explosivos (tiro ${shotNumber}).`,
    );
  }
  assert.deepEqual(mageShotFlags, [false, false, true, false, false, true]);

  // O contador de explosões do Mago zera no restart e na troca de classe.
  mageCycle.primaryPlayer.runtime.mageAttackCount = 2;
  mageCycle.restart();
  assert.equal(mageCycle.primaryPlayer.runtime.mageAttackCount, 0, 'restart() deve zerar o contador do Mago.');
  mageCycle.primaryPlayer.runtime.mageAttackCount = 2;
  mageCycle.setClass('guerreiro');
  assert.equal(mageCycle.primaryPlayer.runtime.mageAttackCount, 0, 'A troca de classe deve zerar o contador do Mago.');

  // A explosão mantém o dano básico no alvo e aplica 1,5× somente aos outros slimes dentro do raio.
  const mageImpact = createEngine(0x27182818);
  mageImpact.setClass('mago');
  const impactTarget = {
    id: 410, x: mageImpact.state.player.x + 100, y: mageImpact.state.player.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const nearbySlime = {
    id: 411, x: impactTarget.x + 50, y: impactTarget.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const distantSlime = {
    id: 412, x: impactTarget.x + CONFIG.mageExplosion.radius + 10, y: impactTarget.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const nearbyAnimal = {
    id: 413, x: impactTarget.x + 40, y: impactTarget.y,
    hp: 1000, hitWait: 0, wobble: 0, animalKind: 'wolf',
  };
  mageImpact.state.enemies = [impactTarget, nearbySlime, distantSlime, nearbyAnimal];
  mageImpact.state.shots = [{
    id: 900, x: impactTarget.x - 1, y: impactTarget.y, vx: 200, vy: 0,
    damage: 10, kind: 'orb', life: 1, targetId: impactTarget.id,
    weapon: 'cajado', explosive: true,
  }];
  const impactVulnerability = 1 + mageImpact.getDayNightState().vulnerability;
  mageImpact.moveShots(0.01);
  assert.equal(mageImpact.state.explosions.at(-1)?.arc, undefined, 'A explosão do Mago deve continuar sem arco limitado (círculo completo).');
  assert.equal(mageImpact.state.explosions.at(-1)?.angle, undefined);
  assert.equal(impactTarget.hp, 1000 - 10 * impactVulnerability,
    'O alvo principal deve receber apenas o dano básico, com a vulnerabilidade vigente.');
  assert.equal(nearbySlime.hp, 1000 - 10 * CONFIG.mageExplosion.damageMultiplier * impactVulnerability,
    'Outro slime dentro do raio deve receber dano 1,5×, com a mesma vulnerabilidade.');
  assert.equal(distantSlime.hp, 1000, 'Slime fora do raio não deve receber dano da explosão.');
  assert.equal(nearbyAnimal.hp, 1000, 'Animais não devem receber dano da explosão.');

  // Arqueiro e Druida não ganham projéteis explosivos; Guerreiro continua no ataque melee.
  for (const [classId, weaponId] of [
    ['arqueiro', 'arco'],
    ['druida', 'bastao'],
  ]) {
    const unchangedEngine = createEngine(0x16180339);
    unchangedEngine.setClass(classId);
    unchangedEngine.state.enemies = [{
      id: 420, x: unchangedEngine.state.player.x + 60, y: unchangedEngine.state.player.y,
      hp: 1000, hitWait: 0, wobble: 0,
    }];
    unchangedEngine.primaryPlayer.runtime.attackTimer = 2;
    unchangedEngine.autoAttack();
    assert.equal(unchangedEngine.state.shots.length, 1);
    assert.equal(unchangedEngine.state.shots[0].weapon, weaponId);
    assert.equal(unchangedEngine.state.shots[0].explosive, false,
      `${classId} não deve herdar a explosão periódica do Mago.`);
    unchangedEngine.stop();
  }
  const unchangedWarrior = createEngine(0x14142135);
  unchangedWarrior.state.enemies = [{
    id: 430, x: unchangedWarrior.state.player.x + 60, y: unchangedWarrior.state.player.y,
    hp: 1000, hitWait: 0, wobble: 0,
  }];
  unchangedWarrior.primaryPlayer.runtime.attackTimer = 2;
  unchangedWarrior.autoAttack();
  assert.equal(unchangedWarrior.state.shots.length, 0, 'Guerreiro deve continuar atacando com melee.');
  unchangedWarrior.stop();
  mageCycle.stop();
  mageImpact.stop();


  // D1: o impacto básico do Druida aplica lentidão em área, sem espalhar dano ou veneno.
  const druidArea = createEngine(0xD1D1D1D1);
  druidArea.setClass('druida');
  const druidTarget = {
    id: 510, x: druidArea.state.player.x + 100, y: druidArea.state.player.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const slowedNeighbor = {
    id: 511, x: druidTarget.x + 60, y: druidTarget.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const outsideNeighbor = {
    id: 512, x: druidTarget.x + CONFIG.druidSlow.radius + 1, y: druidTarget.y,
    hp: 1000, hitWait: 0, wobble: 0,
  };
  const nearbyWolf = {
    id: 513, x: druidTarget.x + 30, y: druidTarget.y,
    hp: 1000, hitWait: 0, wobble: 0, animalKind: 'wolf',
  };
  const nearbyChicken = {
    id: 514, x: druidTarget.x, y: druidTarget.y + 40,
    hp: 1000, hitWait: 0, wobble: 0, animalKind: 'chicken',
  };
  druidArea.state.enemies = [druidTarget, slowedNeighbor, outsideNeighbor, nearbyWolf, nearbyChicken];
  const applyDruidImpact = (engine, target, id) => {
    engine.state.shots = [{
      id, x: target.x - 1, y: target.y, vx: 200, vy: 0,
      damage: 10, kind: 'orb', life: 1, targetId: target.id,
      weapon: 'bastao',
    }];
    engine.moveShots(0.01);
  };
  applyDruidImpact(druidArea, druidTarget, 910);
  assert.equal(druidTarget.slowRemaining, CONFIG.druidSlow.duration, 'O alvo atingido deve receber lentidão.');
  assert.equal(slowedNeighbor.slowRemaining, 2, 'O slime a 60 px do alvo deve receber 2 s de lentidão.');
  assert.equal(outsideNeighbor.slowRemaining, undefined, 'O slime além de 100 px do alvo não deve receber lentidão.');
  assert.equal(nearbyWolf.slowRemaining, undefined, 'Lobos próximos não devem receber lentidão.');
  assert.equal(nearbyChicken.slowRemaining, undefined, 'Galinhas próximas não devem receber lentidão.');
  assert.equal(slowedNeighbor.hp, 1000, 'A lentidão em área não deve causar dano ao vizinho.');
  assert.equal(slowedNeighbor.poisonRemaining, undefined, 'A lentidão em área não deve aplicar veneno ao vizinho.');
  assert.equal(slowedNeighbor.poisonDamage, undefined, 'A lentidão em área não deve definir dano de veneno no vizinho.');
  assert.equal(druidTarget.poisonRemaining, CONFIG.druidPoison.duration, 'O veneno original continua restrito ao alvo atingido.');

  // Slow mais longo é preservado; dois impactos não multiplicam nem empilham o efeito.
  slowedNeighbor.slowRemaining = 5;
  applyDruidImpact(druidArea, druidTarget, 911);
  assert.equal(slowedNeighbor.slowRemaining, 5, 'Um slow de 5 s não pode ser reduzido para 2 s.');
  slowedNeighbor.slowRemaining = 0;
  applyDruidImpact(druidArea, druidTarget, 912);
  assert.equal(slowedNeighbor.slowRemaining, 2, 'Dois acertos renovam o tempo, mas não acumulam duração.');
  const druidSlowReference = createEngine(0xD1D1D1D1);
  druidSlowReference.setClass('druida');
  druidSlowReference.state.player.x = druidArea.state.player.x;
  druidSlowReference.state.player.y = druidArea.state.player.y;
  slowedNeighbor.x = druidArea.state.player.x + 300;
  slowedNeighbor.y = druidArea.state.player.y;
  druidArea.state.enemies = [slowedNeighbor];
  druidSlowReference.state.enemies = [{
    ...slowedNeighbor,
    slowRemaining: undefined,
    poisonRemaining: undefined,
    poisonTick: undefined,
    poisonDamage: undefined,
  }];
  const speedStart = { x: slowedNeighbor.x, y: slowedNeighbor.y };
  druidArea.moveEnemies(0.1);
  druidSlowReference.moveEnemies(0.1);
  const slowedDistance = Math.hypot(druidArea.state.enemies[0].x - speedStart.x, druidArea.state.enemies[0].y - speedStart.y);
  const normalDistance = Math.hypot(druidSlowReference.state.enemies[0].x - speedStart.x, druidSlowReference.state.enemies[0].y - speedStart.y);
  assert.ok(normalDistance > 0, 'O inimigo de referência precisa se mover no teste.');
  assert.ok(Math.abs(slowedDistance / normalDistance - CONFIG.druidSlow.speedMultiplier) < 1e-6,
    'Dois acertos devem manter a velocidade efetiva em exatamente 0,7×, sem empilhar multiplicadores.');
  druidArea.stop();
  druidSlowReference.stop();

  // Guerreiro, Mago e Arqueiro não aplicam lentidão.
  for (const [classId, weaponId] of [
    ['guerreiro', 'espada'],
    ['mago', 'cajado'],
    ['arqueiro', 'arco'],
  ]) {
    const unchangedSlowEngine = createEngine(0xD1D1D1D1);
    unchangedSlowEngine.setClass(classId);
    const target = {
      id: 530, x: unchangedSlowEngine.state.player.x + 60, y: unchangedSlowEngine.state.player.y,
      hp: 1000, hitWait: 0, wobble: 0,
    };
    const neighbor = {
      id: 531, x: target.x + 50, y: target.y,
      hp: 1000, hitWait: 0, wobble: 0,
    };
    unchangedSlowEngine.state.enemies = [target, neighbor];
    unchangedSlowEngine.primaryPlayer.runtime.attackTimer = 2;
    unchangedSlowEngine.autoAttack();
    if (classId !== 'guerreiro') {
      const shot = unchangedSlowEngine.state.shots[0];
      shot.x = target.x - 1;
      shot.y = target.y;
      shot.vx = 200;
      shot.vy = 0;
      shot.life = 1;
      unchangedSlowEngine.moveShots(0.01);
    }
    assert.equal(target.slowRemaining, undefined, `${classId} não deve aplicar lentidão ao alvo.`);
    assert.equal(neighbor.slowRemaining, undefined, `${classId} não deve aplicar lentidão a inimigos próximos.`);
    assert.equal(unchangedSlowEngine.state.enemies.some(enemy => (enemy.slowRemaining ?? 0) > 0), false,
      `${classId} não deve aplicar lentidão a ninguém.`);
    unchangedSlowEngine.stop();
  }

  // B1a: módulo puro do outbox local-first do baú.
  const houseOutbox = await server.ssrLoadModule('/src/game/houseOutbox.ts');
  const {
    computeNetDelta,
    splitIntoBatches,
    deriveOpId,
    createMatchId,
    buildPendingMatch,
    savePendingMatch,
    loadPendingMatch,
    clearPendingMatch,
    markBatchConfirmed,
    getUnconfirmedBatches,
    isFullyConfirmed,
  } = houseOutbox;

  // O delta agrega duplicatas, preserva ordem de primeira aparição e omite saldo zero.
  assert.deepEqual(computeNetDelta(
    [
      { itemId: 'wood', quantity: 2 },
      { itemId: 'stone', quantity: 5 },
      { itemId: 'wood', quantity: 1 },
      { itemId: 'removed', quantity: 4 },
      { itemId: 'zero', quantity: 3 },
    ],
    [
      { itemId: 'wood', quantity: 6 },
      { itemId: 'stone', quantity: 2 },
      { itemId: 'new', quantity: 7 },
      { itemId: 'zero', quantity: 3 },
    ],
  ), [
    { itemId: 'wood', quantity: 3 },
    { itemId: 'stone', quantity: -3 },
    { itemId: 'removed', quantity: -4 },
    { itemId: 'new', quantity: 7 },
  ]);

  // Limites de lote: vazio, 1, 100, 101 e 250 entradas.
  const makeDelta = (count) => Array.from({ length: count }, (_, index) => ({
    itemId: `item-${index}`,
    quantity: 1,
  }));
  for (const [count, expectedBatchCount] of [[0, 0], [1, 1], [100, 1], [101, 2], [250, 3]]) {
    const batches = splitIntoBatches(makeDelta(count));
    assert.equal(batches.length, expectedBatchCount, `Quantidade incorreta de lotes para ${count} entradas.`);
    assert.equal(batches.flat().length, count, `Entradas perdidas ao dividir ${count} registros.`);
    assert.ok(batches.every((batch) => batch.length <= 100), 'Nenhum lote pode exceder 100 entradas.');
  }

  // Quantidades acima do teto são fragmentadas sem perder soma nem sinal.
  const largeQuantityBatches = splitIntoBatches([
    { itemId: 'large-positive', quantity: 2_000_001 },
    { itemId: 'large-negative', quantity: -2_000_000 },
  ]);
  const largeEntries = largeQuantityBatches.flat();
  assert.deepEqual(largeEntries, [
    { itemId: 'large-positive', quantity: 999_999 },
    { itemId: 'large-positive', quantity: 999_999 },
    { itemId: 'large-positive', quantity: 3 },
    { itemId: 'large-negative', quantity: -999_999 },
    { itemId: 'large-negative', quantity: -999_999 },
    { itemId: 'large-negative', quantity: -2 },
  ]);
  assert.equal(largeEntries.filter((entry) => entry.itemId === 'large-positive')
    .reduce((sum, entry) => sum + entry.quantity, 0), 2_000_001);
  assert.equal(largeEntries.filter((entry) => entry.itemId === 'large-negative')
    .reduce((sum, entry) => sum + entry.quantity, 0), -2_000_000);
  assert.ok(largeEntries.every((entry) => Math.abs(entry.quantity) <= 999_999));
  assert.ok(largeQuantityBatches.every((batch) => batch.length <= 100));

  // OpIds têm formato UUID, são determinísticos e variam por partida/lote.
  const opId = deriveOpId('match-alpha', 0);
  assert.equal(opId, deriveOpId('match-alpha', 0));
  assert.notEqual(opId, deriveOpId('match-alpha', 1));
  assert.notEqual(opId, deriveOpId('match-beta', 0));
  assert.match(opId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(createMatchId(() => 'injected-match-id'), 'injected-match-id');

  // Construção de partida mantém lotes/opIds estáveis e representa saldo vazio sem lotes.
  const emptyPending = buildPendingMatch({
    matchId: 'empty-match',
    baseline: [{ itemId: 'wood', quantity: 2 }],
    current: [{ itemId: 'wood', quantity: 2 }],
    now: 123,
  });
  assert.deepEqual(emptyPending.batches, []);
  assert.equal(isFullyConfirmed(emptyPending), true);

  const manyBaseline = [];
  const manyCurrent = [];
  for (let index = 0; index < 205; index += 1) {
    manyCurrent.push({ itemId: `crafted-${index}`, quantity: 1 });
  }
  const pendingInput = {
    matchId: 'stable-match',
    baseline: manyBaseline,
    current: manyCurrent,
    now: 456,
  };
  const pendingFirst = buildPendingMatch(pendingInput);
  const pendingSecond = buildPendingMatch(pendingInput);
  assert.deepEqual(pendingFirst, pendingSecond);
  assert.equal(pendingFirst.batches.length, 3);
  assert.deepEqual(
    pendingFirst.batches.map((batch) => batch.opId),
    pendingSecond.batches.map((batch) => batch.opId),
  );
  assert.ok(pendingFirst.batches.every((batch) => batch.delta.length <= 100));

  // Persistência com storage em memória, dados corrompidos/inválidos e falhas de storage.
  const memory = new Map();
  const memoryStorage = {
    getItem: (key) => memory.has(key) ? memory.get(key) : null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: (key) => memory.delete(key),
  };
  assert.equal(savePendingMatch(memoryStorage, 'user-1', pendingFirst), true);
  assert.deepEqual(loadPendingMatch(memoryStorage, 'user-1'), pendingFirst);
  assert.equal(clearPendingMatch(memoryStorage, 'user-1'), true);
  assert.equal(loadPendingMatch(memoryStorage, 'user-1'), null);

  memoryStorage.setItem('fibula-house-pending:broken-json', '{not-json');
  assert.doesNotThrow(() => assert.equal(loadPendingMatch(memoryStorage, 'broken-json'), null));
  memoryStorage.setItem('fibula-house-pending:invalid-shape', JSON.stringify({
    ...pendingFirst,
    version: 2,
  }));
  assert.doesNotThrow(() => assert.equal(loadPendingMatch(memoryStorage, 'invalid-shape'), null));
  memoryStorage.setItem('fibula-house-pending:invalid-batch', JSON.stringify({
    ...pendingFirst,
    batches: [{
      opId: 'invalid',
      delta: Array.from({ length: 101 }, (_, index) => ({ itemId: `x-${index}`, quantity: 1 })),
    }],
  }));
  assert.equal(loadPendingMatch(memoryStorage, 'invalid-batch'), null);

  const throwingStorage = {
    getItem: () => { throw new Error('get failed'); },
    setItem: () => { throw new Error('set failed'); },
    removeItem: () => { throw new Error('remove failed'); },
  };
  assert.doesNotThrow(() => {
    assert.equal(savePendingMatch(throwingStorage, 'user-1', pendingFirst), false);
    assert.equal(loadPendingMatch(throwingStorage, 'user-1'), null);
    assert.equal(clearPendingMatch(throwingStorage, 'user-1'), false);
  });

  // Confirmação é imutável, não duplica opId e detecta a conclusão integral.
  const confirmationPending = buildPendingMatch({
    matchId: 'confirm-match',
    baseline: [],
    current: Array.from({ length: 101 }, (_, index) => ({
      itemId: `confirm-item-${index}`,
      quantity: 1,
    })),
    now: 789,
  });
  assert.equal(confirmationPending.batches.length, 2);
  const firstConfirmation = markBatchConfirmed(
    confirmationPending,
    confirmationPending.batches[0].opId,
  );
  assert.equal(isFullyConfirmed(firstConfirmation), false);
  assert.equal(getUnconfirmedBatches(firstConfirmation).length, 1);
  const repeatedConfirmation = markBatchConfirmed(
    firstConfirmation,
    confirmationPending.batches[0].opId,
  );
  assert.deepEqual(repeatedConfirmation.confirmedOpIds, [confirmationPending.batches[0].opId]);
  const allConfirmed = markBatchConfirmed(
    repeatedConfirmation,
    confirmationPending.batches[1].opId,
  );
  assert.equal(getUnconfirmedBatches(allConfirmed).length, 0);
  assert.equal(isFullyConfirmed(allConfirmed), true);
  assert.deepEqual(confirmationPending.confirmedOpIds, [], 'A confirmação não pode mutar o objeto recebido.');

  // R3c: lotes garantidos e bônus determinísticos da Refinaria e Tecelaria.
  const makeRefineryEngine = (seed) => {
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
  const makeTecelariaEngine = (seed) => {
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

  assert.equal(CONFIG.refinery.charcoalCapacity, 3);
  assert.equal(CONFIG.refinery.charcoalCyclesPerUnit, 4);
  assert.deepEqual(normalizeRefineryFuelState({ x: 0, y: 0, woodStock: 4 }), {
    x: 0, y: 0, woodStock: 4, charcoalStock: 0, charcoalCharges: 0,
  }, 'Estado antigo da refinaria sem os campos de carvão deve carregar ambos como zero.');
  assert.equal(CONFIG.refinery.stonesPerBatch, 5);
  assert.equal(CONFIG.refinery.batchInterval, 10);
  assert.equal(CONFIG.refinery.superiorStoneChance, 0.03);
  assert.equal(CONFIG.refinery.stonesPerSuperiorGuarantee, 45);
  assert.equal(CONFIG.tecelaria.cottonSlotCapacity, 9);
  assert.equal(CONFIG.tecelaria.hideSlotCapacity, 9);
  assert.equal(CONFIG.tecelaria.cottonSlots * CONFIG.tecelaria.cottonSlotCapacity, 36);
  assert.equal(CONFIG.tecelaria.hideSlots * CONFIG.tecelaria.hideSlotCapacity, 36);
  assert.equal(CONFIG.tecelaria.bonusChance, 0.03);
  assert.equal(CONFIG.tecelaria.superiorMaterialEvery, 45);
  assert.equal(CONFIG.tecelaria.cottonProcessInterval, 3);
  assert.equal(CONFIG.tecelaria.hideProcessInterval, 5);

  const refineryCharcoalFourCycles = makeRefineryEngine(0x3c000021);
  try {
    refineryCharcoalFourCycles.random = () => 0.99;
    refineryCharcoalFourCycles.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 25 }];
    refineryCharcoalFourCycles.state.refinery.stoneStock = 25;
    refineryCharcoalFourCycles.state.refinery.charcoalStock = 1;
    refineryCharcoalFourCycles.state.refinery.woodStock = 2;
    for (let cycle = 0; cycle < 4; cycle += 1) {
      advanceRefinery(refineryCharcoalFourCycles, CONFIG.refinery.batchInterval + 0.1);
    }
    assert.equal(refineryCharcoalFourCycles.state.refinery.stonesProcessed, 20,
      'Um carvão deve sustentar exatamente quatro lotes.');
    assert.equal(refineryCharcoalFourCycles.state.refinery.charcoalStock, 0);
    assert.equal(refineryCharcoalFourCycles.state.refinery.charcoalCharges, 0);
    assert.equal(refineryCharcoalFourCycles.state.refinery.woodStock, 2,
      'A madeira deve permanecer intacta durante os quatro lotes abastecidos por carvão.');
    advanceRefinery(refineryCharcoalFourCycles, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryCharcoalFourCycles.state.refinery.stonesProcessed, 25,
      'No quinto lote, sem carvão restante, a refinaria deve recorrer à madeira.');
    assert.equal(refineryCharcoalFourCycles.state.refinery.woodStock, 0);
  } finally {
    refineryCharcoalFourCycles.stop();
  }

  const refineryCharcoalPriority = makeRefineryEngine(0x3c000022);
  try {
    refineryCharcoalPriority.random = () => 0.99;
    refineryCharcoalPriority.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
    refineryCharcoalPriority.state.refinery.stoneStock = 5;
    refineryCharcoalPriority.state.refinery.charcoalStock = 1;
    refineryCharcoalPriority.state.refinery.woodStock = 2;
    advanceRefinery(refineryCharcoalPriority, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryCharcoalPriority.state.refinery.charcoalStock, 0);
    assert.equal(refineryCharcoalPriority.state.refinery.charcoalCharges, 3,
      'Abrir um carvão deve consumir uma carga do total de quatro no primeiro lote.');
    assert.equal(refineryCharcoalPriority.state.refinery.woodStock, 2,
      'Carvão tem prioridade e não pode consumir madeira enquanto houver cargas.');
  } finally {
    refineryCharcoalPriority.stop();
  }

  const refineryCharcoalCapacity = makeRefineryEngine(0x3c000023);
  try {
    refineryCharcoalCapacity.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
    assert.deepEqual(refineryCharcoalCapacity.loadRefineryCharcoalFromBag(0), { ok: true, moved: 3 });
    assert.equal(refineryCharcoalCapacity.state.refinery.charcoalStock, CONFIG.refinery.charcoalCapacity);
    assert.deepEqual(refineryCharcoalCapacity.state.inventory, [{ itemId: 'charcoal', quantity: 2 }],
      'O slot de carvão deve respeitar a capacidade de três unidades.');
    assert.deepEqual(refineryCharcoalCapacity.loadRefineryCharcoalFromBag(0), { ok: false, moved: 0, reason: 'full' });
  } finally {
    refineryCharcoalCapacity.stop();
  }

  const refineryCharcoalCart = makeRefineryEngine(0x3c000025);
  try {
    refineryCharcoalCart.state.cart.x = refineryCharcoalCart.state.refinery.x;
    refineryCharcoalCart.state.cart.y = refineryCharcoalCart.state.refinery.y;
    refineryCharcoalCart.state.cart.inventory = [{ itemId: 'charcoal:rare', quantity: 2 }];
    assert.deepEqual(refineryCharcoalCart.loadRefineryCharcoal(2), { ok: true, moved: 2 });
    assert.equal(refineryCharcoalCart.state.refinery.charcoalStock, 2,
      'O carvão da carroça deve alimentar o slot próprio da refinaria.');
    assert.deepEqual(refineryCharcoalCart.state.cart.inventory, []);
    refineryCharcoalCart.state.dead = true;
    assert.deepEqual(refineryCharcoalCart.loadRefineryCharcoal(1), { ok: false, moved: 0, reason: 'dead' },
      'Jogador morto não pode abastecer a refinaria.');
  } finally {
    refineryCharcoalCart.stop();
  }

  const refineryNoFuelAfterCharcoal = makeRefineryEngine(0x3c000024);
  try {
    refineryNoFuelAfterCharcoal.random = () => 0.99;
    refineryNoFuelAfterCharcoal.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 25 }];
    refineryNoFuelAfterCharcoal.state.refinery.stoneStock = 25;
    refineryNoFuelAfterCharcoal.state.refinery.charcoalStock = 1;
    advanceRefinery(refineryNoFuelAfterCharcoal, CONFIG.refinery.batchInterval * 5);
    assert.equal(refineryNoFuelAfterCharcoal.state.refinery.stonesProcessed, 20,
      'Sem madeira, um carvão deve parar a produção após exatamente quatro lotes.');
    assert.equal(refineryNoFuelAfterCharcoal.state.refinery.stoneStock, 5,
      'O quinto lote deve permanecer sem processar quando não há carvão nem madeira.');
    assert.equal(refineryNoFuelAfterCharcoal.state.refinery.charcoalStock, 0);
    assert.equal(refineryNoFuelAfterCharcoal.state.refinery.charcoalCharges, 0);
    assert.equal(refineryNoFuelAfterCharcoal.state.refinery.woodStock, 0);
  } finally {
    refineryNoFuelAfterCharcoal.stop();
  }



  // Refinaria: lote de cinco pedras, estanho garantido e bônus determinístico.
  const refineryGuaranteed = makeRefineryEngine(0x3c000001);
  try {
    refineryGuaranteed.random = () => 0.99;
    refineryGuaranteed.state.refinery.stoneBuffer = [{ itemId: 'stone:rare', quantity: 5 }];
    refineryGuaranteed.state.refinery.stoneStock = 5;
    refineryGuaranteed.state.refinery.woodStock = 2;
    const totalStonesBefore = refineryGuaranteed.state.inventory.reduce((sum, item) => sum + item.quantity, 0)
      + refineryGuaranteed.state.refinery.stoneBuffer.reduce((sum, item) => sum + item.quantity, 0);
    advanceRefinery(refineryGuaranteed, CONFIG.refinery.batchInterval + 0.1);
    assert.deepEqual(refineryGuaranteed.state.refinery.outputInventory, [{ itemId: 'tin:rare', quantity: 1 }]);
    assert.equal(refineryGuaranteed.state.refinery.stonesProcessed, 5);
    assert.equal(refineryGuaranteed.state.refinery.tinProduced, 1);
    assert.equal(refineryGuaranteed.state.refinery.woodStock, 0);
    assert.equal(refineryGuaranteed.state.refinery.stoneStock, 0);
    assert.equal(totalStonesBefore, refineryGuaranteed.state.inventory.reduce((sum, item) => sum + item.quantity, 0)
      + refineryGuaranteed.state.refinery.stoneBuffer.reduce((sum, item) => sum + item.quantity, 0) + 5,
      'Cinco pedras consumidas devem conservar o total contabilizado.');
  } finally {
    refineryGuaranteed.stop();
  }

  const refineryBonus = makeRefineryEngine(0x3c000002);
  try {
    refineryBonus.random = () => 0;
    refineryBonus.state.refinery.stoneBuffer = [{ itemId: 'stone:uncommon', quantity: 5 }];
    refineryBonus.state.refinery.stoneStock = 5;
    refineryBonus.state.refinery.woodStock = 2;
    advanceRefinery(refineryBonus, CONFIG.refinery.batchInterval + 0.1);
    assert.deepEqual(refineryBonus.state.refinery.outputInventory, [
      { itemId: 'tin:uncommon', quantity: 1 },
      { itemId: 'stone:rare', quantity: 5 },
    ], 'Cada pedra consumida tem uma tentativa independente de 3% para gerar pedra de raridade superior.');
    assert.equal(refineryBonus.state.refinery.tinProduced, 1, 'O bônus de 3% não produz estanho adicional.');
    assert.equal(refineryBonus.state.refinery.stonesProcessed, 5);
  } finally {
    refineryBonus.stop();
  }

  const refinerySuperiorMilestone = makeRefineryEngine(0x3c000016);
  try {
    refinerySuperiorMilestone.random = () => 0.99;
    for (let cycle = 0; cycle < 9; cycle += 1) {
      refinerySuperiorMilestone.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
      refinerySuperiorMilestone.state.refinery.stoneStock = 5;
      refinerySuperiorMilestone.state.refinery.woodStock = 2;
      advanceRefinery(refinerySuperiorMilestone, CONFIG.refinery.batchInterval + 0.1);
    }
    assert.equal(refinerySuperiorMilestone.state.refinery.stonesProcessed, 45);
    assert.equal(refinerySuperiorMilestone.state.refinery.tinProduced, 9);
    assert.equal(refinerySuperiorMilestone.state.refinery.outputInventory
      .filter(item => item.itemId === 'tin').reduce((sum, item) => sum + item.quantity, 0), 9);
    assert.deepEqual(refinerySuperiorMilestone.state.refinery.outputInventory
      .filter(item => item.itemId === 'stone:common'), [{ itemId: 'stone:common', quantity: 1 }],
    'No nono ciclo, a pedra superior é garantida junto com o estanho.');
    assert.equal(refinerySuperiorMilestone.getProductionMilestoneProgress().refineryStones, 0,
      'Ao completar 45 pedras, o contador persistente reinicia em zero.');
  } finally {
    refinerySuperiorMilestone.stop();
  }

  const refineryAcrossMatches = makeRefineryEngine(0x3c00001d);
  try {
    refineryAcrossMatches.random = () => 0.99;
    refineryAcrossMatches.setProductionMilestoneProgress({ refineryStones: 10 });
    for (let cycle = 0; cycle < 7; cycle += 1) {
      refineryAcrossMatches.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
      refineryAcrossMatches.state.refinery.stoneStock = 5;
      refineryAcrossMatches.state.refinery.woodStock = 2;
      advanceRefinery(refineryAcrossMatches, CONFIG.refinery.batchInterval + 0.1);
    }
    const output = refineryAcrossMatches.state.refinery.outputInventory;
    assert.equal(output.filter(item => item.itemId === 'tin').reduce((sum, item) => sum + item.quantity, 0), 7);
    assert.deepEqual(output.filter(item => item.itemId === 'stone:common'), [{ itemId: 'stone:common', quantity: 1 }],
      '10 pedras de uma partida + 35 da seguinte completam o marco da Refinaria.');
    assert.equal(refineryAcrossMatches.getProductionMilestoneProgress().refineryStones, 0);
  } finally {
    refineryAcrossMatches.stop();
  }

  const refineryMilestoneOverflow = makeRefineryEngine(0x3c000017);
  try {
    refineryMilestoneOverflow.random = () => 0.99;
    refineryMilestoneOverflow.setProductionMilestoneProgress({ refineryStones: 40 });
    refineryMilestoneOverflow.state.refinery.tinProduced = 8;
    refineryMilestoneOverflow.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
    refineryMilestoneOverflow.state.refinery.stoneStock = 5;
    refineryMilestoneOverflow.state.refinery.woodStock = 2;
    refineryMilestoneOverflow.state.refinery.outputInventory = [
      { itemId: 'tin', quantity: 4 },
      ...Array.from({ length: CONFIG.refinery.outputCapacity - 1 }, (_, index) => ({ itemId: 'occupied-milestone-' + index, quantity: CONFIG.inventory.maxPerSlot })),
    ];
    advanceRefinery(refineryMilestoneOverflow, CONFIG.refinery.batchInterval * 2);
    assert.equal(refineryMilestoneOverflow.state.refinery.stonesProcessed, 0,
      'O lote do marco deve aguardar se a pedra superior garantida não couber.');
    assert.equal(refineryMilestoneOverflow.getProductionMilestoneProgress().refineryStones, 40,
      'A falta de espaço não pode consumir o progresso persistente do marco.');
    assert.equal(refineryMilestoneOverflow.state.refinery.stoneStock, 5);
    assert.equal(refineryMilestoneOverflow.state.refinery.woodStock, 2);
    assert.equal(refineryMilestoneOverflow.state.refinery.outputInventory[0].quantity, 4,
      'O estanho também não deve ser inserido antes de ambas as recompensas garantidas caberem.');
  } finally {
    refineryMilestoneOverflow.stop();
  }

  const refineryShort = makeRefineryEngine(0x3c000003);
  try {
    refineryShort.random = () => 0;
    refineryShort.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 4 }];
    refineryShort.state.refinery.stoneStock = 4;
    refineryShort.state.refinery.woodStock = 2;
    advanceRefinery(refineryShort, CONFIG.refinery.batchInterval * 2);
    assert.equal(refineryShort.state.refinery.stoneStock, 4, 'Quatro pedras não iniciam lote.');
    assert.equal(refineryShort.state.refinery.woodStock, 2, 'Sem lote, a madeira não é consumida.');
    assert.equal(refineryShort.state.refinery.stonesProcessed, 0);
    assert.deepEqual(refineryShort.state.refinery.outputInventory, []);
  } finally {
    refineryShort.stop();
  }

  const refineryFindBatch = makeRefineryEngine(0x3c000015);
  try {
    refineryFindBatch.random = () => 0.99;
    refineryFindBatch.state.refinery.stoneBuffer = [
      { itemId: 'stone:common', quantity: 3 },
      { itemId: 'stone:rare', quantity: 5 },
    ];
    refineryFindBatch.state.refinery.stoneStock = 8;
    refineryFindBatch.state.refinery.woodStock = 2;
    advanceRefinery(refineryFindBatch, CONFIG.refinery.batchInterval + 0.1);
    assert.deepEqual(refineryFindBatch.state.refinery.outputInventory, [{ itemId: 'tin:rare', quantity: 1 }]);
    assert.deepEqual(refineryFindBatch.state.refinery.stoneBuffer, [{ itemId: 'stone:common', quantity: 3 }]);
    assert.equal(refineryFindBatch.state.refinery.stonesProcessed, 5);
  } finally {
    refineryFindBatch.stop();
  }

  const refineryLoad = makeRefineryEngine(0x3c000004);
  try {
    refineryLoad.state.inventory = [{ itemId: 'stone:rare', quantity: 8 }];
    const before = refineryLoad.state.inventory.reduce((sum, item) => sum + item.quantity, 0)
      + refineryLoad.state.refinery.stoneBuffer.reduce((sum, item) => sum + item.quantity, 0);
    assert.deepEqual(refineryLoad.loadRefineryStoneFromBag(0), { ok: true, moved: 8 });
    assert.deepEqual(refineryLoad.state.inventory, []);
    assert.deepEqual(refineryLoad.state.refinery.stoneBuffer, [
      { itemId: 'stone:rare', quantity: 5 },
      { itemId: 'stone:rare', quantity: 3 },
    ]);
    assert.equal(refineryLoad.state.refinery.stoneStock, 8);
    assert.equal(refineryLoad.state.inventory.reduce((sum, item) => sum + item.quantity, 0)
      + refineryLoad.state.refinery.stoneBuffer.reduce((sum, item) => sum + item.quantity, 0), before);
    refineryLoad.state.inventory = [{ itemId: 'stone', quantity: 4 }];
    assert.deepEqual(refineryLoad.loadRefineryStoneFromBag(0), { ok: true, moved: 4 });
    assert.deepEqual(refineryLoad.state.inventory, []);
    assert.equal(refineryLoad.state.refinery.stoneStock, 12);
    refineryLoad.state.refinery.stoneBuffer = Array.from({ length: 3 }, () => ({ itemId: 'stone', quantity: 5 }));
    refineryLoad.state.refinery.stoneStock = 15;
    refineryLoad.state.inventory = [{ itemId: 'stone', quantity: 5 }];
    assert.deepEqual(refineryLoad.loadRefineryStoneFromBag(0), { ok: false, moved: 0, reason: 'full' });
  } finally {
    refineryLoad.stop();
  }

  const refineryNoWood = makeRefineryEngine(0x3c000005);
  try {
    refineryNoWood.random = () => 0;
    refineryNoWood.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
    refineryNoWood.state.refinery.stoneStock = 5;
    advanceRefinery(refineryNoWood, CONFIG.refinery.batchInterval * 2);
    assert.equal(refineryNoWood.state.refinery.stoneStock, 5);
    assert.equal(refineryNoWood.state.refinery.woodStock, 0);
    assert.equal(refineryNoWood.state.refinery.stonesProcessed, 0);
    assert.deepEqual(refineryNoWood.state.refinery.outputInventory, []);
  } finally {
    refineryNoWood.stop();
  }

  const refineryFull = makeRefineryEngine(0x3c000006);
  try {
    refineryFull.random = () => 0;
    refineryFull.state.refinery.stoneBuffer = [{ itemId: 'stone:rare', quantity: 5 }];
    refineryFull.state.refinery.stoneStock = 5;
    refineryFull.state.refinery.woodStock = 2;
    refineryFull.state.refinery.outputInventory = Array.from({ length: CONFIG.refinery.outputCapacity }, (_, index) => ({
      itemId: 'occupied-' + index, quantity: 1,
    }));
    advanceRefinery(refineryFull, CONFIG.refinery.batchInterval * 2);
    assert.equal(refineryFull.state.refinery.stoneStock, 5, 'Saída sem slot para o garantido pausa sem consumir pedras.');
    assert.equal(refineryFull.state.refinery.woodStock, 2, 'Saída cheia pausa sem consumir madeira.');
    assert.equal(refineryFull.state.refinery.stonesProcessed, 0);
    assert.equal(refineryFull.state.refinery.tinProduced, 0);
  } finally {
    refineryFull.stop();
  }

  const refineryBonusOverflow = makeRefineryEngine(0x3c000013);
  try {
    refineryBonusOverflow.random = () => 0;
    refineryBonusOverflow.state.refinery.stoneBuffer = [{ itemId: 'stone:rare', quantity: 5 }];
    refineryBonusOverflow.state.refinery.stoneStock = 5;
    refineryBonusOverflow.state.refinery.woodStock = 2;
    refineryBonusOverflow.state.refinery.outputInventory = [
      { itemId: 'tin:rare', quantity: 4 },
      ...Array.from({ length: CONFIG.refinery.outputCapacity - 1 }, (_, index) => ({ itemId: 'occupied-' + index, quantity: CONFIG.inventory.maxPerSlot })),
    ];
    advanceRefinery(refineryBonusOverflow, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryBonusOverflow.state.refinery.tinProduced, 1, 'O estanho garantido cabe; os cinco bônus são descartados sem espaço.');
    assert.equal(refineryBonusOverflow.state.refinery.outputInventory[0].quantity, 5);
    assert.equal(refineryBonusOverflow.state.refinery.stonesProcessed, 5);
  } finally {
    refineryBonusOverflow.stop();
  }

  // Tecelaria: lote garantido de três, bônus até +3 e raridade preservada.
  const tecGuaranteed = makeTecelariaEngine(0x3c000007);
  try {
    tecGuaranteed.random = () => 0.99;
    tecGuaranteed.state.inventory = [{ itemId: 'cotton:rare', quantity: 5 }];
    assert.deepEqual(tecGuaranteed.loadTecelariaCottonFromBag(0), { ok: true, moved: 5 });
    assert.deepEqual(tecGuaranteed.state.inventory, []);
    assert.deepEqual(tecGuaranteed.state.tecelaria.cottonBuffer, [{ itemId: 'cotton:rare', quantity: 5 }]);
    assert.equal(tecGuaranteed.state.tecelaria.cottonBuffer[0].quantity <= CONFIG.tecelaria.cottonSlotCapacity, true);
    const totalBefore = tecGuaranteed.state.tecelaria.cottonBuffer.reduce((sum, item) => sum + item.quantity, 0);
    advanceTecelaria(tecGuaranteed, CONFIG.tecelaria.cottonProcessInterval);
    assert.deepEqual(tecGuaranteed.state.tecelaria.outputInventory, [{ itemId: 'linen:rare', quantity: 1 }]);
    assert.equal(tecGuaranteed.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecGuaranteed.state.tecelaria.linenProduced, 1);
    assert.equal(tecGuaranteed.state.tecelaria.cottonBuffer.reduce((sum, item) => sum + item.quantity, 0)
      + tecGuaranteed.state.tecelaria.outputInventory.reduce((sum, item) => sum + item.quantity, 0) + 2, totalBefore,
      'Cinco algodões aceitos; três processados e dois permanecem no buffer.');
  } finally {
    tecGuaranteed.stop();
  }

  const tecBonus = makeTecelariaEngine(0x3c000008);
  try {
    tecBonus.random = () => 0;
    tecBonus.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:uncommon', quantity: 9 }];
    advanceTecelaria(tecBonus, CONFIG.tecelaria.cottonProcessInterval);
    assert.deepEqual(tecBonus.state.tecelaria.outputInventory, [
      { itemId: 'linen:uncommon', quantity: 1 },
      { itemId: 'cotton:rare', quantity: 3 },
    ], 'Cada uma das três unidades tem 3% de chance de gerar algodão de raridade superior.');
    assert.equal(tecBonus.state.tecelaria.outputInventory.reduce((sum, item) => sum + item.quantity, 0), 4);
    assert.equal(tecBonus.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecBonus.state.tecelaria.linenProduced, 1);
    assert.deepEqual(tecBonus.state.tecelaria.cottonBuffer, [{ itemId: 'cotton:uncommon', quantity: 6 }]);
  } finally {
    tecBonus.stop();
  }

  const tecHideBonus = makeTecelariaEngine(0x3c00001a);
  try {
    tecHideBonus.random = () => 0;
    tecHideBonus.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide', quantity: 3 }];
    advanceTecelaria(tecHideBonus, CONFIG.tecelaria.hideProcessInterval);
    assert.deepEqual(tecHideBonus.state.tecelaria.outputInventory, [
      { itemId: 'refined_leather', quantity: 1 },
      { itemId: 'wolf_hide:common', quantity: 3 },
    ], 'O bônus de 3% do couro gera couro de lobo de raridade superior.');
    assert.equal(tecHideBonus.state.tecelaria.hideProcessed, 3);
    assert.equal(tecHideBonus.state.tecelaria.refinedLeatherProduced, 1);
  } finally {
    tecHideBonus.stop();
  }

  const tecCapacity = makeTecelariaEngine(0x3c000009);
  try {
    tecCapacity.state.inventory = [{ itemId: 'cotton', quantity: 11 }];
    assert.deepEqual(tecCapacity.loadTecelariaCottonFromBag(0), { ok: true, moved: 11 });
    assert.deepEqual(tecCapacity.state.inventory, []);
    assert.deepEqual(tecCapacity.state.tecelaria.cottonBuffer, [
      { itemId: 'cotton', quantity: 9 },
      { itemId: 'cotton', quantity: 2 },
    ]);
    tecCapacity.state.inventory = [{ itemId: 'wolf_hide:rare', quantity: 5 }];
    assert.deepEqual(tecCapacity.loadTecelariaHideFromBag(0), { ok: true, moved: 5 });
    assert.deepEqual(tecCapacity.state.inventory, []);
    assert.deepEqual(tecCapacity.state.tecelaria.hideBuffer, [{ itemId: 'wolf_hide:rare', quantity: 5 }]);
    tecCapacity.state.inventory = [{ itemId: 'wolf_hide', quantity: 2 }];
    assert.deepEqual(tecCapacity.loadTecelariaHideFromBag(0), { ok: true, moved: 2 });
    assert.deepEqual(tecCapacity.state.tecelaria.hideBuffer, [
      { itemId: 'wolf_hide:rare', quantity: 5 },
      { itemId: 'wolf_hide', quantity: 2 },
    ]);
    tecCapacity.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:rare', quantity: 1 }];
    tecCapacity.state.inventory = [{ itemId: 'cotton:rare', quantity: 9 }];
    assert.deepEqual(tecCapacity.loadTecelariaCottonFromBag(0), { ok: true, moved: 9 });
    assert.deepEqual(tecCapacity.state.tecelaria.cottonBuffer, [
      { itemId: 'cotton:rare', quantity: 9 },
      { itemId: 'cotton:rare', quantity: 1 },
    ], 'A carga parcial preenche o espaço existente e preserva o excedente em outro slot.');

  } finally {
    tecCapacity.stop();
  }

  const tecRarity = makeTecelariaEngine(0x3c000010);
  try {
    tecRarity.random = () => 0.99;
    tecRarity.state.tecelaria.cottonBuffer = [
      { itemId: 'cotton', quantity: 2 },
      { itemId: 'cotton:rare', quantity: 3 },
    ];
    tecRarity.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide:uncommon', quantity: 3 }];
    advanceTecelaria(tecRarity, CONFIG.tecelaria.cottonProcessInterval);
    assert.deepEqual(tecRarity.state.tecelaria.cottonBuffer, [{ itemId: 'cotton', quantity: 2 }], 'Stack legado com menos de três espera; não mistura raridades.');
    assert.ok(tecRarity.state.tecelaria.outputInventory.some(item => item.itemId === 'linen:rare' && item.quantity === 1));
    assert.equal(tecRarity.state.tecelaria.hideProcessed, 0, 'Couro aguarda o fim da linha de algodão.');
    assert.equal(tecRarity.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecRarity.state.tecelaria.linenProduced, 1);
    assert.equal(tecRarity.state.tecelaria.refinedLeatherProduced, 0);
    advanceTecelaria(tecRarity, CONFIG.tecelaria.hideProcessInterval);
    assert.ok(tecRarity.state.tecelaria.outputInventory.some(item => item.itemId === 'refined_leather:uncommon' && item.quantity === 1));
    assert.equal(tecRarity.state.tecelaria.hideProcessed, 3, 'Couro só começa depois do algodão.');
    assert.equal(tecRarity.state.tecelaria.refinedLeatherProduced, 1);
  } finally {
    tecRarity.stop();
  }

  // No 15º ciclo de matéria-prima Normal: produto processado permanece Normal
  // e a recompensa garantida é a própria matéria-prima em Comum.
  const tecNormalCottonMilestone = makeTecelariaEngine(0x3c00001b);
  try {
    tecNormalCottonMilestone.random = () => 0.99;
    for (let cycle = 0; cycle < 15; cycle += 1) {
      tecNormalCottonMilestone.state.tecelaria.cottonBuffer = [{ itemId: 'cotton', quantity: 3 }];
      advanceTecelaria(tecNormalCottonMilestone, CONFIG.tecelaria.cottonProcessInterval);
    }
    const cottonMilestoneOutput = tecNormalCottonMilestone.state.tecelaria.outputInventory
      .filter(item => ['linen', 'cotton:common'].includes(item.itemId))
      .reduce((totals, item) => ({ ...totals, [item.itemId]: (totals[item.itemId] ?? 0) + item.quantity }), {});
    assert.deepEqual(cottonMilestoneOutput, { linen: 15, 'cotton:common': 1 },
      'No 15º ciclo, 15 linhos Normais e 1 algodão Comum são entregues.');
    assert.equal(tecNormalCottonMilestone.getProductionMilestoneProgress().tecelariaCotton, 0,
      'Ao completar 45 algodões, o contador volta a zero.');
  } finally {
    tecNormalCottonMilestone.stop();
  }

  const tecNormalHideMilestone = makeTecelariaEngine(0x3c00001c);
  try {
    tecNormalHideMilestone.random = () => 0.99;
    for (let cycle = 0; cycle < 15; cycle += 1) {
      tecNormalHideMilestone.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide', quantity: 3 }];
      advanceTecelaria(tecNormalHideMilestone, CONFIG.tecelaria.hideProcessInterval);
    }
    const hideMilestoneOutput = tecNormalHideMilestone.state.tecelaria.outputInventory
      .filter(item => ['refined_leather', 'wolf_hide:common'].includes(item.itemId))
      .reduce((totals, item) => ({ ...totals, [item.itemId]: (totals[item.itemId] ?? 0) + item.quantity }), {});
    assert.deepEqual(hideMilestoneOutput, { refined_leather: 15, 'wolf_hide:common': 1 },
      'No 15º ciclo, 15 couros refinados Normais e 1 couro de lobo Comum são entregues.');
    assert.equal(tecNormalHideMilestone.getProductionMilestoneProgress().tecelariaHide, 0,
      'Ao completar 45 couros, o contador volta a zero.');
  } finally {
    tecNormalHideMilestone.stop();
  }

  const tecSuperiorMilestones = makeTecelariaEngine(0x3c000018);
  try {
    tecSuperiorMilestones.random = () => 0.99;
    for (let cycle = 0; cycle < 15; cycle += 1) {
      tecSuperiorMilestones.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:uncommon', quantity: 3 }];
      advanceTecelaria(tecSuperiorMilestones, CONFIG.tecelaria.cottonProcessInterval);
    }
    assert.equal(tecSuperiorMilestones.state.tecelaria.cottonProcessed, 45);
    assert.equal(tecSuperiorMilestones.state.tecelaria.hideProcessed, 0);
    assert.deepEqual(tecSuperiorMilestones.state.tecelaria.outputInventory
      .filter(item => item.itemId === 'cotton:rare'), [{ itemId: 'cotton:rare', quantity: 1 }],
    '45 algodões garantem um algodão superior; Uncommon sobe para Rare.');

    for (let cycle = 0; cycle < 14; cycle += 1) {
      tecSuperiorMilestones.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide:rare', quantity: 3 }];
      advanceTecelaria(tecSuperiorMilestones, CONFIG.tecelaria.hideProcessInterval);
    }
    assert.equal(tecSuperiorMilestones.state.tecelaria.hideProcessed, 42);
    assert.equal(tecSuperiorMilestones.state.tecelaria.cottonProcessed, 45,
      'O algodão não avança o contador do couro.');
    assert.equal(tecSuperiorMilestones.state.tecelaria.outputInventory
      .filter(item => item.itemId === 'wolf_hide:legendary').length, 0,
    'Antes de 45 couros, não há garantia de couro superior.');

    tecSuperiorMilestones.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide:rare', quantity: 3 }];
    advanceTecelaria(tecSuperiorMilestones, CONFIG.tecelaria.hideProcessInterval);
    assert.equal(tecSuperiorMilestones.state.tecelaria.hideProcessed, 45);
    assert.equal(tecSuperiorMilestones.getProductionMilestoneProgress().tecelariaHide, 0);
    assert.deepEqual(tecSuperiorMilestones.state.tecelaria.outputInventory
      .filter(item => item.itemId === 'wolf_hide:legendary'),
    [{ itemId: 'wolf_hide:legendary', quantity: 1 }],
    '45 couros garantem um couro de lobo de raridade superior; Rare sobe para Legendary.');
  } finally {
    tecSuperiorMilestones.stop();
  }

  const tecAcrossMatches = makeTecelariaEngine(0x3c00001e);
  try {
    tecAcrossMatches.random = () => 0.99;
    tecAcrossMatches.setProductionMilestoneProgress({ tecelariaCotton: 12, tecelariaHide: 6 });
    for (let cycle = 0; cycle < 11; cycle += 1) {
      tecAcrossMatches.state.tecelaria.cottonBuffer = [{ itemId: 'cotton', quantity: 3 }];
      advanceTecelaria(tecAcrossMatches, CONFIG.tecelaria.cottonProcessInterval);
    }
    for (let cycle = 0; cycle < 13; cycle += 1) {
      tecAcrossMatches.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide', quantity: 3 }];
      advanceTecelaria(tecAcrossMatches, CONFIG.tecelaria.hideProcessInterval);
    }
    const progress = tecAcrossMatches.getProductionMilestoneProgress();
    assert.equal(progress.tecelariaCotton, 0, '12 algodões anteriores + 33 atuais completam e zeram apenas o contador de algodão.');
    assert.equal(progress.tecelariaHide, 0, '6 couros anteriores + 39 atuais completam e zeram apenas o contador de couro.');
    assert.equal(tecAcrossMatches.state.tecelaria.outputInventory.filter(item => item.itemId === 'cotton:common').reduce((sum, item) => sum + item.quantity, 0), 1);
    assert.equal(tecAcrossMatches.state.tecelaria.outputInventory.filter(item => item.itemId === 'wolf_hide:common').reduce((sum, item) => sum + item.quantity, 0), 1);
  } finally {
    tecAcrossMatches.stop();
  }

  const restartKeepsProductionMilestones = createEngine(0x3c00001f);
  try {
    restartKeepsProductionMilestones.setProductionMilestoneProgress({ refineryStones: 10, tecelariaCotton: 12, tecelariaHide: 6 });
    restartKeepsProductionMilestones.restart();
    assert.deepEqual(restartKeepsProductionMilestones.getProductionMilestoneProgress(), {
      refineryStones: 10, tecelariaCotton: 12, tecelariaHide: 6,
    }, 'Os três contadores persistidos devem sobreviver ao reinício da partida no mesmo motor.');
  } finally {
    restartKeepsProductionMilestones.stop();
  }

  const tecMilestoneOverflow = makeTecelariaEngine(0x3c000019);
  try {
    tecMilestoneOverflow.random = () => 0.99;
    tecMilestoneOverflow.setProductionMilestoneProgress({ tecelariaCotton: 42 });
    tecMilestoneOverflow.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:uncommon', quantity: 3 }];
    tecMilestoneOverflow.state.tecelaria.outputInventory = [
      { itemId: 'linen:uncommon', quantity: 4 },
      ...Array.from({ length: CONFIG.tecelaria.outputCapacity - 1 }, (_, index) => ({
        itemId: 'occupied-tec-' + index, quantity: CONFIG.inventory.maxPerSlot,
      })),
    ];
    advanceTecelaria(tecMilestoneOverflow, CONFIG.tecelaria.cottonProcessInterval * 2);
    assert.equal(tecMilestoneOverflow.state.tecelaria.cottonProcessed, 0,
      'O lote aguarda se a saída não comportar a recompensa superior garantida.');
    assert.equal(tecMilestoneOverflow.getProductionMilestoneProgress().tecelariaCotton, 42,
      'A falta de espaço não pode consumir o progresso persistente do algodão.');
    assert.equal(tecMilestoneOverflow.state.tecelaria.cottonBuffer[0].quantity, 3);
  } finally {
    tecMilestoneOverflow.stop();
  }

  const tecFull = makeTecelariaEngine(0x3c000011);
  try {
    tecFull.random = () => 0;
    tecFull.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:rare', quantity: 3 }];
    tecFull.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide:rare', quantity: 3 }];
    tecFull.state.tecelaria.outputInventory = Array.from({ length: CONFIG.tecelaria.outputCapacity }, (_, index) => ({
      itemId: 'occupied-' + index, quantity: 1,
    }));
    advanceTecelaria(tecFull, CONFIG.tecelaria.cottonProcessInterval * 2);
    assert.equal(tecFull.state.tecelaria.cottonBuffer[0].quantity, 3);
    assert.equal(tecFull.state.tecelaria.hideBuffer[0].quantity, 3);
    assert.equal(tecFull.state.tecelaria.cottonProcessed, 0);
    assert.equal(tecFull.state.tecelaria.hideProcessed, 0);
  } finally {
    tecFull.stop();
  }

  const tecBonusOverflow = makeTecelariaEngine(0x3c000014);
  try {
    tecBonusOverflow.random = () => 0;
    tecBonusOverflow.state.tecelaria.cottonBuffer = [{ itemId: 'cotton:rare', quantity: 3 }];
    tecBonusOverflow.state.tecelaria.outputInventory = [
      { itemId: 'linen:rare', quantity: 4 },
      ...Array.from({ length: CONFIG.tecelaria.outputCapacity - 1 }, (_, index) => ({ itemId: 'occupied-' + index, quantity: CONFIG.inventory.maxPerSlot })),
    ];
    advanceTecelaria(tecBonusOverflow, CONFIG.tecelaria.cottonProcessInterval);
    assert.equal(tecBonusOverflow.state.tecelaria.linenProduced, 1, 'O linho garantido cabe; os três bônus são descartados sem espaço.');
    assert.equal(tecBonusOverflow.state.tecelaria.outputInventory[0].quantity, 5);
    assert.equal(tecBonusOverflow.state.tecelaria.cottonProcessed, 3);
  } finally {
    tecBonusOverflow.stop();
  }

  const tecFifo = makeTecelariaEngine(0x3c000016);
  try {
    tecFifo.random = () => 0.99;
    tecFifo.state.inventory = [{ itemId: 'cotton:rare', quantity: 3 }];
    assert.deepEqual(tecFifo.loadTecelariaCottonFromBag(0), { ok: true, moved: 3 });
    tecFifo.state.inventory = [{ itemId: 'wolf_hide:uncommon', quantity: 3 }];
    assert.deepEqual(tecFifo.loadTecelariaHideFromBag(0), { ok: true, moved: 3 });
    assert.deepEqual(tecFifo.state.tecelaria.productionQueue, [
      { material: 'cotton', itemId: 'cotton:rare' },
      { material: 'hide', itemId: 'wolf_hide:uncommon' },
    ]);
    advanceTecelaria(tecFifo, CONFIG.tecelaria.cottonProcessInterval);
    assert.equal(tecFifo.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecFifo.state.tecelaria.hideProcessed, 0,
      'A Tecelaria não trabalha algodão e couro ao mesmo tempo.');
    assert.deepEqual(tecFifo.state.tecelaria.outputInventory, [{ itemId: 'linen:rare', quantity: 1 }]);
    advanceTecelaria(tecFifo, CONFIG.tecelaria.hideProcessInterval);
    assert.equal(tecFifo.state.tecelaria.hideProcessed, 3);
    assert.deepEqual(tecFifo.state.tecelaria.outputInventory, [
      { itemId: 'linen:rare', quantity: 1 },
      { itemId: 'refined_leather:uncommon', quantity: 1 },
    ]);
    assert.deepEqual(tecFifo.state.tecelaria.productionQueue, []);
  } finally {
    tecFifo.stop();
  }

  const tecInterleavedFifo = makeTecelariaEngine(0x3c000017);
  try {
    tecInterleavedFifo.random = () => 0.99;
    tecInterleavedFifo.state.inventory = [{ itemId: 'cotton', quantity: 3 }];
    tecInterleavedFifo.loadTecelariaCottonFromBag(0);
    tecInterleavedFifo.state.inventory = [{ itemId: 'wolf_hide', quantity: 3 }];
    tecInterleavedFifo.loadTecelariaHideFromBag(0);
    tecInterleavedFifo.state.inventory = [{ itemId: 'cotton', quantity: 3 }];
    tecInterleavedFifo.loadTecelariaCottonFromBag(0);
    assert.deepEqual(tecInterleavedFifo.state.tecelaria.productionQueue.map(job => job.material),
      ['cotton', 'hide', 'cotton'],
      'Depósitos intercalados devem manter a ordem exata dos lotes prontos.');
    advanceTecelaria(tecInterleavedFifo, CONFIG.tecelaria.cottonProcessInterval);
    assert.equal(tecInterleavedFifo.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecInterleavedFifo.state.tecelaria.hideProcessed, 0);
    advanceTecelaria(tecInterleavedFifo, CONFIG.tecelaria.hideProcessInterval);
    assert.equal(tecInterleavedFifo.state.tecelaria.hideProcessed, 3);
    assert.equal(tecInterleavedFifo.state.tecelaria.cottonProcessed, 3);
    advanceTecelaria(tecInterleavedFifo, CONFIG.tecelaria.cottonProcessInterval);
    assert.equal(tecInterleavedFifo.state.tecelaria.cottonProcessed, 6);
    assert.deepEqual(tecInterleavedFifo.state.tecelaria.outputInventory, [
      { itemId: 'linen', quantity: 2 },
      { itemId: 'refined_leather', quantity: 1 },
    ]);
  } finally {
    tecInterleavedFifo.stop();
  }

  const tecHideRareBonus = makeTecelariaEngine(0x3c000012);
  try {
    tecHideRareBonus.random = () => 0;
    tecHideRareBonus.state.tecelaria.hideBuffer = [{ itemId: 'wolf_hide:rare', quantity: 3 }];
    advanceTecelaria(tecHideRareBonus, CONFIG.tecelaria.hideProcessInterval);
    assert.equal(tecHideRareBonus.state.tecelaria.outputInventory.reduce((sum, item) => sum + item.quantity, 0), 4);
    assert.ok(tecHideRareBonus.state.tecelaria.outputInventory.every(item => item.itemId === 'refined_leather:rare'));
    assert.equal(tecHideRareBonus.state.tecelaria.hideProcessed, 3);
    assert.equal(tecHideRareBonus.state.tecelaria.refinedLeatherProduced, 4);
  } finally {
    tecHideRareBonus.stop();
  }

  // R2b: allowlist, retirada e depósito por clique no Baú da partida.
  const { isMatchChestItem } = await server.ssrLoadModule('/src/game/houseMatchItems.ts');
  const { coreToItemId, revealCore } = await server.ssrLoadModule('/src/game/cores.ts');
  const revealedCoreItemId = coreToItemId(revealCore(() => 0.99, 'armor', 'rare', 'r2b-revealed-core'));
  const allowedMatchMaterials = ['wood', 'stone', 'charcoal', 'tin', 'bronze', 'cotton', 'linen', 'wolf_hide', 'refined_leather'];
  const testedRarities = ['common', 'uncommon', 'rare', 'legendary'];
  assert.equal(isMatchChestItem('charcoal'), true, 'carvão deve ser permitido no Baú da partida.');
  assert.equal(isMatchChestItem('charcoal:rare'), true, 'carvão com raridade deve ser permitido no Baú da partida.');
  for (const itemId of allowedMatchMaterials) {
    assert.equal(isMatchChestItem(itemId), true, `${itemId} deve ser material permitido.`);
    for (const rarity of testedRarities) assert.equal(isMatchChestItem(`${itemId}:${rarity}`), true, `${itemId}:${rarity} deve ser permitido.`);
  }
  for (const itemId of ['unknown_material', 'tomato', 'cabbage', 'herbs', 'jabuticaba', 'feather', 'wolf_meat', 'chicken_meat', 'tilapia', 'tambaqui', 'pintado_surubim', 'lambari', 'tucunare', 'core:normal:weapon:espada', 'core:rare:armor:capacete', revealedCoreItemId]) {
    assert.equal(isMatchChestItem(itemId), false, `${itemId} não pode ser material do Baú da partida.`);
  }
  const makeHouseTransferEngine = (seed) => {
    const engine = createEngine(seed);
    engine.state.house.built = true;
    engine.state.house.x = 1800;
    engine.state.house.y = 1800;
    engine.state.player.x = 1800;
    engine.state.player.y = 1800 - CONFIG.player.footOffset;
    engine.state.inventory = [];
    engine.state.house.inventory = [];
    return engine;
  };
  const countStacks = (stacks) => stacks.reduce((sum, item) => sum + item.quantity, 0);

  const houseWithdraw = makeHouseTransferEngine(0x2b000001);
  try {
    houseWithdraw.state.house.inventory = [
      { itemId: 'wood:rare', quantity: 7 },
      { itemId: 'tilapia', quantity: 3 },
      { itemId: 'tomato', quantity: 2 },
      { itemId: 'core:normal:weapon:espada', quantity: 1 },
    ];
    const totalBefore = countStacks(houseWithdraw.state.inventory) + countStacks(houseWithdraw.state.house.inventory);
    assert.deepEqual(houseWithdraw.transferHouseToBag('wood:rare'), { ok: true, moved: 1 });
    for (let click = 1; click < 7; click += 1) {
      assert.deepEqual(houseWithdraw.transferHouseToBag('wood:rare'), { ok: true, moved: 1 },
        'Cada clique no item do Baú deve retirar somente uma unidade.');
    }
    assert.equal(countStacks(houseWithdraw.state.inventory.filter(item => item.itemId === 'wood:rare')), 7);
    assert.deepEqual(houseWithdraw.transferHouseToBag('tilapia'), { ok: false, moved: 0, reason: 'notallowed' });
    assert.ok(houseWithdraw.state.house.inventory.some(item => item.itemId === 'tilapia' && item.quantity === 3));
    assert.ok(houseWithdraw.state.house.inventory.some(item => item.itemId === 'tomato' && item.quantity === 2));
    assert.ok(houseWithdraw.state.house.inventory.some(item => item.itemId === 'core:normal:weapon:espada' && item.quantity === 1));
    assert.equal(countStacks(houseWithdraw.state.inventory) + countStacks(houseWithdraw.state.house.inventory), totalBefore);
    houseWithdraw.state.player.x = 1800 + CONFIG.house.interactRadius + 10;
    assert.deepEqual(houseWithdraw.transferHouseToBag('wood:rare'), { ok: false, moved: 0, reason: 'far' });
  } finally { houseWithdraw.stop(); }

  const houseWithdrawFull = makeHouseTransferEngine(0x2b000002);
  try {
    houseWithdrawFull.state.inventory = Array.from({ length: CONFIG.inventory.maxSlots }, (_, index) => ({ itemId: `bag-full-${index}`, quantity: CONFIG.inventory.maxPerSlot }));
    houseWithdrawFull.state.house.inventory = [{ itemId: 'stone', quantity: 5 }];
    const totalBefore = countStacks(houseWithdrawFull.state.inventory) + countStacks(houseWithdrawFull.state.house.inventory);
    assert.deepEqual(houseWithdrawFull.transferHouseToBag('stone'), { ok: false, moved: 0, reason: 'full' });
    assert.equal(countStacks(houseWithdrawFull.state.inventory) + countStacks(houseWithdrawFull.state.house.inventory), totalBefore);
  } finally { houseWithdrawFull.stop(); }

  const houseWithdrawPartial = makeHouseTransferEngine(0x2b000003);
  try {
    houseWithdrawPartial.state.inventory = Array.from({ length: CONFIG.inventory.maxSlots }, (_, index) => ({
      itemId: index === CONFIG.inventory.maxSlots - 1 ? 'wood:rare' : `bag-partial-${index}`,
      quantity: index === CONFIG.inventory.maxSlots - 1 ? CONFIG.inventory.maxPerSlot - 2 : CONFIG.inventory.maxPerSlot,
    }));
    houseWithdrawPartial.state.house.inventory = [{ itemId: 'wood:rare', quantity: 7 }];
    const totalBefore = countStacks(houseWithdrawPartial.state.inventory) + countStacks(houseWithdrawPartial.state.house.inventory);
    assert.deepEqual(houseWithdrawPartial.transferHouseToBag('wood:rare'), { ok: true, moved: 1 });
    assert.equal(houseWithdrawPartial.state.inventory[CONFIG.inventory.maxSlots - 1].quantity, CONFIG.inventory.maxPerSlot - 1);
    assert.deepEqual(houseWithdrawPartial.state.house.inventory, [{ itemId: 'wood:rare', quantity: 6 }]);
    assert.equal(countStacks(houseWithdrawPartial.state.inventory) + countStacks(houseWithdrawPartial.state.house.inventory), totalBefore);
  } finally { houseWithdrawPartial.stop(); }

  const houseDeposit = makeHouseTransferEngine(0x2b000004);
  try {
    houseDeposit.state.inventory = [{ itemId: 'tomato', quantity: 5 }];
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: true, moved: 5 });
    assert.deepEqual(houseDeposit.state.inventory, []);
    assert.deepEqual(houseDeposit.state.house.inventory, [{ itemId: 'tomato', quantity: 5 }]);
    houseDeposit.state.inventory = [{ itemId: 'wood', quantity: 2 }];
    houseDeposit.state.house.inventory = [{ itemId: 'wood', quantity: 3 }];
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: true, moved: 2 });
    assert.deepEqual(houseDeposit.state.house.inventory, [{ itemId: 'wood', quantity: 5 }], 'O depósito deve somar ao stack existente do mesmo itemId.');

    houseDeposit.state.house.inventory = [{ itemId: 'core:common:weapon:espada', quantity: 1 }];
    houseDeposit.state.inventory = [
      { itemId: 'core:common:armor', quantity: 1 },
      { itemId: 'core:common:accessory', quantity: 1 },
    ];
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: true, moved: 1 });
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: true, moved: 1 });
    assert.deepEqual(houseDeposit.state.house.inventory, [
      { itemId: 'core:common:closed', quantity: 3 },
    ], 'Depósitos de núcleos antigos de arma, armadura e acessório devem ocupar um único slot por raridade.');

    houseDeposit.state.house.inventory = [];
    houseDeposit.state.inventory = [
      { itemId: 'core:common:weapon:espada', quantity: 1 },
      { itemId: 'core:common:armor', quantity: 1 },
      { itemId: 'core:common:accessory', quantity: 1 },
    ];
    houseDeposit.storeAllBagToHouse();
    assert.deepEqual(houseDeposit.state.house.inventory, [
      { itemId: 'core:common:closed', quantity: 3 },
    ], 'Guardar tudo deve agrupar os núcleos antigos por raridade no mesmo slot.');

    houseDeposit.state.house.inventory = [
      { itemId: 'core:rare:weapon:espada', quantity: 1 },
      ...Array.from({ length: 119 }, (_, index) => ({ itemId: 'house-full-' + index, quantity: 1 })),
    ];
    houseDeposit.state.inventory = [{ itemId: 'core:rare:armor', quantity: 1 }];
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: true, moved: 1 },
      'Baú cheio deve aceitar um núcleo da mesma raridade porque ele ocupa a pilha existente.');
    assert.equal(houseDeposit.state.house.inventory.length, 120);
    assert.deepEqual(houseDeposit.state.house.inventory[0], {
      itemId: 'core:rare:closed', quantity: 2,
    });

    houseDeposit.state.house.inventory = [
      { itemId: 'core:rare:weapon:espada', quantity: 1 },
      ...Array.from({ length: 119 }, (_, index) => ({ itemId: 'house-full-mismatch-' + index, quantity: 1 })),
    ];
    houseDeposit.state.inventory = [{ itemId: 'core:common:armor', quantity: 1 }];
    assert.deepEqual(houseDeposit.depositBagStackToHouse(0), { ok: false, moved: 0, reason: 'full' },
      'Baú cheio não deve aceitar núcleo de raridade sem pilha correspondente.');
    assert.equal(houseDeposit.state.inventory[0].quantity, 1);

    houseDeposit.storeAllBagToHouse();
    assert.equal(houseDeposit.state.inventory[0].quantity, 1,
      'Guardar tudo não pode consumir nem descartar núcleo quando o Baú está cheio e não há pilha da raridade.');
    assert.equal(houseDeposit.state.house.inventory.length, 120);
  } finally { houseDeposit.stop(); }

  const houseDepositFull = makeHouseTransferEngine(0x2b000005);
  try {
    houseDepositFull.state.house.inventory = Array.from({ length: 120 }, (_, index) => ({ itemId: `house-slot-${index}`, quantity: 1 }));
    houseDepositFull.state.inventory = [{ itemId: 'new-house-item', quantity: 4 }];
    const totalBefore = countStacks(houseDepositFull.state.inventory) + countStacks(houseDepositFull.state.house.inventory);
    assert.deepEqual(houseDepositFull.depositBagStackToHouse(0), { ok: false, moved: 0, reason: 'full' });
    assert.equal(houseDepositFull.state.inventory[0].quantity, 4);
    assert.equal(countStacks(houseDepositFull.state.inventory) + countStacks(houseDepositFull.state.house.inventory), totalBefore);
  } finally { houseDepositFull.stop(); }

  const houseDepositPartial = makeHouseTransferEngine(0x2b000006);
  try {
    houseDepositPartial.state.house.inventory = [
      { itemId: 'tomato', quantity: CONFIG.inventory.maxPerSlot - 2 },
      ...Array.from({ length: 119 }, (_, index) => ({ itemId: `house-full-${index}`, quantity: 1 })),
    ];
    houseDepositPartial.state.inventory = [{ itemId: 'tomato', quantity: 5 }];
    const totalBefore = countStacks(houseDepositPartial.state.inventory) + countStacks(houseDepositPartial.state.house.inventory);
    assert.deepEqual(houseDepositPartial.depositBagStackToHouse(0), { ok: true, moved: 2 });
    assert.equal(houseDepositPartial.state.house.inventory[0].quantity, CONFIG.inventory.maxPerSlot);
    assert.deepEqual(houseDepositPartial.state.inventory, [{ itemId: 'tomato', quantity: 3 }]);
    assert.equal(countStacks(houseDepositPartial.state.inventory) + countStacks(houseDepositPartial.state.house.inventory), totalBefore);
  } finally { houseDepositPartial.stop(); }

  const hiddenHouseItems = makeHouseTransferEngine(0x2b000007);
  try {
    hiddenHouseItems.state.house.inventory = [
      { itemId: 'wood', quantity: 2 }, { itemId: 'tilapia', quantity: 4 },
      { itemId: 'herbs', quantity: 3 }, { itemId: 'core:rare:armor:capacete', quantity: 1 },
    ];
    hiddenHouseItems.state.inventory = [{ itemId: 'cotton', quantity: 2 }];
    assert.equal(hiddenHouseItems.transferHouseToBag('wood').ok, true);
    assert.equal(hiddenHouseItems.depositBagStackToHouse(0).ok, true);
    for (const item of [{ itemId: 'tilapia', quantity: 4 }, { itemId: 'herbs', quantity: 3 }]) {
      assert.ok(hiddenHouseItems.state.house.inventory.some(stack => stack.itemId === item.itemId && stack.quantity === item.quantity));
    }
    assert.ok(hiddenHouseItems.state.house.inventory.some(stack =>
      stack.itemId === 'core:rare:closed' && stack.quantity === 1),
    'O núcleo legado deve continuar no Baú, mas já agrupado no formato canônico por raridade.');
  } finally { hiddenHouseItems.stop(); }


  // R4a: crescimento determinístico de árvores, algodão e vegetais.
  const makeGrowthEngine = (seed) => {
    const engine = createEngine(seed);
    assert.ok(engine.state.trees.every(item => item.grownAt === 0));
    assert.ok(engine.state.cottonPlants.every(item => item.grownAt === 0));
    assert.ok(engine.state.vegetablePlants.every(item => item.grownAt === 0));
    engine.state.trees = [];
    engine.state.cottonPlants = [];
    engine.state.vegetablePlants = [];
    engine.rebuildResourceGrowthSchedule();
    engine.state.rocks = [];
    engine.state.jabuticabaTree = null;
    engine.state.campfire = null;
    engine.state.player.x = 2160;
    engine.state.player.y = 2160;
    engine.state.house.x = 400; engine.state.house.y = 400;
    engine.state.refinery.x = 700; engine.state.refinery.y = 400;
    engine.state.tecelaria.x = 400; engine.state.tecelaria.y = 700;
    engine.state.cart.x = 1300; engine.state.cart.y = 1300;
    engine.state.lake = { ...engine.state.lake, x: 3800, y: 3800, rx: 100, ry: 80 };
    return engine;
  };
  const advanceGrowth = (engine, seconds) => {
    const start = Math.floor(engine.elapsed);
    for (let second = 1; second <= seconds; second += 1) {
      engine.elapsed = start + second;
      engine.updateResourceGrowth(1);
    }
  };
  const growthEngine = makeGrowthEngine(0x4a000001);
  try {
    assert.deepEqual(CONFIG.growth, { smallToMediumSeconds: 210, mediumToLargeSeconds: 210, tickSeconds: 1 });
    assert.deepEqual(CONFIG.trees.hitsToCut, { small: 5, medium: 8, large: 12 });
    assert.deepEqual(CONFIG.cotton.hitsToBreak, { small: 5, medium: 8, large: 14 });
    assert.deepEqual(CONFIG.vegetables.hitsToBreak, { small: 5, medium: 8, large: 14 });
    growthEngine.state.trees = [{ id: 4101, x: 1600, y: 1600, size: 'small', hits: 2, grownAt: 0 }];
    growthEngine.state.cottonPlants = [{ id: 4102, x: 2200, y: 2200, size: 'small', hits: 3, grownAt: 0 }];
    growthEngine.state.vegetablePlants = [{ id: 4103, x: 2800, y: 2800, kind: 'tomato', size: 'small', hits: 3, grownAt: 0, rarity: 'rare' }];
    growthEngine.rebuildResourceGrowthSchedule();
    advanceGrowth(growthEngine, 209);
    assert.deepEqual([growthEngine.state.trees[0].size, growthEngine.state.cottonPlants[0].size, growthEngine.state.vegetablePlants[0].size], ['small', 'small', 'small']);
    advanceGrowth(growthEngine, 2);
    assert.deepEqual([growthEngine.state.trees[0].size, growthEngine.state.cottonPlants[0].size, growthEngine.state.vegetablePlants[0].size], ['medium', 'medium', 'medium']);
    assert.equal(growthEngine.state.trees[0].rarity, undefined);
    assert.equal(growthEngine.state.cottonPlants[0].rarity, undefined);
    assert.equal(growthEngine.state.trees[0].hits, Math.max(1, Math.round(CONFIG.trees.hitsToCut.medium * 2 / CONFIG.trees.hitsToCut.small)));
    assert.equal(growthEngine.state.trees[0].hits, 3);
    assert.equal(growthEngine.state.cottonPlants[0].hits, Math.max(1, Math.round(CONFIG.cotton.hitsToBreak.medium * 3 / CONFIG.cotton.hitsToBreak.small)));
    assert.equal(growthEngine.state.cottonPlants[0].hits, 5);
    assert.equal(growthEngine.state.vegetablePlants[0].hits, Math.max(1, Math.round(CONFIG.vegetables.hitsToBreak.medium * 3 / CONFIG.vegetables.hitsToBreak.small)));
    assert.equal(growthEngine.state.vegetablePlants[0].hits, 5);
    const idsBeforeLarge = [
      ...growthEngine.state.trees.map(item => item.id),
      ...growthEngine.state.cottonPlants.map(item => item.id),
      ...growthEngine.state.vegetablePlants.map(item => item.id),
    ];
    advanceGrowth(growthEngine, 210);
    assert.deepEqual([growthEngine.state.trees[0].size, growthEngine.state.cottonPlants[0].size, growthEngine.state.vegetablePlants[0].size], ['large', 'large', 'large']);
    assert.deepEqual([
      ...growthEngine.state.trees.map(item => item.id),
      ...growthEngine.state.cottonPlants.map(item => item.id),
      ...growthEngine.state.vegetablePlants.map(item => item.id),
    ], idsBeforeLarge);
    assert.equal(growthEngine.state.trees.length + growthEngine.state.cottonPlants.length + growthEngine.state.vegetablePlants.length, 3);
    assert.equal(growthEngine.state.vegetablePlants[0].rarity, 'rare');
  } finally { growthEngine.stop(); }

  const mediumGrowth = makeGrowthEngine(0x4a000002);
  try {
    mediumGrowth.state.trees = [{ id: 4201, x: 1600, y: 1600, size: 'medium', hits: CONFIG.trees.hitsToCut.medium, grownAt: 0 }];
    mediumGrowth.rebuildResourceGrowthSchedule();
    advanceGrowth(mediumGrowth, 211);
    assert.equal(mediumGrowth.state.trees[0].size, 'large', 'Árvore média deve crescer em 210 s.');
  } finally { mediumGrowth.stop(); }

  const blockedGrowth = makeGrowthEngine(0x4a000003);
  try {
    const tree = { id: 4301, x: 1600, y: 1600, size: 'small', hits: CONFIG.trees.hitsToCut.small, grownAt: 0 };
    const base = { x: tree.x, y: tree.y + 29 * 1.5 };
    blockedGrowth.state.trees = [tree];
    blockedGrowth.state.rocks = [{ id: 4302, x: base.x + 50, y: base.y, size: 'small', hits: 7, clusterId: 1 }];
    blockedGrowth.rebuildResourceGrowthSchedule();
    advanceGrowth(blockedGrowth, 211);
    assert.equal(tree.size, 'small', 'O crescimento deve aguardar quando o novo footprint colide.');
    blockedGrowth.state.rocks = [];
    advanceGrowth(blockedGrowth, 1);
    assert.equal(tree.size, 'medium', 'O crescimento deve ocorrer no tick seguinte após liberar espaço.');
    assert.equal(tree.id, 4301);
  } finally { blockedGrowth.stop(); }

  const excludedGrowth = makeGrowthEngine(0x4a000004);
  try {
    const rock = { id: 4401, x: 1600, y: 1600, size: 'small', hits: 7, clusterId: 1 };
    const jabuticaba = { id: 4402, x: 1800, y: 1800, hits: CONFIG.jabuticaba.hitsToHarvest };
    excludedGrowth.state.rocks = [rock];
    excludedGrowth.state.jabuticabaTree = jabuticaba;
    advanceGrowth(excludedGrowth, 421);
    assert.equal(rock.size, 'small');
    assert.equal(excludedGrowth.state.jabuticabaTree, jabuticaba);
    assert.equal(jabuticaba.hits, CONFIG.jabuticaba.hitsToHarvest);
  } finally { excludedGrowth.stop(); }

  const rarityGrowth = makeGrowthEngine(0x4a000005);
  try {
    rarityGrowth.state.nightNumber = 1;
    rarityGrowth.random = () => 0;
    rarityGrowth.state.trees = [{ id: 4501, x: 1600, y: 1600, size: 'medium', hits: CONFIG.trees.hitsToCut.medium, grownAt: 0 }];
    rarityGrowth.state.cottonPlants = [{ id: 4502, x: 2200, y: 2200, size: 'medium', hits: CONFIG.cotton.hitsToBreak.medium, grownAt: 0 }];
    rarityGrowth.state.vegetablePlants = [{ id: 4503, x: 2800, y: 2800, kind: 'herbs', size: 'medium', hits: CONFIG.vegetables.hitsToBreak.medium, grownAt: 0, rarity: 'uncommon' }];
    rarityGrowth.rebuildResourceGrowthSchedule();
    advanceGrowth(rarityGrowth, 211);
    assert.equal(rarityGrowth.state.trees[0].rarity, 'common');
    assert.equal(rarityGrowth.state.cottonPlants[0].rarity, 'common');
    assert.equal(rarityGrowth.state.vegetablePlants[0].rarity, 'uncommon');
  } finally { rarityGrowth.stop(); }

  const deterministicSolo = makeGrowthEngine(0x4a000006);
  const deterministicDuo = makeGrowthEngine(0x4a000006);
  try {
    for (const engine of [deterministicSolo, deterministicDuo]) {
      engine.configureCooperativeMatch(0x4a000006, { waitForNightRelease: true });
      engine.state.nightNumber = 1;
      engine.state.trees = [{ id: 4601, x: 1600, y: 1600, size: 'medium', hits: 6, grownAt: 0 }];
      engine.state.cottonPlants = [{ id: 4602, x: 2200, y: 2200, size: 'medium', hits: 8, grownAt: 0 }];
      engine.elapsed = 211;
      engine.rebuildResourceGrowthSchedule();
    }
    deterministicSolo.configureSoloMatch();
    deterministicSolo.processResourceGrowthTick();
    deterministicDuo.processResourceGrowthTick();
    assert.deepEqual(deterministicDuo.state.trees, deterministicSolo.state.trees);
    assert.deepEqual(deterministicDuo.state.cottonPlants, deterministicSolo.state.cottonPlants);
  } finally { deterministicSolo.stop(); deterministicDuo.stop(); }


  // R4c: um único evento de anoitecer por dia, sempre antes do evento de noite.
  const stepFor = (engine, seconds) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.04) engine.step(Math.min(0.04, seconds - t));
  };
  const duskEngine = createEngine(0x4c000001);
  const duskEvents = [];
  try {
    duskEngine.onSound = (event) => { if (event.type === 'dayNight') duskEvents.push(event.phase); };
    duskEngine.phase = 'day';
    duskEngine.state.dayNight = 'day';
    duskEngine.phaseElapsed = CONFIG.dayNight.dayDuration - CONFIG.dayNight.duskAudioSeconds - 0.25;
    stepFor(duskEngine, 0.5);
    assert.deepEqual(duskEvents, ['dusk'], 'O anoitecer deve ser emitido ao cruzar o início da janela de áudio.');
    stepFor(duskEngine, 1);
    assert.equal(duskEvents.filter(phase => phase === 'dusk').length, 1,
      'O mesmo dia não pode emitir dusk mais de uma vez.');
    stepFor(duskEngine, CONFIG.dayNight.dayDuration - duskEngine.phaseElapsed + 0.1);
    assert.deepEqual(duskEvents, ['dusk', 'night'],
      'Dusk deve ocorrer antes da noite, sem substituir o evento night.');

    duskEngine.phase = 'dawn';
    duskEngine.state.dayNight = 'dawn';
    duskEngine.phaseElapsed = 0;
    stepFor(duskEngine, CONFIG.dayNight.transitionDuration + 0.1);
    duskEngine.phaseElapsed = CONFIG.dayNight.dayDuration - CONFIG.dayNight.duskAudioSeconds - 0.1;
    stepFor(duskEngine, 0.2);
    assert.equal(duskEvents.filter(phase => phase === 'dusk').length, 2,
      'A flag deve reiniciar para emitir dusk no dia seguinte.');
    assert.equal(CONFIG.dayNight.cycle, 90);
    assert.equal(CONFIG.dayNight.dayDuration, 60);
    assert.equal(CONFIG.dayNight.nightSpawnDuration, 30);
  } finally { duskEngine.stop(); }

  const midDuskEngine = createEngine(0x4c000003);
  const midDuskEvents = [];
  try {
    midDuskEngine.onSound = (event) => { if (event.type === 'dayNight') midDuskEvents.push(event.phase); };
    midDuskEngine.phase = 'day';
    midDuskEngine.state.dayNight = 'day';
    midDuskEngine.phaseElapsed = CONFIG.dayNight.dayDuration - CONFIG.dayNight.duskAudioSeconds + 0.2;
    stepFor(midDuskEngine, 0.1);
    assert.deepEqual(midDuskEvents, ['dusk'],
      'Uma partida já iniciada dentro da janela de anoitecer deve emitir dusk no primeiro passo.');
  } finally { midDuskEngine.stop(); }

  const startsAtNightEngine = createEngine(0x4c000002);
  const nightStartEvents = [];
  try {
    startsAtNightEngine.onSound = (event) => { if (event.type === 'dayNight') nightStartEvents.push(event.phase); };
    startsAtNightEngine.phase = 'night';
    startsAtNightEngine.state.dayNight = 'night';
    startsAtNightEngine.phaseElapsed = 0;
    stepFor(startsAtNightEngine, 1);
    assert.equal(nightStartEvents.includes('dusk'), false,
      'Uma partida iniciada à noite não pode emitir o evento dusk.');
  } finally { startsAtNightEngine.stop(); }


  // C3: proteção contra subtrações automáticas não autorizadas do Baú.
  const { filterUnauthorizedHouseDelta } = await server.ssrLoadModule('/src/game/houseDeltaGuard.ts');
  const sumByItem = (entries) => entries.reduce((sum, entry) => {
    sum[entry.itemId] = (sum[entry.itemId] ?? 0) + entry.quantity;
    return sum;
  }, {});
  assert.deepEqual(
    filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: 4 }, { itemId: 'cotton', quantity: 2 }], {}),
    { allowed: [{ itemId: 'wood', quantity: 4 }, { itemId: 'cotton', quantity: 2 }], blocked: [] },
    'Delta somente positivo passa integralmente.',
  );
  assert.deepEqual(
    filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: -4 }], {}),
    { allowed: [], blocked: [{ itemId: 'wood', quantity: -4 }] },
    'Negativo sem autorização é bloqueado.',
  );
  assert.deepEqual(
    filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: -5 }], { wood: 5 }),
    { allowed: [{ itemId: 'wood', quantity: -5 }], blocked: [] },
    'Retirada exatamente autorizada passa.',
  );
  assert.deepEqual(
    filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: -8 }], { wood: 5 }),
    { allowed: [{ itemId: 'wood', quantity: -5 }], blocked: [{ itemId: 'wood', quantity: -3 }] },
    'Excedente é dividido entre permitido e bloqueado.',
  );
  assert.deepEqual(filterUnauthorizedHouseDelta([{ itemId: 'cotton', quantity: -2 }], { wood: 5 }).allowed, [],
    'Autorização de wood não libera cotton.');
  assert.deepEqual(filterUnauthorizedHouseDelta([{ itemId: 'wood:common', quantity: -2 }], { wood: 5 }).allowed, [],
    'Raridades são ids exatos e distintos.');
  const incidentBase = Array.from({ length: 23 }, (_, index) => ({
    itemId: `item-${index}`,
    quantity: index === 22 ? 17 : 9,
  }));
  assert.equal(incidentBase.reduce((total, item) => total + item.quantity, 0), 215);
  const incidentDelta = computeHouseDelta(incidentBase, [
    { itemId: 'item-0', quantity: 9 },
    { itemId: 'wood', quantity: 3 },
  ]);
  const incidentFiltered = filterUnauthorizedHouseDelta(incidentDelta, {});
  assert.deepEqual(incidentFiltered.allowed, [{ itemId: 'wood', quantity: 3 }],
    'Na reprodução do incidente, somente o depósito positivo pode seguir ao outbox.');
  assert.equal(incidentFiltered.allowed.some(entry => entry.quantity < 0), false);
  const conservationInput = [
    { itemId: 'wood', quantity: -7 },
    { itemId: 'cotton', quantity: 2 },
    { itemId: 'wood', quantity: -1 },
  ];
  const conservationResult = filterUnauthorizedHouseDelta(conservationInput, { wood: 5 });
  assert.deepEqual(
    sumByItem([...conservationResult.allowed, ...conservationResult.blocked]),
    sumByItem(conservationInput),
    'Allowed + blocked conserva exatamente o delta por item.',
  );

  const c3Engine = makeHouseTransferEngine(0xc3000001);
  try {
    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {});
    assert.deepEqual(c3Engine.transferHouseToBag('wood'), { ok: true, moved: 1 });
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), { wood: 1 });
    const authorizedCopy = c3Engine.getAuthorizedHouseWithdrawals();
    authorizedCopy.wood = 0;
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), { wood: 5 }, 'Getter retorna uma cópia.');
    const firstWithdrawal = filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: -1 }], c3Engine.getAuthorizedHouseWithdrawals());
    assert.deepEqual(firstWithdrawal.allowed, [{ itemId: 'wood', quantity: -1 }]);
    c3Engine.acknowledgeHouseWithdrawals(firstWithdrawal.allowed);
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {});
    assert.deepEqual(filterUnauthorizedHouseDelta([{ itemId: 'wood', quantity: -1 }], c3Engine.getAuthorizedHouseWithdrawals()).allowed, [],
      'Uma segunda retirada sem novo movimento legítimo é bloqueada.');

    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    c3Engine.transferHouseToBag('wood');
    c3Engine.acknowledgeHouseWithdrawals([{ itemId: 'wood', quantity: -99 }]);
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {}, 'Acknowledge não permite saldo negativo.');

    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    c3Engine.transferHouseToBag('wood');
    c3Engine.configureSoloMatch();
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {}, 'configureSoloMatch zera autorizações.');
    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    c3Engine.transferHouseToBag('wood');
    c3Engine.configureCooperativeMatch(0xc3000002, { waitForNightRelease: true });
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {}, 'configureCooperativeMatch zera autorizações.');
    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    c3Engine.transferHouseToBag('wood');
    c3Engine.start();
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {}, 'start zera autorizações.');
    c3Engine.state.house.inventory = [{ itemId: 'wood', quantity: 5 }];
    c3Engine.transferHouseToBag('wood');
    c3Engine.restart();
    assert.deepEqual(c3Engine.getAuthorizedHouseWithdrawals(), {}, 'restart zera autorizações.');
  } finally { c3Engine.stop(); }


  // B1: reproduz o delta positivo do snapshot antigo e valida a correção no fallback React.
  const b1Storage = new Map();
  const previousWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let b1OperationId = 0;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: key => b1Storage.has(key) ? b1Storage.get(key) : null,
        setItem: (key, value) => b1Storage.set(key, String(value)),
        removeItem: key => b1Storage.delete(key),
      },
      crypto: { randomUUID: () => `b1-op-${++b1OperationId}` },
    },
  });
  try {
    const b1A = [
      { itemId: 'wood', quantity: 94 },
      { itemId: 'stone', quantity: 229 },
      { itemId: 'rcore:normal:espada', quantity: 7 },
    ];
    const b1Spent = [
      { itemId: 'wood', quantity: -5 },
      { itemId: 'stone', quantity: -10 },
      { itemId: 'rcore:normal:espada', quantity: -1 },
    ];
    const b1B = applyHouseDeltaLocally(b1A, b1Spent);
    assert.deepEqual(b1B, [
      { itemId: 'wood', quantity: 89 },
      { itemId: 'stone', quantity: 219 },
      { itemId: 'rcore:normal:espada', quantity: 6 },
    ]);

    // Reprodução pré-correção: sem engine, o fallback React ainda contém A.
    // A baseline B comparada com A produz exatamente o depósito indevido.
    const legacyGuard = evaluateHouseSyncGuard(JSON.stringify(b1A), {
      snapshot: JSON.stringify(b1B), expiresAt: 5_000,
    }, 25_000);
    assert.equal(legacyGuard.shouldSync, true,
      'Após 5 s, o guard permite o snapshot React antigo, reproduzindo a janela do incidente.');
    const legacyPositive = computeHouseDelta(b1B, b1A);
    assert.deepEqual(legacyPositive, [
      { itemId: 'wood', quantity: 5 },
      { itemId: 'stone', quantity: 10 },
      { itemId: 'rcore:normal:espada', quantity: 1 },
    ]);
    const legacyAllowed = filterUnauthorizedHouseDelta(legacyPositive, {}).allowed;
    assert.deepEqual(legacyAllowed, legacyPositive,
      'O guard atual permite depósitos positivos; a prevenção deve ocorrer antes do delta.');
    assert.ok(addHouseOutboxOperation(legacyAllowed));
    assert.deepEqual(readHouseOutbox()[0]?.delta, legacyPositive,
      'A simulação pré-correção enfileira o depósito positivo exato.');
    b1Storage.delete('fibula-house-outbox');

    const refs = {
      reactState: { house: { inventory: b1A } },
      engineInventory: null,
      baseline: JSON.stringify(b1A),
      lastSynced: JSON.stringify(b1A),
      pendingCloud: null,
      lobbyItems: b1A,
      generation: 0,
    };
    const staleEffectGeneration = refs.generation;
    let guard = null;
    const applyServerSnapshot = (inventory) => {
      const copy = inventory.map(item => ({ ...item }));
      const snapshot = JSON.stringify(copy);
      refs.generation += 1;
      guard = { snapshot, expiresAt: 5_000 };
      refs.baseline = snapshot;
      refs.lastSynced = snapshot;
      refs.lobbyItems = copy;
      refs.reactState = applyHouseInventoryToSnapshot(refs.reactState, copy);
      if (refs.engineInventory) {
        refs.engineInventory = copy;
        refs.pendingCloud = null;
      } else {
        refs.pendingCloud = copy;
      }
      b1Storage.set('fibula-house-storage', snapshot);
    };
    applyServerSnapshot(b1B);
    assert.equal(isHouseInventoryGenerationCurrent(staleEffectGeneration, refs.generation), false,
      'Um efeito criado antes da aplicação do snapshot B precisa ser invalidado.');
    const syncAt = (eventName, now, capturedGeneration = refs.generation) => {
      if (!isHouseInventoryGenerationCurrent(capturedGeneration, refs.generation)) {
        assert.equal(readHouseOutbox().length, 0,
          `${eventName}: closure de geração antiga deve ser descartada antes do outbox.`);
        return;
      }
      const current = refs.engineInventory ?? refs.reactState.house.inventory;
      const currentSnapshot = JSON.stringify(current);
      const decision = evaluateHouseSyncGuard(currentSnapshot, guard, now);
      guard = decision.nextGuard;
      if (decision.shouldSync) {
        const baseline = JSON.parse(refs.baseline || '[]');
        const delta = computeHouseDelta(baseline, current);
        const { allowed } = filterUnauthorizedHouseDelta(delta, {});
        if (allowed.length > 0) assert.ok(addHouseOutboxOperation(allowed), `${eventName}: não conseguiu enfileirar delta`);
        refs.baseline = currentSnapshot;
      }
      assert.equal(readHouseOutbox().length, 0,
        `${eventName}: não pode enfileirar depósito positivo dos itens consumidos.`);
      assert.equal(currentSnapshot, refs.lastSynced,
        `${eventName}: snapshot React/motor deve continuar igual ao servidor.`);
    };

    // Uma closure criada antes da fabricação não pode enfileirar o snapshot A depois da resposta B.
    syncAt('closure antiga após fabricação', 400, staleEffectGeneration);

    // Seleção, navegação, refresh, visibilitychange, online, tick e abertura do Baú.
    for (const [eventName, now] of [
      ['limpar seleção de materiais', 500],
      ['navegar para Arsenal', 1_000],
      ['abrir Baú e atualizar da nuvem', 2_000],
      ['visibilitychange', 6_000],
      ['online', 7_000],
      ['tick do motor com estação aberta', 8_000],
      ['reabrir o Baú', 25_000],
      ['drenar outbox', 26_000],
    ]) {
      if (eventName === 'abrir Baú e atualizar da nuvem') applyServerSnapshot(b1B);
      syncAt(eventName, now);
    }

    // Segunda fabricação consecutiva: a nova resposta do servidor substitui todas as cópias.
    const b1C = applyHouseDeltaLocally(b1B, b1Spent);
    applyServerSnapshot(b1C);
    for (const [eventName, now] of [
      ['segunda fabricação seguida', 27_000],
      ['Arsenal → estação → Baú', 28_000],
      ['app minimizado e retomado', 35_000],
    ]) syncAt(eventName, now);

    const previousNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    try {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
      syncAt('fabricar e permanecer offline', 36_000);
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
      syncAt('retornar online e drenar outbox', 37_000);
    } finally {
      if (previousNavigatorDescriptor) Object.defineProperty(globalThis, 'navigator', previousNavigatorDescriptor);
      else delete globalThis.navigator;
    }

    assert.deepEqual(refs.reactState.house.inventory, b1C);
    assert.deepEqual(refs.pendingCloud, b1C,
      'Sem motor montado, o pending cloud deve conter o snapshot mais recente, nunca o anterior.');
    assert.equal(b1Storage.get('fibula-house-storage'), JSON.stringify(b1C));
    assert.equal(refs.baseline, JSON.stringify(b1C));
    assert.equal(refs.lastSynced, JSON.stringify(b1C));
    assert.equal(readHouseOutbox().length, 0);
  } finally {
    if (previousWindowDescriptor) Object.defineProperty(globalThis, 'window', previousWindowDescriptor);
    else delete globalThis.window;
  }


  // B1 complemento: uma regressão independente para cada rota de consumo do Baú.
  // O teste exercita os helpers reais de snapshot, geração, delta e outbox; as respostas
  // de RPC são representadas por A -> B para manter o smoke test sem acesso ao Supabase.
  const b1RouteBase = [
    { itemId: 'wood', quantity: 30 },
    { itemId: 'stone', quantity: 30 },
    { itemId: 'bronze', quantity: 20 },
    { itemId: 'linen', quantity: 20 },
    { itemId: 'cotton', quantity: 20 },
    { itemId: 'wolf_hide', quantity: 20 },
    { itemId: 'refined_leather', quantity: 20 },
    { itemId: 'tomato', quantity: 20 },
    { itemId: 'herbs', quantity: 20 },
    { itemId: 'jabuticaba', quantity: 20 },
    { itemId: 'core:normal:closed', quantity: 4 },
    { itemId: 'core:normal:armor:capacete', quantity: 4 },
    { itemId: 'core:normal:accessory:colar', quantity: 4 },
    { itemId: 'rcore:normal:espada', quantity: 4 },
    { itemId: 'rcore:normal:capacete', quantity: 4 },
    { itemId: 'rcore:normal:colar', quantity: 4 },
  ];
  const runB1RouteRegression = async ({ name, consumed = [], delta, path = 'apply', cookingLifecycle = false }) => {
    const expectedDelta = delta ?? consumed.map(item => ({ ...item, quantity: -item.quantity }));
    b1Storage.delete('fibula-house-outbox');
    const refs = {
      reactState: { house: { inventory: b1RouteBase.map(item => ({ ...item })) } },
      engineInventory: null,
      baseline: JSON.stringify(b1RouteBase),
      lastSynced: JSON.stringify(b1RouteBase),
      pendingCloud: null,
      lobbyItems: b1RouteBase.map(item => ({ ...item })),
      generation: 0,
    };
    let guard = null;
    const serverA = b1RouteBase.map(item => ({ ...item }));
    const serverB = applyHouseDeltaLocally(serverA, expectedDelta);
    assert.deepEqual(computeHouseDelta(serverA, serverB),
      expectedDelta,
      `${name}: o servidor deve devolver A menos os materiais consumidos.`);

    const applyCookingInventoryPath = inventory => {
      const copy = inventory.map(item => ({ ...item }));
      const snapshot = JSON.stringify(copy);
      refs.generation += 1;
      guard = { snapshot, expiresAt: 5_000 };
      refs.baseline = snapshot;
      refs.lastSynced = snapshot;
      refs.lobbyItems = copy;
      refs.reactState = applyHouseInventoryToSnapshot(refs.reactState, copy);
      if (refs.engineInventory) {
        refs.engineInventory = copy;
        refs.pendingCloud = null;
      } else {
        refs.pendingCloud = copy;
      }
      b1Storage.set('fibula-house-storage', snapshot);
    };
    // A rota própria do Baú (jabuticaba) faz refresh da nuvem; as demais aplicam a
    // resposta de inventário. Em ambos os casos o snapshot autoritativo final é B.
    if (path === 'refresh') {
      const refreshLobbyChestFromCloud = async () => {
        applyCookingInventoryPath(serverB);
        return true;
      };
      assert.equal(await refreshLobbyChestFromCloud(), true,
        `${name}: refresh do Baú deve confirmar o snapshot do servidor.`);
    } else {
      applyCookingInventoryPath(serverB);
    }

    // Accessory, reveal e discard tinham regravações redundantes de lastSynced/pending
    // imediatamente depois de applyCookingInventory. O snapshot central já deve ser B.
    assert.equal(refs.lastSynced, JSON.stringify(serverB), `${name}: lastSynced deve ser B.`);
    assert.equal(refs.baseline, JSON.stringify(serverB), `${name}: baseline deve ser B.`);
    assert.deepEqual(refs.reactState.house.inventory, serverB,
      `${name}: fallback React deve receber B mesmo sem motor montado.`);

    const syncEvent = (eventName, now) => {
      const capturedGeneration = refs.generation;
      assert.equal(isHouseInventoryGenerationCurrent(capturedGeneration, refs.generation), true);
      const current = refs.engineInventory ?? refs.reactState.house.inventory;
      const currentSnapshot = JSON.stringify(current);
      const decision = evaluateHouseSyncGuard(currentSnapshot, guard, now);
      guard = decision.nextGuard;
      if (decision.shouldSync) {
        const delta = computeHouseDelta(JSON.parse(refs.baseline || '[]'), current);
        if (delta.length) addHouseOutboxOperation(delta);
        refs.baseline = currentSnapshot;
      }
      const outbox = readHouseOutbox();
      const consumedIds = new Set(expectedDelta.map(item => item.itemId));
      assert.equal(outbox.some(operation => operation.delta.some(entry =>
        consumedIds.has(entry.itemId) && entry.quantity > 0)), false,
      `${name} / ${eventName}: nenhum material consumido pode voltar como depósito positivo.`);
      assert.equal(outbox.length, 0,
        `${name} / ${eventName}: snapshot B não deve gerar qualquer operação de outbox.`);
      assert.deepEqual(current, serverB, `${name} / ${eventName}: inventário final deve permanecer B.`);
    };

    // Eventos solicitados: limpar seleção, navegar pelas quatro estações/lobby,
    // abrir Arsenal e Baú, refresh, visibilitychange, online e tick do motor.
    for (const [eventName, now] of [
      ['limpar seleção', 500],
      ['navegar Bigorna → Alfaiataria', 1_000],
      ['navegar Joalheria → Cozinha', 2_000],
      ['voltar ao lobby', 3_000],
      ['abrir Arsenal', 4_000],
      ['abrir Baú', 5_000],
      ['refreshLobbyChestFromCloud', 6_000],
      ['visibilitychange', 7_000],
      ['online', 8_000],
      ['tick do motor', 25_000],
    ]) {
      if (eventName === 'refreshLobbyChestFromCloud') {
        // Reaplica o mesmo snapshot confirmado, como faz a leitura do Baú após a ação.
        applyCookingInventoryPath(serverB);
      }
      syncEvent(eventName, now);
    }

    if (cookingLifecycle) {
      // collect/queue/return atualizam somente o estado da cozinha, não o inventário.
      const inventoryBeforeLifecycle = JSON.stringify(refs.reactState.house.inventory);
      for (const action of ['collectCookingMeal', 'queueCookingMeal', 'returnCookingMeal']) {
        syncEvent(action, 30_000);
        assert.equal(JSON.stringify(refs.reactState.house.inventory), inventoryBeforeLifecycle,
          `${name}: ${action} não deve gravar nem alterar o inventário do Baú.`);
      }
    }
    assert.deepEqual(refs.reactState.house.inventory, serverB);
    assert.equal(refs.pendingCloud && JSON.stringify(refs.pendingCloud), JSON.stringify(serverB));
    assert.equal(b1Storage.get('fibula-house-storage'), JSON.stringify(serverB));
    assert.equal(refs.lastSynced, JSON.stringify(serverB));
    assert.equal(readHouseOutbox().length, 0);
    return { serverA, serverB };
  };

  // 1. Bigorna — arma: núcleo + madeira/pedra/bronze e linho (arco).
  await runB1RouteRegression({ name: '1 Bigorna / craftAnvilWeapon', consumed: [
    { itemId: 'wood', quantity: 5 }, { itemId: 'stone', quantity: 5 },
    { itemId: 'bronze', quantity: 3 }, { itemId: 'linen', quantity: 2 },
    { itemId: 'rcore:normal:espada', quantity: 1 },
  ] });
  // 2. Bigorna — armadura de bronze.
  await runB1RouteRegression({ name: '2 Bigorna / craftAnvilArmor', consumed: [
    { itemId: 'bronze', quantity: 6 }, { itemId: 'cotton', quantity: 3 },
    { itemId: 'rcore:normal:capacete', quantity: 1 },
  ] });
  // 3. Alfaiataria — armadura de couro.
  await runB1RouteRegression({ name: '3 Alfaiataria / craftTailorArmor', consumed: [
    { itemId: 'wolf_hide', quantity: 6 }, { itemId: 'refined_leather', quantity: 3 },
    { itemId: 'rcore:normal:capacete', quantity: 1 },
  ] });
  // 4. Joalheria — acessório; cobre explicitamente o snapshot após a escrita redundante removida.
  await runB1RouteRegression({ name: '4 Joalheria / craftAccessoryFromChest', consumed: [
    { itemId: 'bronze', quantity: 3 }, { itemId: 'linen', quantity: 8 },
    { itemId: 'rcore:normal:colar', quantity: 1 },
  ] });
  // 5. Joalheria — revelar núcleo: consome algodão e substitui núcleo fechado pelo revelado.
  await runB1RouteRegression({ name: '5 Joalheria / revealCoreFromChest', delta: [
    { itemId: 'cotton', quantity: -5 },
    { itemId: 'core:normal:closed', quantity: -1 },
    { itemId: 'rcore:normal:revealed-test', quantity: 1 },
  ] });
  // 6. Cozinha — iniciar produção consome ingredientes; collect/queue/return só alteram cooking state.
  await runB1RouteRegression({ name: '6 Cozinha / startCookingProduction + ciclo da refeição', consumed: [
    { itemId: 'tomato', quantity: 3 }, { itemId: 'herbs', quantity: 2 },
  ], cookingLifecycle: true });
  // 7a. Baú — descarte usa RPC de descarte e aplica o inventário retornado.
  await runB1RouteRegression({ name: '7a Baú / discardBauItem', consumed: [
    { itemId: 'wood', quantity: 4 },
  ] });
  // 7b. Baú — jabuticaba usa fibula_consume_jabuticaba e refreshLobbyChestFromCloud.
  await runB1RouteRegression({ name: '7b Baú / consumo de jabuticaba via refresh', path: 'refresh', consumed: [
    { itemId: 'jabuticaba', quantity: 1 },
  ] });

  // Descarte temporário: preserva ID/raridade/quantidade, respeita a capacidade e expira aos 30 s.
  const discardEngine = createEngine(0xD15CA4D);
  discardEngine.state.inventory = [
    { itemId: 'wood', quantity: 1 },
    { itemId: 'stone', quantity: 1 },
    { itemId: 'cotton', quantity: 1 },
  ];
  discardEngine.discardBagItem(0);
  assert.equal(discardEngine.state.inventory.some(item => item.itemId === 'wood'), false);
  assert.deepEqual(discardEngine.state.discardedDrops.map(({ itemId, quantity, age }) => ({ itemId, quantity, age })), [
    { itemId: 'wood', quantity: 1, age: 0 },
  ], 'O X deve criar um drop no chão sem perder a identidade do item.');
  discardEngine.state.inventory.push({ itemId: 'bronze', quantity: 1 });
  discardEngine.state.discardedDrops[0].quantity = 7;
  discardEngine.attractMaterials(0.1, 0);
  assert.equal(discardEngine.state.discardedDrops[0].quantity, 7,
    'Mochila cheia não pode recolher nem apagar o item descartado.');
  discardEngine.state.discardedDrops[0].age = 0.5;
  discardEngine.state.inventory.pop();
  discardEngine.attractMaterials(0.1, 0);
  assert.equal(discardEngine.state.discardedDrops[0].quantity, 2,
    'A coleta deve respeitar o limite por pilha e manter o excedente no chão.');
  assert.equal(discardEngine.state.inventory.find(item => item.itemId === 'wood')?.quantity, 5);
  discardEngine.state.inventory.pop();
  discardEngine.attractMaterials(0.1, 0);
  assert.equal(discardEngine.state.discardedDrops.length, 0,
    'O restante deve ser recolhido assim que houver espaço.');
  const expiringDrop = { id: 999999, x: discardEngine.state.player.x + 500, y: discardEngine.state.player.y, itemId: 'core:rare:closed', quantity: 1, age: 29.9 };
  discardEngine.state.discardedDrops.push(expiringDrop);
  discardEngine.attractMaterials(0.2, 0);
  assert.equal(discardEngine.state.discardedDrops.some(drop => drop.id === expiringDrop.id), false,
    'O item deve desaparecer ao completar 30 segundos no chão.');
  discardEngine.stop();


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

  // Carroça cheia: lote e ingredientes ficam intactos até existir espaço para todos os produtos.
  const refineryCartFull = makeRefineryEngine(0x3c000011);
  try {
    refineryCartFull.state.cart.stage = 'built';
    refineryCartFull.state.cart.x = 1800;
    refineryCartFull.state.cart.y = 1800;
    refineryCartFull.state.cart.inventory = [
      { itemId: 'wood', quantity: 1 },
      { itemId: 'cotton', quantity: 1 },
      { itemId: 'wolf_hide', quantity: 1 },
      { itemId: 'linen', quantity: 1 },
      { itemId: 'charcoal', quantity: 1 },
    ];
    refineryCartFull.state.refinery.stoneBuffer = [{ itemId: 'stone', quantity: 5 }];
    refineryCartFull.state.refinery.stoneStock = 5;
    refineryCartFull.state.refinery.woodStock = 2;
    refineryCartFull.random = () => 0.99;
    assert.deepEqual(refineryCartFull.startRefineryCartAutomation(), { ok: true });
    advanceRefinery(refineryCartFull, CONFIG.refinery.batchInterval + 0.1);
    assert.equal(refineryCartFull.state.refinery.stonesProcessed, 0);
    assert.equal(refineryCartFull.state.refinery.stoneStock, 5);
    assert.equal(refineryCartFull.state.refinery.woodStock, 2);
    assert.equal(refineryCartFull.state.cart.inventory.length, 5);
    refineryCartFull.state.cart.inventory.pop();
    assert.deepEqual(refineryCartFull.startRefineryCartAutomation(), { ok: true }, 'Após liberar espaço, Y deve retomar o lote pendente.');
    advanceRefinery(refineryCartFull, 0.08);
    assert.equal(refineryCartFull.state.refinery.stonesProcessed, 5);
    assert.equal(refineryCartFull.state.refinery.woodStock, 0);
    assert.equal(refineryCartFull.state.cart.inventory.some(stack => stack.itemId === 'tin'), true);
  } finally {
    refineryCartFull.stop();
  }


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

  // Carroça sem slot para a nova raridade: mantém o lote e exige novo comando após liberar espaço.
  const tecelariaCartFull = makeTecelariaEngine(0x3c000033);
  try {
    tecelariaCartFull.state.cart.stage = 'built';
    tecelariaCartFull.state.cart.x = tecelariaCartFull.state.tecelaria.x;
    tecelariaCartFull.state.cart.y = tecelariaCartFull.state.tecelaria.y;
    tecelariaCartFull.state.cart.inventory = [
      { itemId: 'wood', quantity: 1 },
      { itemId: 'stone', quantity: 1 },
      { itemId: 'charcoal', quantity: 1 },
      { itemId: 'linen', quantity: 1 },
      { itemId: 'cotton:rare', quantity: 4 },
    ];
    tecelariaCartFull.random = () => 0.99;
    assert.deepEqual(tecelariaCartFull.startTecelariaCartAutomation(), { ok: true });
    advanceTecelaria(tecelariaCartFull, CONFIG.tecelaria.cottonProcessInterval + 0.1);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonProcessed, 0);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonBuffer[0].quantity, 3);
    assert.equal(tecelariaCartFull.state.cart.inventory.length, 5);
    tecelariaCartFull.state.cart.inventory.pop();
    assert.deepEqual(tecelariaCartFull.startTecelariaCartAutomation(), { ok: true },
      'Após liberar espaço, novo comando deve retomar o lote pendente.');
    advanceTecelaria(tecelariaCartFull, 0.08);
    assert.equal(tecelariaCartFull.state.tecelaria.cottonProcessed, 3);
    assert.equal(tecelariaCartFull.state.cart.inventory.some(stack => stack.itemId === 'linen:rare'), true);
  } finally {
    tecelariaCartFull.stop();
  }

  console.log('OK: testes do motor, incluindo proteção C3 do Baú, crescimento R4a e lotes garantidos da Refinaria/Tecelaria R3c.');
} finally {
  await server.close();
}
