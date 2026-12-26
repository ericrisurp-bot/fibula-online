import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { getCookingMealStackKey, groupCookingMeals } = await server.ssrLoadModule('/src/game/cooking.ts');
  const base = {
    id: 'meal-a',
    slot: 'pan',
    name: 'Sopa de tomate e ervas',
    icon: '🥣',
    rarity: 'rare',
    effects: { velocidadeMovimento: 1.23456789, healingPerSecond: 2.5 },
    effectVersion: 7,
    ingredients: [{ itemId: 'tomato', quantity: 10 }, { itemId: 'herbs', quantity: 10 }],
    durationSeconds: 180,
    herbExtended: true,
    productionStartedAt: 1000,
    productionReadyAt: 2000,
  };

  const sameMeal = {
    ...base,
    id: 'meal-b',
    productionStartedAt: 3000,
    productionReadyAt: 4000,
  };
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey(sameMeal));
  const sameGroup = groupCookingMeals([base, sameMeal]);
  assert.equal(sameGroup.length, 1);
  assert.equal(sameGroup[0].count, 2);
  assert.equal(sameGroup[0].meal.id, 'meal-a');
  assert.deepEqual(sameGroup[0].ids, ['meal-a', 'meal-b']);

  const fewerHerbs = { ...base, id: 'soup-less-herbs', ingredients: [{ itemId: 'tomato', quantity: 10 }, { itemId: 'herbs', quantity: 9 }] };
  assert.notEqual(getCookingMealStackKey(base), getCookingMealStackKey(fewerHerbs));

  for (const variant of [
    { slot: 'quick' },
    { rarity: 'legendary' },
    { effects: { velocidadeMovimento: 1.234568, healingPerSecond: 2.5 } },
    { durationSeconds: 181 },
    { herbExtended: false },
  ]) {
    assert.notEqual(getCookingMealStackKey(base), getCookingMealStackKey({ ...base, ...variant }));
  }

  const reordered = {
    ...base,
    id: 'reordered',
    effects: { healingPerSecond: 2.5, velocidadeMovimento: 1.23456789 },
    ingredients: [{ itemId: 'herbs', quantity: 10 }, { itemId: 'tomato', quantity: 10 }],
  };
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey(reordered));

  const differentIdAndTimes = {
    ...base,
    id: 'different-id',
    productionStartedAt: 999999,
    productionReadyAt: 888888,
  };
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey(differentIdAndTimes));

  const first = { ...base, id: 'first' };
  const second = { ...base, id: 'second', rarity: 'common' };
  const third = { ...base, id: 'third', slot: 'quick' };
  const orderedGroups = groupCookingMeals([first, second, first, third, second]);
  assert.equal(orderedGroups.length, 3);
  assert.deepEqual(orderedGroups.map(group => group.meal.id), ['first', 'second', 'third']);
  assert.deepEqual(orderedGroups.map(group => group.count), [2, 2, 1]);
  assert.deepEqual(orderedGroups.map(group => group.ids), [['first', 'first'], ['second', 'second'], ['third']]);

  console.log('meal-stacking: OK — chave estável, diferenças semânticas, agrupamento e ordem.');
} finally {
  await server.close();
}
