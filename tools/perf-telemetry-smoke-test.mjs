import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createPerfRecorder } from '../src/game/perfRecorder.ts';
import {
  buildPerfTelemetryPayload,
  callPerfTelemetrySafely,
  createPerfWindowScheduler,
  PERF_WINDOW_CLOSE,
  PERF_WINDOW_DISCARD,
  PERF_WINDOW_OPEN,
} from '../src/game/perfTelemetry.ts';

const flags = value => [
  ...(value & PERF_WINDOW_CLOSE ? ['fecha'] : []),
  ...(value & PERF_WINDOW_DISCARD ? ['descarta'] : []),
  ...(value & PERF_WINDOW_OPEN ? ['abre'] : []),
];

const cases = [
  {
    name: 'dia com 10 s: abre e descarta quando a fase muda',
    startDay: true,
    updates: [[0, 'day', 0, 0], [10, 'night', 1, 0]],
    expected: [['abre'], ['descarta', 'abre']],
  },
  {
    name: 'dia com 25 s: abre e fecha ao entrar na noite',
    startDay: true,
    updates: [[0, 'day', 0, 0], [25, 'night', 1, 0]],
    expected: [['abre'], ['fecha', 'abre']],
  },
  {
    name: 'noite com 19 s: descarta',
    startDay: false,
    updates: [[45, 'night', 1, 0], [64, 'dawn', 1, 0]],
    expected: [['abre'], ['descarta']],
  },
  {
    name: 'noite com 20 s: fecha no limite',
    startDay: false,
    updates: [[45, 'night', 1, 0], [65, 'dawn', 1, 0]],
    expected: [['abre'], ['fecha']],
  },
  {
    name: 'dia aberto após o check fecha no segundo 60 da partida',
    startDay: true,
    updates: [[5, 'day', 0, 5], [60, 'day', 0, 60]],
    expected: [['abre'], ['fecha']],
  },
  {
    name: 'dia fecha em 60 s mesmo sem troca de fase',
    startDay: true,
    updates: [[0, 'day', 0, 0], [60, 'day', 0, 60]],
    expected: [['abre'], ['fecha']],
  },
  {
    name: 'dia não abre se a partida começou à noite',
    startDay: false,
    updates: [[0, 'night', 1, 0]],
    expected: [['abre']],
  },
  {
    name: 'noites 1 a 8 abrem uma vez cada; noite 9 nunca abre',
    startDay: false,
    updates: [
      [0, 'night', 1, 0], [25, 'dawn', 1, 0],
      [30, 'night', 2, 0], [55, 'dawn', 2, 0],
      [60, 'night', 3, 0], [85, 'dawn', 3, 0],
      [90, 'night', 4, 0], [115, 'dawn', 4, 0],
      [120, 'night', 5, 0], [145, 'dawn', 5, 0],
      [150, 'night', 6, 0], [175, 'dawn', 6, 0],
      [180, 'night', 7, 0], [205, 'dawn', 7, 0],
      [210, 'night', 8, 0], [235, 'dawn', 8, 0],
      [240, 'night', 9, 0],
    ],
    expected: [
      ['abre'], ['fecha'], ['abre'], ['fecha'], ['abre'], ['fecha'], ['abre'], ['fecha'],
      ['abre'], ['fecha'], ['abre'], ['fecha'], ['abre'], ['fecha'], ['abre'], ['fecha'], [],
    ],
  },
];

const forcedClose = createPerfWindowScheduler(true);
assert.equal(forcedClose.update(0, 'day', 0, 0), PERF_WINDOW_OPEN, 'abre janela diurna');
assert.equal(forcedClose.close(), PERF_WINDOW_CLOSE, 'limite real de 60 s pode fechar a janela');
assert.equal(forcedClose.update(60, 'day', 0, 60), 0, 'janela diurna não pode reabrir');

for (const test of cases) {
  const scheduler = createPerfWindowScheduler(test.startDay);
  const actual = test.updates.map(([matchElapsedSeconds, phase, nightNumber, phaseElapsedSeconds]) =>
    flags(scheduler.update(matchElapsedSeconds, phase, nightNumber, phaseElapsedSeconds)));
  assert.deepEqual(actual, test.expected, test.name);
}

const recorder = createPerfRecorder(8);
for (let i = 0; i < 8; i += 1) recorder.record(16 + i, 2, 5, 1, 0.5, i, 0, 0, 0, 1, 0, 0, 0, 12 + i);
const stableArrays = recorder.arrays;
const stableFrameBuffer = recorder.arrays.frameMs;
assert.equal(recorder.arrays, stableArrays, 'os buffers do gravador devem permanecer estáveis');
assert.equal(recorder.arrays.frameMs, stableFrameBuffer, 'o buffer por quadro não deve ser substituído');
const payload = buildPerfTelemetryPayload(
  recorder,
  { phase: 'night', nightNumber: 2, seconds: 8, },
  'duo',
  { longTasks: 1, heapStartMb: 32.5, heapEndMb: 35.1, reactRenders: 4 },
  {
    platform: 'android', app_version: '0.1.0', version_code: 101, user_agent: 'A'.repeat(300),
    hardware_concurrency: 8, device_memory_gb: 4, dpr: 2, window_w: 412, window_h: 915,
    canvas_css_w: 412, canvas_css_h: 760, buffer_w: 824, buffer_h: 1520,
    zoom: 1.45, night_layer: 'canvas',
  },
);
assert.equal(payload.schema, 1);
assert.equal(payload.window.samples, 8);
assert.equal(payload.worst_frames.length <= 5, true);
assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') < 4096, 'payload precisa ser menor que 4 KB');

const failingCall = await callPerfTelemetrySafely(async () => { throw new Error('network down'); });
assert.equal(failingCall, null, 'falha de RPC deve ser absorvida sem escapar para o jogo');

const iterations = 250_000;
const warmup = 40_000;
let sink = 0;
const benchmarkEnemies = Array.from({ length: 250 }, (_, i) => ({ animalKind: i % 8 === 0 ? 'wolf' : undefined }));
const runWithoutRecorder = count => {
  const start = performance.now();
  for (let i = 0; i < count; i += 1) sink += (i & 7) * 0.01;
  return performance.now() - start;
};
const runWithRecorder = count => {
  const benchmarkRecorder = createPerfRecorder(count);
  const scheduler = createPerfWindowScheduler(false);
  const start = performance.now();
  let previousFrame = start;
  for (let i = 0; i < count; i += 1) {
    const value = (i & 7) * 0.01;
    const elapsed = i * 0.0001;
    scheduler.update(elapsed, 'night', 1, elapsed);
    const stepStart = performance.now();
    const stepMs = performance.now() - stepStart;
    const drawablesStart = performance.now();
    const drawablesMs = performance.now() - drawablesStart;
    const overlayStart = performance.now();
    const overlayMs = performance.now() - overlayStart;
    const frameStart = performance.now();
    const frameMs = frameStart - previousFrame;
    previousFrame = frameStart;
    benchmarkRecorder.record(frameMs, stepMs, value, drawablesMs, overlayMs, i & 15, 0, 0, 0, 0, 0, 0, 0, i & 31);
    sink += value;
  }
  return performance.now() - start;
};
runWithoutRecorder(warmup);
runWithRecorder(warmup);
const overheads = [];
for (let round = 0; round < 5; round += 1) {
  const baselineMs = runWithoutRecorder(iterations);
  const recorderMs = runWithRecorder(iterations);
  overheads.push(Math.max(0, (recorderMs - baselineMs) / iterations));
}
overheads.sort((a, b) => a - b);
const overheadMsPerFrame = overheads[2];
assert.ok(overheadMsPerFrame <= 0.05,
  'overhead mediano do gravador precisa ser <= 0,05 ms/quadro; medido: ' + overheadMsPerFrame.toFixed(6) + ' ms');
assert.ok(Number.isFinite(sink));

console.log('Perf telemetry smoke test: windows, payload <4 KB, falha segura e benchmark <=0,05 ms/quadro.');
console.log('Benchmark overhead mediano: ' + overheadMsPerFrame.toFixed(6) + ' ms/quadro.');
