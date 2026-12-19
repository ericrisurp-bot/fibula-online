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
  const { planWeaponCraft, weaponModelFromCore, weaponSlotLabel, WEAPON_SLOT_BASES } = await server.ssrLoadModule('/src/game/weaponCraftPlan.ts');
  const base = { online: true, chestReady: true };
  const stack = (itemId, quantity) => ({ itemId, quantity });
  const sword = { rarity: 'rare', weaponModel: 'espada' };

  // Modelo da arma a partir do núcleo (mesma regra da Bigorna).
  assert.equal(weaponModelFromCore({ weaponModel: 'espada' }), 'espada');
  assert.equal(weaponModelFromCore({ weaponModel: 'arco' }), 'arco');
  assert.equal(weaponModelFromCore({ weaponModel: 'cajado', affinity: 'dano' }), 'cajado');
  assert.equal(weaponModelFromCore({ weaponModel: 'cajado', affinity: 'natureza' }), 'bastao');

  // Nomes dos espaços e materiais aceitos por espaço.
  assert.equal(weaponSlotLabel('espada', 'mineral'), 'Lâmina');
  assert.equal(weaponSlotLabel('cajado', 'mineral'), 'Ponta');
  assert.equal(weaponSlotLabel('arco', 'wood'), 'Haste');
  assert.equal(weaponSlotLabel('espada', 'wood'), 'Cabo');
  assert.equal(weaponSlotLabel('arco', 'linen'), 'Corda');
  assert.deepEqual(WEAPON_SLOT_BASES.mineral, ['stone', 'bronze']);

  // Receita: espada = madeira 5 + mineral 10; arco acrescenta linho 5.
  const none = planWeaponCraft({ ...base, core: sword, selection: {}, inventory: [] });
  assert.deepEqual(none.rows.map(row => [row.slot, row.required]), [['wood', 5], ['mineral', 10]]);
  const bow = planWeaponCraft({ ...base, core: { rarity: 'normal', weaponModel: 'arco' }, selection: {}, inventory: [] });
  assert.deepEqual(bow.rows.map(row => [row.slot, row.required]), [['wood', 5], ['linen', 5], ['mineral', 10]]);

  // Cada espaço só oferece o que o jogador TEM, na raridade do núcleo (outra raridade não aparece).
  const inv = [stack('wood:rare', 6), stack('stone:rare', 10), stack('bronze:rare', 3), stack('wood', 99), stack('stone', 99), stack('linen:rare', 9)];
  const offers = planWeaponCraft({ ...base, core: sword, selection: {}, inventory: inv });
  assert.deepEqual(offers.rows.find(row => row.slot === 'wood').options, [{ itemId: 'wood:rare', available: 6, enough: true }]);
  assert.deepEqual(offers.rows.find(row => row.slot === 'mineral').options, [
    { itemId: 'stone:rare', available: 10, enough: true },
    { itemId: 'bronze:rare', available: 3, enough: false },
  ]);
  assert.equal(offers.rows.some(row => row.slot === 'linen'), false);
  const onlyWood = planWeaponCraft({ ...base, core: sword, selection: {}, inventory: [stack('wood:rare', 6)] });
  assert.deepEqual(onlyWood.rows.find(row => row.slot === 'mineral').options, []);

  // Sem escolher nada, bloqueia como "incomplete"; tier padrão 1.
  assert.equal(offers.blocked, 'incomplete');
  assert.equal(offers.message, 'Escolha os materiais nos espaços da receita.');
  assert.equal(offers.tier, 1);

  // Com os espaços preenchidos libera; pedra = tier 1, bronze = tier 2.
  const stone = planWeaponCraft({ ...base, core: sword, selection: { wood: 'wood:rare', mineral: 'stone:rare' }, inventory: inv });
  assert.equal(stone.blocked, null);
  assert.equal(stone.tier, 1);
  assert.equal(stone.rows.every(row => row.filled), true);
  const bronzeInv = [stack('wood:rare', 6), stack('bronze:rare', 12)];
  const bronze = planWeaponCraft({ ...base, core: sword, selection: { wood: 'wood:rare', mineral: 'bronze:rare' }, inventory: bronzeInv });
  assert.equal(bronze.blocked, null);
  assert.equal(bronze.tier, 2);

  // Escolha que ficou sem estoque (o Baú mudou) bloqueia como falta de material.
  const stale = planWeaponCraft({ ...base, core: sword, selection: { wood: 'wood:rare', mineral: 'bronze:rare' }, inventory: [stack('wood:rare', 6), stack('bronze:rare', 3)] });
  assert.equal(stale.blocked, 'missing-material');
  assert.equal(stale.message, 'Faltam materiais da receita.');

  // Escolha inválida (outra raridade ou outro espaço) é ignorada.
  const wrong = planWeaponCraft({ ...base, core: sword, selection: { wood: 'wood', mineral: 'wood:rare' }, inventory: inv });
  assert.equal(wrong.rows.every(row => row.selectedItemId === null), true);
  assert.equal(wrong.blocked, 'incomplete');

  // Pilhas duplicadas somam.
  const split = planWeaponCraft({ ...base, core: sword, selection: { wood: 'wood:rare', mineral: 'stone:rare' }, inventory: [stack('wood:rare', 2), stack('wood:rare', 3), stack('stone:rare', 10)] });
  assert.equal(split.blocked, null);

  // Offline e Baú não pronto bloqueiam mesmo com tudo escolhido; busy tem prioridade.
  const ready = { core: sword, selection: { wood: 'wood:rare', mineral: 'stone:rare' }, inventory: inv };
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
  assert.match(app, /aria-label="Espaços da receita"/);
  assert.equal(app.includes('bau-craft-mineral'), false, 'sem lista fixa de minerais');
  assert.match(app, /openBauCraft\(bauAction\.item\)/);
  console.log('bau-craft-weapon smoke test OK');
} finally {
  await server.close();
}
