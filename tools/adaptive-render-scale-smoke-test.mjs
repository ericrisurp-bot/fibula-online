import assert from 'node:assert/strict';
import {
  ADAPTIVE_RENDER_MIN_SCALE,
  ADAPTIVE_RENDER_RECOVERY_WINDOW_MS,
  createAdaptiveRenderScaleController,
} from '../src/game/adaptiveRenderScale.ts';

const RECOVERY_FRAMES_AT_28MS = Math.ceil(ADAPTIVE_RENDER_RECOVERY_WINDOW_MS / 28);
const controller = createAdaptiveRenderScaleController();
assert.equal(controller.scale, 1, 'começa na resolução normal');

for (let i = 0; i < 900; i += 1) controller.update(1000 / 30);
assert.equal(controller.scale, 1, '30 FPS estáveis não reduzem a resolução');

for (let i = 0; i < 44; i += 1) controller.update(41);
assert.equal(controller.scale, 0.9, 'reduz após lentidão sustentada');
assert.equal(controller.update(250), 0.9, 'pausa/aba em segundo plano não altera a escala');

for (let i = 0; i < 44 * 5; i += 1) controller.update(41);
assert.equal(controller.scale, ADAPTIVE_RENDER_MIN_SCALE, 'respeita o limite mínimo');

for (let i = 0; i < RECOVERY_FRAMES_AT_28MS; i += 1) controller.update(29);
assert.equal(controller.scale, ADAPTIVE_RENDER_MIN_SCALE, '29 ms fica na faixa neutra');

for (let i = 0; i < RECOVERY_FRAMES_AT_28MS; i += 1) controller.update(28);
assert.equal(controller.scale, 0.8, 'recupera gradualmente após desempenho estável');

for (let i = 0; i < RECOVERY_FRAMES_AT_28MS * 10; i += 1) controller.update(28);
assert.equal(controller.scale, 1, 'recupera até a resolução normal, sem ultrapassá-la');

const hysteresis = createAdaptiveRenderScaleController();
for (let i = 0; i < 43; i += 1) hysteresis.update(41);
assert.equal(hysteresis.scale, 1, 'não reduz antes de completar a janela de lentidão');
hysteresis.update(30);
for (let i = 0; i < 43; i += 1) hysteresis.update(41);
assert.equal(hysteresis.scale, 1, 'faixa neutra reinicia a janela de lentidão');

console.log('adaptive-render-scale-smoke-test: PASS — gatilho sustentado, 30 FPS, histerese, limite mínimo e recuperação gradual.');
