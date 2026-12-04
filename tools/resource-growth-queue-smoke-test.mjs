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
const popped = [queue.pop(), queue.pop(), queue.pop(), queue.pop()];
assert.deepEqual(popped.map(event => event?.at), [105, 180, 210, 210],
  'A fila deve respeitar a ordem crescente dos instantes agendados.');
assert.deepEqual(popped.slice(0, 2).map(event => event?.id), [2, 4]);
assert.deepEqual(popped.slice(2).map(event => event?.id).sort(), [1, 3],
  'Eventos com o mesmo instante podem sair em qualquer ordem; o motor ordena o lote antes de processá-lo.');
assert.equal(queue.size, 0);
assert.equal(queue.peek(), null);

queue.push({ at: 300, id: 5, kind: 'tree', size: 'medium', grownAt: 90 });
queue.clear();
assert.equal(queue.size, 0);
assert.equal(queue.pop(), null);

console.log('Resource growth queue smoke test passed.');
