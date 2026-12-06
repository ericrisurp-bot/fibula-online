import assert from 'node:assert/strict';
import {
  isSoloMatchHeartbeatTerminal,
  SOLO_MATCH_HEARTBEAT_INTERVAL_MS,
} from '../src/game/SoloMatchHeartbeat.ts';

assert.equal(SOLO_MATCH_HEARTBEAT_INTERVAL_MS, 30_000);
assert.equal(isSoloMatchHeartbeatTerminal('started'), false);
assert.equal(isSoloMatchHeartbeatTerminal('accepted'), true);
assert.equal(isSoloMatchHeartbeatTerminal('abandoned'), true);
assert.equal(isSoloMatchHeartbeatTerminal('rejected'), true);
assert.equal(isSoloMatchHeartbeatTerminal(null), true);

console.log('Solo match heartbeat smoke test passed.');
