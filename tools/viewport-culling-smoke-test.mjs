import assert from 'node:assert/strict';
import { isWorldRectVisible } from '../src/game/viewportCulling.ts';

const viewport = { left: 100, top: 200, viewW: 300, viewH: 180 };
const right = viewport.left + viewport.viewW;
const bottom = viewport.top + viewport.viewH;
const visible = (x, y, margin = 0, view = viewport) =>
  isWorldRectVisible(x, y, margin, view.left, view.top, view.viewW, view.viewH);

// Dentro e fora do viewport.
assert.equal(visible(150, 240), true);
assert.equal(visible(right, bottom), true);
assert.equal(visible(99, 240), false);
assert.equal(visible(right + 1, 240), false);
assert.equal(visible(150, 199), false);
assert.equal(visible(150, bottom + 1), false);

// A borda é inclusiva, inclusive quando a margem encosta exatamente nela.
assert.equal(visible(100, 200), true);
assert.equal(visible(90, 200, 10), true);
assert.equal(visible(89.99, 200, 10), false);
assert.equal(visible(right + 10, 200, 10), true);
assert.equal(visible(right + 10.01, 200, 10), false);

// A margem expande o retângulo de visibilidade em unidades do mundo.
assert.equal(visible(50, 250, 50), true);
assert.equal(visible(49.99, 250, 50), false);
assert.equal(visible(right + 20, 250, 20), true);
assert.equal(visible(right + 20.01, 250, 20), false);

// Zoom: viewW/viewH já representam dimensões em unidades de mundo.
// Com zoom maior, o viewport cobre menos mundo e o mesmo ponto pode sair da tela.
const zoomedIn = { left: 100, top: 200, viewW: 150, viewH: 90 };
assert.equal(visible(240, 240, 0, zoomedIn), true);
assert.equal(visible(251, 240, 0, zoomedIn), false);
assert.equal(visible(261, 240, 11, zoomedIn), true);
assert.equal(visible(261.01, 240, 11, zoomedIn), false);

console.log('Viewport culling smoke test: OK');
