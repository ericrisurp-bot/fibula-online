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

  const createEngine = (seed = 0xC001) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
  });
  const meal = (id, effects, slot = 'quick') => ({
    id, slot, name: 'Refeição de teste', icon: '🍲', rarity: 'common',
    effects, ingredients: [{ itemId: 'wolf_meat', quantity: 10 }], durationSeconds: 60,
  });

  // Refeições são aplicadas no motor antes de a reinicialização iniciar o mundo.
  const restartEngine = createEngine();
  restartEngine.restart([meal('restart-meal', { forca: 8, velocidadeMovimento: 2 })]);
  assert.deepEqual(restartEngine.state.activeMeals.map(active => active.id), ['restart-meal']);
  assert.equal(restartEngine.state.activeMeals[0].remainingSeconds, 60);
  restartEngine.stop();

  // Força, inteligência e destreza afetam o dano da classe que realmente usa o atributo.
  const classMeals = [
    ['guerreiro', 'forca'],
    ['mago', 'inteligencia'],
    ['arqueiro', 'destreza'],
    ['druida', 'inteligencia'],
  ];
  for (const [classId, attribute] of classMeals) {
    const engine = createEngine();
    engine.setClass(classId);
    const before = engine.getCookingDamageMultiplier();
    engine.activateStartingMeals([meal('damage-' + classId, { [attribute]: 10 })]);
    const after = engine.getCookingDamageMultiplier();
    const weaponDamage = CONFIG.weapons[engine.state.weapon].damage;
    const expected = 1 + ATTRIBUTE_USAGE[classId][attribute] * 10 / weaponDamage;
    assert.ok(Math.abs(after / before - expected) < 1e-10,
      classId + ': refeição de ' + attribute + ' deve aumentar o dano na proporção correta');
    engine.stop();
  }

  // Movimento usa o mesmo efeito-base da cozinha, sem alterar a velocidade de classe.
  for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida']) {
    const movementEngine = createEngine();
    movementEngine.setClass(classId);
    const baseMoveSpeed = movementEngine.getPlayerMoveSpeed();
    movementEngine.activateStartingMeals([meal('movement-' + classId, { velocidadeMovimento: 2 })]);
    assert.equal(movementEngine.getPlayerMoveSpeed(), baseMoveSpeed + 2 * CONFIG.attributes.effectPerPointGained.velocidadeMovimento,
      classId + ': refeição deve aumentar o deslocamento sem alterar a velocidade-base da classe');
    movementEngine.stop();
  }

  // Regeneração funciona durante o dia e permanece suspensa durante a noite.
  const healingEngine = createEngine();
  healingEngine.state.player.hp = 50;
  healingEngine.state.activeMeals = [{ ...meal('healing', { healingPerSecond: 2 }), remainingSeconds: 60 }];
  healingEngine.phase = 'day';
  healingEngine.step(0.04);
  assert.ok(Math.abs(healingEngine.state.player.hp - 50.08) < 1e-8,
    'refeição deve regenerar vida durante o dia');
  healingEngine.phase = 'night';
  healingEngine.state.player.hp = 50;
  healingEngine.step(0.04);
  assert.equal(healingEngine.state.player.hp, 50,
    'regeneração de refeição não deve ocorrer durante a noite');
  healingEngine.stop();

  // Velocidade de ataque entra no intervalo real: 1 ponto reduz o intervalo em 4,5%.
  for (const [index, classId] of ['guerreiro', 'mago', 'arqueiro', 'druida'].entries()) {
    const attackEngine = createEngine(0xCAFE + index);
    attackEngine.setClass(classId);
    const weaponSpeed = CONFIG.weapons[attackEngine.state.weapon].attackSpeed;
    const baseInterval = 1 / weaponSpeed;
    const boostedInterval = 1 / (weaponSpeed * (1 + CONFIG.attributes.effectPerPointGained.velocidadeAtaque));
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

  // Proteção estática: falha ao buscar refeições não pode permitir que o jogo comece sem elas.
  const appSource = await readFile('src/App.tsx', 'utf8');
  assert.match(appSource, /const loadPendingCookingMeals = async \(\): Promise<CookingMeal\[\]>/);
  assert.match(appSource, /const startingMeals = await loadPendingCookingMeals\(\);[\s\S]*?engine\.activateStartingMeals\(startingMeals\);[\s\S]*?engine\.start\(\);/);
  assert.doesNotMatch(appSource, /A partida continuará sem refeições/);

  console.log('Cooking effects smoke test passed: início Solo/Duo, dano por classe, movimento, regeneração e velocidade de ataque.');
} finally {
  await server.close();
}
