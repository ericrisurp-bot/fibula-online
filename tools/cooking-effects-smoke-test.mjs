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
  const { getQuickRecipe, getPanMeal, getPanMealError, normalizeCookingMealEffects, COOKING_DURATION_SECONDS } = await server.ssrLoadModule('/src/game/cooking.ts');

  const createEngine = (seed = 0xC001) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
  });
  const meal = (id, effects, slot = 'quick') => ({
    id, slot, name: 'Refeição de teste', icon: '🍲', rarity: 'common',
    effects, effectVersion: 7, ingredients: [{ itemId: 'wolf_meat', quantity: 10 }], durationSeconds: 60,
  });

  // Refeições são aplicadas no motor antes de a reinicialização iniciar o mundo.
  const restartEngine = createEngine();
  restartEngine.restart([meal('restart-meal', { forca: 8, velocidadeMovimento: 2 })]);
  assert.deepEqual(restartEngine.state.activeMeals.map(active => active.id), ['restart-meal']);
  assert.equal(restartEngine.state.activeMeals[0].remainingSeconds, 60);
  restartEngine.stop();

  // Carne adiciona dano fixo ao dano final de todas as classes.
  for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida']) {
    const engine = createEngine();
    engine.setClass(classId);
    const before = engine.getWeaponBaseDamage() * engine.getCookingDamageMultiplier();
    engine.activateStartingMeals([meal('damage-' + classId, { bonusDano: 15 })]);
    const after = engine.getWeaponBaseDamage() * engine.getCookingDamageMultiplier();
    assert.ok(Math.abs(after - before - 15) < 1e-8,
      classId + ': 15 pontos de carne devem adicionar exatamente 15 de dano');
    engine.stop();
  }

  // Repolho adiciona velocidade fixa, independentemente da velocidade-base da classe.
  for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida']) {
    const movementEngine = createEngine();
    movementEngine.setClass(classId);
    const baseMoveSpeed = movementEngine.getPlayerMoveSpeed();
    movementEngine.activateStartingMeals([meal('movement-' + classId, { velocidadeMovimento: 10 })]);
    assert.equal(movementEngine.getPlayerMoveSpeed(), baseMoveSpeed + 10,
      classId + ': 10 pontos de repolho devem adicionar exatamente 10 unidades/s');
    movementEngine.stop();
  }

  // Tomate cura HP fixos por segundo durante toda a janela diurna, sem teto diário.
  const healingEngine = createEngine();
  healingEngine.state.player.maxHp = 200;
  healingEngine.state.player.hp = 50;
  healingEngine.state.activeMeals = [{ ...meal('healing', { healingPerSecond: 2.5 }), remainingSeconds: 500 }];
  healingEngine.phase = 'day';
  healingEngine.step(0.04);
  assert.ok(Math.abs(healingEngine.state.player.hp - (50 + 2.5 * 0.04)) < 1e-8,
    '10 tomates normais curam 2,5 HP por segundo');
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
  dayDistributionEngine.state.activeMeals = [{ ...meal('full-day-tomato', { healingPerSecond: 2.5 }), remainingSeconds: 500 }];
  dayDistributionEngine.phase = 'day'; dayDistributionEngine.phaseElapsed = 0;
  for (let i = 0; i < healingDaySeconds / 0.04; i++) dayDistributionEngine.step(0.04);
  assert.ok(Math.abs(dayDistributionEngine.local.dailyMealHealed - 2.5 * healingDaySeconds) < 1e-6,
    '10 tomates normais curam 2,5 HP/s por toda a janela diurna, sem limite diário');
  assert.ok(Math.abs(dayDistributionEngine.state.player.hp - 2.5 * healingDaySeconds) < 1e-6,
    'a cura do dia é gradual e não para em um teto diário');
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

  // Balanceamento dos ingredientes: 10 unidades = valor da raridade; 1 unidade = 1/10.
  for (const [rarity, value] of [['normal',15],['common',25],['uncommon',35],['rare',45],['legendary',55]]) {
    const itemId = rarity === 'normal' ? 'wolf_meat' : 'wolf_meat:' + rarity;
    assert.equal(getQuickRecipe(itemId, 10).effects.bonusDano, value, 'dano fixo da carne ' + rarity);
    assert.equal(getQuickRecipe(itemId, 1).effects.bonusDano, value / 10, 'dano fracionado da carne ' + rarity);
  }
  for (const [rarity, value] of [['normal',6],['common',10],['uncommon',15],['rare',20],['legendary',25]]) {
    const itemId = rarity === 'normal' ? 'chicken_meat' : 'chicken_meat:' + rarity;
    assert.equal(getQuickRecipe(itemId, 10).effects.velocidadeColeta, value, 'coleta do frango ' + rarity);
    assert.ok(Math.abs(getQuickRecipe(itemId, 1).effects.velocidadeColeta - value / 10) < 1e-10, 'coleta fracionada do frango ' + rarity);
  }
  for (const [itemId, value] of [['tilapia',5],['tambaqui',10],['pintado_surubim',15],['lambari',20],['tucunare',25]]) {
    assert.equal(getQuickRecipe(itemId, 10).effects.velocidadeAtaque, value, 'velocidade de ataque do peixe ' + itemId);
    assert.equal(getQuickRecipe(itemId, 1).effects.velocidadeAtaque, value / 10, 'peixe fracionado ' + itemId);
  }
  for (const [rarity, value] of [['normal',10],['common',15],['uncommon',20],['rare',25],['legendary',30]]) {
    const itemId = rarity === 'normal' ? 'cabbage' : 'cabbage:' + rarity;
    assert.equal(getQuickRecipe(itemId, 10).effects.velocidadeMovimento, value, 'movimento fixo do repolho ' + rarity);
    assert.equal(getQuickRecipe(itemId, 1).effects.velocidadeMovimento, value / 10, 'repolho fracionado ' + rarity);
  }
  const tomatoRates = { normal:2.5, common:5, uncommon:8, rare:12, legendary:15 };
  for (const [rarity, rate] of Object.entries(tomatoRates)) {
    const itemId = rarity === 'normal' ? 'tomato' : 'tomato:' + rarity;
    assert.equal(getQuickRecipe(itemId, 10).effects.healingPerSecond, rate, 'cura por segundo do tomate ' + rarity);
    assert.ok(Math.abs(getQuickRecipe(itemId, 1).effects.healingPerSecond - rate / 10) < 1e-10, 'cura fracionada do tomate ' + rarity);
  }
  assert.equal(getQuickRecipe('tomato', 10).effectVersion, 7);
  assert.equal(getQuickRecipe('tomato', 10).effects.healingCapPerDay, undefined,
    'tomate não deve armazenar teto diário de cura');
  assert.equal(getQuickRecipe('tomato', 20).effects.healingPerSecond, 5);

  // Ervas amplificam proporcionalmente todos os efeitos da refeição e continuam estendendo a duração.
  const pan = (ingredients) => getPanMeal(ingredients);
  assert.equal(pan([{ itemId: 'tomato', quantity: 10 }]).effectVersion, 7);
  const tomato = 'tomato';
  const herbsNormal = 'herbs';
  const herbsLegendary = 'herbs:legendary';
  assert.equal(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]).effects.healingPerSecond, 3.75);
  assert.equal(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 5 }]).effects.healingPerSecond, 3.125);
  assert.ok(Math.abs(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsNormal, quantity: 1 }]).effects.healingPerSecond - 2.525) < 1e-10);
  const normalHerbTomato = pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsNormal, quantity: 10 }]);
  assert.equal(normalHerbTomato.effects.healingPerSecond, 2.75);
  assert.equal(normalHerbTomato.durationSeconds, COOKING_DURATION_SECONDS * 1.1);
  const legendaryHerbTomato = pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]);
  assert.equal(legendaryHerbTomato.effects.healingPerSecond, 3.75);
  assert.equal(legendaryHerbTomato.durationSeconds, COOKING_DURATION_SECONDS * 1.5);
  const legendaryMeat = pan([{ itemId: 'wolf_meat:legendary', quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]);
  assert.equal(legendaryMeat.effects.bonusDano, 82.5);

  // Misturas dividem o efeito principal pela variedade; ervas amplificam depois da divisão.
  const mixed = pan([
    { itemId: 'tomato', quantity: 10 },
    { itemId: 'cabbage', quantity: 10 },
    { itemId: herbsLegendary, quantity: 10 },
  ]);
  assert.equal(mixed.effects.healingPerSecond, 1.875);
  assert.equal(mixed.effects.velocidadeMovimento, 7.5);
  const mixedCap = pan([{ itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }]);
  assert.equal(mixedCap.effects.healingPerSecond, 1.25);
  const threeMainCap = pan([
    { itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }, { itemId: 'wolf_meat', quantity: 10 },
  ]);
  assert.ok(Math.abs(threeMainCap.effects.healingPerSecond - 2.5 / 3) < 1e-10);
  const partialTomato = pan([{ itemId: tomato, quantity: 5 }, { itemId: 'cabbage', quantity: 5 }]);
  assert.equal(partialTomato.effects.healingPerSecond, 0.625);
  const rareMixed = pan([{ itemId: 'tomato:rare', quantity: 10 }, { itemId: 'cabbage:rare', quantity: 10 }]);
  assert.equal(rareMixed.effects.healingPerSecond, 6);
  const herbMixed = pan([
    { itemId: tomato, quantity: 10 }, { itemId: 'cabbage', quantity: 10 }, { itemId: herbsLegendary, quantity: 10 },
  ]);
  assert.equal(herbMixed.effects.healingPerSecond, 1.875);

  // Ervas primeiro na lista não definem a raridade dos ingredientes principais.
  const herbsFirst = pan([
    { itemId: herbsLegendary, quantity: 10 },
    { itemId: 'tomato', quantity: 10 },
  ]);
  assert.equal(herbsFirst.rarity, 'normal');
  assert.equal(herbsFirst.effects.healingPerSecond, 3.75);

  // A duração base é 30 minutos; ervas multiplicam proporcionalmente.
  assert.equal(pan([{ itemId: tomato, quantity: 10 }]).durationSeconds, COOKING_DURATION_SECONDS);
  assert.equal(pan([{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }]).durationSeconds, COOKING_DURATION_SECONDS * 1.5);

  // Refeições antigas com ervas são recalculadas para a nova versão, preservando duração e demais campos.
  const legacyHerbMeal = {
    ...meal('legacy-herbs', { healingPerSecond: 2 }, 'pan'),
    ingredients: [{ itemId: tomato, quantity: 10 }, { itemId: herbsLegendary, quantity: 10 }],
    durationSeconds: 86400,
    customStoredField: 'preservar',
  };
  legacyHerbMeal.effectVersion = 6;
  const normalizedLegacy = normalizeCookingMealEffects(legacyHerbMeal);
  assert.equal(normalizedLegacy.effects.healingPerSecond, 3.75);
  assert.equal(normalizedLegacy.durationSeconds, 86400);
  assert.equal(normalizedLegacy.customStoredField, 'preservar');
  assert.equal(normalizedLegacy.effectVersion, 7);

  // Se a receita antiga não puder ser recalculada, zera efeitos sem perder a duração.
  const invalidLegacy = {
    ...legacyHerbMeal,
    id: 'legacy-invalid',
    ingredients: [{ itemId: 'unknown_ingredient', quantity: 10 }],
    effects: { healingPerSecond: 99 },
  };
  assert.deepEqual(normalizeCookingMealEffects(invalidLegacy).effects, {});
  assert.equal(normalizeCookingMealEffects(invalidLegacy).durationSeconds, 86400);

  // Refeições antigas com carne também são migradas para o bônus fixo.
  const legacyMeat = { ...meal('legacy-meat', { forca: 12, destreza: 12 }), effectVersion: 6 };
  assert.equal(normalizeCookingMealEffects(legacyMeat).effects.bonusDano, 15);
  assert.equal(normalizeCookingMealEffects(legacyMeat).effectVersion, 7);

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
  assert.deepEqual(normalizeCookingMealEffects(legacyMeal).effects, { bonusDano: 15 });
  assert.equal(normalizeCookingMealEffects(legacyMeal).durationSeconds, 60);
  assert.equal(normalizeCookingMealEffects(legacyMeal).effectVersion, 7);

  // A cura não possui orçamento diário: continua ao longo de toda a fase diurna.
  const uncappedEngine = createEngine();
  uncappedEngine.state.player.maxHp = 2000; uncappedEngine.state.player.hp = 1000;
  uncappedEngine.state.activeMeals = [{ ...meal('uncapped-tomato', { healingPerSecond: 2.5 }), remainingSeconds: 500 }];
  let healed = 0;
  for (let i = 0; i < 4000; i++) {
    uncappedEngine.phase = 'day'; uncappedEngine.phaseElapsed = 0;
    const before = uncappedEngine.state.player.hp;
    uncappedEngine.step(0.04);
    healed += uncappedEngine.state.player.hp - before;
  }
  assert.ok(Math.abs(healed - 400) < 1e-7, 'a cura acumulada pode ultrapassar 250 HP sem ser limitada');
  assert.ok(Math.abs(uncappedEngine.local.dailyMealHealed - 400) < 1e-7,
    'o contador diário registra a cura, mas não a limita');
  uncappedEngine.stop();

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

  // A taxa do tomate não depende de um teto diário já acumulado.
  const lateDayEngine = createEngine(); lateDayEngine.state.player.maxHp = 200; lateDayEngine.state.player.hp = 50;
  lateDayEngine.state.activeMeals = [{ ...meal('late-day', { healingPerSecond: 2.5 }), remainingSeconds: 500 }];
  lateDayEngine.local.dailyMealHealed = 251; lateDayEngine.phase = 'day'; lateDayEngine.phaseElapsed = 0; lateDayEngine.step(0.04);
  assert.ok(Math.abs(lateDayEngine.state.player.hp - 50.1) < 1e-8); assert.ok(lateDayEngine.local.dailyMealHealed > 251); lateDayEngine.stop();

  // Cura de tomate usa HP fixos por segundo, independentemente da vida máxima da classe.
  const classHealing = [];
  for (const classId of ['guerreiro','druida']) {
    const classEngine = createEngine(); classEngine.setClass(classId); classEngine.state.player.hp = classEngine.state.player.maxHp / 2;
    const maxHp = classEngine.state.player.maxHp;
    classEngine.state.activeMeals = [{ ...meal('class-' + classId, { healingPerSecond: 2.5 }), remainingSeconds: 500 }];
    classEngine.phase = 'day'; classEngine.phaseElapsed = 0; const before = classEngine.state.player.hp; classEngine.step(0.04);
    classHealing.push({ maxHp, healed: classEngine.state.player.hp - before }); classEngine.stop();
  }
  assert.ok(classHealing[0].maxHp > classHealing[1].maxHp, 'Guerreiro deve ter mais vida máxima que Druida');
  assert.ok(Math.abs(classHealing[0].healed - classHealing[1].healed) < 1e-8,
    'o mesmo teto de tomate cura a mesma quantidade fixa de HP em qualquer classe');

  // Refeições com o mesmo efeito não somam: prevalece o maior teto de cura.
  const stackedEngine = createEngine(); stackedEngine.state.player.maxHp = 200; stackedEngine.state.player.hp = 50;
  stackedEngine.state.activeMeals = [
    { ...meal('stack-a', { healingPerSecond: 2.5 }), remainingSeconds: 500 },
    { ...meal('stack-b', { healingPerSecond: 1.25 }, 'pan'), remainingSeconds: 500 },
  ];
  stackedEngine.phase = 'day'; stackedEngine.phaseElapsed = 0; const stackBefore = stackedEngine.state.player.hp; stackedEngine.step(0.04);
  assert.ok(Math.abs(stackedEngine.state.player.hp - stackBefore - (2.5 * 0.04)) < 1e-8,
    'duas refeições simultâneas mantêm a maior taxa de cura, sem somar');
  stackedEngine.local.dailyMealHealed = 250; stackedEngine.state.player.hp = 50; stackedEngine.phase = 'day'; stackedEngine.phaseElapsed = 0;
  stackedEngine.step(0.04); assert.ok(stackedEngine.local.dailyMealHealed > 250, 'a taxa continua ativa mesmo após ultrapassar 250 HP curados'); stackedEngine.stop();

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



  // Grelhados e panela: efeitos iguais usam o maior valor; atributos diferentes continuam combinados.
  const mealStackEngine = createEngine();
  const baseMoveSpeed = mealStackEngine.getPlayerMoveSpeed();
  const baseDamageMultiplier = mealStackEngine.getCookingDamageMultiplier();
  const baseMealStackGatheringInterval = mealStackEngine.getCookingGatheringInterval();
  mealStackEngine.activateStartingMeals([
    meal('quick-chicken', { velocidadeColeta: 2, forca: 2 }, 'quick'),
    meal('pan-chicken-mix', { velocidadeColeta: 1, forca: 4, velocidadeMovimento: 3 }, 'pan'),
  ]);
  assert.ok(Math.abs(mealStackEngine.getPlayerMoveSpeed() - baseMoveSpeed * 1.03) < 1e-10,
    'bônus diferente de movimento continua ativo');
  assert.ok(Math.abs(mealStackEngine.getCookingDamageMultiplier() / baseDamageMultiplier
    - (1 + ATTRIBUTE_USAGE[mealStackEngine.state.classId].forca * 4 / 100)) < 1e-8,
    'força usa o maior bônus (4%), sem somar os 2% do grelhado');
  assert.ok(Math.abs(mealStackEngine.getCookingGatheringInterval() - baseMealStackGatheringInterval / 1.02) < 1e-10,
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
