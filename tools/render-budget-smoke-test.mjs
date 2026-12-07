import assert from 'node:assert/strict';
import { computeRenderBudget, MAX_PIXELS } from '../src/game/renderBudget.ts';

const cases = [
  { name: 'celular normal 412x915 DPR 2.6', cssW: 412, cssH: 915, dpr: 2.6, before: 1.5, after: 1.5 },
  { name: 'celular normal 393x852 DPR 3', cssW: 393, cssH: 852, dpr: 3, before: 1.5, after: 1.5 },
  { name: 'DPI reduzido 720x1600 DPR 1.5', cssW: 720, cssH: 1600, dpr: 1.5, before: 1.2 },
  { name: 'DPI reduzido 1080x2400 DPR 1', cssW: 1080, cssH: 2400, dpr: 1, before: 0.8 },
  { name: 'tablet grande 1280x800 DPR 2', cssW: 1280, cssH: 800, dpr: 2, before: 1.35 },
  { name: 'paisagem 915x412 DPR 2.6', cssW: 915, cssH: 412, dpr: 2.6, before: 1.5, after: 1.5 },
  { name: 'celular comum máximo 430x932 DPR 3', cssW: 430, cssH: 932, dpr: 3, before: 1.5, after: 1.5 },
];

for (const item of cases) {
  const { bufferDpr } = computeRenderBudget(item);
  const beforePixels = Math.round(item.cssW * item.before) * Math.round(item.cssH * item.before);
  const afterPixels = Math.round(item.cssW * bufferDpr) * Math.round(item.cssH * bufferDpr);
  if (item.after !== undefined) {
    assert.equal(bufferDpr, item.after, item.name + ': bufferDpr preservado');
    assert.equal(afterPixels, beforePixels, item.name + ': pixels preservados');
  } else {
    assert.ok(afterPixels <= MAX_PIXELS, item.name + ': buffer dentro do teto');
    assert.ok(bufferDpr < item.before, item.name + ': DPR reduzido pelo teto');
  }
  console.log([item.name, item.before.toFixed(6), beforePixels, bufferDpr.toFixed(6), afterPixels].join(' | '));
}

for (const zoom of [0.5, 1, 1.75, 2]) {
  assert.deepEqual(
    computeRenderBudget({ cssW: 720, cssH: 1600, dpr: 1.5, zoom }),
    computeRenderBudget({ cssW: 720, cssH: 1600, dpr: 1.5 }),
    'zoom não altera o orçamento do buffer',
  );
}

for (const invalid of [
  { cssW: 0, cssH: 915, dpr: 2.6 },
  { cssW: 412, cssH: 0, dpr: 2.6 },
  { cssW: Number.NaN, cssH: 915, dpr: 2.6 },
  { cssW: 412, cssH: Number.NaN, dpr: 2.6 },
  { cssW: 412, cssH: 915, dpr: 0 },
  { cssW: 412, cssH: 915, dpr: Number.NaN },
]) {
  const result = computeRenderBudget(invalid);
  assert.ok(Number.isFinite(result.bufferDpr) && result.bufferDpr > 0, 'valores inválidos geram DPR seguro');
}

const common = computeRenderBudget({ cssW: 430, cssH: 932, dpr: 3 });
assert.equal(common.bufferDpr, 1.5);
assert.ok(Math.round(430 * common.bufferDpr) * Math.round(932 * common.bufferDpr) < MAX_PIXELS);
console.log('render-budget-smoke-test: PASS — limites antigos, teto de pixels, orientações, zoom e entradas inválidas.');
