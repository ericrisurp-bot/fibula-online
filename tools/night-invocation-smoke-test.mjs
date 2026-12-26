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
  const migration = await readFile(new URL('../supabase/migrations/20261222180000_duo_night_invocation.sql', import.meta.url), 'utf8');
  const transport = await readFile(new URL('../src/game/coop/DuoCycleTransport.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');

  const createEngine = () => new GameEngine(() => {}, { seed: 0x12345678, headless: true, houseInventory: [] });
  const prepareDay = (engine, elapsed = 12) => {
    engine.phase = 'day';
    engine.phaseElapsed = elapsed;
    engine.state.dayNight = 'day';
    engine.state.phaseElapsed = elapsed;
    engine.nightNumber = 0;
    engine.state.nightNumber = 0;
    engine.state.campfire = { x: engine.state.player.x, y: engine.state.player.y };
  };
  const tick = (engine, seconds) => {
    const count = Math.round(seconds / 0.04);
    for (let index = 0; index < count; index += 1) engine.step(0.04);
  };

  // Solo: 5 carvões são consumidos ao iniciar; a contagem não é cancelada
  // por dano e a noite começa após 10 segundos de tempo real.
  const solo = createEngine();
  prepareDay(solo, 12);
  solo.state.inventory = [{ itemId: 'charcoal', quantity: 5 }, { itemId: 'wood', quantity: 4 }];
  solo.state.jabuticabaTree = { id: 900, x: 400, y: 400, hits: 7 };
  const existingTree = solo.state.jabuticabaTree;
  assert.equal(solo.canInvokeNight('charcoal', 5), true);
  assert.equal(solo.invokeNight('charcoal', 5), true);
  assert.deepEqual(solo.state.inventory, [{ itemId: 'wood', quantity: 4 }]);
  assert.equal(solo.isNightInvocationPending, true);
  const dialAtStart = solo.getDayNightDialInput().phaseElapsedRaw;
  const elapsedAtStart = solo.state.elapsed;
  tick(solo, 1);
  assert.ok(solo.getDayNightDialInput().phaseElapsedRaw > dialAtStart,
    'O relógio visual deve avançar durante a preparação.');
  assert.equal(solo.phaseElapsed, 12, 'O tempo real da fase não deve acelerar.');
  assert.ok(Math.abs(solo.state.elapsed - elapsedAtStart - 1) < 1e-8,
    'O tempo global do motor deve continuar em velocidade normal.');
  solo.state.player.hp = Math.max(1, solo.state.player.hp - 10);
  assert.equal(solo.isNightInvocationPending, true, 'Receber dano não cancela a preparação.');
  assert.equal(solo.state.jabuticabaTree, existingTree,
    'Uma jabuticabeira já existente deve permanecer no mapa.');
  tick(solo, 9);
  assert.equal(solo.state.dayNight, 'night');
  assert.equal(solo.state.nightNumber, 1);
  assert.equal(solo.isNightInvocationPending, false);
  assert.equal(solo.state.jabuticabaTree, existingTree);

  const noTree = createEngine();
  prepareDay(noTree, 12);
  noTree.state.inventory = [{ itemId: 'charcoal', quantity: 5 }];
  assert.equal(noTree.state.jabuticabaTree, null);
  assert.equal(noTree.invokeNight('charcoal', 5), true);
  assert.equal(noTree.jabuticabaSunsetChecked, true,
    'A invocação deve cancelar a tentativa de nascimento da jabuticabeira no ciclo.');
  tick(noTree, 10);
  assert.equal(noTree.state.jabuticabaTree, null,
    'A noite invocada não deve criar uma jabuticabeira nova.');

  // A fogueira em produção impede a invocação; horário após os primeiros
  // 30 segundos também impede, sem consumir recursos.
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
  assert.deepEqual(blocked.state.inventory, [{ itemId: 'charcoal', quantity: 5 }]);

  // Duo começa em dia nos dois clientes, mesmo com seeds individuais diferentes.
  const duoInitialA = new GameEngine(() => {}, {
    seed: 0x11111111, headless: true, houseInventory: [],
    cooperative: { waitForNightRelease: true },
  });
  const duoInitialB = new GameEngine(() => {}, {
    seed: 0x22222222, headless: true, houseInventory: [],
    cooperative: { waitForNightRelease: true },
  });
  assert.equal(duoInitialA.state.dayNight, 'day');
  assert.equal(duoInitialB.state.dayNight, 'day');

  // Duo: ambos aplicam o mesmo elapsed do líder e o restante calculado
  // pelo horário do servidor; o cliente convidado não paga madeira.
  const duoHost = createEngine();
  const duoGuest = createEngine();
  prepareDay(duoHost, 18.5);
  prepareDay(duoGuest, 18.5);
  duoHost.state.inventory = [{ itemId: 'wood', quantity: 12 }];
  assert.equal(duoHost.canInvokeNight('wood', 10), true);
  assert.equal(duoHost.consumeNightInvocationCost('wood', 10), true);
  assert.equal(duoGuest.startNightInvocationFromServer(7.5, 18.5), true);
  assert.equal(duoHost.startNightInvocationFromServer(7.5, 18.5), true);
  assert.equal(duoHost.getDayNightDialInput().phaseElapsedRaw, duoGuest.getDayNightDialInput().phaseElapsedRaw);
  assert.deepEqual(duoHost.state.inventory, [{ itemId: 'wood', quantity: 2 }]);
  assert.deepEqual(duoGuest.state.inventory, []);
  tick(duoHost, 7.5);
  tick(duoGuest, 7.5);
  assert.equal(duoHost.state.dayNight, 'night');
  assert.equal(duoGuest.state.dayNight, 'night');
  assert.equal(duoHost.state.nightNumber, duoGuest.state.nightNumber,
    'Os dois mundos devem começar a mesma noite.');

  // A autorização de servidor restringe o pedido ao líder e persiste o
  // mesmo instante de início para os dois clientes.
  assert.match(migration, /v_player\.role <> 'host'/);
  assert.match(migration, /invocation_starts_at = v_now \+ interval '10 seconds'/);
  assert.match(migration, /invocation_day_elapsed_seconds/);
  assert.match(migration, /fibula_duo_get_session_state/);
  assert.match(transport, /fibula_duo_request_night_invocation/);
  assert.match(transport, /duo_night_invocation/);
  assert.match(transport, /server_time_offset_ms/);
  assert.match(app, /Date\.now\(\) \+ serverState\.server_time_offset_ms/);
  assert.match(app, /startNightInvocationFromServer/);
  assert.match(app, /engine\.invokeNight\('charcoal', 5\)/);
  assert.match(app, /consumeNightInvocationCost\('wood', 10\)/);

  solo.stop();
  noTree.stop();
  blocked.stop();
  duoHost.stop();
  duoGuest.stop();
  duoInitialA.stop();
  duoInitialB.stop();
  console.log('OK: custo Solo/Duo, bloqueios, contagem de 10s, relógio acelerado e preservação da jabuticabeira.');
} finally {
  await server.close();
}
