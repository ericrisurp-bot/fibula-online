import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { DuoCycleTransport } = await server.ssrLoadModule('/src/game/coop/DuoCycleTransport.ts');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const transportSource = await readFile(new URL('../src/game/coop/DuoCycleTransport.ts', import.meta.url), 'utf8');

  const createEngine = (cooperative = false) => new GameEngine(() => {}, {
    seed: 0x12345678, headless: true, houseInventory: [],
    ...(cooperative ? { cooperative: { waitForNightRelease: true } } : {}),
  });
  const prepareDay = (engine, elapsed = 12) => {
    engine.phase = 'day'; engine.phaseElapsed = elapsed;
    engine.state.dayNight = 'day'; engine.state.phaseElapsed = elapsed;
    engine.nightNumber = 0; engine.state.nightNumber = 0;
    engine.state.campfire = { x: engine.state.player.x, y: engine.state.player.y };
  };
  const tick = (engine, seconds) => {
    const count = Math.round(seconds / 0.04);
    for (let index = 0; index < count; index += 1) engine.step(0.04);
  };

  const solo = createEngine();
  prepareDay(solo, 12);
  solo.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
  solo.state.jabuticabaTree = { id: 900, x: 400, y: 400, hits: 7 };
  const existingTree = solo.state.jabuticabaTree;
  assert.equal(solo.canInvokeNight('charcoal', 5), true);
  assert.equal(solo.invokeNight('charcoal', 5), true);
  assert.equal(solo.nightInvocations, 1);
  assert.deepEqual(solo.state.inventory, []);
  assert.equal(solo.isNightInvocationPending, true);
  const dialAtStart = solo.getDayNightDialInput().phaseElapsedRaw;
  const elapsedAtStart = solo.state.elapsed;
  tick(solo, 1);
  assert.ok(solo.getDayNightDialInput().phaseElapsedRaw > dialAtStart);
  assert.equal(solo.phaseElapsed, 12);
  assert.ok(Math.abs(solo.state.elapsed - elapsedAtStart - 1) < 1e-8);
  solo.state.player.hp = Math.max(1, solo.state.player.hp - 10);
  assert.equal(solo.isNightInvocationPending, true);
  assert.equal(solo.state.jabuticabaTree, existingTree);
  tick(solo, 9);
  assert.equal(solo.state.dayNight, 'night');
  assert.equal(solo.state.nightNumber, 1);
  assert.equal(solo.nightInvocations, 1);
  assert.equal(solo.state.jabuticabaTree, existingTree);

  const noTree = createEngine();
  prepareDay(noTree, 12);
  noTree.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
  assert.equal(noTree.invokeNight('charcoal', 5), true);
  assert.equal(noTree.jabuticabaSunsetChecked, true);
  tick(noTree, 10);
  assert.equal(noTree.state.jabuticabaTree, null);

  const blocked = createEngine();
  prepareDay(blocked, 10);
  blocked.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
  blocked.state.campfireProduction = {
    elapsedSeconds: 1, totalSeconds: 20, charcoalOutput: 2, woodConsumed: 4, superiorWoodOutputs: [],
  };
  assert.equal(blocked.canInvokeNight('charcoal', 5), false);
  blocked.state.campfireProduction = null;
  blocked.phaseElapsed = 31;
  assert.equal(blocked.canInvokeNight('charcoal', 5), false);
  blocked.phaseElapsed = 12;
  blocked.state.inventory = [{ itemId: 'charcoal', quantity: 4 }];
  assert.equal(blocked.canInvokeNight('charcoal', 5), false);
  assert.deepEqual(blocked.state.inventory, [{ itemId: 'charcoal', quantity: 4 }]);

  const duoA = createEngine(true);
  const duoB = new GameEngine(() => {}, {
    seed: 0x87654321, headless: true, houseInventory: [],
    cooperative: { waitForNightRelease: true },
  });
  assert.equal(duoA.state.dayNight, 'day');
  assert.equal(duoB.state.dayNight, 'day');

  const baseState = {
    match_id: 'match-night-test', status: 'playing', current_night: 2,
    cooperative_nights: 1, player_status: 'alive', horde_target: 8,
  };
  const parser = new DuoCycleTransport({}, baseState.match_id, 'host-id', 'guest-id', () => {});
  const oldState = parser.applyServerState({ ...baseState });
  assert.equal(oldState.invocation_night_number, null);
  const timestamp = new Date().toISOString();
  const newState = parser.applyServerState({
    ...baseState, invocation_night_number: 2, invocation_started_at: timestamp,
    invocation_starts_at: timestamp, invocation_day_elapsed_seconds: 12.5, server_now: timestamp,
  });
  assert.equal(newState.invocation_night_number, 2);
  assert.equal(newState.invocation_started_at, timestamp);
  assert.equal(newState.invocation_day_elapsed_seconds, 12.5);

  assert.match(app, /duoPeer\?\.role !== 'host'/);
  assert.match(app, /fibula_duo_request_night_invocation/);
  assert.match(app, /nightInvocations: engineRef\.current\?\.nightInvocations/);
  assert.match(transportSource, /fibula_duo_request_night_invocation/);
  assert.match(transportSource, /server_time_offset_ms/);
  assert.match(transportSource, /await this\.refreshState\(\)/);

  solo.stop(); noTree.stop(); blocked.stop(); duoA.stop(); duoB.stop();
  await parser.disconnect();
  console.log('OK: Solo, custo/janela/fogueira, preparação, contagem, jabuticabeira e parser Duo.');
} finally {
  await server.close();
}
