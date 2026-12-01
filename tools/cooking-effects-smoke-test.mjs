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
  const { ATTRIBUTE_USAGE } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { getQuickRecipe, normalizeCookingMealEffects } = await server.ssrLoadModule('/src/game/cooking.ts');

  const createEngine = (seed = 0xC001) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
  });
  const meal = (id, effects, slot = 'quick') => ({
    id, slot, name: 'Refeição de teste', icon: '🍲', rarity: 'common',
    effects, effectVersion: 2, ingredients: [{ itemId: 'wolf_meat', quantity: 10 }], durationSeconds: 60,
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
  healingEngine.state.activeMeals = [{ ...meal('healing', { healingPerSecond: 2 }), remainingSeconds: 60 }];
  healingEngine.phase = 'day';
  healingEngine.step(0.04);
  assert.ok(Math.abs(healingEngine.state.player.hp - 50.16) < 1e-8,
    '2% da vida máxima (200) deve regenerar 4 pontos por segundo durante o dia');
  for (const phase of ['night', 'dawn']) {
    healingEngine.phase = phase;
    healingEngine.state.player.hp = 50;
    healingEngine.step(0.04);
    assert.equal(healingEngine.state.player.hp, 50,
      'regeneração de refeição não deve ocorrer fora da fase diurna: ' + phase);
  }
  healingEngine.stop();

  // Velocidade de ataque entra no intervalo real: 1 ponto reduz o intervalo em 4,5%.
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
  assert.deepEqual(getQuickRecipe('tomato', 10).effects, { healingPerSecond: 2 });

  // Refeições persistidas antes da mudança são recalculadas a partir dos ingredientes ao ativar.
  const legacyMeal = meal('legacy-meal', { forca: 12, destreza: 12 });
  delete legacyMeal.effectVersion;
  assert.deepEqual(normalizeCookingMealEffects(legacyMeal).effects,
    { forca: 2, destreza: 2, inteligencia: 2 });

  // Frango reduz proporcionalmente o intervalo de coleta.
  const gatheringEngine = createEngine();
  const baseGatheringInterval = gatheringEngine.getCookingGatheringInterval();
  gatheringEngine.activateStartingMeals([meal('gathering', { velocidadeColeta: 2 })]);
  assert.ok(Math.abs(gatheringEngine.getCookingGatheringInterval() - baseGatheringInterval / 1.02) < 1e-10,
    '2% de velocidade de coleta deve reduzir o intervalo em 1/1,02');
  gatheringEngine.stop();

  // Proteção estática: falha ao buscar refeições não pode permitir que o jogo comece sem elas.
  const appSource = await readFile('src/App.tsx', 'utf8');
  assert.match(appSource, /const loadPendingCookingMeals = async \(\): Promise<CookingMeal\[\]>/);
  assert.match(appSource, /const startingMeals = await loadPendingCookingMeals\(\);[\s\S]*?engine\.activateStartingMeals\(startingMeals\);[\s\S]*?engine\.start\(\);/);
  assert.doesNotMatch(appSource, /A partida continuará sem refeições/);

  console.log('Cooking effects smoke test passed: início Solo/Duo, dano por classe, movimento, regeneração e velocidade de ataque.');
} finally {
  await server.close();
}
