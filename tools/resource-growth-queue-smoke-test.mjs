import assert from 'node:assert/strict';
import { ResourceGrowthQueue } from '../src/game/resourceGrowthQueue.ts';

const queue = new ResourceGrowthQueue();
assert.equal(queue.size, 0);
assert.equal(queue.peek(), null);
assert.equal(queue.pop(), null);

queue.push({ at: 210, id: 1, kind: 'tree', size: 'small', grownAt: 0 });
queue.push({ at: 105, id: 2, kind: 'cotton', size: 'medium', grownAt: 0 });
queue.push({ at: 210, id: 3, kind: 'vegetable', size: 'small', grownAt: 0 });
queue.push({ at: 180, id: 4, kind: 'tree', size: 'medium', grownAt: 10 });

assert.equal(queue.size, 4);
assert.deepEqual([queue.pop()?.id, queue.pop()?.id, queue.pop()?.id, queue.pop()?.id], [2, 4, 1, 3]);
assert.equal(queue.size, 0);
assert.equal(queue.peek(), null);

queue.push({ at: 300, id: 5, kind: 'tree', size: 'medium', grownAt: 90 });
queue.clear();
assert.equal(queue.size, 0);
assert.equal(queue.pop(), null);

console.log('Resource growth queue smoke test passed.');
