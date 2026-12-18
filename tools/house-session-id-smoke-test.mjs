import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');

const source = await readFile(new URL('../src/game/persistence.ts', import.meta.url), 'utf8');
const stubCores = 'data:text/javascript;base64,' + Buffer.from(
  'export const closedCoreStackItemId = () => "core"; export const parseCoreItemId = () => null;',
).toString('base64');
const stubMatchStats = 'data:text/javascript;base64,' + Buffer.from(
  'export const isValidMatchStatsPayload = () => true;',
).toString('base64');
const stubHouseOutbox = 'data:text/javascript;base64,' + Buffer.from(
  'export const coalescePendingOperations = operations => operations;',
).toString('base64');
const transpiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
  .replace(/from\s+["']\.\/cores["']/, "from '" + stubCores + "'")
  .replace(/from\s+["']\.\/matchStats["']/, "from '" + stubMatchStats + "'")
  .replace(/from\s+["']\.\/houseOutbox["']/, "from '" + stubHouseOutbox + "'");
assert.ok(!/from ["']\.\/(?:cores|matchStats|houseOutbox)["']/.test(transpiled), 'stubs das dependências foram aplicados');
const persistenceUrl = 'data:text/javascript;base64,' + Buffer.from(transpiled).toString('base64');
const persistence = await import(persistenceUrl);

const storage = new Map();
globalThis.window = {
  crypto: { randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  },
};

const validSessionId = '123e4567-e89b-42d3-a456-426614174000';
const delta = [{ itemId: 'wood', quantity: 2 }];
const operation = persistence.addHouseOutboxOperation(delta, validSessionId);
assert.equal(operation?.sessionId, validSessionId, 'grava sessionId UUID válido na operação');
assert.equal(persistence.readHouseOutbox()[0]?.sessionId, validSessionId, 'preserva sessionId ao ler a fila');

storage.set('fibula-house-outbox', '[]');
const invalidOperation = persistence.addHouseOutboxOperation(delta, 'not-a-uuid');
assert.ok(invalidOperation, 'operação continua sendo enfileirada com sessionId inválido');
assert.equal(Object.hasOwn(invalidOperation, 'sessionId'), false, 'ignora sessionId que não seja UUID');

storage.set('fibula-house-outbox', JSON.stringify([{
  opId: 'legacy-operation',
  delta,
}]));
assert.deepEqual(
  persistence.readHouseOutbox(),
  [{ opId: 'legacy-operation', delta }],
  'lê operações antigas sem sessionId',
);

const rpcCalls = [];
const fakeClient = {
  rpc: async (name, args) => {
    rpcCalls.push({ name, args });
    return {
      data: { applied: true, inventory: [], overflow: [], shortfall: [] },
      error: null,
    };
  },
};
await persistence.applyHouseDelta(fakeClient, 'operation-with-session', delta, validSessionId);
assert.equal(rpcCalls[0].name, 'fibula_house_apply_delta');
assert.equal(rpcCalls[0].args.p_session_id, validSessionId, 'envia p_session_id quando a operação tem sessão');
await persistence.applyHouseDelta(fakeClient, 'operation-without-session', delta);
assert.equal(Object.hasOwn(rpcCalls[1].args, 'p_session_id'), false, 'omite p_session_id para operações sem sessão');
assert.deepEqual(Object.keys(rpcCalls[1].args).sort(), ['p_delta', 'p_op_id'], 'mantém exatamente os argumentos antigos sem sessão');

console.log('House session ID smoke test: OK.');
