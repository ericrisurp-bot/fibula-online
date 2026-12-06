import assert from 'node:assert/strict';
import {
  getProfileEpoch,
  isProfileEpochHeaderDisabled,
  isStaleProfileError,
  setProfileEpoch,
  setProfileEpochHeaderDisabled,
} from '../src/game/profileEpoch.ts';
import { classifyProficiencySyncError } from '../src/game/proficiencySync.ts';

setProfileEpoch(null);
assert.equal(getProfileEpoch(), null);
setProfileEpoch(7);
assert.equal(getProfileEpoch(), 7);
setProfileEpoch(0);
assert.equal(getProfileEpoch(), 0);
setProfileEpoch(-1);
assert.equal(getProfileEpoch(), null);
setProfileEpoch(7);

assert.equal(isStaleProfileError(new Error('PERFIL_DESATUALIZADO: epoch mudou')), true);
assert.equal(isStaleProfileError({
  message: 'Falha PostgREST',
  details: 'PERFIL_DESATUALIZADO: epoch mudou',
  hint: 'Atualize o cliente',
  code: 'P0001',
}), true);
assert.equal(isStaleProfileError('PERFIL_DESATUALIZADO: epoch mudou'), true);
assert.equal(isStaleProfileError(null), false);
assert.equal(isStaleProfileError(undefined), false);
assert.equal(isStaleProfileError({ message: 'Falha comum', details: 'detalhe', hint: 'dica' }), false);
assert.equal(isStaleProfileError(new Error('Network error')), false);

assert.equal(classifyProficiencySyncError(new Error('PERFIL_DESATUALIZADO: epoch mudou')).kind, 'stale_profile');
assert.equal(classifyProficiencySyncError(new Error('Proficiência desconhecida ou inativa: pesca.')).kind, 'unknown_key');
assert.equal(classifyProficiencySyncError(new Error('Sessão não autorizada.')).kind, 'auth');
assert.equal(classifyProficiencySyncError(new Error('Quantidade inválida para a proficiência.')).kind, 'invalid_batch');
assert.equal(classifyProficiencySyncError(new Error('Network fetch failed')).kind, 'transient');

setProfileEpochHeaderDisabled(true);
assert.equal(isProfileEpochHeaderDisabled(), true);
setProfileEpochHeaderDisabled(false);
assert.equal(isProfileEpochHeaderDisabled(), false);
setProfileEpoch(null);

console.log('profile-epoch-smoke-test: OK');
