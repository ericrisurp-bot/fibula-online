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
  const originalHealth = { ...CONFIG.attributes.classStartHealth };
  Object.assign(CONFIG.attributes.classStartHealth, {
    guerreiro: 350,
    mago: 200,
    arqueiro: 250,
    druida: 280,
  });

  const effectiveHp = engine => engine.state.player.hp + engine.local.healthTransitionRemaining;
  const makeEngine = () => new GameEngine(() => {}, { seed: 0xA8501, headless: true });

  // Os cenários de crédito precisam estar acima do nível 0: nesse nível a
  // troca restaura a vida cheia por regra. O maxHp é sempre lido do motor,
  // pois o ganho de vida por nível varia conforme a classe.
  const prepareLevelOne = (engine, classId, missingHp = 0) => {
    engine.state.player.level = 1;
    engine.state.classId = classId === 'druida' ? 'guerreiro' : 'druida';
    engine.primaryPlayer.setClass(classId);
    engine.state.player.hp = engine.state.player.maxHp - missingHp;
    engine.local.healthTransitionRemaining = 0;
    engine.local.healthTransitionRate = 0;
    engine.absoluteHealingCredit = 0;
    return engine.state.player.maxHp;
  };

  const swapAndAssertCredit = (engine, classId) => {
    const previousMaxHp = engine.state.player.maxHp;
    const previousEffectiveHp = effectiveHp(engine);
    const credit = engine.absoluteHealingCredit;
    engine.primaryPlayer.setClass(classId);
    const nextMaxHp = engine.state.player.maxHp;
    const expectedHp = Math.min(
      nextMaxHp,
      ((previousEffectiveHp - credit) / previousMaxHp) * nextMaxHp + credit,
    );
    assert.ok(Math.abs(engine.state.player.hp - expectedHp) < 1e-9,
      `vida aplicada imediatamente após trocar para ${classId}`);
    assert.equal(engine.local.healthTransitionRemaining, 0, 'troca não deixa vida positiva ou negativa pendente');
    assert.equal(engine.local.healthTransitionRate, 0, 'troca não agenda transição gradual');
    assert.ok(Math.abs(effectiveHp(engine) - expectedHp) < 1e-9,
      `vida efetiva proporcional após trocar para ${classId}`);
    assert.ok(Math.abs(engine.absoluteHealingCredit - Math.min(credit, expectedHp)) < 1e-9,
      'a troca preserva o crédito absoluto sem duplicá-lo');
    return { previousMaxHp, nextMaxHp, expectedHp };
  };

  try {
    const levelZeroSwap = makeEngine();
    levelZeroSwap.state.player.level = 0;
    levelZeroSwap.state.classId = 'guerreiro';
    levelZeroSwap.state.player.maxHp = CONFIG.attributes.classStartHealth.guerreiro;
    levelZeroSwap.state.player.hp = levelZeroSwap.state.player.maxHp * 0.4;
    levelZeroSwap.absoluteHealingCredit = 12;
    levelZeroSwap.local.healthTransitionRemaining = -7;
    levelZeroSwap.local.healthTransitionRate = -2;
    levelZeroSwap.primaryPlayer.setClass('druida');
    assert.equal(levelZeroSwap.state.player.maxHp, CONFIG.attributes.classStartHealth.druida);
    assert.equal(levelZeroSwap.state.player.hp, CONFIG.attributes.classStartHealth.druida,
      'no nível 0, trocar de classe restaura a vida cheia como na main');
    assert.equal(levelZeroSwap.local.healthTransitionRemaining, 0);
    assert.equal(levelZeroSwap.local.healthTransitionRate, 0);
    assert.equal(levelZeroSwap.absoluteHealingCredit, 0);
    levelZeroSwap.stop();

    const cappedHeal = makeEngine();
    const druidMaxHp = prepareLevelOne(cappedHeal, 'druida', 56);
    cappedHeal.local.dailyMealHealed = 17;
    assert.equal(cappedHeal.healPlayer(60, 'tomato-soup'), 56);
    assert.equal(cappedHeal.absoluteHealingCredit, 56);
    assert.equal(effectiveHp(cappedHeal), druidMaxHp);

    swapAndAssertCredit(cappedHeal, 'guerreiro');
    swapAndAssertCredit(cappedHeal, 'druida');
    for (let swap = 0; swap < 3; swap += 1) {
      swapAndAssertCredit(cappedHeal, 'guerreiro');
      swapAndAssertCredit(cappedHeal, 'druida');
      assert.equal(cappedHeal.absoluteHealingCredit, 56, 'trocas repetidas não duplicam o crédito');
    }
    cappedHeal.primaryPlayer.setClass('guerreiro');
    assert.equal(cappedHeal.local.dailyMealHealed, 17, 'trocar de classe não reinicia o limite diário do tomate');
    cappedHeal.stop();

    const damaged = makeEngine();
    const damagedDruidMaxHp = prepareLevelOne(damaged, 'druida', 56);
    assert.equal(damaged.healPlayer(56, 'druid-orb'), 56);
    damaged.applyPlayerDamage(56);
    const damagedCredit = 56 * (1 - 56 / damagedDruidMaxHp);
    assert.ok(Math.abs(effectiveHp(damaged) - (damagedDruidMaxHp - 56)) < 1e-9);
    assert.ok(Math.abs(damaged.absoluteHealingCredit - damagedCredit) < 1e-9);
    swapAndAssertCredit(damaged, 'guerreiro');
    assert.ok(Math.abs(damaged.absoluteHealingCredit - damagedCredit) < 1e-9);
    damaged.stop();

    const positiveTransition = makeEngine();
    const positiveDruidMaxHp = prepareLevelOne(positiveTransition, 'druida', 56);
    positiveTransition.healPlayer(56, 'healing-orb');
    const positiveBeforeSwap = effectiveHp(positiveTransition);
    positiveTransition.primaryPlayer.setClass('guerreiro');
    const positiveWarriorMaxHp = positiveTransition.state.player.maxHp;
    const positiveTarget = ((positiveBeforeSwap - 56) / positiveDruidMaxHp) * positiveWarriorMaxHp + 56;
    assert.ok(Math.abs(effectiveHp(positiveTransition) - positiveTarget) < 1e-9);
    assert.ok(Math.abs(positiveTransition.state.player.hp - positiveTarget) < 1e-9);
    assert.equal(positiveTransition.local.healthTransitionRemaining, 0);
    assert.equal(positiveTransition.local.healthTransitionRate, 0);
    positiveTransition.applyPlayerDamage(56);
    const positiveCreditAfterDamage = 56 * (1 - 56 / positiveTarget);
    assert.ok(Math.abs(effectiveHp(positiveTransition) - (positiveTarget - 56)) < 1e-9);
    assert.ok(Math.abs(positiveTransition.absoluteHealingCredit - positiveCreditAfterDamage) < 1e-9);
    swapAndAssertCredit(positiveTransition, 'druida');
    positiveTransition.stop();

    const negativeTransition = makeEngine();
    const warriorMaxHp = prepareLevelOne(negativeTransition, 'guerreiro', 50);
    negativeTransition.absoluteHealingCredit = 56;
    const warriorHpBeforeSwap = effectiveHp(negativeTransition);
    negativeTransition.primaryPlayer.setClass('druida');
    const druidMaxAfterSwap = negativeTransition.state.player.maxHp;
    const negativeTarget = ((warriorHpBeforeSwap - 56) / warriorMaxHp) * druidMaxAfterSwap + 56;
    assert.ok(Math.abs(effectiveHp(negativeTransition) - negativeTarget) < 1e-9);
    assert.ok(Math.abs(negativeTransition.state.player.hp - negativeTarget) < 1e-9);
    assert.equal(negativeTransition.local.healthTransitionRemaining, 0);
    assert.equal(negativeTransition.local.healthTransitionRate, 0);
    const damageAfterTransition = negativeTarget * 0.2;
    negativeTransition.applyPlayerDamage(damageAfterTransition);
    const negativeCreditAfterDamage = 56 * 0.8;
    assert.ok(Math.abs(effectiveHp(negativeTransition) - (negativeTarget - damageAfterTransition)) < 1e-9);
    assert.ok(Math.abs(negativeTransition.absoluteHealingCredit - negativeCreditAfterDamage) < 1e-9);
    swapAndAssertCredit(negativeTransition, 'guerreiro');
    negativeTransition.stop();

    const maxHealthGain = makeEngine();
    maxHealthGain.state.player.level = 1;
    maxHealthGain.state.player.hp = 90;
    maxHealthGain.state.player.maxHp = 100;
    maxHealthGain.state.player.maxHp += 10;
    assert.equal(maxHealthGain.healPlayer(10, 'level-up'), 10);
    assert.equal(maxHealthGain.absoluteHealingCredit, 0);
    maxHealthGain.adjustEquipmentHealthMaximum(20);
    assert.equal(maxHealthGain.absoluteHealingCredit, 0);
    maxHealthGain.absoluteHealingCredit = 90;
    maxHealthGain.adjustEquipmentHealthMaximum(-80);
    assert.equal(maxHealthGain.absoluteHealingCredit, 50, 'reduzir o máximo limita crédito existente sem criar crédito');
    maxHealthGain.restart();
    assert.equal(maxHealthGain.absoluteHealingCredit, 0, 'nova partida reinicia o crédito');
    maxHealthGain.stop();
  } finally {
    Object.assign(CONFIG.attributes.classStartHealth, originalHealth);
  }

  console.log('PASS: crédito absoluto, cura limitada, trocas repetidas, dano proporcional e HP imediato sem transição.');
} finally {
  await server.close();
}
