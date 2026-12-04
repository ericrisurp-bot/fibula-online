import assert from 'node:assert/strict';

const createdCanvases = [];
const offscreenDrawCalls = [];
const visibleDrawCalls = [];

function makeContext(onDrawImage, record) {
  return {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    stroke() { record?.strokes++; },
    clip() {},
    fillRect() {},
    ellipse() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    drawImage(...args) { onDrawImage?.(...args); },
  };
}

globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'canvas');
    const canvas = {
      width: 0,
      height: 0,
      getContext(type) {
        assert.equal(type, '2d');
        return makeContext((...args) => offscreenDrawCalls.push(args));
      },
    };
    createdCanvases.push(canvas);
    return canvas;
  },
};

const { drawLake } = await import('../src/game/lakeRender.ts');
const visibleContext = makeContext((...args) => visibleDrawCalls.push(args));
const lake = { x: 300, y: 400, rx: 180, ry: 130 };

drawLake(visibleContext, lake, 1, 0, 0, 1000, 1000);
drawLake(visibleContext, lake, 2, 0, 0, 1000, 1000);

assert.equal(createdCanvases.length, 1, 'deve criar um único canvas para o mesmo tamanho de lago');
assert.equal(visibleDrawCalls.length, 2, 'deve reutilizar o canvas em cada chamada');
assert.equal(offscreenDrawCalls.length, 0, 'a textura estática deve ser desenhada apenas na criação do cache');

drawLake(visibleContext, { ...lake, rx: 190 }, 3, 0, 0, 1000, 1000);
assert.equal(createdCanvases.length, 2, 'deve reconstruir o cache se as dimensões do lago mudarem');
assert.equal(visibleDrawCalls.length, 3);
console.log('Lake static cache smoke test: OK');
