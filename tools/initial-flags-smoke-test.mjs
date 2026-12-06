import assert from 'node:assert/strict';
import { createInitialCartFlag } from '../src/game/initialFlags.ts';

const yellow = { id: 'yellow', label: 'Amarela', color: '#f4d03f' };
const cartPosition = { x: 1234, y: 876 };

const flag = createInitialCartFlag(cartPosition, [yellow, { id: 'green', color: '#43c66e' }]);

assert.deepEqual(flag, {
  colorId: 'yellow',
  color: '#f4d03f',
  x: 1234,
  y: 842,
  attachedToCart: true,
});
assert.equal(flag.colorId, 'yellow');
assert.equal(flag.attachedToCart, true);
console.log('initial-flags-smoke-test: PASS — uma bandeira amarela acompanha a posição da carroça.');
