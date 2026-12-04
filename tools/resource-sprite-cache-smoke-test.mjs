import assert from 'node:assert/strict';
import { drawResourceSprite } from '../src/game/resourceSpriteCache.ts';

let createdCanvases = 0;
let renderedSprites = 0;
const offscreenContext = {
  setTransform() {},
  fillRect() {},
};
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'canvas');
    createdCanvases += 1;
    return {
      width: 0,
      height: 0,
      getContext(type) {
        assert.equal(type, '2d');
        return offscreenContext;
      },
    };
  },
};

const visibleDraws = [];
const visibleContext = {
  drawImage(...args) { visibleDraws.push(args); },
  save() {},
  translate() {},
  restore() {},
};
const bounds = { left: -10, top: -12, right: 10, bottom: 12 };
const render = () => { renderedSprites += 1; };

assert.equal(drawResourceSprite(visibleContext, 'cotton:small', 20, 30, bounds, render), true);
assert.equal(drawResourceSprite(visibleContext, 'cotton:small', 40, 50, bounds, render), true);
assert.equal(createdCanvases, 1, 'A mesma variante deve criar apenas um canvas.');
assert.equal(renderedSprites, 1, 'O desenho estático deve ser executado apenas uma vez.');
assert.equal(visibleDraws.length, 2, 'O sprite cacheado deve ser reutilizado em cada posição.');
assert.deepEqual(visibleDraws[1].slice(1), [30, 38, 20, 24]);

assert.equal(drawResourceSprite(visibleContext, 'tomato:small', 0, 0, bounds, render), true);
assert.equal(createdCanvases, 2, 'Variantes diferentes devem ter sprites independentes.');
console.log('OK: cache de sprites de plantas cria uma vez e reutiliza nas posições.');

let fallbackRenders = 0;
globalThis.document = {
  createElement() { return { width: 0, height: 0, getContext() { return null; } }; },
};
assert.equal(drawResourceSprite(visibleContext, 'fallback-only', 5, 6, bounds, () => { fallbackRenders += 1; }), false);
assert.equal(fallbackRenders, 1, 'Sem contexto offscreen, o desenho original deve continuar como fallback.');
console.log('OK: fallback vetorial preservado quando canvas offscreen não está disponível.');
