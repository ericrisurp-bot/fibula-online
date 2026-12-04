import assert from 'node:assert/strict';
import { getDuoInviteSecondsRemaining, DUO_INVITE_TIMEOUT_MS } from '../src/game/coop/duoInviteTimer.ts';

const createdAt = 1_000_000;
assert.equal(getDuoInviteSecondsRemaining(createdAt, createdAt), 30, 'starts at 30 seconds');
assert.equal(getDuoInviteSecondsRemaining(createdAt, createdAt + 6_000), 24, 'counts elapsed time');
assert.equal(getDuoInviteSecondsRemaining(createdAt, createdAt + DUO_INVITE_TIMEOUT_MS), 0, 'reaches zero at 30 seconds');
assert.equal(getDuoInviteSecondsRemaining(createdAt, createdAt + DUO_INVITE_TIMEOUT_MS + 90_000), 0, 'never becomes negative');
assert.equal(getDuoInviteSecondsRemaining(createdAt - 120_000, createdAt), 0, 'restored room with old created_at is expired');
assert.equal(getDuoInviteSecondsRemaining(createdAt + 90_000, createdAt), 30, 'never exceeds 30 seconds');
console.log('Duo invite timer smoke test passed.');
