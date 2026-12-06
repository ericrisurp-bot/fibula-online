import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildProfileTiles,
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
  return tiles.map(tile => tile.kind === 'profile'
    ? { kind: tile.kind, slot: tile.slot }
    : { kind: tile.kind, slot: tile.slot });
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

console.log('Profile switcher smoke test: OK (tiles, segurança sem perfis e exclusão em duas etapas).');
