import assert from 'node:assert/strict';
import { projectIndicatorToEdge } from '../src/game/flagIndicators.ts';

const width = 640, height = 360, inset = 20;
const projected = { screenX: 0, screenY: 0, angle: 0 };
const cases = [
  { name: 'direita', x: 1200, y: 180, expected: [620, 180] },
  { name: 'esquerda', x: -500, y: 180, expected: [20, 180] },
  { name: 'baixo', x: 320, y: 900, expected: [320, 340] },
  { name: 'cima', x: 320, y: -500, expected: [320, 20] },
];
for (const item of cases) {
  projectIndicatorToEdge(item.x, item.y, width, height, inset, inset, inset, inset, projected);
  assert.ok(Math.abs(projected.screenX - item.expected[0]) < 0.001, item.name + ': X deve ficar na borda segura.');
  assert.ok(Math.abs(projected.screenY - item.expected[1]) < 0.001, item.name + ': Y deve ficar na borda segura.');
}
console.log('flag-indicators-smoke-test: PASS — projeção da bandeira nas quatro bordas.');
