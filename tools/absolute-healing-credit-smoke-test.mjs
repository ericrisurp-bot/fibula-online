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

  const makeEngine = () => new GameEngine(() => {}, { seed: 0xA8501, headless: true });
  const healthRatio = engine => engine.state.player.hp / engine.state.player.maxHp;
  const prepareLevelOne = (engine, classId, ratio = 1) => {
    engine.state.player.level = 1;
    engine.state.classId = classId === 'guerreiro' ? 'mago' : 'guerreiro';
    engine.primaryPlayer.setClass(classId);
    engine.state.player.hp = engine.state.player.maxHp * ratio;
    engine.local.healthTransitionRemaining = 0;
    engine.local.healthTransitionRate = 0;
    return engine.state.player.maxHp;
  };
  const swapAndAssertRatio = (engine, classId, expectedRatio = healthRatio(engine)) => {
    engine.primaryPlayer.setClass(classId);
    assert.ok(Math.abs(healthRatio(engine) - expectedRatio) < 1e-9,
      `a troca para ${classId} preserva a porcentagem de vida`);
    assert.equal(engine.local.healthTransitionRemaining, 0, 'troca não deixa vida pendente');
    assert.equal(engine.local.healthTransitionRate, 0, 'troca não agenda transição gradual');
    assert.ok(engine.state.player.hp >= 0 && engine.state.player.hp <= engine.state.player.maxHp,
      'HP permanece dentro dos limites da classe');
  };

  try {
    // A regra percentual vale também no nível 0; trocar de classe não restaura HP cheio.
    const levelZero = makeEngine();
    levelZero.state.player.level = 0;
    levelZero.state.classId = 'guerreiro';
    levelZero.state.player.maxHp = CONFIG.attributes.classStartHealth.guerreiro;
    levelZero.state.player.hp = levelZero.state.player.maxHp * 0.4;
    swapAndAssertRatio(levelZero, 'druida', 0.4);
    swapAndAssertRatio(levelZero, 'guerreiro', 0.4);
    levelZero.stop();

    // Guerreiro, mago, arqueiro e druida mantêm a mesma fração de HP em trocas repetidas.
    const swaps = makeEngine();
    prepareLevelOne(swaps, 'guerreiro', 0.5);
    for (let round = 0; round < 4; round += 1) {
      for (const classId of ['mago', 'arqueiro', 'druida', 'guerreiro']) {
        swapAndAssertRatio(swaps, classId, 0.5);
      }
    }
    swaps.stop();

    // Cura é aplicada em unidades na classe atual; depois da cura, toda a vida escala por percentual.
    const healed = makeEngine();
    const druidMaxHp = prepareLevelOne(healed, 'druida', 0.5);
    assert.equal(healed.healPlayer(28, 'tomato-soup'), 28);
    const healedRatio = 0.5 + 28 / druidMaxHp;
    assert.ok(Math.abs(healthRatio(healed) - healedRatio) < 1e-9);
    healed.local.dailyMealHealed = 17;
    swapAndAssertRatio(healed, 'guerreiro', healedRatio);
    swapAndAssertRatio(healed, 'druida', healedRatio);
    assert.equal(healed.local.dailyMealHealed, 17,
      'trocar de classe não reinicia o limite diário de cura do tomate');
    healed.stop();

    // Dano reduz a fração atual; a fração restante é preservada na troca seguinte.
    const damaged = makeEngine();
    prepareLevelOne(damaged, 'guerreiro', 0.8);
    const damage = damaged.state.player.maxHp * 0.2;
    damaged.applyPlayerDamage(damage);
    const remainingRatio = 0.6;
    assert.ok(Math.abs(healthRatio(damaged) - remainingRatio) < 1e-9);
    swapAndAssertRatio(damaged, 'mago', remainingRatio);
    swapAndAssertRatio(damaged, 'arqueiro', remainingRatio);
    swapAndAssertRatio(damaged, 'guerreiro', remainingRatio);
    damaged.stop();

    // A cura de nível e os ajustes de equipamento continuam sem estado auxiliar de crédito.
    const maxHealthGain = makeEngine();
    maxHealthGain.state.player.level = 1;
    maxHealthGain.state.player.hp = 90;
    maxHealthGain.state.player.maxHp = 100;
    maxHealthGain.state.player.maxHp += 10;
    assert.equal(maxHealthGain.healPlayer(10, 'level-up'), 10);
    maxHealthGain.adjustEquipmentHealthMaximum(20);
    assert.equal(maxHealthGain.state.player.maxHp, 130);
    assert.equal(maxHealthGain.state.player.hp, 130);
    maxHealthGain.stop();
  } finally {
    Object.assign(CONFIG.attributes.classStartHealth, originalHealth);
  }

  console.log('PASS: HP percentual entre classes, cura, dano, nível 0 e limite diário preservado.');
} finally {
  await server.close();
}
