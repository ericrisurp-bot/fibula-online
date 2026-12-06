import assert from 'node:assert/strict';
import {
  clearProfileEquipmentSelections,
  findEquipmentOwnerInOtherProfile,
  getEquipmentIdsEquippedInOtherProfiles,
} from '../src/game/profileEquipmentOwnership.ts';
import { profileStorageKey } from '../src/game/profiles.ts';

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const stored = new Map();
const mockStorage = {
  getItem: key => stored.has(key) ? stored.get(key) : null,
  setItem: (key, value) => stored.set(key, String(value)),
  removeItem: key => stored.delete(key),
};

try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mockStorage });

  // Perfil 2: uma arma, armadura, acessório e item do Arsenal legado.
  stored.set(profileStorageKey('fibula-equipped-weapons', 'u1', 2), JSON.stringify({ mago: 'weapon-2' }));
  stored.set(profileStorageKey('fibula:equipped-armors', 'u1', 2), JSON.stringify({ guerreiro: { capacete: 'armor-2' } }));
  stored.set(profileStorageKey('fibula:equipped-accessories', 'u1', 2), JSON.stringify({ druida: { colar: 'accessory-2' } }));
  stored.set(profileStorageKey('fibula-arsenal-equipped-by-class', 'u1', 2), JSON.stringify({ arqueiro: { arma: 'legacy-2' } }));

  const reservedForProfile1 = getEquipmentIdsEquippedInOtherProfiles('u1', 1);
  for (const id of ['weapon-2', 'armor-2', 'accessory-2', 'legacy-2']) {
    assert.equal(reservedForProfile1.has(id), true, id + ' deve ficar reservado pelo Perfil 2');
  }
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'weapon-2', 1), 2);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'armor-2', 1), 2);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'not-equipped', 1), null);

  // Perfil 1 conserva as chaves legadas literais e também precisa reservar seus itens.
  stored.set('fibula-equipped-weapons:u1', JSON.stringify({ guerreiro: 'weapon-1' }));
  stored.set('fibula:equipped-armors:u1', JSON.stringify({ mago: { peitoral: 'armor-1' } }));
  stored.set('fibula:equipped-accessories:u1', JSON.stringify({ arqueiro: { pulseira: 'accessory-1' } }));
  stored.set('fibula-arsenal-equipped-by-class', JSON.stringify({ druida: { capacete: 'legacy-1' } }));
  const reservedForProfile2 = getEquipmentIdsEquippedInOtherProfiles('u1', 2);
  for (const id of ['weapon-1', 'armor-1', 'accessory-1', 'legacy-1']) {
    assert.equal(reservedForProfile2.has(id), true, id + ' deve ficar reservado pelo Perfil 1');
  }
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'weapon-1', 2), 1);

  // O Perfil 3 também reserva itens e não deve interferir no próprio Perfil 3.
  stored.set(profileStorageKey('fibula-arsenal-equipped', 'u1', 3), JSON.stringify({ capacete: 'legacy-3' }));
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'legacy-3', 1), 3);
  assert.equal(getEquipmentIdsEquippedInOtherProfiles('u1', 3).has('legacy-3'), false);
  assert.equal(getEquipmentIdsEquippedInOtherProfiles('u1', 3).has('legacy-2'), true);

  // Perfil 1 mantém os nomes legados literais, sem sufixo de usuário ou slot.
  assert.equal(profileStorageKey('fibula-arsenal-equipped-by-class', 'u1', 1), 'fibula-arsenal-equipped-by-class');
  assert.equal(profileStorageKey('fibula-arsenal-equipped', 'u1', 1), 'fibula-arsenal-equipped');

  // Remover um perfil libera os itens dele sem tocar no inventário compartilhado.
  stored.set('fibula-arsenal-items', JSON.stringify([{ id: 'shared-item' }]));
  clearProfileEquipmentSelections('u1', 2);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'weapon-2', 1), null);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'armor-2', 1), null);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'accessory-2', 1), null);
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'legacy-2', 1), null);
  assert.equal(stored.has('fibula-arsenal-items'), true);

  // Dados locais inválidos não podem travar o inventário.
  stored.set(profileStorageKey('fibula-equipped-weapons', 'u1', 3), '{broken');
  assert.equal(findEquipmentOwnerInOtherProfile('u1', 'broken', 1), null);
} finally {
  Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
}

console.log('profile-equipment-ownership-smoke-test: OK');
