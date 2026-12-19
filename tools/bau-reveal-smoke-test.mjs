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
  const { planCoreReveal, CORE_REVEAL_COTTON_COST } = await server.ssrLoadModule('/src/game/coreRevealPlan.ts');
  assert.equal(CORE_REVEAL_COTTON_COST, 5);
  const base = { online: true, chestReady: true };

  // O algodão é da MESMA raridade do núcleo; normal não tem sufixo.
  assert.equal(planCoreReveal({ ...base, rarity: 'normal', inventory: [] }).cottonItemId, 'cotton');
  assert.equal(planCoreReveal({ ...base, rarity: 'rare', inventory: [] }).cottonItemId, 'cotton:rare');

  // Falta de material por raridade; outra raridade não conta.
  const missing = planCoreReveal({ ...base, rarity: 'rare', inventory: [{ itemId: 'cotton:rare', quantity: 2 }, { itemId: 'cotton', quantity: 50 }] });
  assert.equal(missing.available, 2);
  assert.equal(missing.missing, 3);
  assert.equal(missing.blocked, 'missing-material');
  assert.equal(missing.message, 'Faltam 3 algodões Rara para revelar.');

  // Material suficiente libera o botão (inclusive somando pilhas duplicadas).
  const ok = planCoreReveal({ ...base, rarity: 'common', inventory: [{ itemId: 'cotton:common', quantity: 3 }, { itemId: 'cotton:common', quantity: 2 }] });
  assert.equal(ok.blocked, null);
  assert.equal(ok.missing, 0);
  assert.equal(ok.message, '');

  // Offline e Baú não pronto bloqueiam, mesmo com material.
  const stock = [{ itemId: 'cotton', quantity: 9 }];
  assert.equal(planCoreReveal({ rarity: 'normal', inventory: stock, online: false, chestReady: true }).blocked, 'offline');
  assert.equal(planCoreReveal({ rarity: 'normal', inventory: stock, online: true, chestReady: false }).blocked, 'chest-not-ready');
  assert.equal(planCoreReveal({ rarity: 'normal', inventory: stock, online: true, chestReady: true, busy: true }).blocked, 'busy');

  // Ligação na interface (App.tsx): menu, modais e uso do mesmo RPC.
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /planCoreReveal\(/);
  assert.match(app, /revealClosedCoreOnServer/);
  assert.equal((app.match(/fibula_core_reveal/g) ?? []).length, 1, 'o RPC deve ficar em um único lugar');
  assert.match(app, /aria-label="Revelar núcleo"/);
  assert.match(app, /aria-label="Núcleo revelado"/);
  assert.match(app, /bauRevealBusyRef/);
  console.log('bau-reveal smoke test OK');
} finally {
  await server.close();
}
