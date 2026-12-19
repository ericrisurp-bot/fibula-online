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
  const { planArmorCraft, armorPieceFromCore, ARMOR_BASE_CANDIDATES, ARMOR_LINING_CANDIDATES } = await server.ssrLoadModule('/src/game/armorCraftPlan.ts');
  const base = { online: true, chestReady: true };
  const stack = (itemId, quantity) => ({ itemId, quantity });
  const helmet = { rarity: 'rare', equipmentType: 'capacete' };
  const row = (plan, slot) => plan.rows.find(item => item.slot === slot);

  // Peça a partir do núcleo (leggings vira calça); núcleo inválido bloqueia.
  assert.equal(armorPieceFromCore({ equipmentType: 'capacete' }), 'capacete');
  assert.equal(armorPieceFromCore({ equipmentType: 'leggings' }), 'calca');
  assert.equal(armorPieceFromCore({ equipmentType: 'colar' }), null);
  assert.equal(armorPieceFromCore({}), null);
  const invalid = planArmorCraft({ ...base, core: { rarity: 'rare', equipmentType: 'colar' }, selection: {}, inventory: [] });
  assert.equal(invalid.blocked, 'invalid-core');
  assert.deepEqual(ARMOR_BASE_CANDIDATES.map(candidate => candidate.type), ['couro', 'bronze']);
  assert.deepEqual([...ARMOR_LINING_CANDIDATES], ['algodao', 'linho', 'couro_refinado']);

  // Cada espaço só oferece o que o jogador TEM, na raridade do núcleo.
  const inv = [
    stack('wolf_hide:rare', 10), stack('bronze:rare', 6), stack('cotton:rare', 5), stack('linen:rare', 2), stack('refined_leather:rare', 8),
    stack('wolf_hide', 99), stack('cotton', 99),
  ];
  const offers = planArmorCraft({ ...base, core: helmet, selection: {}, inventory: inv });
  assert.deepEqual(row(offers, 'base').options.map(option => [option.itemId, option.available, option.required, option.enough]), [
    ['wolf_hide:rare', 10, 10, true],
    ['bronze:rare', 6, 12, false],
  ]);
  assert.deepEqual(row(offers, 'lining').options.map(option => [option.itemId, option.enough]), [
    ['cotton:rare', true], ['linen:rare', false], ['refined_leather:rare', true],
  ]);
  assert.equal(offers.blocked, 'incomplete');
  assert.equal(offers.message, 'Escolha os materiais nos espaços da receita.');
  assert.equal(offers.type, null);

  // O tipo vem da base escolhida; a quantidade do forro acompanha o tipo.
  const leather = planArmorCraft({ ...base, core: helmet, selection: { base: 'wolf_hide:rare', lining: 'cotton:rare' }, inventory: inv });
  assert.equal(leather.blocked, null);
  assert.equal(leather.type, 'couro');
  assert.equal(leather.lining, 'algodao');
  assert.equal(leather.piece, 'capacete');
  assert.equal(row(leather, 'lining').required, 5);

  const bronzeInv = [stack('bronze:rare', 12), stack('refined_leather:rare', 6), stack('cotton:rare', 5)];
  const bronze = planArmorCraft({ ...base, core: helmet, selection: { base: 'bronze:rare', lining: 'refined_leather:rare' }, inventory: bronzeInv });
  assert.equal(bronze.blocked, null);
  assert.equal(bronze.type, 'bronze');
  assert.equal(bronze.lining, 'couro_refinado');
  assert.equal(row(bronze, 'base').required, 12);
  assert.equal(row(bronze, 'lining').required, 6);

  // Trocar de couro para bronze muda o forro exigido: 5 algodões não bastam mais para o capacete de bronze (6).
  const swapped = planArmorCraft({ ...base, core: helmet, selection: { base: 'bronze:rare', lining: 'cotton:rare' }, inventory: bronzeInv });
  assert.equal(swapped.blocked, 'missing-material');
  assert.equal(row(swapped, 'lining').filled, false);
  assert.equal(row(swapped, 'lining').required, 6);

  // Quantidades por peça: peitoral de bronze 15+8.
  const chest = planArmorCraft({ ...base, core: { rarity: 'normal', equipmentType: 'peitoral' }, selection: { base: 'bronze' }, inventory: [stack('bronze', 15)] });
  assert.equal(row(chest, 'base').required, 15);
  assert.equal(row(chest, 'lining').required, 8);
  assert.equal(row(chest, 'base').filled, true);

  // Outra raridade e escolha inválida são ignoradas; pilhas duplicadas somam.
  const wrong = planArmorCraft({ ...base, core: helmet, selection: { base: 'wolf_hide', lining: 'bronze:rare' }, inventory: inv });
  assert.equal(wrong.rows.every(item => item.selectedItemId === null), true);
  const split = planArmorCraft({ ...base, core: helmet, selection: { base: 'wolf_hide:rare', lining: 'cotton:rare' }, inventory: [stack('wolf_hide:rare', 4), stack('wolf_hide:rare', 6), stack('cotton:rare', 5)] });
  assert.equal(split.blocked, null);

  // Offline e Baú não pronto bloqueiam mesmo com tudo escolhido; busy tem prioridade.
  const ready = { core: helmet, selection: { base: 'wolf_hide:rare', lining: 'cotton:rare' }, inventory: inv };
  assert.equal(planArmorCraft({ ...ready, online: false, chestReady: true }).blocked, 'offline');
  assert.equal(planArmorCraft({ ...ready, online: true, chestReady: false }).blocked, 'chest-not-ready');
  assert.equal(planArmorCraft({ ...ready, online: false, chestReady: false, busy: true }).blocked, 'busy');

  // Ligação na interface (App.tsx).
  const app = readFileSync('src/App.tsx', 'utf8');
  const submit = app.slice(app.indexOf('const submitBauArmorCraft = async'), app.indexOf('const openBauReveal = '));
  assert.ok(submit.includes('prepareHouseBeforeCraft()'), 'sincronizar o Baú antes de fabricar');
  assert.ok(submit.includes('craftArmor(fibulaSupabase, plan.piece, plan.type, plan.lining, bauArmor.sourceItemId)'), 'usar o mesmo RPC da Alfaiataria/Bigorna');
  assert.ok(submit.includes('bauArmorBusyRef.current'), 'trava contra duplo toque');
  assert.ok(submit.includes('refreshLobbyChestFromCloud()'), 'recarregar o Baú se o servidor recusar');
  assert.match(app, /aria-label="Criar armadura"/);
  assert.match(app, /heading="Armadura fabricada"/);
  assert.match(app, /openBauArmorCraft\(bauAction\.item\)/);
  console.log('bau-craft-armor smoke test OK');
} finally {
  await server.close();
}
