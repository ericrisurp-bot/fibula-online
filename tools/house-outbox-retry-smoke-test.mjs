import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const mutationEnabled = process.env.HOUSE_OUTBOX_TEST_MUTATE_PGRST202 === '1';
const mutationPlugin = {
  name: 'house-outbox-retry-negative-control',
  enforce: 'pre',
  transform(source, id) {
    if (!mutationEnabled || !id.endsWith('/src/game/persistence.ts')) return null;
    return source.replace(
      "new Set(['P0001', '22P02', '22003', '23514'])",
      "new Set(['P0001', '22P02', '22003', '23514', 'PGRST202'])",
    );
  },
};

const storage = new Map();
let nextId = 0;
globalThis.window = {
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  },
  crypto: { randomUUID: () => 'test-op-' + String(++nextId).padStart(4, '0') },
};

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  plugins: [mutationPlugin],
});

try {
  const {
    addHouseOutboxOperation,
    applyHouseDelta,
    readHouseOutbox,
    removeHouseOutboxOperation,
  } = await server.ssrLoadModule('/src/game/persistence.ts');
  const { nextHouseOutboxRetryDelay } = await server.ssrLoadModule('/src/game/houseOutboxRetry.ts');

  const delta = [{ itemId: 'wood', quantity: 3 }];
  const operation = addHouseOutboxOperation(delta);
  assert.equal(operation?.opId, 'test-op-0001');

  const clientFor = code => ({
    rpc: async () => ({ data: null, error: { code, message: 'fake server error' } }),
  });
  const rejected = await applyHouseDelta(clientFor('P0001'), operation.opId, delta);
  assert.equal(rejected.kind, 'rejected');
  removeHouseOutboxOperation(operation.opId);
  assert.equal(readHouseOutbox().length, 0, 'P0001 permits removal');

  for (const code of ['PGRST202', 'PGRST301', '500', '503', '42501', '57014', undefined]) {
    const queued = addHouseOutboxOperation(delta);
    const result = await applyHouseDelta(clientFor(code), queued.opId, delta);
    assert.equal(result.kind, 'network', String(code));
    assert.equal(readHouseOutbox().some(item => item.opId === queued.opId), true, 'non-whitelisted errors stay queued');

    const retried = await applyHouseDelta(clientFor(code), queued.opId, delta);
    assert.equal(retried.kind, 'network');
    assert.equal(readHouseOutbox().some(item => item.opId === queued.opId), true, 'retry preserves the same opId');
  }
  assert.deepEqual([0, 1, 2, 3, 4].map(nextHouseOutboxRetryDelay), [5000, 15000, 60000, 300000, 300000]);

  const localBefore = JSON.stringify([{ itemId: 'wood', quantity: 3 }]);
  storage.set('fibula-house-storage', localBefore);
  const failed = await applyHouseDelta(clientFor('PGRST202'), 'same-op', delta);
  assert.equal(failed.kind, 'network');
  assert.equal(storage.get('fibula-house-storage'), localBefore, 'failed RPC does not overwrite local chest state');

  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const networkBranch = app.slice(app.indexOf("if (result.kind === 'network')"), app.indexOf("if (result.kind === 'rejected')"));
  assert.match(networkBranch, /return 'network'/);
  assert.doesNotMatch(networkBranch, /removeHouseOutboxOperation|refreshLobbyChestFromCloud|applyCookingInventory/);
  const rejectedStart = app.indexOf("if (result.kind === 'rejected')");
  const rejectedEnd = app.indexOf('const refreshed = await refreshLobbyChestFromCloud();', rejectedStart);
  const rejectedBranch = app.slice(rejectedStart, rejectedEnd);
  assert.ok(rejectedBranch.includes('removeHouseOutboxOperation(operation.opId);'),
    'operações rejeitadas são removidas antes da reconciliação com o servidor');
  assert.ok(app.includes('O salvamento do Baú está pendente. Seus itens estão guardados neste aparelho e serão enviados quando o servidor responder.'),
    'aviso de salvamento pendente deve informar que os itens continuam guardados localmente');
  console.log(mutationEnabled
    ? 'NEGATIVE CONTROL: mutation PGRST202 was applied; the expected assertion below must fail.'
    : 'House outbox retry: classificação, retenção, opId, cache local e backoff passaram.');
} finally {
  await server.close();
}
