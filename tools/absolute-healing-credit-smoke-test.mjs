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
    cappedHeal.state.classId = 'druida';
    cappedHeal.state.player.maxHp = 280;
    cappedHeal.state.player.hp = 224;
    cappedHeal.local.dailyMealHealed = 17;
    assert.equal(cappedHeal.healPlayer(60, 'tomato-soup'), 56);
    assert.equal(cappedHeal.absoluteHealingCredit, 56);
    assert.equal(effectiveHp(cappedHeal), 280);

    cappedHeal.primaryPlayer.setClass('guerreiro');
    assert.equal(effectiveHp(cappedHeal), 336);
    assert.equal(cappedHeal.absoluteHealingCredit, 56);
    cappedHeal.primaryPlayer.setClass('druida');
    assert.equal(effectiveHp(cappedHeal), 280);
    assert.equal(cappedHeal.absoluteHealingCredit, 56);
    for (let swap = 0; swap < 3; swap += 1) {
      cappedHeal.primaryPlayer.setClass('guerreiro');
      assert.equal(effectiveHp(cappedHeal), 336);
      cappedHeal.primaryPlayer.setClass('druida');
      assert.equal(effectiveHp(cappedHeal), 280);
      assert.equal(cappedHeal.absoluteHealingCredit, 56, 'trocas repetidas não duplicam o crédito');
    }
    cappedHeal.primaryPlayer.setClass('guerreiro');
    assert.equal(effectiveHp(cappedHeal), 336);
    assert.equal(cappedHeal.local.dailyMealHealed, 17, 'trocar de classe não reinicia o limite diário do tomate');
    cappedHeal.stop();

    const damaged = makeEngine();
    damaged.state.classId = 'druida';
    damaged.state.player.maxHp = 280;
    damaged.state.player.hp = 224;
    assert.equal(damaged.healPlayer(60, 'druid-orb'), 56);
    damaged.applyPlayerDamage(56);
    assert.equal(effectiveHp(damaged), 224);
    assert.ok(Math.abs(damaged.absoluteHealingCredit - 44.8) < 1e-9);
    damaged.primaryPlayer.setClass('guerreiro');
    assert.ok(Math.abs(effectiveHp(damaged) - 268.8) < 1e-9);
    assert.ok(Math.abs(damaged.absoluteHealingCredit - 44.8) < 1e-9);
    damaged.stop();

    const positiveTransition = makeEngine();
    positiveTransition.state.classId = 'druida';
    positiveTransition.state.player.maxHp = 280;
    positiveTransition.state.player.hp = 224;
    positiveTransition.healPlayer(56, 'healing-orb');
    positiveTransition.primaryPlayer.setClass('guerreiro');
    assert.equal(positiveTransition.state.player.hp, 280);
    assert.equal(positiveTransition.local.healthTransitionRemaining, 56);
    positiveTransition.applyPlayerDamage(56);
    assert.ok(Math.abs(effectiveHp(positiveTransition) - 280) < 1e-9);
    assert.ok(Math.abs(positiveTransition.absoluteHealingCredit - (56 * 5 / 6)) < 1e-9);
    positiveTransition.primaryPlayer.setClass('druida');
    assert.ok(Math.abs(effectiveHp(positiveTransition) - (280 * 5 / 6)) < 1e-9);
    positiveTransition.stop();

    const negativeTransition = makeEngine();
    negativeTransition.state.classId = 'guerreiro';
    negativeTransition.state.player.maxHp = 350;
    negativeTransition.state.player.hp = 300;
    negativeTransition.absoluteHealingCredit = 56;
    negativeTransition.primaryPlayer.setClass('druida');
    assert.ok(Math.abs(negativeTransition.local.healthTransitionRemaining - (-28.8)) < 1e-9);
    negativeTransition.applyPlayerDamage(50.24);
    assert.ok(Math.abs(effectiveHp(negativeTransition) - 200.96) < 1e-9);
    assert.ok(Math.abs(negativeTransition.absoluteHealingCredit - 44.8) < 1e-9);
    negativeTransition.primaryPlayer.setClass('guerreiro');
    assert.ok(Math.abs(effectiveHp(negativeTransition) - 240) < 1e-9);
    assert.ok(Math.abs(negativeTransition.absoluteHealingCredit - 44.8) < 1e-9);
    negativeTransition.stop();

    const maxHealthGain = makeEngine();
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

  console.log('PASS: crédito absoluto, cura limitada, trocas repetidas, dano proporcional e transições positiva/negativa.');
} finally {
  await server.close();
}
