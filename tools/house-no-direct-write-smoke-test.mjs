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

collectFiles(sourceRoot.pathname);

const tableAccess = /\.from\s*\(\s*(['"])fibula_house_storage\1\s*\)/;
const directWrite = /\.(?:upsert|insert|update|delete)\s*\(/;

const violations = files.filter(path => {
  const content = readFileSync(path, 'utf8');
  return tableAccess.test(content) && directWrite.test(content);
});

assert.deepEqual(
  violations,
  [],
  'fibula_house_storage só pode ser consultada diretamente pelo cliente; escritas devem usar RPC.',
);

console.log('House no direct write smoke test: OK.');
