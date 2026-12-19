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
  const { planAccessoryCraft } = await server.ssrLoadModule('/src/game/accessoryCraftPlan.ts');
  const base = { online: true, chestReady: true };
  const stack = (itemId, quantity) => ({ itemId, quantity });
  const necklace = { rarity: 'rare', equipmentType: 'colar' };
  const row = (plan, slot) => plan.rows.find(item => item.slot === slot);

  // O tipo vem do núcleo; núcleo sem tipo válido bloqueia.
  assert.equal(planAccessoryCraft({ ...base, core: necklace, selection: {}, inventory: [] }).type, 'colar');
  assert.equal(planAccessoryCraft({ ...base, core: { rarity: 'rare', equipmentType: 'pulseira' }, selection: {}, inventory: [] }).type, 'pulseira');
  assert.equal(planAccessoryCraft({ ...base, core: { rarity: 'rare', equipmentType: 'cinto' }, selection: {}, inventory: [] }).type, 'cinto');
  const invalid = planAccessoryCraft({ ...base, core: { rarity: 'rare', equipmentType: 'capacete' }, selection: {}, inventory: [] });
  assert.equal(invalid.blocked, 'invalid-core');
  assert.equal(invalid.type, null);

  // Quantidades por raridade: normal 3+8, rara 6+11, lendária 7+12.
  const rowsOf = (rarity) => planAccessoryCraft({ ...base, core: { rarity, equipmentType: 'colar' }, selection: {}, inventory: [] }).rows.map(item => [item.slot, item.required]);
  assert.deepEqual(rowsOf('normal'), [['base', 3], ['lining', 8]]);
  assert.deepEqual(rowsOf('rare'), [['base', 6], ['lining', 11]]);
  assert.deepEqual(rowsOf('legendary'), [['base', 7], ['lining', 12]]);

  // Cada espaço só oferece o que o jogador TEM, na raridade do núcleo.
  const inv = [stack('bronze:rare', 6), stack('linen:rare', 11), stack('refined_leather:rare', 5), stack('bronze', 99), stack('linen', 99), stack('cotton:rare', 50)];
  const offers = planAccessoryCraft({ ...base, core: necklace, selection: {}, inventory: inv });
  assert.deepEqual(row(offers, 'base').options.map(option => [option.itemId, option.available, option.enough]), [['bronze:rare', 6, true]]);
  assert.deepEqual(row(offers, 'lining').options.map(option => [option.itemId, option.available, option.enough]), [
    ['linen:rare', 11, true], ['refined_leather:rare', 5, false],
  ]);
  assert.equal(offers.blocked, 'incomplete');
  assert.equal(offers.message, 'Escolha os materiais nos espaços da receita.');
  assert.equal(offers.lining, null);
  assert.equal(row(planAccessoryCraft({ ...base, core: necklace, selection: {}, inventory: [] }), 'base').options.length, 0);

  // Preenchido libera; a alça escolhida define o forro enviado ao servidor.
  const linen = planAccessoryCraft({ ...base, core: necklace, selection: { base: 'bronze:rare', lining: 'linen:rare' }, inventory: inv });
  assert.equal(linen.blocked, null);
  assert.equal(linen.lining, 'linho');
  const leatherInv = [stack('bronze:rare', 6), stack('refined_leather:rare', 11)];
  const leather = planAccessoryCraft({ ...base, core: necklace, selection: { base: 'bronze:rare', lining: 'refined_leather:rare' }, inventory: leatherInv });
  assert.equal(leather.blocked, null);
  assert.equal(leather.lining, 'couro_refinado');

  // Escolha sem estoque suficiente (o Baú mudou) bloqueia como falta de material.
  const short = planAccessoryCraft({ ...base, core: necklace, selection: { base: 'bronze:rare', lining: 'refined_leather:rare' }, inventory: inv });
  assert.equal(short.blocked, 'missing-material');
  assert.equal(short.message, 'Faltam materiais da receita.');

  // Escolhas inválidas (outra raridade, material de outro espaço) são ignoradas; pilhas duplicadas somam.
  const wrong = planAccessoryCraft({ ...base, core: necklace, selection: { base: 'bronze', lining: 'cotton:rare' }, inventory: inv });
  assert.equal(wrong.rows.every(item => item.selectedItemId === null), true);
  const split = planAccessoryCraft({ ...base, core: necklace, selection: { base: 'bronze:rare', lining: 'linen:rare' }, inventory: [stack('bronze:rare', 2), stack('bronze:rare', 4), stack('linen:rare', 11)] });
  assert.equal(split.blocked, null);

  // Offline e Baú não pronto bloqueiam mesmo com tudo escolhido; busy tem prioridade.
  const ready = { core: necklace, selection: { base: 'bronze:rare', lining: 'linen:rare' }, inventory: inv };
  assert.equal(planAccessoryCraft({ ...ready, online: false, chestReady: true }).blocked, 'offline');
  assert.equal(planAccessoryCraft({ ...ready, online: true, chestReady: false }).blocked, 'chest-not-ready');
  assert.equal(planAccessoryCraft({ ...ready, online: false, chestReady: false, busy: true }).blocked, 'busy');

  // Ligação na interface (App.tsx).
  const app = readFileSync('src/App.tsx', 'utf8');
  const submit = app.slice(app.indexOf('const submitBauAccessoryCraft = async'), app.indexOf('const openBauReveal = '));
  assert.ok(submit.includes('prepareHouseBeforeCraft()'), 'sincronizar o Baú antes de fabricar');
  assert.ok(submit.includes('craftAccessory(fibulaSupabase, plan.lining, bauAccessory.sourceItemId)'), 'usar o mesmo RPC da Joalheria');
  assert.ok(submit.includes('bauAccessoryBusyRef.current'), 'trava contra duplo toque');
  assert.ok(submit.includes('refreshLobbyChestFromCloud()'), 'recarregar o Baú se o servidor recusar');
  assert.ok(submit.includes('result.accessory.type !== plan.type'), 'conferir o tipo devolvido');
  assert.match(app, /aria-label="Criar acessório"/);
  assert.match(app, /heading="Acessório fabricado"/);
  assert.match(app, /openBauAccessoryCraft\(bauAction\.item\)/);
  console.log('bau-craft-accessory smoke test OK');
} finally {
  await server.close();
}
