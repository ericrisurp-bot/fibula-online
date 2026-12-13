import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PATCH_NOTES, comparePatchVersions, getPatchNote, getPatchNotesUpTo } from '../src/data/patchNotes.ts';

const versions = PATCH_NOTES.map(note => note.version);
assert.deepEqual(versions, [...versions].sort((a, b) => comparePatchVersions(b, a)), 'notas em ordem decrescente');
assert.equal(new Set(versions).size, versions.length, 'versões duplicadas');
for (const note of PATCH_NOTES) {
  assert.match(note.version, /^\\d+\\.\\d+\\.\\d+$/, 'versão major.minor.patch');
  assert.match(note.date, /^\\d{4}-\\d{2}-\\d{2}$/, 'data AAAA-MM-DD');
  assert.equal(new Date(note.date + 'T00:00:00Z').toISOString().slice(0, 10), note.date, 'data real');
  assert.ok(Array.isArray(note.sections));
  for (const section of note.sections) {
    assert.equal(typeof section.title, 'string');
    assert.ok(Array.isArray(section.items));
    assert.ok(section.items.every(item => typeof item === 'string'));
  }
}
assert.equal(getPatchNote('0.2.5')?.version, '0.2.5');
assert.deepEqual(getPatchNotesUpTo('0.2.5').map(note => note.version), versions.filter(v => comparePatchVersions(v, '0.2.5') <= 0));
assert.deepEqual(getPatchNotesUpTo('0.2.4'), []);
assert.ok(comparePatchVersions('0.10.0', '0.2.9') > 0, 'comparação numérica');

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const modal = readFileSync(new URL('../src/ui/PatchNotesModal.tsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../src/ui/LobbyMenu.tsx', import.meta.url), 'utf8');
assert.match(app, /CapacitorApp\\.getInfo\\(\\)/);
assert.match(app, /Capacitor\\.isNativePlatform\\(\\)/);
assert.match(app, /lastSeen === null/);
assert.match(app, /lastSeen !== version && getPatchNote\\(version\\)/);
assert.match(app, /setItem\\(patchNotesLastSeenKey, installedPatchVersion\\)/);
assert.match(app, /activeGameRoute\\.page !== 'lobby'/);
assert.match(app, /updateGateBlocked/);
assert.match(app, /lobbyTutorialState\\.status !== 'closed'/);
assert.match(app, /aria-modal="true"/);
assert.match(app, /getPatchNotesUpTo\\(patchNotesCurrent\\.version\\)/);
assert.match(menu, /Novidades/);
assert.match(modal, /role="dialog"/);
assert.match(modal, /aria-modal="true"/);
assert.match(modal, /event\\.key === 'Escape'/);
assert.doesNotMatch(modal, /dangerouslySetInnerHTML/);
console.log('Patch notes smoke test: OK');
