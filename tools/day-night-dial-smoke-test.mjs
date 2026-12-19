import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { computeDayNightDial } = await server.ssrLoadModule('/src/game/dayNightDial.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const dialConfig = {
    dayDuration: CONFIG.dayNight.dayDuration,
    nightSpawnDuration: CONFIG.dayNight.nightSpawnDuration,
    transitionDuration: CONFIG.dayNight.transitionDuration,
    holdProgress: 0.5,
  };
  const close = (actual, expected, message) => {
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: esperado ${expected}, recebido ${actual}`);
  };
  const check = (phase, phaseElapsedRaw, nightHolding, expected, label) => {
    const actual = computeDayNightDial({ phase, phaseElapsedRaw, nightHolding }, dialConfig);
    assert.equal(actual.body, expected.body, `${label}: corpo`);
    close(actual.progress, expected.progress, `${label}: progress`);
    close(actual.warmth, expected.warmth, `${label}: warmth`);
    assert.equal(actual.holding, expected.holding, `${label}: holding`);
    close(actual.opacity, expected.opacity, `${label}: opacity`);
    return actual;
  };

  // Tabela de fase e tempo.
  check('day', 0, false, { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 1 }, 'dia no início');
  check('day', dialConfig.dayDuration * 0.5, false, { body: 'sun', progress: 0.5, warmth: 1, holding: false, opacity: 1 }, 'dia na metade');
  check('day', dialConfig.dayDuration, false, { body: 'sun', progress: 1, warmth: 1, holding: false, opacity: 1 }, 'dia no fim');
  check('night', 0, false, { body: 'moon', progress: 0, warmth: 0, holding: false, opacity: 1 }, 'noite no início');
  check('night', 15, false, { body: 'moon', progress: 0.25, warmth: 0, holding: false, opacity: 1 }, 'noite na metade do spawn');
  check('night', 30, false, { body: 'moon', progress: 0.5, warmth: 0, holding: false, opacity: 1 }, 'noite após spawn');
  check('night', 9999, true, { body: 'moon', progress: 0.5, warmth: 0, holding: true, opacity: 1 }, 'horda segura a lua por tempo arbitrário');

  // Amanhecer: a lua termina o arco com ease-out e o sol surge na esquerda.
  check('dawn', 0, false, { body: 'moon', progress: 0.5, warmth: 0, holding: false, opacity: 1 }, 'amanhecer começa onde a lua parou');
  check('dawn', 1.25, false, { body: 'moon', progress: 0.875, warmth: 0, holding: false, opacity: 0.25 }, 'lua avança com ease-out e desaparece');
  check('dawn', 2.5, false, { body: 'none', progress: 1, warmth: 0, holding: false, opacity: 0 }, 'intervalo sem astro');
  check('dawn', 3.75, false, { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 0.5 }, 'sol aparece na segunda metade');
  check('dawn', 5, false, { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 1 }, 'amanhecer termina');

  // Continuidade nas trocas de fase.
  const dayEnd = computeDayNightDial({ phase: 'day', phaseElapsedRaw: dialConfig.dayDuration, nightHolding: false }, dialConfig);
  const nightStart = computeDayNightDial({ phase: 'night', phaseElapsedRaw: 0, nightHolding: false }, dialConfig);
  assert.deepEqual([dayEnd.body, dayEnd.progress], ['sun', 1]);
  assert.deepEqual([nightStart.body, nightStart.progress], ['moon', 0]);
  const nightEnd = computeDayNightDial({ phase: 'night', phaseElapsedRaw: dialConfig.nightSpawnDuration, nightHolding: false }, dialConfig);
  const dawnStart = computeDayNightDial({ phase: 'dawn', phaseElapsedRaw: 0, nightHolding: false }, dialConfig);
  assert.deepEqual([nightEnd.body, nightEnd.progress], [dawnStart.body, dawnStart.progress]);
  const dawnEnd = computeDayNightDial({ phase: 'dawn', phaseElapsedRaw: dialConfig.transitionDuration, nightHolding: false }, dialConfig);
  const nextDayStart = computeDayNightDial({ phase: 'day', phaseElapsedRaw: 0, nightHolding: false }, dialConfig);
  assert.deepEqual([dawnEnd.body, dawnEnd.progress, dawnEnd.warmth, dawnEnd.opacity], [nextDayStart.body, nextDayStart.progress, nextDayStart.warmth, nextDayStart.opacity]);

  // A cor do sol aquece de laranja a amarelo nos primeiros 15% do dia.
  close(computeDayNightDial({ phase: 'day', phaseElapsedRaw: 0, nightHolding: false }, dialConfig).warmth, 0, 'warmth inicial');
  close(computeDayNightDial({ phase: 'day', phaseElapsedRaw: dialConfig.dayDuration * 0.075, nightHolding: false }, dialConfig).warmth, 0.5, 'warmth intermediário');
  close(computeDayNightDial({ phase: 'day', phaseElapsedRaw: dialConfig.dayDuration * 0.15, nightHolding: false }, dialConfig).warmth, 1, 'warmth final');

  // Todos os campos numéricos permanecem nos limites mesmo com entradas extremas.
  for (const phase of ['day', 'night', 'dawn']) {
    for (const elapsed of [-100, 0, 0.01, 1, 5, 30, 60, 1000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const value = computeDayNightDial({ phase, phaseElapsedRaw: elapsed, nightHolding: true }, dialConfig);
      for (const field of ['progress', 'warmth', 'opacity']) {
        assert.ok(Number.isFinite(value[field]) && value[field] >= 0 && value[field] <= 1,
          `${phase}/${elapsed}: ${field} fora de 0..1`);
      }
    }
  }

  const createEngine = (seed, options = {}) => new GameEngine(() => {}, {
    seed,
    headless: true,
    houseInventory: [],
    ...options,
  });

  // Partida iniciada à noite: o tempo bruto é zero e a lua começa à esquerda.
  const nightStartEngine = createEngine(1);
  assert.equal(nightStartEngine.state.startedAtNight, true, 'seed determinística deve iniciar à noite');
  const initialNightInput = nightStartEngine.getDayNightDialInput();
  assert.deepEqual(initialNightInput, { phase: 'night', phaseElapsedRaw: 0, nightHolding: false });
  assert.deepEqual(
    computeDayNightDial(initialNightInput, dialConfig),
    { body: 'moon', progress: 0, warmth: 0, holding: false, opacity: 1 },
  );
  nightStartEngine.stop();

  // A condição de hold inclui slimes vivos após o nascimento de toda a horda.
  const aliveSlimeEngine = createEngine(0xD1A10001);
  aliveSlimeEngine.phase = 'night';
  aliveSlimeEngine.hordeTarget = 5;
  aliveSlimeEngine.hordeSpawned = 5;
  aliveSlimeEngine.state.enemies = [{ id: 1, x: 0, y: 0, hp: 10, hitWait: 0, wobble: 0 }];
  assert.equal(aliveSlimeEngine.getDayNightDialInput().nightHolding, true);
  aliveSlimeEngine.state.enemies = [];
  assert.equal(aliveSlimeEngine.getDayNightDialInput().nightHolding, false);
  aliveSlimeEngine.stop();

  // Em Duo, a espera de liberação mantém a lua em 0,5 mesmo sem slimes vivos.
  const duoEngine = createEngine(0xD1A10002, { cooperative: { waitForNightRelease: true } });
  duoEngine.phase = 'night';
  duoEngine.phaseElapsed = 400;
  duoEngine.hordeTarget = 5;
  duoEngine.hordeSpawned = 5;
  duoEngine.state.enemies = [];
  duoEngine.waitingForCooperativeNightRelease = true;
  const duoInput = duoEngine.getDayNightDialInput();
  assert.deepEqual(duoInput, { phase: 'night', phaseElapsedRaw: 400, nightHolding: true });
  close(computeDayNightDial(duoInput, dialConfig).progress, 0.5, 'Duo aguardando parceiro mantém a lua');
  duoEngine.stop();

  // Leitura do mostrador não pode alterar estado, RNG, temporizadores ou contadores do motor.
  const withReads = createEngine(1);
  const withoutReads = createEngine(1);
  const digest = engine => JSON.stringify({
    state: engine.state,
    phase: engine.phase,
    phaseElapsed: engine.phaseElapsed,
    hordeTarget: engine.hordeTarget,
    hordeSpawned: engine.hordeSpawned,
    hordeScheduled: engine.hordeScheduled,
    waitingForCooperativeNightRelease: engine.waitingForCooperativeNightRelease,
    randomState: engine.randomState,
  });
  for (let index = 0; index < 600; index += 1) {
    withReads.step(0.04);
    withReads.getDayNightDialInput();
    withoutReads.step(0.04);
  }
  assert.equal(digest(withReads), digest(withoutReads),
    '600 passos com leitura do mostrador devem produzir hash/estado idêntico ao motor sem leituras');
  withReads.stop();
  withoutReads.stop();

  console.log('Day/night dial: tabela, hold, amanhecer, continuidade, limites, início noturno, Duo e leitura sem efeitos colaterais OK.');
} finally {
  await server.close();
}
