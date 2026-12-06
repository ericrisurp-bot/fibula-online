import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isSoloMatchHeartbeatTerminal,
  SOLO_MATCH_HEARTBEAT_INTERVAL_MS,
  startSoloMatchHeartbeat,
} from '../src/game/SoloMatchHeartbeat.ts';

assert.equal(SOLO_MATCH_HEARTBEAT_INTERVAL_MS, 30_000);
assert.equal(isSoloMatchHeartbeatTerminal('started'), false);
assert.equal(isSoloMatchHeartbeatTerminal('accepted'), true);
assert.equal(isSoloMatchHeartbeatTerminal('abandoned'), true);
assert.equal(isSoloMatchHeartbeatTerminal('rejected'), true);
assert.equal(isSoloMatchHeartbeatTerminal(null), true);

const originalSetInterval = globalThis.setInterval;
const originalClearInterval = globalThis.clearInterval;
let tick = null;
let intervalMs = 0;
let clearedTimer = null;
globalThis.setInterval = (callback, ms) => {
  tick = callback;
  intervalMs = ms;
  return 41;
};
globalThis.clearInterval = timer => { clearedTimer = timer; };

try {
  const replies = ['started', 'abandoned'];
  let calls = 0;
  let abandoned = 0;
  const fakeClient = {
    rpc: async (name, args) => {
      assert.equal(name, 'fibula_solo_match_heartbeat');
      assert.deepEqual(args, { p_session_id: 'session-1' });
      calls += 1;
      return { data: replies.shift(), error: null };
    },
  };

  startSoloMatchHeartbeat(fakeClient, 'session-1', () => { abandoned += 1; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(intervalMs, SOLO_MATCH_HEARTBEAT_INTERVAL_MS);
  assert.equal(typeof tick, 'function');

  tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(abandoned, 1);
  assert.equal(clearedTimer, 41);
} finally {
  globalThis.setInterval = originalSetInterval;
  globalThis.clearInterval = originalClearInterval;
}

const migration = readFileSync(new URL('../supabase/migrations/20261206230000_finalize_stale_match_sessions.sql', import.meta.url), 'utf8');
assert.match(migration, /add column if not exists last_seen_at/);
assert.match(migration, /interval '5 minutes'/);
assert.match(migration, /fibula_cleanup_stale_match_sessions/);
assert.match(migration, /private\.fibula_profile_assert_can_switch/);
assert.match(migration, /profile_switch_guard_cleanup/);
assert.match(migration, /last_seen_at >= v_now - interval '5 minutes'/);
assert.match(migration, /one_started_per_user/);
assert.match(migration, /pg_advisory_xact_lock/);
assert.match(migration, /room -> session -> room participant -> player/);
assert.match(migration, /cron\.schedule\(/);
assert.match(migration, /fibula_assert_profile_epoch/);
assert.match(migration, /status = 'abandoned'/);
assert.match(migration, /then 'aborted'/);

console.log('Solo match heartbeat smoke test passed.');
