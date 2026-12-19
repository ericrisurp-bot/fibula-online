import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, entries: [] },
});

try {
  const { planWeaponCraft, defaultWeaponMineral, weaponModelFromCore } = await server.ssrLoadModule('/src/game/weaponCraftPlan.ts');
  const base = { online: true, chestReady: true };
  const stack = (itemId, quantity) => ({ itemId, quantity });

  // Modelo da arma a partir do núcleo (mesma regra da Bigorna).
  assert.equal(weaponModelFromCore({ weaponModel: 'espada' }), 'espada');
  assert.equal(weaponModelFromCore({ weaponModel: 'arco' }), 'arco');
  assert.equal(weaponModelFromCore({ weaponModel: 'cajado', affinity: 'dano' }), 'cajado');
  assert.equal(weaponModelFromCore({ weaponModel: 'cajado', affinity: 'natureza' }), 'bastao');

  // Receita: espada = madeira 5 + mineral 10; arco acrescenta linho 5. Tudo na raridade do núcleo.
  const sword = planWeaponCraft({ ...base, core: { rarity: 'rare', weaponModel: 'espada' }, mineral: 'stone', inventory: [] });
  assert.deepEqual(sword.rows.map(row => [row.slot, row.itemId, row.required]), [['wood', 'wood:rare', 5], ['mineral', 'stone:rare', 10]]);
  const bow = planWeaponCraft({ ...base, core: { rarity: 'normal', weaponModel: 'arco' }, mineral: 'bronze', inventory: [] });
  assert.deepEqual(bow.rows.map(row => [row.slot, row.itemId, row.required]), [['wood', 'wood', 5], ['linen', 'linen', 5], ['mineral', 'bronze', 10]]);

  // Tier: pedra = 1, bronze = 2.
  assert.equal(sword.tier, 1);
  assert.equal(bow.tier, 2);

  // Material completo libera; falta de qualquer linha bloqueia.
  const full = [stack('wood:rare', 5), stack('stone:rare', 10), stack('bronze:rare', 3)];
  assert.equal(planWeaponCraft({ ...base, core: { rarity: 'rare', weaponModel: 'espada' }, mineral: 'stone', inventory: full }).blocked, null);
  const short = planWeaponCraft({ ...base, core: { rarity: 'rare', weaponModel: 'espada' }, mineral: 'bronze', inventory: full });
  assert.equal(short.blocked, 'missing-material');
  assert.equal(short.rows.find(row => row.slot === 'mineral').available, 3);
  assert.deepEqual(short.mineralOptions.map(option => [option.base, option.available, option.enough]), [['stone', 10, true], ['bronze', 3, false]]);

  // Raridade diferente não conta; pilhas duplicadas somam.
  const wrongRarity = planWeaponCraft({ ...base, core: { rarity: 'rare', weaponModel: 'espada' }, mineral: 'stone', inventory: [stack('wood', 9), stack('stone', 9)] });
  assert.equal(wrongRarity.blocked, 'missing-material');
  const split = planWeaponCraft({ ...base, core: { rarity: 'rare', weaponModel: 'espada' }, mineral: 'stone', inventory: [stack('wood:rare', 2), stack('wood:rare', 3), stack('stone:rare', 10)] });
  assert.equal(split.blocked, null);

  // Mineral padrão: pedra se der, senão bronze se der, senão pedra.
  const core = { rarity: 'rare', weaponModel: 'espada' };
  assert.equal(defaultWeaponMineral(core, [stack('stone:rare', 10), stack('bronze:rare', 10)]), 'stone');
  assert.equal(defaultWeaponMineral(core, [stack('stone:rare', 4), stack('bronze:rare', 10)]), 'bronze');
  assert.equal(defaultWeaponMineral(core, []), 'stone');

  // Offline e Baú não pronto bloqueiam mesmo com material; busy tem prioridade.
  const ready = { core, mineral: 'stone', inventory: full };
  assert.equal(planWeaponCraft({ ...ready, online: false, chestReady: true }).blocked, 'offline');
  assert.equal(planWeaponCraft({ ...ready, online: true, chestReady: false }).blocked, 'chest-not-ready');
  assert.equal(planWeaponCraft({ ...ready, online: false, chestReady: false, busy: true }).blocked, 'busy');

  // Ligação na interface (App.tsx).
  const app = readFileSync('src/App.tsx', 'utf8');
  const submit = app.slice(app.indexOf('const submitBauCraft = async'), app.indexOf('const openBauReveal = '));
  assert.ok(submit.includes('prepareHouseBeforeCraft()'), 'sincronizar o Baú antes de fabricar');
  assert.ok(submit.includes('craftWeapon(fibulaSupabase, plan.model, plan.tier, bauCraft.sourceItemId)'), 'usar o mesmo RPC/tier da Bigorna');
  assert.ok(submit.includes('bauCraftBusyRef.current'), 'trava contra duplo toque');
  assert.ok(submit.includes('refreshLobbyChestFromCloud()'), 'recarregar o Baú se o servidor recusar');
  assert.match(app, /aria-label="Criar arma"/);
  assert.match(app, /heading="Arma fabricada"/);
  assert.match(app, /openBauCraft\(bauAction\.item\)/);
  console.log('bau-craft-weapon smoke test OK');
} finally {
  await server.close();
}
