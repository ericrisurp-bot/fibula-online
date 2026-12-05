import assert from 'node:assert/strict';
import {
  canCreateProfile, canDeleteProfile, canSwitchProfile, createProfile, deleteProfile,
  isProfileSwitcherEnabled, isValidClassPair, listProfiles, nextEmptyProfileSlot, normalizeProfileSlots,
  profileClassesSummary, profileCreationChoiceText, profileLabel, profileStorageKey, switchProfile,
} from '../src/game/profiles.ts';

const existing = (slot, active = false) => ({
  slot, exists: true, active, primary: 'guerreiro', secondary: 'druida',
  level: 12, highest_pd: 90, highest_survival_level: 8,
});
const slots = normalizeProfileSlots([existing(1, true)], 1);
assert.equal(slots.length, 3);
assert.deepEqual(slots.map(item => item.slot), [1, 2, 3]);
assert.equal(slots[0].highestPd, 90);
assert.equal(slots[1].exists, false);
assert.equal(slots[1].active, false);

assert.deepEqual(profileCreationChoiceText(2, 'mago', 'arqueiro'), {
  footer: 'Escolha uma classe principal e uma secundária para o Perfil 2.',
  confirmation: 'Esta escolha é definitiva para o Perfil 2. Principal: Mago. Secundária: Arqueiro. Não será possível trocar depois.',
});
assert.deepEqual(profileCreationChoiceText(3, null, null), {
  footer: 'Escolha uma classe principal e uma secundária para o Perfil 3.',
  confirmation: 'Esta escolha é definitiva para o Perfil 3. Principal: —. Secundária: —. Não será possível trocar depois.',
});
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined });
  assert.equal(isProfileSwitcherEnabled(), true);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => key === 'fibula-profiles' ? '0' : null } });
  assert.equal(isProfileSwitcherEnabled(), false);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => key === 'fibula-profiles' ? '1' : null } });
  assert.equal(isProfileSwitcherEnabled(), true);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'true' } });
  assert.equal(isProfileSwitcherEnabled(), true);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '1' } });
  assert.equal(isProfileSwitcherEnabled(), true);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '0' } });
  assert.equal(isProfileSwitcherEnabled(), false);
} finally {
  Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
}

assert.equal(profileLabel(2), 'Perfil 2');
assert.equal(profileClassesSummary('guerreiro', 'druida'), 'Guerreiro + Druida');
assert.equal(profileClassesSummary(null, null), 'Classes não definidas');
assert.equal(nextEmptyProfileSlot(slots), 2);
assert.equal(nextEmptyProfileSlot([existing(1, true), existing(2), existing(3)]), null);
assert.equal(isValidClassPair('guerreiro', 'druida'), true);
assert.equal(isValidClassPair('guerreiro', 'guerreiro'), false);
assert.equal(isValidClassPair('ladino', 'druida'), false);
assert.equal(canCreateProfile(2, slots), true);
assert.equal(canCreateProfile(1, slots), false);
assert.equal(canDeleteProfile(1, slots), false);
assert.equal(canDeleteProfile(2, [existing(1, true), existing(2)]), true);
assert.equal(canSwitchProfile(1, slots), false);
assert.equal(canSwitchProfile(2, [existing(1, true), existing(2)]), true);

const calls = [];
const makeClient = (data, error = null) => ({
  rpc: async (name, params) => { calls.push({ name, params }); return { data, error }; },
});
const client = makeClient({
  active_slot: 1, epoch: 7, profiles: [existing(1, true)],
});
const listed = await listProfiles(client);
assert.equal(calls.at(-1).name, 'fibula_list_profiles');
assert.deepEqual(calls.at(-1).params, undefined);
assert.equal(listed.activeSlot, 1);
assert.equal(listed.epoch, 7);
assert.equal(listed.profiles.length, 3);

const createClient = makeClient({ active_slot: 2, epoch: 8, changed: true });
await createProfile(createClient, 2, 'mago', 'arqueiro');
assert.deepEqual(calls.at(-1), {
  name: 'fibula_create_profile',
  params: { p_slot: 2, p_primary_class: 'mago', p_secondary_class: 'arqueiro' },
});
const switchClient = makeClient({ active_slot: 3, epoch: 9, changed: true });
await switchProfile(switchClient, 3);
assert.deepEqual(calls.at(-1), { name: 'fibula_switch_profile', params: { p_slot: 3 } });
const deleteClient = makeClient({ active_slot: 1, epoch: 10, deleted: 2 });
assert.deepEqual(await deleteProfile(deleteClient, 2), { activeSlot: 1, epoch: 10, deleted: true });
assert.deepEqual(calls.at(-1), { name: 'fibula_delete_profile', params: { p_slot: 2 } });
await assert.rejects(
  () => deleteProfile(makeClient({ active_slot: 1, epoch: 10, deleted: 3 }), 2),
  error => error instanceof Error && error.message.includes('slot 3') && error.message.includes('slot 2'),
);
await assert.rejects(
  () => deleteProfile(makeClient({ active_slot: 1, epoch: 10 }), 2),
  error => error instanceof Error && error.message.includes('slot undefined') && error.message.includes('slot 2'),
);

const serverMessage = 'Saia do Duo antes de trocar de perfil.';
await assert.rejects(
  () => switchProfile(makeClient(null, { message: serverMessage }), 2),
  error => error instanceof Error && error.message === serverMessage,
);
await assert.rejects(
  () => listProfiles(makeClient(null, { message: serverMessage })),
  error => error instanceof Error && error.message === serverMessage,
);
await assert.rejects(
  () => createProfile(makeClient(null, { message: serverMessage }), 2, 'mago', 'druida'),
  error => error instanceof Error && error.message === serverMessage,
);
await assert.rejects(
  () => deleteProfile(makeClient(null, { message: serverMessage }), 2),
  error => error instanceof Error && error.message === serverMessage,
);
await assert.rejects(
  () => createProfile(makeClient(null), 2, 'mago', 'mago'),
  error => error instanceof Error && error.message.includes('duas classes diferentes'),
);

assert.equal(profileStorageKey('fibula-class-choice', 'user-a', 1), 'fibula-class-choice:user-a');
assert.equal(profileStorageKey('fibula-class-choice', 'user-a', 2), 'fibula-class-choice:user-a:slot2');
assert.equal(profileStorageKey('fibula-class-choice', 'user-a', 3), 'fibula-class-choice:user-a:slot3');
assert.equal(profileStorageKey('fibula:equipped-armors', 'user-a', 1), 'fibula:equipped-armors:user-a');
assert.equal(profileStorageKey('fibula-arsenal-equipped-by-class', 'user-a', 1), 'fibula-arsenal-equipped-by-class');
assert.equal(profileStorageKey('fibula-arsenal-equipped', 'user-a', 1), 'fibula-arsenal-equipped');
assert.notEqual(profileStorageKey('fibula-class-choice', 'user-a', 1), profileStorageKey('fibula-class-choice', 'user-b', 1));
assert.notEqual(profileStorageKey('fibula-class-choice', 'user-a', 2), profileStorageKey('fibula-class-choice', 'user-a', 3));
assert.notEqual(profileStorageKey('fibula-class-choice', 'user-a', 2), profileStorageKey('fibula-class-choice', 'user-b', 2));

console.log('profiles-logic-smoke-test: OK');
