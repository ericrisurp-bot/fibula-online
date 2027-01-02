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
  const { cookingMealHasHerbs, consumeReadyCookingMeal, getCookingMealStackKey, groupCookingMeals, parseCookingMealSnapshot, parseCookingServerState } = await server.ssrLoadModule('/src/game/cooking.ts');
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
  assert.deepEqual(parseCookingMealSnapshot(base), base);
  assert.throws(() => parseCookingMealSnapshot(null), /dados inválidos para a cozinha/);
  assert.deepEqual(parseCookingServerState({ now_ms: 1000, prepared: [], ready: [base], pending: [] }).ready, [base]);
  const sameMeal = { ...base, id: 'meal-b', productionStartedAt: 3000, productionReadyAt: 4000 };
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey(sameMeal));
  const sameGroup = groupCookingMeals([base, sameMeal]);
  assert.equal(sameGroup.length, 1);
  assert.equal(sameGroup[0].count, 2);
  assert.equal(sameGroup[0].meal.id, 'meal-a');
  assert.deepEqual(sameGroup[0].ids, ['meal-a', 'meal-b']);
  const consumedCalls = [];
  const remainingMeal = { ...sameMeal, id: 'meal-b' };
  const consumed = await consumeReadyCookingMeal({
    rpc: async (name, args) => {
      consumedCalls.push({ name, args });
      return { data: { now_ms: 5000, prepared: [], ready: [remainingMeal], pending: [], meal: base }, error: null };
    },
  }, base.id);
  assert.deepEqual(consumedCalls, [{ name: 'fibula_cooking_consume_ready', args: { p_meal_id: 'meal-a' } }]);
  assert.equal(consumed.ready.length, 1);
  assert.equal(groupCookingMeals(consumed.ready)[0].count, 1);
  assert.equal(groupCookingMeals([base, sameMeal]).length, 1);
  assert.equal(groupCookingMeals([base, sameMeal])[0].count, 2);
  assert.equal(cookingMealHasHerbs(base), true);
  assert.equal(cookingMealHasHerbs({ ...base, herbExtended: false, ingredients: [{ itemId: 'tomato', quantity: 10 }] }), false);
  assert.equal(cookingMealHasHerbs({ ...base, herbExtended: false, ingredients: [{ itemId: 'herbs:common', quantity: 10 }] }), true);
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const matchMealStart = appSource.indexOf('className="house-meals-grid"');
  const matchMealSection = appSource.slice(matchMealStart, matchMealStart + 3000);
  assert.match(matchMealSection, /groupCookingMeals\(readyCookingMeals\)/);
  assert.match(matchMealSection, /slotOccupied/);
  assert.match(matchMealSection, /consumeReadyCookingMeal\(meal\)/);
  assert.doesNotMatch(matchMealSection, /'Simples'\s*\}/);
  assert.doesNotMatch(matchMealSection, /'Elaborada'\s*\}/);
  assert.doesNotMatch(matchMealSection, />Consumir<\/b>/);
  assert.match(matchMealSection, /cookingMealHasHerbs\(meal\)/);
  const lobbyMealSection = appSource.slice(appSource.indexOf('lobby-chest-meals bau-side-grid'), appSource.indexOf('cooking-pending-panel'));
  assert.match(lobbyMealSection, /groupCookingMeals\(readyCookingMeals\)/);
  assert.doesNotMatch(lobbyMealSection, /lobby-chest-meal-type/);
  assert.match(lobbyMealSection, /cookingMealHasHerbs\(meal\)/);
  const styleSource = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(styleSource, /\.game-shell \.inventory-quick-panel \.house-meals-grid[\s\S]*?max-height:\s*min\(38dvh, 260px\)/);
  assert.match(styleSource, /\.cooking-herb-glow[\s\S]*?drop-shadow\(0 0 4px #55e477\)/);


  const fewerHerbs = { ...base, id: 'soup-less-herbs', ingredients: [{ itemId: 'tomato', quantity: 10 }, { itemId: 'herbs', quantity: 9 }] };
  assert.notEqual(getCookingMealStackKey(base), getCookingMealStackKey(fewerHerbs));
  for (const variant of [
    { slot: 'quick' },
    { rarity: 'legendary' },
    { effects: { velocidadeMovimento: 1.234569, healingPerSecond: 2.5 } },
    { durationSeconds: 181 },
    { herbExtended: false },
  ]) assert.notEqual(getCookingMealStackKey(base), getCookingMealStackKey({ ...base, ...variant }));

  const reordered = {
    ...base,
    id: 'reordered',
    effects: { healingPerSecond: 2.5, velocidadeMovimento: 1.23456789 },
    ingredients: [{ itemId: 'herbs', quantity: 10 }, { itemId: 'tomato', quantity: 10 }],
  };
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey(reordered));
  assert.equal(getCookingMealStackKey(base), getCookingMealStackKey({
    ...base, id: 'different-id', productionStartedAt: 999999, productionReadyAt: 888888,
  }));

  const first = { ...base, id: 'first' };
  const second = { ...base, id: 'second', rarity: 'common' };
  const third = { ...base, id: 'third', slot: 'quick' };
  const orderedGroups = groupCookingMeals([
    first,
    second,
    { ...first, id: 'first-copy' },
    third,
    { ...second, id: 'second-copy' },
  ]);
  assert.equal(orderedGroups.length, 3);
  assert.deepEqual(orderedGroups.map(group => group.meal.id), ['first', 'second', 'third']);
  assert.deepEqual(orderedGroups.map(group => group.count), [2, 2, 1]);
  assert.deepEqual(orderedGroups.map(group => group.ids), [['first', 'first-copy'], ['second', 'second-copy'], ['third']]);
  console.log('meal-stacking: OK — chave estável, diferenças semânticas, agrupamento e ordem.');
} finally {
  await server.close();
}
