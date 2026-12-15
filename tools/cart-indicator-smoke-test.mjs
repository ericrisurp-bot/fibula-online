import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectIndicatorToEdge } from '../src/game/flagIndicators.ts';
import { getCartStatusColor, resolveCartIndicatorState } from '../src/game/initialFlags.ts';

const width = 640, height = 360, inset = 20;
const projected = { screenX: 0, screenY: 0, angle: 0 };
for (const item of [
  { name: 'direita', x: 1200, y: 180, expected: [620, 180] },
  { name: 'esquerda', x: -500, y: 180, expected: [20, 180] },
  { name: 'baixo', x: 320, y: 900, expected: [320, 340] },
  { name: 'cima', x: 320, y: -500, expected: [320, 20] },
]) {
  projectIndicatorToEdge(item.x, item.y, width, height, inset, inset, inset, inset, projected);
  assert.ok(Math.abs(projected.screenX - item.expected[0]) < 0.001, item.name + ': X deve ficar na borda segura.');
  assert.ok(Math.abs(projected.screenY - item.expected[1]) < 0.001, item.name + ': Y deve ficar na borda segura.');
}

assert.equal(getCartStatusColor('stopped'), '#ff4d4d', 'Parada deve ficar vermelha.');
assert.equal(getCartStatusColor('moving'), '#39d878', 'Andando deve ficar verde.');
assert.equal(getCartStatusColor('working'), '#a855f7', 'Trabalhando deve ficar roxa.');
assert.equal(resolveCartIndicatorState('stopped', 'stopped', 0), 'stopped');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 100), 'stopped', 'Oscilação curta não troca para verde.');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 239), 'stopped', 'Movimento ainda não estabilizado.');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 240), 'moving', 'Movimento contínuo deve ficar verde.');
assert.equal(resolveCartIndicatorState('moving', 'stopped', 100), 'moving', 'Oscilação curta não troca para vermelho.');
assert.equal(resolveCartIndicatorState('moving', 'stopped', 240), 'stopped', 'Parada contínua deve ficar vermelha.');

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(app, /flag\.attachedToCart && \(!s\.cart\.everBuilt \|\| s\.cart\.carried\)/, 'Sem carroça construída ou carregada, a seta presa à carroça não aparece.');
assert.match(app, /drawCartStatusDot\(indicatorCtx, dotX, dotY, stableCartIndicatorState\)/, 'A bolinha está junto à seta, usando o estado estabilizado.');
assert.match(app, /towardCenterX = w \/ 2 - x/, 'A bolinha é posicionada em direção ao centro da tela.');
assert.doesNotMatch(app, /updateCartOffscreenIndicator|drawCartOffscreenIndicator|cartIndicatorA11yRef|cartIndicatorMemoryRef|cartIndicatorResultRef/, 'O indicador independente de distância/acessibilidade não deve existir.');
assert.doesNotMatch(app, /drawCartStatusDot\([^\n]*isCartAutomationWorking/, 'A bolinha não deve ativar lógica de refinaria automática.');

console.log('cart-indicator-smoke-test: PASS — projeção preservada, cores/estabilização e bolinha da seta.');
