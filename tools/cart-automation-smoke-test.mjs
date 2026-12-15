import assert from 'node:assert/strict';
import { tryAddCartOutputBatch, calculateCampfireAutomationBatch } from '../src/game/cartAutomation.ts';

const limits = { maxSlots: 5, maxTotal: 300 };

const empty = tryAddCartOutputBatch([], [
  { itemId: 'linen', quantity: 2 },
  { itemId: 'cotton:rare', quantity: 1 },
], limits);
assert.equal(empty.ok, true);
assert.deepEqual(empty.inventory, [
  { itemId: 'linen', quantity: 2 },
  { itemId: 'cotton:rare', quantity: 1 },
]);

const fullBySlots = [
  { itemId: 'wood', quantity: 20 },
  { itemId: 'stone', quantity: 20 },
  { itemId: 'cotton', quantity: 20 },
  { itemId: 'wolf_hide', quantity: 20 },
  { itemId: 'charcoal', quantity: 20 },
];
const rejected = tryAddCartOutputBatch(fullBySlots, [
  { itemId: 'linen', quantity: 1 },
  { itemId: 'refined_leather', quantity: 1 },
], limits);
assert.equal(rejected.ok, false);
assert.deepEqual(rejected.inventory, fullBySlots, 'falha em qualquer produto deve reverter o lote inteiro');

const fullByCapacity = tryAddCartOutputBatch([
  { itemId: 'wood', quantity: 299 },
], [
  { itemId: 'charcoal', quantity: 2 },
], limits);
assert.equal(fullByCapacity.ok, false);
assert.deepEqual(fullByCapacity.inventory, [{ itemId: 'wood', quantity: 299 }]);

const sameStack = tryAddCartOutputBatch([
  { itemId: 'linen', quantity: 298 },
], [
  { itemId: 'linen', quantity: 1 },
  { itemId: 'linen', quantity: 1 },
], limits);
assert.equal(sameStack.ok, true);
assert.deepEqual(sameStack.inventory, [{ itemId: 'linen', quantity: 300 }]);

assert.deepEqual(calculateCampfireAutomationBatch(15), {
  woodConsumed: 12,
  charcoalProduced: 6,
  woodRemaining: 3,
});
assert.deepEqual(calculateCampfireAutomationBatch(3), {
  woodConsumed: 0,
  charcoalProduced: 0,
  woodRemaining: 3,
});
assert.deepEqual(calculateCampfireAutomationBatch(4), {
  woodConsumed: 4,
  charcoalProduced: 2,
  woodRemaining: 0,
});
assert.deepEqual(calculateCampfireAutomationBatch(-5), {
  woodConsumed: 0,
  charcoalProduced: 0,
  woodRemaining: 0,
});

console.log('Cart automation helper smoke test passed.');
