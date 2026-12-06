import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getProfileSlotActions,
  transitionProfileDeleteConfirmation,
} from '../src/game/profiles.ts';


function findLiteralBackslashNOutsideStrings(source) {
  const slashN = String.fromCharCode(92) + 'n';
  let quote = null;
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote !== null) {
      if (char === String.fromCharCode(92)) { i += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; i += 1; continue; }
    if (char === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (char === "'" || char === '"' || char === '`') { quote = char; continue; }
    if (source.startsWith(slashN, i)) return i;
  }
  return -1;
}

for (const path of [
  '../src/style.css',
  '../src/components/ProfileSwitcherModal.tsx',
  '../src/ui/LobbyMenu.tsx',
]) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(
    findLiteralBackslashNOutsideStrings(source),
    -1,
    `${path} não deve conter \\\\n literal fora de comentários/strings`,
  );
}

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

let confirmation = { step: 'idle' };
confirmation = transitionProfileDeleteConfirmation(confirmation, 'request', 2);
assert.deepEqual(confirmation, { step: 'confirm', slot: 2 });
assert.deepEqual(transitionProfileDeleteConfirmation({ step: 'idle' }, 'confirm'), { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation(confirmation, 'cancel');
assert.deepEqual(confirmation, { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation({ step: 'idle' }, 'request', 2);
confirmation = transitionProfileDeleteConfirmation(confirmation, 'confirm');
assert.deepEqual(confirmation, { step: 'idle' });

console.log('Profile switcher smoke test: OK (slots vazio/ativo/inativo/bloqueado e exclusão em duas etapas).');
