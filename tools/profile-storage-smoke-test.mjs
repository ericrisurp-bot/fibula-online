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

try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mockStorage });
  assert.equal(profileScopedUserId('u', 1), 'u');
  assert.equal(profileScopedUserId('u', 2), 'u#slot2');
  assert.equal(profileScopedUserId('u', 3), 'u#slot3');
  assert.equal(profileScopedUserId('u'), 'u');
  assert.equal(getActiveProfileSlot('u'), 1);
  assert.equal(activeProfileKey('fibula-class-choice', 'u'), 'fibula-class-choice:u');
  setActiveProfileSlot('u', 2);
  assert.equal(activeProfileKey('fibula-class-choice', 'u'), 'fibula-class-choice:u:slot2');
  assert.equal(profileScopedUserId('u'), 'u#slot2');
  assert.equal(readCachedActiveProfileSlot('u'), 2);
  setActiveProfileSlot('u', 1);
  assert.equal(activeProfileKey('fibula-class-choice', 'u'), 'fibula-class-choice:u');
  assert.equal(readCachedActiveProfileSlot('u'), 1);

  for (const invalid of ['0', '4', 'x', null, '2.5']) {
    if (invalid === null) stored.delete('fibula-active-profile-slot:u');
    else stored.set('fibula-active-profile-slot:u', invalid);
    assert.equal(readCachedActiveProfileSlot('u'), null, `deve rejeitar ${String(invalid)}`);
  }

  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined });
  assert.equal(readCachedActiveProfileSlot('u'), null);
  assert.doesNotThrow(() => setActiveProfileSlot('u', 3));
  assert.equal(getActiveProfileSlot('u'), 3);
  assert.equal(activeProfileKey('fibula-class-choice', 'u'), 'fibula-class-choice:u:slot3');
} finally {
  Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
}
console.log('profile-storage-smoke-test: OK');
