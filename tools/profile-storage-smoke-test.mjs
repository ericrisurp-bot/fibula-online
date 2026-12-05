import assert from 'node:assert/strict';
import {
  activeProfileKey, getActiveProfileSlot, profileScopedUserId,
  readCachedActiveProfileSlot, setActiveProfileSlot,
} from '../src/game/activeProfile.ts';

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let stored = new Map();
const mockStorage = {
  getItem: key => stored.has(key) ? stored.get(key) : null,
  setItem: (key, value) => stored.set(key, String(value)),
  removeItem: key => stored.delete(key),
};

const profileKeys = [
  ['fibula-class-choice', 'fibula-class-choice:u1'],
  ['fibula-character-preferences', 'fibula-character-preferences'],
  ['fibula-arsenal-equipped', 'fibula-arsenal-equipped'],
  ['fibula-arsenal-equipped-by-class', 'fibula-arsenal-equipped-by-class'],
  ['fibula-equipped-weapons', 'fibula-equipped-weapons:u1'],
  ['fibula:equipped-accessories', 'fibula:equipped-accessories:u1'],
  ['fibula:equipped-armors', 'fibula:equipped-armors:u1'],
  ['fibula-class-usage-v1', 'fibula-class-usage-v1:u1'],
  ['fibula-match-history-v1', 'fibula-match-history-v1:u1'],
  ['fibula-status-rank-v1', 'fibula-status-rank-v1:u1'],
];
const accountKeys = ['fibula-arsenal-items', 'fibula-house-storage', 'fibula-interface-scale'];

try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mockStorage });
  assert.equal(profileScopedUserId('u1', 1), 'u1');
  assert.equal(profileScopedUserId('u1', 2), 'u1#slot2');
  assert.equal(profileScopedUserId('u1', 3), 'u1#slot3');
  assert.equal(profileScopedUserId('u1'), 'u1');
  assert.equal(getActiveProfileSlot('u1'), 1);

  for (const [base, legacy] of profileKeys) {
    setActiveProfileSlot('u1', 1);
    assert.equal(activeProfileKey(base, 'u1'), legacy, `slot 1 preserva a chave legada: ${base}`);
    setActiveProfileSlot('u1', 2);
    assert.equal(activeProfileKey(base, 'u1'), `${legacy}:slot2`, `slot 2 isola: ${base}`);
    setActiveProfileSlot('u1', 3);
    assert.equal(activeProfileKey(base, 'u1'), `${legacy}:slot3`, `slot 3 isola: ${base}`);
  }

  for (const key of accountKeys) {
    assert.equal(key.includes(':slot'), false, `chave da conta permanece literal: ${key}`);
  }

  setActiveProfileSlot('u1', 2);
  assert.equal(readCachedActiveProfileSlot('u1'), 2);
  setActiveProfileSlot('u1', 1);
  assert.equal(readCachedActiveProfileSlot('u1'), 1);

  for (const invalid of ['0', '4', 'x', null, '2.5']) {
    if (invalid === null) stored.delete('fibula-active-profile-slot:u1');
    else stored.set('fibula-active-profile-slot:u1', invalid);
    assert.equal(readCachedActiveProfileSlot('u1'), null, `deve rejeitar ${String(invalid)}`);
  }

  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined });
  assert.equal(readCachedActiveProfileSlot('u1'), null);
  assert.doesNotThrow(() => setActiveProfileSlot('u1', 3));
  assert.equal(getActiveProfileSlot('u1'), 3);
  assert.equal(activeProfileKey('fibula-class-choice', 'u1'), 'fibula-class-choice:u1:slot3');
} finally {
  Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
}
console.log('profile-storage-smoke-test: OK');
