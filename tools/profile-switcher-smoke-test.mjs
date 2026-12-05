import assert from 'node:assert/strict';
import {
  getProfileSlotActions,
  isValidClassPair,
  transitionProfileDeleteConfirmation,
} from '../src/game/profiles.ts';

const slots = [
  { slot: 1, exists: true, active: true, primary: 'guerreiro', secondary: 'mago', level: 12, highestPd: 340, highestSurvivalLevel: 9 },
  { slot: 2, exists: true, active: false, primary: 'arqueiro', secondary: 'druida', level: 5, highestPd: 120, highestSurvivalLevel: 4 },
  { slot: 3, exists: false, active: false, primary: null, secondary: null, level: 0, highestPd: 0, highestSurvivalLevel: 0 },
];

assert.deepEqual(getProfileSlotActions(3, slots, false, null), {
  canCreate: true, canSelect: false, canDelete: false, disabledReason: null,
});
assert.deepEqual(getProfileSlotActions(1, slots, false, null), {
  canCreate: false, canSelect: false, canDelete: false, disabledReason: 'Este perfil já está ativo.',
});
assert.deepEqual(getProfileSlotActions(2, slots, false, null), {
  canCreate: false, canSelect: true, canDelete: true, disabledReason: null,
});
assert.deepEqual(getProfileSlotActions(2, slots, true, null), {
  canCreate: false, canSelect: false, canDelete: false, disabledReason: 'Operação de perfil em andamento.',
});
assert.deepEqual(getProfileSlotActions(3, slots, false, 'Não é possível durante partida solo.'), {
  canCreate: false, canSelect: false, canDelete: false, disabledReason: 'Não é possível durante partida solo.',
});

assert.equal(isValidClassPair('guerreiro', 'mago'), true);
assert.equal(isValidClassPair('guerreiro', 'guerreiro'), false);
assert.equal(isValidClassPair('guerreiro', null), false);
assert.equal(isValidClassPair('ladino', 'mago'), false);

let confirmation = { step: 'idle' };
confirmation = transitionProfileDeleteConfirmation(confirmation, 'request', 2);
assert.deepEqual(confirmation, { step: 'confirm', slot: 2 });
assert.deepEqual(transitionProfileDeleteConfirmation({ step: 'idle' }, 'confirm'), { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation(confirmation, 'cancel');
assert.deepEqual(confirmation, { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation({ step: 'idle' }, 'request', 2);
confirmation = transitionProfileDeleteConfirmation(confirmation, 'confirm');
assert.deepEqual(confirmation, { step: 'idle' });

console.log('Profile switcher smoke test: OK (slots vazio/ativo/inativo/bloqueado, par de classes e exclusão em duas etapas).');
