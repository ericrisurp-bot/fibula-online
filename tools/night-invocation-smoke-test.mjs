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
    engine.state.house.built = true;
    engine.state.refinery.built = true;
    engine.state.tecelaria.built = true;
  };
  const tick = (engine, seconds) => {
    const count = Math.round(seconds / 0.04);
    for (let index = 0; index < count; index += 1) engine.step(0.04);
  };

  const solo = createEngine();
  prepareDay(solo, 12);
  solo.state.inventory = [
    { itemId: 'wood', quantity: 8 },
    { itemId: 'charcoal', quantity: 5 },
  ];
  solo.state.jabuticabaTree = { id: 900, x: 400, y: 400, hits: 7 };
  const existingTree = solo.state.jabuticabaTree;
  assert.equal(solo.canInvokeNight('charcoal', 5), true);
  assert.equal(solo.invokeNight('charcoal', 5), true);
  assert.equal(solo.nightInvocations, 1);
  assert.deepEqual(solo.state.inventory, [{ itemId: 'wood', quantity: 8 }],
    'A invocação consome os 5 carvões e preserva toda a madeira da mochila.');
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

  const unfinished = createEngine();
  unfinished.phase = 'day'; unfinished.phaseElapsed = 12;
  unfinished.state.dayNight = 'day'; unfinished.state.phaseElapsed = 12;
  unfinished.state.campfire = { x: unfinished.state.player.x, y: unfinished.state.player.y };
  unfinished.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
  assert.equal(unfinished.canInvokeNight('charcoal', 5), false,
    'A invocação exige Baú, Refinaria e Tecelaria construídos.');
  unfinished.state.house.built = true;
  unfinished.state.refinery.built = true;
  unfinished.state.tecelaria.built = true;
  assert.equal(unfinished.canInvokeNight('charcoal', 5), true);
  assert.deepEqual(unfinished.state.inventory, [{ itemId: 'charcoal', quantity: 5 }],
    'Apenas validar a invocação não consome carvão nem madeira.');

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

  const duoHost = createEngine(true);
  const duoGuest = createEngine(true);
  prepareDay(duoHost, 18.5);
  prepareDay(duoGuest, 18.5);
  duoHost.state.inventory = [{ itemId: 'charcoal', quantity: 12 }];
  duoGuest.state.inventory = [{ itemId: 'charcoal', quantity: 10 }];
  assert.equal(duoHost.canInvokeNight('charcoal', 10), true);
  assert.equal(duoHost.consumeNightInvocationCost('charcoal', 10), true);
  assert.deepEqual(duoHost.state.inventory, [{ itemId: 'charcoal', quantity: 2 }]);
  assert.deepEqual(duoGuest.state.inventory, [{ itemId: 'charcoal', quantity: 10 }],
    'O convidado não consome carvão; a UI só libera a solicitação ao host.');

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

  const invocationStart = new Date(Date.now() + 3000).toISOString();
  const sharedServerState = {
    ...baseState, invocation_night_number: 2, invocation_started_at: timestamp,
    invocation_starts_at: invocationStart, invocation_day_elapsed_seconds: 14,
    server_now: new Date(Date.now() + 3000).toISOString(),
  };
  const requestCalls = [];
  const observedStates = [];
  let requestCount = 0;
  const rpcClient = {
    rpc: async (name, args) => {
      requestCalls.push({ name, args });
      if (name === 'fibula_duo_request_night_invocation') {
        requestCount += 1;
        return { data: { accepted: true, duplicate: requestCount > 1 }, error: null };
      }
      if (name === 'fibula_duo_get_session_state') return { data: sharedServerState, error: null };
      throw new Error('RPC inesperado: ' + name);
    },
  };
  const hostTransport = new DuoCycleTransport(
    rpcClient, baseState.match_id, 'host-id', 'guest-id', state => observedStates.push(state),
  );
  await hostTransport.requestNightInvocation(14);
  await hostTransport.requestNightInvocation(14);
  const requests = requestCalls.filter(call => call.name === 'fibula_duo_request_night_invocation');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].args.p_day_elapsed_seconds, 14);
  assert.equal(requests[0].args.p_match_id, baseState.match_id);
  assert.equal(requestCount, 2, 'A resposta duplicate também deve ser aceita como idempotente.');
  assert.equal(observedStates.at(-1).invocation_starts_at, invocationStart);
  assert.ok(observedStates.at(-1).server_time_offset_ms > 1500,
    'O transporte deve compensar a diferença entre server_now e Date.now().');
  await hostTransport.disconnect();

  const recoveryStates = [];
  const recoveryClient = {
    rpc: async name => {
      if (name === 'fibula_duo_request_night_invocation') {
        return { data: null, error: { message: 'response lost after commit' } };
      }
      if (name === 'fibula_duo_get_session_state') return { data: sharedServerState, error: null };
      throw new Error('RPC inesperado: ' + name);
    },
  };
  const recoveryTransport = new DuoCycleTransport(
    recoveryClient, baseState.match_id, 'host-id', 'guest-id', state => recoveryStates.push(state),
  );
  await recoveryTransport.requestNightInvocation(14);
  assert.equal(recoveryStates.at(-1).invocation_night_number, 2,
    'Resposta perdida deve ser recuperada pelo estado persistido.');
  await recoveryTransport.disconnect();

  const heartbeatStates = [];
  const heartbeatClient = {
    rpc: async name => {
      if (name === 'fibula_duo_match_heartbeat') return { data: { accepted: true }, error: null };
      if (name === 'fibula_duo_get_session_state') return { data: sharedServerState, error: null };
      throw new Error('RPC inesperado: ' + name);
    },
  };
  const heartbeatTransport = new DuoCycleTransport(
    heartbeatClient, baseState.match_id, 'guest-id', 'host-id', state => heartbeatStates.push(state),
  );
  await heartbeatTransport.sendHeartbeat();
  assert.equal(heartbeatStates.at(-1).invocation_night_number, 2,
    'Heartbeat recupera a invocação mesmo sem aviso Realtime.');
  await heartbeatTransport.disconnect();

  assert.match(app, /consumeNightInvocationCost\('charcoal', 10\)/, 'O host consome 10 carvões após a aceitação.');
  assert.doesNotMatch(app, /consumeNightInvocationCost\('wood'/, 'A invocação Duo não consome madeira.');
  assert.match(app, /duoPeer\?\.role === 'host' && campfireCharcoalInBag >= campfireInvocationCost/,
    'A UI valida os 10 carvões na mochila do host.');
  assert.match(app, /duoPeer\?\.role !== 'host'/);
  assert.match(app, /if \(campfireInvocationCanStart\) \{\s*void invokeNightFromCampfire\(\);\s*return;\s*\}/,
    'A ação de fogueira inicia a invocação diretamente, sem abrir o menu.');
  assert.match(app, /if \(campHasBuildableStructure\) setCampMenuOpen\(true\);/,
    'O menu da fogueira só abre quando ainda há construção pendente.');
  assert.doesNotMatch(app, /<strong>Invocar noite<\/strong>/,
    'A invocação não aparece como opção dentro do modal de construção.');
  assert.match(app, /campfireInvocationCanStart\);/,
    'A ação direta só fica disponível quando os requisitos e o custo foram validados.');
  assert.match(app, /dialInput\.phase === 'day' \? dialInput\.phaseElapsedRaw : s\.phaseElapsed/,
    'A escuridão acompanha o relógio acelerado da invocação e preserva o amanhecer natural.');
  assert.match(app, /nightInvocations: engineRef\.current\?\.nightInvocations/);
  assert.match(transportSource, /fibula_duo_request_night_invocation/);
  assert.match(transportSource, /server_time_offset_ms/);
  assert.match(transportSource, /await this\.refreshState\(\)/);

  solo.stop(); noTree.stop(); unfinished.stop(); blocked.stop(); duoA.stop(); duoB.stop(); duoHost.stop(); duoGuest.stop();
  await parser.disconnect();
  console.log('OK: Solo, custo/janela/fogueira, preparação, contagem, jabuticabeira e parser Duo.');
} finally {
  await server.close();
}
