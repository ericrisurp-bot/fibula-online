import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { coalescePendingOperations } = await server.ssrLoadModule('/src/game/houseOutbox.ts');
  const make = (opId, itemId, quantity, extra = {}) => ({
    opId, delta: [{ itemId, quantity }], attempted: false, ...extra,
  });

  const hundreds = coalescePendingOperations(Array.from({ length: 300 }, (_, i) => make('cotton-' + i, 'cotton', -1)));
  assert.equal(hundreds.length, 1);
  assert.deepEqual(hundreds[0].delta, [{ itemId: 'cotton', quantity: -300 }]);

  assert.deepEqual(coalescePendingOperations([make('a', 'wood', 4), make('b', 'wood', -4)]), []);
  assert.deepEqual(coalescePendingOperations([make('a', 'wood', -7), make('b', 'wood', 7)]), []);

  const many = coalescePendingOperations(Array.from({ length: 205 }, (_, i) => make('item-' + i, 'item-' + i, 1)));
  assert.deepEqual(many.map(operation => operation.delta.length), [100, 100, 5]);

  const attempted = make('sent', 'cotton', -2, { attempted: true });
  const pending = make('pending', 'cotton', -3);
  const mixed = coalescePendingOperations([attempted, pending]);
  assert.equal(mixed.length, 2);
  assert.equal(mixed[0].opId, 'sent');
  assert.equal(mixed[1].delta[0].quantity, -3);

  const legacy = { opId: 'legacy', delta: [{ itemId: 'cotton', quantity: -9 }] };
  const legacyResult = coalescePendingOperations([legacy, pending]);
  assert.equal(legacyResult[0], legacy);
  assert.equal(legacyResult.length, 2);

  const ordered = coalescePendingOperations([
    make('a', 'wood', 1), make('b', 'cotton', 1), make('c', 'wood', 2),
  ]);
  assert.deepEqual(ordered[0].delta, [{ itemId: 'wood', quantity: 3 }, { itemId: 'cotton', quantity: 1 }]);
  const stableInterleaving = coalescePendingOperations([
    make('before-1', 'wood', 1),
    make('before-2', 'wood', 2),
    { opId: 'already-sent', delta: [{ itemId: 'wood', quantity: 5 }], attempted: true },
    make('after-1', 'wood', 3),
    make('after-2', 'wood', 4),
  ]);
  assert.deepEqual(stableInterleaving.map(operation => operation.opId), [
    stableInterleaving[0].opId, 'already-sent', stableInterleaving[2].opId,
  ]);
  assert.deepEqual(stableInterleaving[0].delta, [{ itemId: 'wood', quantity: 3 }]);
  assert.deepEqual(stableInterleaving[2].delta, [{ itemId: 'wood', quantity: 7 }]);

  assert.deepEqual(coalescePendingOperations([]), []);
  console.log('House outbox coalesce smoke test: OK.');
} finally {
  await server.close();
}
