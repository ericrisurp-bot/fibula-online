import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildProfileTiles,
  getProfileModalActions,
  transitionProfileDeleteConfirmation,
  transitionProfileModalSelection,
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
      if (char.charCodeAt(0) === 10) lineComment = false;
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
    `${path} contém uma sequência de escape inválida fora de comentários/strings`,
  );
}

function slot(slotId, exists, active = false, primary = 'mago', highestPd = 801) {
  return {
    slot: slotId, exists, active,
    primary: exists ? primary : null,
    secondary: exists ? 'druida' : null,
    level: exists ? 12 : 0,
    highestPd: exists ? highestPd : 0,
    highestSurvivalLevel: exists ? 9 : 0,
  };
}
function shape(tiles) {
  return tiles.map(tile => ({ kind: tile.kind, slot: tile.slot }));
}

assert.deepEqual(shape(buildProfileTiles([slot(1, true, true), slot(2, false), slot(3, false)])), [
  { kind: 'profile', slot: 1 },
  { kind: 'create', slot: 2 },
]);
assert.deepEqual(shape(buildProfileTiles([slot(1, true), slot(2, false), slot(3, true)])), [
  { kind: 'profile', slot: 1 },
  { kind: 'create', slot: 2 },
  { kind: 'profile', slot: 3 },
]);
assert.deepEqual(shape(buildProfileTiles([slot(1, true), slot(2, true), slot(3, true)])), [
  { kind: 'profile', slot: 1 },
  { kind: 'profile', slot: 2 },
  { kind: 'profile', slot: 3 },
]);
assert.deepEqual(shape(buildProfileTiles([slot(1, false), slot(2, false), slot(3, false)])), [
  { kind: 'create', slot: 1 },
]);

let confirmation = { step: 'idle' };
confirmation = transitionProfileDeleteConfirmation(confirmation, 'request', 2);
assert.deepEqual(confirmation, { step: 'confirm', slot: 2 });
assert.deepEqual(transitionProfileDeleteConfirmation({ step: 'idle' }, 'confirm'), { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation(confirmation, 'cancel');
assert.deepEqual(confirmation, { step: 'idle' });
confirmation = transitionProfileDeleteConfirmation({ step: 'idle' }, 'request', 2);
confirmation = transitionProfileDeleteConfirmation(confirmation, 'confirm');
assert.deepEqual(confirmation, { step: 'idle' });

const activeSlots = [slot(1, true, true), slot(2, true, false), slot(3, false)];
assert.deepEqual(getProfileModalActions(null, activeSlots, false, null), {
  showPlay: false, canPlay: false, showDelete: false, canDelete: false, playClosesModal: false, reason: null,
});
assert.deepEqual(getProfileModalActions(1, activeSlots, false, null), {
  showPlay: true, canPlay: true, showDelete: false, canDelete: false, playClosesModal: true, reason: null,
});
assert.deepEqual(getProfileModalActions(2, activeSlots, false, null), {
  showPlay: true, canPlay: true, showDelete: true, canDelete: true, playClosesModal: false, reason: null,
});
assert.deepEqual(getProfileModalActions(2, activeSlots, false, 'Partida em andamento'), {
  showPlay: true, canPlay: false, showDelete: true, canDelete: false,
  playClosesModal: false, reason: 'Partida em andamento',
});
assert.deepEqual(getProfileModalActions(2, activeSlots, true, null), {
  showPlay: true, canPlay: false, showDelete: true, canDelete: false,
  playClosesModal: false, reason: 'Aguarde a operação de perfil terminar para continuar.',
});

let modalState = { selectedSlot: null, confirmation: { step: 'idle' } };
assert.deepEqual(transitionProfileModalSelection(modalState, 'select', 2), {
  selectedSlot: 2, confirmation: { step: 'idle' },
});
modalState = transitionProfileModalSelection(modalState, 'select', 2);
modalState = {
  ...modalState,
  confirmation: transitionProfileDeleteConfirmation(modalState.confirmation, 'request', 2),
};
assert.deepEqual(modalState, { selectedSlot: 2, confirmation: { step: 'confirm', slot: 2 } });
// Solicitar exclusão apenas abre a confirmação; não executa a exclusão.
assert.deepEqual(transitionProfileDeleteConfirmation(modalState.confirmation, 'request', 2), modalState.confirmation);
assert.deepEqual(transitionProfileModalSelection(modalState, 'select', 1), {
  selectedSlot: 1, confirmation: { step: 'idle' },
});
assert.deepEqual(transitionProfileModalSelection(modalState, 'cancel'), {
  selectedSlot: 2, confirmation: { step: 'idle' },
});
assert.deepEqual(transitionProfileModalSelection(modalState, 'create'), {
  selectedSlot: null, confirmation: { step: 'idle' },
});
// O passo "confirmar" só encerra o estado pendente; a chamada onDelete fica no handler Confirmar.
assert.deepEqual(transitionProfileDeleteConfirmation(modalState.confirmation, 'confirm'), { step: 'idle' });

const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(
  appSource,
  /if \(classChoice === 'needs-choice' \|\| creatingProfileSlot !== null\)/,
  'a tela compartilhada de escolha de classes deve ser exibida também ao criar um perfil',
);

const modalSource = readFileSync(new URL('../src/components/ProfileSwitcherModal.tsx', import.meta.url), 'utf8');
assert.equal((modalSource.match(/onDelete\(slot\)/g) || []).length, 1, 'onDelete deve existir apenas no handler de confirmação');
assert.match(modalSource, /onClick=\{playSelected\}/, 'Jogar deve usar o handler explícito');
assert.match(modalSource, /aria-pressed=\{selected\}/, 'quadrados devem expor aria-pressed');
assert.match(
  modalSource,
  /tile\.active \? '\. Ativo' : ''/,
  'aria-label do perfil ativo deve incluir Ativo antes de Selecionar',
);
assert.match(
  modalSource,
  /\{tile\.active && <span className="profile-switcher-active-badge">ATIVO<\/span>\}/,
  'selo ATIVO deve ser irmão do botão para escapar do overflow do quadrado',
);
assert.match(modalSource, /onClick=\{\(\) => selectProfile\(tile\.slot\)\}/, 'tocar no quadrado apenas seleciona');
assert.match(modalSource, /onRequestCreate\(tile\.slot\)/, 'NOVO deve abrir diretamente a criação');


console.log('Profile switcher smoke test: OK (tiles, ações, seleção, bloqueios e confirmação de exclusão).');
