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
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const healingDaySeconds = CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration;
  const { ATTRIBUTE_USAGE } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { getQuickRecipe, getPanMeal, getPanMealError, normalizeCookingMealEffects, COOKING_DURATION_SECONDS, MAX_COOKING_EFFECT_PERCENT, HEAL_DAILY_CAP } = await server.ssrLoadModule('/src/game/cooking.ts');

  const createEngine = (seed = 0xC001) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
  });
  const meal = (id, effects, slot = 'quick') => ({
    id, slot, name: 'Refeição de teste', icon: '🍲', rarity: 'common',
    effects, effectVersion: 6, ingredients: [{ itemId: 'wolf_meat', quantity: 10 }], durationSeconds: 60,
  });

  // Refeições são aplicadas no motor antes de a reinicialização iniciar o mundo.
  const restartEngine = createEngine();
  restartEngine.restart([meal('restart-meal', { forca: 8, velocidadeMovimento: 2 })]);
  assert.deepEqual(restartEngine.state.activeMeals.map(active => active.id), ['restart-meal']);
  assert.equal(restartEngine.state.activeMeals[0].remainingSeconds, 60);
  restartEngine.stop();

  // Carne concede o mesmo percentual aos três atributos de dano; cada classe usa seus pesos atuais.
  for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida']) {
    const engine = createEngine();
    engine.setClass(classId);
    const before = engine.getCookingDamageMultiplier();
    engine.activateStartingMeals([meal('damage-' + classId, { forca: 2, destreza: 2, inteligencia: 2 })]);
    const after = engine.getCookingDamageMultiplier();
    const weightedPercent = ['forca', 'inteligencia', 'destreza']
      .reduce((sum, attribute) => sum + ATTRIBUTE_USAGE[classId][attribute] * 2, 0);
    const expected = 1 + weightedPercent / 100;
    assert.ok(Math.abs(after / before - expected) < 1e-10,
      classId + ': carne deve aplicar o percentual real de dano conforme os atributos usados pela classe');
    engine.stop();
  }

  // Movimento usa o mesmo efeito-base da cozinha, sem alterar a velocidade de classe.
  for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida']) {
    const movementEngine = createEngine();
    movementEngine.setClass(classId);
    const baseMoveSpeed = movementEngine.getPlayerMoveSpeed();
    movementEngine.activateStartingMeals([meal('movement-' + classId, { velocidadeMovimento: 2 })]);
    assert.ok(Math.abs(movementEngine.getPlayerMoveSpeed() - baseMoveSpeed * 1.02) < 1e-10,
      classId + ': repolho deve aumentar a velocidade de movimento em 2%');
    movementEngine.stop();
  }

  // Tomate regenera percentual da vida máxima por segundo, exclusivamente na fase diurna.
  const healingEngine = createEngine();
  healingEngine.state.player.maxHp = 200;
  healingEngine.state.player.hp = 50;
  healingEngine.state.activeMeals = [{ ...meal('healing', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 60 }];
  healingEngine.phase = 'day';
  healingEngine.step(0.04);
  assert.ok(Math.abs(healingEngine.state.player.hp - (50 + 250 / healingDaySeconds * 0.04)) < 1e-8,
    'o teto de 250 HP deve ser distribuído uniformemente pela janela de cura do dia');
  for (const phase of ['night', 'dawn']) {
    healingEngine.phase = phase;
    healingEngine.state.player.hp = 50;
    healingEngine.step(0.04);
    assert.equal(healingEngine.state.player.hp, 50,
      'regeneração de refeição não deve ocorrer fora da fase diurna: ' + phase);
  }
  healingEngine.stop();

  const dayDistributionEngine = createEngine();
  dayDistributionEngine.state.player.maxHp = 1000; dayDistributionEngine.state.player.hp = 0;
  dayDistributionEngine.state.activeMeals = [{ ...meal('full-day-tomato', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
  dayDistributionEngine.phase = 'day'; dayDistributionEngine.phaseElapsed = 0;
  for (let i = 0; i < healingDaySeconds / 0.04; i++) dayDistributionEngine.step(0.04);
  assert.ok(Math.abs(dayDistributionEngine.local.dailyMealHealed - 250) < 1e-7,
    '10 tomates entregam até 250 HP ao longo de toda a janela de cura do dia');
  assert.ok(Math.abs(dayDistributionEngine.state.player.hp - 250) < 1e-7,
    'a cura do dia é gradual e totaliza o teto calculado, sem salto instantâneo');
  dayDistributionEngine.stop();

  // Velocidade de ataque usa o percentual direto para reduzir o intervalo real.
  for (const [index, classId] of ['guerreiro', 'mago', 'arqueiro', 'druida'].entries()) {
    const attackEngine = createEngine(0xCAFE + index);
    attackEngine.setClass(classId);
    const weaponSpeed = CONFIG.weapons[attackEngine.state.weapon].attackSpeed;
    const baseInterval = 1 / weaponSpeed;
    const boostedInterval = 1 / (weaponSpeed * 1.01);
    attackEngine.state.enemies = [{
      id: 90001 + index,
      x: attackEngine.state.player.x + 20,
      y: attackEngine.state.player.y,
      hp: 100,
      hitWait: 0,
      wobble: 0,
    }];
    attackEngine.local.attackTimer = (baseInterval + boostedInterval) / 2;
    attackEngine.autoAttack();
    assert.equal(attackEngine.state.shots.length, 0);
    assert.equal(attackEngine.state.enemies[0].hp, 100,
      classId + ': sem bônus, o ataque não deve antecipar o intervalo-base');
    attackEngine.activateStartingMeals([meal('attack-speed-' + classId, { velocidadeAtaque: 1 })]);
    attackEngine.autoAttack();
    assert.ok(attackEngine.state.shots.length > 0 || attackEngine.state.enemies[0].hp < 100,
      classId + ': velocidade de ataque deve reduzir o intervalo real');
    attackEngine.stop();
  }

  // Tabela de alimentos: 10 unidades equivalem ao percentual da raridade; 1 unidade equivale a 1/10.
  assert.deepEqual(getQuickRecipe('wolf_meat', 10).effects, { forca: 2, destreza: 2, inteligencia: 2 });
  assert.deepEqual(getQuickRecipe('wolf_meat', 1).effects, { forca: 0.2, destreza: 0.2, inteligencia: 0.2 });
  assert.deepEqual(getQuickRecipe('chicken_meat', 10).effects, { velocidadeColeta: 2 });
  assert.deepEqual(getQuickRecipe('tilapia', 10).effects, { velocidadeAtaque: 2 });
  assert.deepEqual(getQuickRecipe('tambaqui', 10).effects, { velocidadeAtaque: 4 });
  assert.deepEqual(getQuickRecipe('pintado_surubim', 10).effects, { velocidadeAtaque: 6 });
  assert.deepEqual(getQuickRecipe('lambari', 10).effects, { velocidadeAtaque: 9 });
  assert.deepEqual(getQuickRecipe('tucunare', 10).effects, { velocidadeAtaque: 12 });
  assert.deepEqual(getQuickRecipe('cabbage', 10).effects, { velocidadeMovimento: 2 });
  assert.deepEqual(getQuickRecipe('tomato', 10).effects, { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 });
  assert.equal(getQuickRecipe('tomato', 10).effectVersion, 6);
  for (const [rarity, cap] of [['normal',250],['common',500],['uncommon',750],['rare',1000],['legendary',1250]]) {
    const itemId = rarity === 'normal' ? 'tomato' : 'tomato:' + rarity;
    assert.equal(getQuickRecipe(itemId, 10).effects.healingCapPerDay, cap, 'teto diário da raridade ' + rarity);
  }
  assert.deepEqual(HEAL_DAILY_CAP, { normal:250, common:500, uncommon:750, rare:1000, legendary:1250 });
  assert.equal(getQuickRecipe('tomato', 5).effects.healingCapPerDay, 125);
  assert.ok(Math.abs(getQuickRecipe('tomato', 5).effects.healingPerSecond - 125 / healingDaySeconds) < 1e-10);
  assert.equal(getQuickRecipe('tomato', 20).effects.healingCapPerDay, 500);

  // Ervas ficam fora do divisor dos ingredientes principais e continuam potencializando a receita.
  const pan = (ingredients) => getPanMeal(ingredients);
  assert.equal(pan([{ itemId: 'tomato', quantity: 10 }]).effectVersion, 6);
  const tomato = 'tomato';
  const herbsNormal = 'herbs';
  const herbsLegendary = 'herbs:legendary';
  assert.ok(Math.abs(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]).effects.healingPerSecond - 275 / healingDaySeconds) < 1e-10);
  assert.ok(Math.abs(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 5 }]).effects.healingPerSecond - 262.5 / healingDaySeconds) < 1e-10);
  assert.ok(Math.abs(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsNormal, quantity: 1 }]).effects.healingPerSecond - 250.5 / healingDaySeconds) < 1e-10);
  const normalHerbTomato = pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsNormal, quantity: 10 }]);
  assert.ok(Math.abs(normalHerbTomato.effects.healingPerSecond - 255 / healingDaySeconds) < 1e-10);
  assert.equal(normalHerbTomato.effects.healingCapPerDay, 255);
  assert.equal(normalHerbTomato.durationSeconds, 1836);
  const legendaryHerbTomato = pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]);
  assert.equal(legendaryHerbTomato.effects.healingCapPerDay, 275);
  assert.equal(legendaryHerbTomato.durationSeconds, COOKING_DURATION_SECONDS * 1.1);
  const legendaryMeat = pan([{ itemId: 'wolf_meat:legendary', quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]);
  assert.deepEqual([legendaryMeat.effects.forca, legendaryMeat.effects.destreza, legendaryMeat.effects.inteligencia], [20, 20, 20]);
  assert.equal(MAX_COOKING_EFFECT_PERCENT, 20);

  // Todos os efeitos principais, inclusive o teto de cura, são divididos pela variedade; ervas ficam fora.
  const mixed = pan([
    { itemId: 'tomato', quantity: 10 },
    { itemId: 'cabbage', quantity: 10 },
    { itemId: herbsLegendary, quantity: 10 },
  ]);
  assert.ok(Math.abs(mixed.effects.healingPerSecond - 137.5 / healingDaySeconds) < 1e-10);
  assert.equal(mixed.effects.healingCapPerDay, 137.5);
  assert.equal(mixed.effects.velocidadeMovimento, 11);
  const mixedCap = pan([{ itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }]);
  assert.equal(mixedCap.effects.healingCapPerDay, 125, '10 tomates com um segundo ingrediente dividem o teto por dois');
  assert.ok(Math.abs(mixedCap.effects.healingPerSecond - 125 / healingDaySeconds) < 1e-10);
  const threeMainCap = pan([
    { itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }, { itemId: 'wolf_meat', quantity: 10 },
  ]);
  assert.ok(Math.abs(threeMainCap.effects.healingPerSecond - (250 / 3) / healingDaySeconds) < 1e-10);
  assert.ok(Math.abs(threeMainCap.effects.healingCapPerDay - 250 / 3) < 1e-10,
    'o teto é dividido pelos três ingredientes principais diferentes');
  const partialTomatoCap = pan([{ itemId: tomato, quantity: 5 }, { itemId: 'cabbage', quantity: 5 }]);
  assert.equal(partialTomatoCap.effects.healingCapPerDay, 62.5,
    '5 tomates valem 125 HP antes da divisão pelos dois ingredientes');
  assert.ok(Math.abs(partialTomatoCap.effects.healingPerSecond - 62.5 / healingDaySeconds) < 1e-10);
  const rareMixedCap = pan([{ itemId: 'tomato:rare', quantity: 10 }, { itemId: 'cabbage:rare', quantity: 10 }]);
  assert.equal(rareMixedCap.effects.healingCapPerDay, 500,
    'a raridade define o teto base e a mistura divide por dois');
  const herbMixedCap = pan([
    { itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }, { itemId: herbsLegendary, quantity: 10 },
  ]);
  assert.equal(herbMixedCap.effects.healingCapPerDay, 137.5,
    'ervas potencializam o teto já dividido, sem entrar no divisor');

  // Ervas primeiro na lista não definem a raridade dos ingredientes principais.
  const herbsFirst = pan([
    { itemId: herbsLegendary, quantity: 10 },
    { itemId: 'tomato', quantity: 10 },
  ]);
  assert.equal(herbsFirst.rarity, 'normal');
  assert.equal(herbsFirst.effects.healingCapPerDay, 275);
  assert.ok(Math.abs(herbsFirst.effects.healingPerSecond - 275 / healingDaySeconds) < 1e-10);

  // A duração base é 30 minutos; ervas multiplicam proporcionalmente.
  assert.equal(pan([{ itemId: tomato, quantity: 10 }]).durationSeconds, COOKING_DURATION_SECONDS);
  assert.equal(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]).durationSeconds, COOKING_DURATION_SECONDS * 1.1);

  // Refeições antigas com ervas ganham o bônus ao recalcular, preservando duração e demais campos.
  const legacyHerbMeal = {
    ...meal('legacy-herbs', { healingPerSecond: 2 }, 'pan'),
    ingredients: [{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }],
    durationSeconds: 86400,
    customStoredField: 'preservar',
  };
  legacyHerbMeal.effectVersion = 4;
  const normalizedLegacy = normalizeCookingMealEffects(legacyHerbMeal);
  assert.equal(normalizedLegacy.effects.healingCapPerDay, 275);
  assert.ok(Math.abs(normalizedLegacy.effects.healingPerSecond - 275 / healingDaySeconds) < 1e-10);
  assert.equal(normalizedLegacy.durationSeconds, 86400);
  assert.equal(normalizedLegacy.customStoredField, 'preservar');
  assert.equal(normalizedLegacy.effectVersion, 6);

  // Se a receita antiga não puder ser recalculada, zera efeitos sem perder a duração.
  const invalidLegacy = {
    ...legacyHerbMeal,
    id: 'legacy-invalid',
    ingredients: [{ itemId: 'unknown_ingredient', quantity: 10 }],
    effects: { healingPerSecond: 99 },
  };
  assert.deepEqual(normalizeCookingMealEffects(invalidLegacy).effects, {});
  assert.equal(normalizeCookingMealEffects(invalidLegacy).durationSeconds, 86400);

  // Regras da panela permanecem: só ervas inválido, 4 variedades/40 unidades válidas.
  assert.ok(getPanMealError([{ itemId: herbsLegendary, quantity: 10 }]));
  assert.equal(getPanMealError([
    { itemId: 'tomato', quantity: 10 },
    { itemId: 'cabbage', quantity: 10 },
    { itemId: 'wolf_meat', quantity: 10 },
    { itemId: herbsLegendary, quantity: 10 },
  ]), null);
  assert.notEqual(getPanMealError([
    { itemId: 'tomato', quantity: 10 },
    { itemId: 'cabbage', quantity: 10 },
    { itemId: 'wolf_meat', quantity: 10 },
    { itemId: herbsLegendary, quantity: 11 },
  ]), null);

  // Refeições persistidas antes da versão 5 são recalculadas, sem mudar durationSeconds.
  const legacyMeal = meal('legacy-meal', { forca: 12, destreza: 12 });
  legacyMeal.effectVersion = 4;
  assert.deepEqual(normalizeCookingMealEffects(legacyMeal).effects,
    { forca: 2, destreza: 2, inteligencia: 2 });
  assert.equal(normalizeCookingMealEffects(legacyMeal).durationSeconds, 60);
  assert.equal(normalizeCookingMealEffects(legacyMeal).effectVersion, 6);

  // Teto diário: vida cheia não consome o orçamento e a cura nunca ultrapassa o cap.
  const cappedEngine = createEngine();
  cappedEngine.state.player.maxHp = 200; cappedEngine.state.player.hp = 200;
  cappedEngine.state.activeMeals = [{ ...meal('capped-tomato', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
  cappedEngine.phase = 'day'; cappedEngine.step(1);
  assert.equal(cappedEngine.local.dailyMealHealed, 0, 'vida cheia não consome o teto');
  let healed = 0;
  for (let i=0;i<4000;i++) {
    cappedEngine.phase = 'day'; cappedEngine.phaseElapsed = 0; cappedEngine.state.player.hp = 199;
    const before = cappedEngine.state.player.hp; cappedEngine.step(0.04); healed += cappedEngine.state.player.hp - before;
  }
  assert.ok(healed <= 250 + 1e-8);
  assert.ok(Math.abs(cappedEngine.local.dailyMealHealed - 250) < 1e-7, 'a cura deve parar ao esgotar o teto');
  cappedEngine.phase = 'day'; cappedEngine.phaseElapsed = 0; cappedEngine.state.player.hp = 100; cappedEngine.step(1);
  assert.equal(cappedEngine.state.player.hp, 100, 'não pode curar após esgotar o teto');
  cappedEngine.stop();

  // Fases sem regeneração e renovação ao entrar no novo dia.
  const phaseEngine = createEngine(); phaseEngine.state.player.maxHp = 200; phaseEngine.state.player.hp = 50;
  phaseEngine.state.activeMeals = [{ ...meal('phase-meal', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
  for (const phase of ['dawn','night']) {
    phaseEngine.phase = phase; phaseEngine.phaseElapsed = 0; phaseEngine.state.player.hp = 50; phaseEngine.step(0.04);
    assert.equal(phaseEngine.state.player.hp, 50, 'não deve curar na fase ' + phase);
  }
  phaseEngine.phase = 'day'; phaseEngine.phaseElapsed = CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration;
  phaseEngine.state.player.hp = 50; phaseEngine.step(0.04);
  assert.equal(phaseEngine.state.player.hp, 50, 'não deve curar durante o período de dusk');
  phaseEngine.local.dailyMealHealed = 200; phaseEngine.phase = 'dawn';
  phaseEngine.phaseElapsed = CONFIG.dayNight.transitionDuration - 0.04; phaseEngine.state.player.hp = 50;
  phaseEngine.step(0.04);
  assert.equal(phaseEngine.phase, 'day'); assert.equal(phaseEngine.local.dailyMealHealed, 0);
  phaseEngine.state.player.hp = 50; phaseEngine.phaseElapsed = 0; phaseEngine.step(0.04);
  assert.ok(phaseEngine.state.player.hp > 50, 'o novo dia deve permitir cura novamente'); phaseEngine.stop();

  // Dano no fim do dia consome somente o teto restante.
  const lateDayEngine = createEngine(); lateDayEngine.state.player.maxHp = 200; lateDayEngine.state.player.hp = 50;
  lateDayEngine.state.activeMeals = [{ ...meal('late-day', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
  lateDayEngine.local.dailyMealHealed = 249.9; lateDayEngine.phase = 'day'; lateDayEngine.phaseElapsed = 0; lateDayEngine.step(0.04);
  assert.ok(Math.abs(lateDayEngine.state.player.hp - 50.1) < 1e-8); assert.equal(lateDayEngine.local.dailyMealHealed, 250); lateDayEngine.stop();

  // Cura de tomate usa HP fixos por segundo, independentemente da vida máxima da classe.
  const classHealing = [];
  for (const classId of ['guerreiro','druida']) {
    const classEngine = createEngine(); classEngine.setClass(classId); classEngine.state.player.hp = classEngine.state.player.maxHp / 2;
    const maxHp = classEngine.state.player.maxHp;
    classEngine.state.activeMeals = [{ ...meal('class-' + classId, { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
    classEngine.phase = 'day'; classEngine.phaseElapsed = 0; const before = classEngine.state.player.hp; classEngine.step(0.04);
    classHealing.push({ maxHp, healed: classEngine.state.player.hp - before }); classEngine.stop();
  }
  assert.ok(classHealing[0].maxHp > classHealing[1].maxHp, 'Guerreiro deve ter mais vida máxima que Druida');
  assert.ok(Math.abs(classHealing[0].healed - classHealing[1].healed) < 1e-8,
    'o mesmo teto de tomate cura a mesma quantidade fixa de HP em qualquer classe');

  // Refeições com o mesmo efeito não somam: prevalece o maior teto de cura.
  const stackedEngine = createEngine(); stackedEngine.state.player.maxHp = 200; stackedEngine.state.player.hp = 50;
  stackedEngine.state.activeMeals = [
    { ...meal('stack-a', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 },
    { ...meal('stack-b', { healingPerSecond: 125 / healingDaySeconds, healingCapPerDay: 125 }, 'pan'), remainingSeconds: 500 },
  ];
  stackedEngine.phase = 'day'; stackedEngine.phaseElapsed = 0; const stackBefore = stackedEngine.state.player.hp; stackedEngine.step(0.04);
  assert.ok(Math.abs(stackedEngine.state.player.hp - stackBefore - (250 / healingDaySeconds * 0.04)) < 1e-8,
    'duas refeições simultâneas devem manter apenas o maior teto, sem somar cura');
  stackedEngine.local.dailyMealHealed = 250; stackedEngine.state.player.hp = 50; stackedEngine.phase = 'day'; stackedEngine.phaseElapsed = 0;
  stackedEngine.step(0.04); assert.equal(stackedEngine.local.dailyMealHealed, 250, 'a segunda refeição não cria um segundo teto'); stackedEngine.stop();

  // Reiniciar a partida também zera o contador diário local.
  const resetMealEngine = createEngine(); resetMealEngine.local.dailyMealHealed = 123;
  resetMealEngine.restart();
  assert.equal(resetMealEngine.local.dailyMealHealed, 0, 'o contador deve zerar no início/reset da partida');
  resetMealEngine.stop();

  // Frango reduz proporcionalmente o intervalo de coleta.
  const gatheringEngine = createEngine();
  const baseGatheringInterval = gatheringEngine.getCookingGatheringInterval();
  gatheringEngine.activateStartingMeals([meal('gathering', { velocidadeColeta: 2 })]);
  assert.ok(Math.abs(gatheringEngine.getCookingGatheringInterval() - baseGatheringInterval / 1.02) < 1e-10,
    '2% de velocidade de coleta deve reduzir o intervalo em 1/1,02');
  gatheringEngine.stop();

  const dayDistributionEngine = createEngine();
  dayDistributionEngine.state.player.maxHp = 1000; dayDistributionEngine.state.player.hp = 0;
  dayDistributionEngine.state.activeMeals = [{ ...meal('full-day-tomato', { healingPerSecond: 250 / healingDaySeconds, healingCapPerDay: 250 }), remainingSeconds: 500 }];
  dayDistributionEngine.phase = 'day'; dayDistributionEngine.phaseElapsed = 0;
  for (let i = 0; i < healingDaySeconds / 0.04; i++) dayDistributionEngine.step(0.04);
  assert.ok(Math.abs(dayDistributionEngine.local.dailyMealHealed - 250) < 1e-7,
    '10 tomates entregam até 250 HP ao longo de toda a janela de cura do dia');
  assert.ok(Math.abs(dayDistributionEngine.state.player.hp - 250) < 1e-7,
    'a cura do dia é gradual e totaliza o teto calculado, sem salto instantâneo');
  dayDistributionEngine.stop();

  // Grelhados e panela: efeitos iguais usam o maior valor; atributos diferentes continuam combinados.
  const mealStackEngine = createEngine();
  const baseMoveSpeed = mealStackEngine.getPlayerMoveSpeed();
  const baseDamageMultiplier = mealStackEngine.getCookingDamageMultiplier();
  const baseGatheringInterval = mealStackEngine.getCookingGatheringInterval();
  mealStackEngine.activateStartingMeals([
    meal('quick-chicken', { velocidadeColeta: 2, forca: 2 }, 'quick'),
    meal('pan-chicken-mix', { velocidadeColeta: 1, forca: 4, velocidadeMovimento: 3 }, 'pan'),
  ]);
  assert.ok(Math.abs(mealStackEngine.getPlayerMoveSpeed() - baseMoveSpeed * 1.03) < 1e-10,
    'bônus diferente de movimento continua ativo');
  assert.ok(Math.abs(mealStackEngine.getCookingDamageMultiplier() / baseDamageMultiplier
    - (1 + ATTRIBUTE_USAGE[mealStackEngine.state.classId].forca * 4 / 100)) < 1e-8,
    'força usa o maior bônus (4%), sem somar os 2% do grelhado');
  assert.ok(Math.abs(mealStackEngine.getCookingGatheringInterval() - baseGatheringInterval / 1.02) < 1e-10,
    'velocidade de coleta usa o maior bônus (2%), sem somar');
  mealStackEngine.stop();

  // Proteção estática: falha ao buscar refeições não pode permitir que o jogo comece sem elas.
  const appSource = await readFile('src/App.tsx', 'utf8');
  assert.match(appSource, /const loadPendingCookingMeals = async \(\): Promise<CookingMeal\[\]>/);
  assert.match(appSource, /const startingMeals = await loadPendingCookingMeals\(\);[\s\S]*?engine\.activateStartingMeals\(startingMeals\);[\s\S]*?engine\.start\(\);/);
  assert.doesNotMatch(appSource, /A partida continuará sem refeições/);

  console.log('Cooking effects smoke test passed: início Solo/Duo, dano por classe, movimento, regeneração e velocidade de ataque.');
} finally {
  await server.close();
}
