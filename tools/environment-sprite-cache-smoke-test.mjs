import assert from 'node:assert/strict';

const createdCanvases = [];
const drawCalls = [];

function createMockContext(onDrawImage) {
  return {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    ellipse() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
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
        return createMockContext();
      },
    };
    createdCanvases.push(canvas);
    return canvas;
  },
};

const { drawTree, drawRock } = await import('../src/game/environment.ts');
const targetContext = createMockContext((...args) => drawCalls.push(args));

for (const size of ['small', 'medium', 'large']) {
  const scale = size === 'small' ? 1.75 : size === 'medium' ? 2.45 : 3.25;
  const top = (size === 'large' ? -41 : -36) * scale;
  const firstTreeDraw = drawCalls.length;
  drawTree(targetContext, 100, 200, size);
  assert.deepEqual(drawCalls[firstTreeDraw].slice(1), [
    100 - 22 * scale, 200 + top, 44 * scale, (39 * scale) - top,
  ], `A árvore ${size} deve caber inteira no sprite cacheado.`);
  drawTree(targetContext, 300, 400, size);
  drawRock(targetContext, 500, 600, size);
  drawRock(targetContext, 700, 800, size);
}

assert.equal(createdCanvases.length, 6, 'deve criar somente seis sprites (três tamanhos por tipo)');
assert.equal(drawCalls.length, 12, 'cada chamada deve reutilizar o sprite em memória');
for (const canvas of createdCanvases) {
  assert.ok(canvas.width > 0 && canvas.height > 0, 'sprite deve ter dimensões válidas');
}
console.log('Environment sprite cache smoke test: OK');
