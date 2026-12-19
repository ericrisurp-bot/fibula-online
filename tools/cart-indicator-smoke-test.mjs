import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectIndicatorToEdge } from '../src/game/flagIndicators.ts';
import { getCartIndicatorState, getCartStatusColor, resolveCartIndicatorState, shouldDrawCartFlagEdgeIndicator, shouldDrawCartStatusAtEdge } from '../src/game/initialFlags.ts';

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

// Simulador de estados: construção, parada, movimento físico, travamento e automação.
const scenarios = [
  { name: 'carroça quebrada no início', built: false, carried: false, working: false, moving: false, expected: null },
  { name: 'carroça construída e parada', built: true, carried: false, working: false, moving: false, expected: 'stopped' },
  { name: 'carroça presa apesar da ordem de seguir', built: true, carried: false, working: false, moving: false, expected: 'stopped' },
  { name: 'carroça avançando fisicamente', built: true, carried: false, working: false, moving: true, expected: 'moving' },
  { name: 'automação processando lote', built: true, carried: false, working: true, moving: false, expected: 'working' },
  { name: 'carroça carregada pelo jogador', built: true, carried: true, working: false, moving: false, expected: null },
];
for (const scenario of scenarios) {
  assert.equal(
    getCartIndicatorState(scenario.built, scenario.carried, scenario.working, scenario.moving),
    scenario.expected,
    scenario.name,
  );
}
assert.equal(shouldDrawCartFlagEdgeIndicator(false, true, false), false, 'Sem bandeira presa à carroça, não há seta nem bolinha da carroça.');
assert.equal(shouldDrawCartFlagEdgeIndicator(true, false, false), true, 'A seta da bandeira continua apontando para a carroça quebrada no início.');
assert.equal(shouldDrawCartFlagEdgeIndicator(true, true, true), false, 'Carroça carregada pelo jogador não mostra a bolinha.');
assert.equal(shouldDrawCartFlagEdgeIndicator(true, true, false), true, 'Bandeira presa a carroça construída e não carregada pode mostrar a bolinha.');
assert.equal(resolveCartIndicatorState('stopped', 'stopped', 0), 'stopped');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 100), 'stopped', 'Oscilação curta não troca para verde.');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 239), 'stopped', 'Movimento ainda não estabilizado.');
assert.equal(resolveCartIndicatorState('stopped', 'moving', 240), 'moving', 'Movimento contínuo deve ficar verde.');
assert.equal(resolveCartIndicatorState('moving', 'stopped', 100), 'moving', 'Oscilação curta não troca para vermelho.');
assert.equal(resolveCartIndicatorState('moving', 'stopped', 240), 'stopped', 'Parada contínua deve ficar vermelha.');

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(app, /shouldDrawCartFlagEdgeIndicator\(true, s\.cart\.everBuilt, s\.cart\.carried\)/, 'A renderização aplica o predicado de visibilidade da bandeira da carroça.');
assert.equal((app.match(/\.\.\.\(attachToCart \? \{ attachedToCart: true, cartStatusMarker: true \} : \{\}\),/g) || []).length, 2, 'Os dois caminhos de recolocação da bandeira na carroça reativam a bolinha de status.');
assert.equal((app.match(/\.\.\.\(attachToCart \? \{ attachedToCart: true \} : \{\}\),/g) || []).length, 0, 'Nenhum caminho deve anexar a bandeira à carroça sem reativar a bolinha.');
assert.match(app, /drawCartStatusDot\(indicatorCtx, dotX, dotY, stableCartIndicatorState\)/, 'A bolinha está junto à seta, usando o estado estabilizado.');
assert.match(app, /towardCenterX = w \/ 2 - x/, 'A bolinha é posicionada em direção ao centro da tela.');
assert.doesNotMatch(app, /updateCartOffscreenIndicator|drawCartOffscreenIndicator|cartIndicatorA11yRef|cartIndicatorMemoryRef|cartIndicatorResultRef/, 'O indicador independente de distância/acessibilidade não deve existir.');
assert.match(app, /engineRef\.current\?\.isCartAutomationWorking\(\)/, 'O roxo consulta o estado efetivo da automação no motor.');
const engine = readFileSync(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
assert.match(app, /shouldDrawCartStatusAtEdge\(Boolean\(flag\.attachedToCart && flag\.cartStatusMarker\), s\.cart\.everBuilt, s\.cart\.carried, true\)/, 'A bolinha da carroça só é desenhada junto à seta quando está fora da visão.');
assert.equal(shouldDrawCartStatusAtEdge(true, true, false, true), true, 'Carroça fora da tela recebe bolinha na borda.');
assert.equal(shouldDrawCartStatusAtEdge(true, true, false, false), false, 'Carroça visível não recebe bolinha na borda.');
assert.equal(shouldDrawCartStatusAtEdge(true, false, false, true), false, 'Carroça ainda não construída não recebe bolinha.');
assert.equal(shouldDrawCartStatusAtEdge(true, true, true, true), false, 'Carroça carregada não recebe bolinha.');
assert.match(engine, /scheduleDonkeyWorkNeigh\(\)/, 'O início da automação agenda o relincho.');
assert.match(engine, /addFloatingLabel\(donkeyX, donkeyY - 42, 'Iiirrr!', '#d7b66e'\)/, 'O relincho reutiliza o balão e o estilo do chamado normal.');
assert.match(engine, /this\.phase === 'night'.*this\.state\.dead.*this\.state\.cart\.stage !== 'built'.*this\.state\.cart\.carried/, 'Noite, morte ou carroça carregada cancelam o relincho pendente.');
assert.match(engine, /this\.donkeyWorkNeighAt = null;\s*this\.refineryCartAutomation = false/, 'Pausar a refinaria cancela o relincho que ainda não disparou.');

console.log('cart-indicator-smoke-test: PASS — projeção preservada, cores/estabilização e bolinha da seta.');
