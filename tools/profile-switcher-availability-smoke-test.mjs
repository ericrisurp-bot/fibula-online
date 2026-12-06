import assert from 'node:assert/strict';
import { getProfileSwitcherBlockedReason } from '../src/game/profileSwitcherAvailability.ts';

assert.equal(getProfileSwitcherBlockedReason({ duoRoomActive: false, matchActive: false, operationBusy: false }), null);
assert.equal(getProfileSwitcherBlockedReason({ duoRoomActive: false, matchActive: false, operationBusy: true }), 'Troca de perfil em andamento.');
assert.equal(getProfileSwitcherBlockedReason({ duoRoomActive: false, matchActive: true, operationBusy: false }), 'Troca de perfil indisponível durante uma partida.');
assert.equal(getProfileSwitcherBlockedReason({ duoRoomActive: true, matchActive: false, operationBusy: false }), 'Troca de perfil indisponível enquanto você estiver em uma sala Duo.');
assert.equal(getProfileSwitcherBlockedReason({ duoRoomActive: true, matchActive: true, operationBusy: true }), 'Troca de perfil indisponível enquanto você estiver em uma sala Duo.');
console.log('profile-switcher-availability-smoke-test: OK');
