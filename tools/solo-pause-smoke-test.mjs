import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

const rafCallbacks = [];
let nextFrameId = 1;
globalThis.requestAnimationFrame = callback => {
  rafCallbacks.push(callback);
  return nextFrameId++;
};
globalThis.cancelAnimationFrame = () => {};

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const engine = new GameEngine(() => {}, { seed: 20261214 });
  engine.start();
  assert.equal(rafCallbacks.length, 1, 'start agenda o loop do motor');

  engine.elapsed = 12;
  engine.phaseElapsed = 8;
  engine.state.elapsed = 12;
  engine.state.phaseElapsed = 8;
  engine.state.activeMeals = [{ id: 'pause-test-meal', name: 'Refeição de teste', slot: 'quick', remainingSeconds: 30, effects: {}, ingredients: [] }];
  engine.local.keys.add('w');
  engine.local.input = { x: 1, y: 0 };
  engine.pause();
  assert.equal(engine.isPaused, true, 'pause marca o motor como pausado');
  engine.pause();
  assert.equal(engine.isPaused, true, 'pause é idempotente');

  const pausedSnapshot = {
    elapsed: engine.state.elapsed,
    phaseElapsed: engine.state.phaseElapsed,
    dayNight: engine.state.dayNight,
    nightNumber: engine.state.nightNumber,
    meals: structuredClone(engine.state.activeMeals),
    hp: engine.state.player.hp,
  };
  for (let index = 0; index < 20; index += 1) engine.step(0.04);
  assert.deepEqual({
    elapsed: engine.state.elapsed,
    phaseElapsed: engine.state.phaseElapsed,
    dayNight: engine.state.dayNight,
    nightNumber: engine.state.nightNumber,
    meals: engine.state.activeMeals,
    hp: engine.state.player.hp,
  }, pausedSnapshot, 'step não avança tempo, ciclo dia/noite, refeições ou cura durante a pausa');

  const framesBeforeResume = rafCallbacks.length;
  engine.resume();
  assert.equal(engine.isPaused, false, 'resume remove a pausa');
  assert.equal(rafCallbacks.length, framesBeforeResume + 1, 'resume agenda exatamente um loop');
  engine.resume();
  assert.equal(rafCallbacks.length, framesBeforeResume + 1, 'resume é idempotente');
  assert.equal(engine.local.keys.size, 0, 'resume limpa teclas pressionadas');
  assert.deepEqual(engine.local.input, { x: 0, y: 0 }, 'resume limpa o direcional');
  const resumedFrame = rafCallbacks.at(-1);
  resumedFrame(engine.lastTime + 16);
  assert.ok(engine.state.elapsed > pausedSnapshot.elapsed, 'o primeiro quadro após retomar avança normalmente');
  assert.ok(engine.state.elapsed - pausedSnapshot.elapsed <= 0.02, 'o primeiro quadro não acumula o tempo da pausa');

  const exitEngine = new GameEngine(() => {}, { seed: 20261218 });
  exitEngine.start();
  const framesBeforeExitFreeze = rafCallbacks.length;
  exitEngine.elapsed = 5;
  exitEngine.phaseElapsed = 3;
  exitEngine.state.elapsed = 5;
  exitEngine.state.phaseElapsed = 3;
  const wasPausedBeforeExit = exitEngine.freezeForExit();
  assert.equal(wasPausedBeforeExit, false, 'registra que a partida estava ativa antes do abandono');
  assert.equal(exitEngine.isPaused, true, 'abandono congela o motor imediatamente');
  assert.equal(exitEngine.local.keys.size, 0, 'abandono limpa teclas pressionadas');
  const frozenElapsed = exitEngine.state.elapsed;
  exitEngine.step(0.04);
  assert.equal(exitEngine.state.elapsed, frozenElapsed, 'a simulação não avança durante a confirmação do abandono');
  exitEngine.restoreAfterExitFailure(wasPausedBeforeExit);
  assert.equal(exitEngine.isPaused, false, 'falha de confirmação restaura uma partida que estava ativa');
  assert.equal(rafCallbacks.length, framesBeforeExitFreeze + 1, 'restaura exatamente um loop após falha');
  exitEngine.pause();
  const framesBeforePausedExit = rafCallbacks.length;
  const wasAlreadyPaused = exitEngine.freezeForExit();
  assert.equal(wasAlreadyPaused, true, 'preserva a pausa que já estava aberta antes do abandono');
  exitEngine.restoreAfterExitFailure(wasAlreadyPaused);
  assert.equal(exitEngine.isPaused, true, 'falha mantém aberta a pausa anterior');
  assert.equal(rafCallbacks.length, framesBeforePausedExit, 'não agenda loop ao restaurar uma partida que já estava pausada');
  exitEngine.restart();
  assert.equal(exitEngine.isPaused, false, 'nova partida limpa o congelamento de abandono');

  const deadEngine = new GameEngine(() => {}, { seed: 20261215 });
  deadEngine.state.dead = true;
  deadEngine.pause();
  assert.equal(deadEngine.isPaused, false, 'jogador morto não pode pausar o motor');

  const headlessEngine = new GameEngine(() => {}, { headless: true, seed: 20261216 });
  headlessEngine.pause();
  assert.equal(headlessEngine.isPaused, false, 'modo headless ignora pause');

  const duoEngine = new GameEngine(() => {}, { seed: 20261217 });
  duoEngine.configureCooperativeMatch(20261217, {});
  assert.equal(duoEngine.isCooperative, true, 'opções cooperativas identificam o modo Duo');
  duoEngine.configureSoloMatch();
  assert.equal(duoEngine.isCooperative, false, 'configureSoloMatch remove a identificação cooperativa');

  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const controls = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
  const audio = await readFile(new URL('../src/audio/audioManager.ts', import.meta.url), 'utf8');
  const ambience = await readFile(new URL('../src/audio/ambience.ts', import.meta.url), 'utf8');

  const exitHandler = app.slice(app.indexOf('const confirmExitToLobby'), app.indexOf('const restart =', app.indexOf('const confirmExitToLobby')));
  assert.match(exitHandler, /freezeForExit\(\)/, 'o abandono congela o motor antes de qualquer espera');
  assert.match(exitHandler, /restoreAfterExitFailure\(wasPausedBeforeExit\)/, 'uma recusa do servidor restaura o estado anterior');
  assert.ok(exitHandler.indexOf('freezeForExit()') < exitHandler.indexOf('if (inFlightSync) await'), 'o congelamento acontece antes de aguardar sincronizações');

  assert.match(app, /engine\.pause\(\)/, 'a interface pausa o motor');
  assert.match(app, /if \(engine\.isPaused\) \{ frame = requestAnimationFrame\(render\); return; \}/, 'a renderização do mundo também congela durante a pausa');
  assert.match(app, /engine\.resume\(\)/, 'Continuar retoma o motor');
  assert.match(app, /pauseAvailable=\{!engineRef\.current\?\.isCooperative\}/, 'a disponibilidade depende de cooperativeOptions');
  assert.match(app, /setExitConfirmationOpen\(true\)/, 'Abandonar abre a confirmação existente');
  assert.match(app, /confirmExitToLobby\(\)/, 'a confirmação existente continua usando o fluxo original');
  assert.match(app, /match-pause-dialog/, 'a tela de pausa é renderizada');
  assert.match(controls, /Pausar/, 'o menu da partida contém Pausar');
  assert.match(controls, /Pausa indisponível no modo Duo/, 'o Duo explica por que não pode pausar');
  assert.match(controls, /onPauseNavigate\('left'\)/, 'o direcional navega pela tela de pausa');
  assert.match(controls, /onPauseConfirm\(\)/, 'o botão de confirmação do controle seleciona a ação');
  assert.match(audio, /pause\(\): void/, 'o contexto de áudio pode ser suspenso');
  assert.match(audio, /manuallyPaused/, 'a retomada por visibilitychange respeita a pausa manual');
  assert.match(ambience, /pause\(\) \{\s*clearTimers\(birdTimers\)/, 'o agendamento do ambiente pausa sem destruir as fontes');

  console.log('PASS solo pause: engine freeze/resume, idempotence, dead/headless, Duo, input, UI and audio');
} finally {
  await server.close();
}
