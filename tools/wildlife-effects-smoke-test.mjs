import assert from 'node:assert/strict';
import { nearestWildlifeTarget } from '../src/game/wildlife.ts';

const origin = { x: 0, y: 0 };
const first = { id: 1, x: 3, y: 4 };
const second = { id: 2, x: 6, y: 8 };
const tied = { id: 3, x: -3, y: -4 };

assert.equal(nearestWildlifeTarget(origin, [second, first])?.target, first);
assert.equal(nearestWildlifeTarget(origin, [first, tied])?.target, first,
  'Empates preservam a ordem original.');
assert.equal(nearestWildlifeTarget(origin, [first], 5)?.distance, 5,
  'O alcance inclui a distância exata.');
assert.equal(nearestWildlifeTarget(origin, [first], 4.99), undefined);
assert.equal(nearestWildlifeTarget(origin, []), undefined);
const candidates = [second, first];
nearestWildlifeTarget(origin, candidates);
assert.deepEqual(candidates, [second, first], 'A busca não modifica a lista.');

console.log('OK: seleção do alvo mais próximo da vida selvagem.');
