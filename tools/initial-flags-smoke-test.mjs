import assert from 'node:assert/strict';
import { createInitialCartFlag, getCartStatusColor } from '../src/game/initialFlags.ts';

const yellow = { id: 'yellow', label: 'Amarela', color: '#f4d03f' };
const cartPosition = { x: 1234, y: 876 };

const flag = createInitialCartFlag(cartPosition, [yellow, { id: 'green', color: '#43c66e' }]);

assert.deepEqual(flag, {
  colorId: 'yellow',
  color: '#f4d03f',
  x: 1234,
  y: 842,
  attachedToCart: true,
  cartStatusMarker: true,
});
assert.equal(flag.colorId, 'yellow');
assert.equal(flag.attachedToCart, true);
console.log('initial-flags-smoke-test: PASS — a bandeira inicial acompanha a carroça e recebe o marcador de estado.');

assert.equal(getCartStatusColor('stopped'), '#ff4d4d', 'Carroça parada deve ficar vermelha.');
assert.equal(getCartStatusColor('moving'), '#39d878', 'Carroça em movimento deve ficar verde.');
assert.equal(getCartStatusColor('working'), '#a855f7', 'Produção automática ativa deve ficar roxa.');
