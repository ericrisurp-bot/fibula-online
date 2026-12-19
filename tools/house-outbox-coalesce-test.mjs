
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

  // Limite do servidor: no máximo 3000 de ganho (soma das quantidades positivas) por operação.
  const positive = operation => operation.delta.filter(entry => entry.quantity > 0).reduce((total, entry) => total + entry.quantity, 0);
  const sumByItem = operations => {
    const totals = new Map();
    for (const operation of operations) for (const entry of operation.delta) totals.set(entry.itemId, (totals.get(entry.itemId) ?? 0) + entry.quantity);
    return Object.fromEntries([...totals].sort(([a], [b]) => a.localeCompare(b)));
  };
  const bigGains = Array.from({ length: 5 }, (_, index) => ({
    opId: 'big-' + index, attempted: false,
    delta: [{ itemId: 'wood', quantity: 800 }, { itemId: 'stone', quantity: 700 }],
  }));
  const bigResult = coalescePendingOperations(bigGains);
  assert.ok(bigResult.length >= 3, 'ganho total de 7500 exige ao menos 3 operações');
  for (const operation of bigResult) {
    assert.ok(positive(operation) <= 3000, 'cada operação respeita o limite de 3000 de ganho do servidor');
    assert.ok(operation.delta.length <= 100);
    assert.equal(operation.attempted, false);
  }
  assert.deepEqual(sumByItem(bigResult), { stone: 3500, wood: 4000 }, 'a soma total por item é preservada');
  assert.equal(new Set(bigResult.map(operation => operation.opId)).size, bigResult.length, 'opIds distintos por lote');
  assert.deepEqual(coalescePendingOperations(bigGains).map(operation => operation.opId), bigResult.map(operation => operation.opId), 'opIds determinísticos');

  const single = coalescePendingOperations([
    make('s1', 'wood', 3000), make('s2', 'wood', 3000), make('s3', 'wood', 1500),
  ]);
  assert.deepEqual(single.flatMap(operation => operation.delta).map(entry => entry.quantity), [3000, 3000, 1500]);
  for (const operation of single) assert.ok(positive(operation) <= 3000);
  assert.deepEqual(sumByItem(single), { wood: 7500 });

  const oneBigEntry = coalescePendingOperations([make('b1', 'wood', 4000), make('b2', 'wood', 3500)]);
  for (const operation of oneBigEntry) assert.ok(positive(operation) <= 3000);
  assert.deepEqual(sumByItem(oneBigEntry), { wood: 7500 });

  const mixedLimit = coalescePendingOperations([
    make('m1', 'wood', 2900), make('m2', 'stone', 2900), make('m3', 'cotton', -5000), make('m4', 'cotton', -100),
  ]);
  for (const operation of mixedLimit) assert.ok(positive(operation) <= 3000, 'retiradas não contam para o limite');
  assert.deepEqual(sumByItem(mixedLimit), { cotton: -5100, stone: 2900, wood: 2900 });

  const manyEntries = coalescePendingOperations(Array.from({ length: 250 }, (_, index) => make('e' + index, 'item_' + index, 1)));
  for (const operation of manyEntries) assert.ok(operation.delta.length <= 100 && positive(operation) <= 3000);
  assert.equal(manyEntries.flatMap(operation => operation.delta).length, 250);

  assert.deepEqual(coalescePendingOperations([]), []);
  console.log('House outbox coalesce smoke test: OK.');
} finally {
  await server.close();
}