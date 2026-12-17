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
  const gifts = await server.ssrLoadModule('/src/game/christmasGifts.ts');
  const { isChristmasOpeningOpen } = await server.ssrLoadModule('/src/game/christmas.ts');
  const cooking = { now_ms: 1798167600000, prepared: [], ready: [], pending: [] };
  const inventory = [{ itemId: 'wood:common', quantity: 7 }];
  const meal = {
    id: 'gift-meal-1', slot: 'quick', name: 'Sopa de tomate', icon: '🍅',
    rarity: 'common', effects: { healingPerSecond: 1, healingCapPerDay: 500 },
    effectVersion: 6, ingredients: [{ itemId: 'tomato:common', quantity: 10 }],
    durationSeconds: 1800, herbExtended: false,
  };
  const core = {
    id: 'core-gift-1', category: 'weapon', rarity: 'common', surp: false,
    attributes: [{ key: 'forca', value: 0.4 }], weaponModel: 'espada',
  };
  const base = { rarity: 'common', inventory, cooking, earned: 13, opened: 1, available: 12 };
  const material = gifts.parseChristmasGiftOpenResult({ ...base, kind: 'material', reward: { itemId: 'wood:common', quantity: 7 } });
  assert.equal(material.kind, 'material');
  assert.equal(material.reward.quantity, 7);

  const mealResult = gifts.parseChristmasGiftOpenResult({ ...base, kind: 'meal', reward: { meal } });
  assert.equal(mealResult.kind, 'meal');
  assert.equal(mealResult.reward.meal.name, meal.name);

  const weapon = {
    id: 'weapon-gift-1', model: 'espada', rarity: 'common', tier: 1, damage: 12,
    surp: false, core_surp: false, core_affinity: null,
    attributes: [{ key: 'forca', value: 0.4 }], crafted_by: null, created_at: '2026-12-25T03:00:00.000Z',
  };
  const equipment = gifts.parseChristmasGiftOpenResult({ ...base, kind: 'equipment', reward: { weapon } });
  assert.equal(equipment.kind, 'equipment');
  assert.equal(equipment.reward.weapon.id, weapon.id);

  const coreResult = gifts.parseChristmasGiftOpenResult({
    ...base, kind: 'core', reward: { itemId: 'rcore:common:gift', quantity: 1, core },
  });
  assert.equal(coreResult.kind, 'core');
  assert.equal(coreResult.reward.core.id, core.id);

  const coreWithOptionalFieldsOmitted = { ...core, id: 'core-gift-optional', weaponModel: undefined };
  delete coreWithOptionalFieldsOmitted.weaponModel;
  const optionalCoreResult = gifts.parseChristmasGiftOpenResult({
    ...base, kind: 'core',
    reward: { itemId: 'rcore:common:gift-optional', quantity: 1, core: coreWithOptionalFieldsOmitted },
  });
  assert.equal(optionalCoreResult.reward.core.id, coreWithOptionalFieldsOmitted.id);

  const armor = {
    id: 'armor-gift-1', piece: 'capacete', type: 'couro', rarity: 'common', stars: 1,
    surp: false, attributes: [{ key: 'armadura', value: 0.4 }],
    lining: 'algodao', lining_value: 1, crafted_by: null, created_at: '2026-12-25T03:00:00.000Z',
  };
  assert.equal(gifts.parseChristmasGiftOpenResult({ ...base, kind: 'equipment', reward: { armor } }).reward.armor.id, armor.id);

  const status = gifts.parseChristmasGiftStatus({
    can_open: true, open_day: '2026-12-25', today: '2026-12-25',
    earned: 13, opened: 0, available: 13, in_chest: 13,
  });
  assert.equal(status.available, 13);

  assert.throws(() => gifts.parseChristmasGiftOpenResult({ ...base, kind: 'unknown', reward: {} }), /tipo de prêmio é desconhecido/);
  assert.throws(() => gifts.parseChristmasGiftOpenResult({ ...base, inventory: null, kind: 'material', reward: { itemId: 'wood', quantity: 1 } }), /inventário atualizado/);
  assert.throws(() => gifts.parseChristmasGiftOpenResult({ ...base, kind: 'material', reward: {} }), /material recebido/);

  assert.equal(isChristmasOpeningOpen(new Date('2026-12-25T02:59:59Z')), false);
  assert.equal(isChristmasOpeningOpen(new Date('2026-12-25T03:00:00Z')), true);

  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const menuStart = app.indexOf("bauAction.item.itemId==='presente_natal'");
  const menuEnd = app.indexOf(":bauAction.item.itemId==='jabuticaba'", menuStart);
  assert.notEqual(menuStart, -1, 'menu do presente deve existir');
  assert.notEqual(menuEnd, -1, 'menu do presente deve terminar antes da jabuticaba');
  const giftMenu = app.slice(menuStart, menuEnd);
  assert.match(giftMenu, /openChristmasGift/);
  assert.doesNotMatch(giftMenu, /Em breve/);
  assert.match(app, /fibula_christmas_open_gift/);

  console.log('OK: parsers de status e quatro prêmios, validações negativas, limite de Brasília e menu integrado à RPC.');
} finally {
  await server.close();
}
