import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const sourceRoot = new URL('../src/', import.meta.url);
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const files = [];

function collectFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (/^(?:__tests__|tests?)$/i.test(entry.name)) continue;
      collectFiles(path);
      continue;
    }
    if (!entry.isFile() || !sourceExtensions.has(path.slice(path.lastIndexOf('.')))) continue;
    if (/(^|[._-])(test|spec)([._-]|$)/i.test(entry.name)) continue;
    files.push(path);
  }
}

function hasDirectHouseWrite(content) {
  const fromPattern = /\.from\s*\(\s*(['"])fibula_house_storage\1\s*\)/g;
  const writePattern = /\.(?:upsert|insert|update|delete)\s*\(/;

  for (const match of content.matchAll(fromPattern)) {
    const chainStart = match.index + match[0].length;
    const chain = content.slice(chainStart, chainStart + 400).split(';', 1)[0];
    if (writePattern.test(chain)) return true;
  }
  return false;
}

// Guard the guard itself: a harmless Map.delete must pass, while a chained
// write directly after the house table access must be rejected.
assert.equal(
  hasDirectHouseWrite("inventory.delete(entry.itemId); client.from('fibula_house_storage').select('inventory');"),
  false,
  'A non-chained delete must not be treated as a house storage write.',
);
assert.equal(
  hasDirectHouseWrite("client.from('fibula_house_storage').upsert({a:1});"),
  true,
  'A chained upsert on fibula_house_storage must be rejected.',
);

collectFiles(sourceRoot.pathname);

const violations = files.filter(path => hasDirectHouseWrite(readFileSync(path, 'utf8')));

assert.deepEqual(
  violations,
  [],
  'fibula_house_storage só pode ser consultada diretamente pelo cliente; escritas devem usar RPC.',
);

console.log('House no direct write smoke test: OK.');
