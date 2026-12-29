import assert from 'node:assert/strict';
import { createServer } from 'vite';

const storage = new Map();
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

globalThis.window = {
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  },
};

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const {
    enqueueSoloMatchResult,
    readSoloMatchResultOutbox,
    flushSoloMatchResultOutbox,
  } = await server.ssrLoadModule('/src/game/persistence.ts');

  const userId = 'user-r1-test';
  const sessionId = 'session-r1-test';
  const result = { kills: 17, survivalNights: 4, nightInvocations: 0 };

  assert.equal(enqueueSoloMatchResult(userId, sessionId, result, false), false,
    'Uma sessão abandonada viva nunca pode entrar na fila do ranking.');
  assert.equal(readSoloMatchResultOutbox().length, 0,
    'Abandonar vivo não deve persistir nenhum resultado.');
  assert.equal(enqueueSoloMatchResult(userId, sessionId, result, true), true,
    'Somente uma morte confirmada pode enfileirar o resultado.');
  assert.equal(enqueueSoloMatchResult(userId, sessionId, result, true), true,
    'Repetir o mesmo enfileiramento deve ser idempotente.');
  assert.equal(enqueueSoloMatchResult(userId, sessionId, { kills: 18, survivalNights: 4, nightInvocations: 0 }, true), false,
    'Uma sessão não pode receber outro resultado depois de enfileirada.');
  assert.equal(readSoloMatchResultOutbox().length, 1);

  const failed = await flushSoloMatchResultOutbox({
    rpc: async () => { throw new Error('network unavailable'); },
  }, userId);
  assert.equal(failed.pending, 1, 'Falha de rede deve preservar o resultado pendente.');

  const duplicate = await flushSoloMatchResultOutbox({
    rpc: async () => ({ data: 'duplicate', error: null }),
  }, userId);
  assert.equal(duplicate.duplicate, 1);
  assert.equal(duplicate.pending, 0,
    'Resposta duplicate confirma que o resultado já foi processado e pode sair da fila.');

  const secondSession = 'session-r1-accepted';
  assert.equal(enqueueSoloMatchResult(userId, secondSession, result, true), true);
  let acceptedRpcArgs;
  const accepted = await flushSoloMatchResultOutbox({
    rpc: async (name, args) => { acceptedRpcArgs = { name, args }; return { data: 'accepted', error: null }; },
  }, userId);
  assert.equal(accepted.accepted, 1);
  assert.equal(accepted.pending, 0);
  assert.equal(acceptedRpcArgs.args.p_night_invocations, 0);

  const invokedSession = 'session-r1-invoked';
  assert.equal(enqueueSoloMatchResult(userId, invokedSession, { ...result, nightInvocations: 2 }, true), true);
  let invokedRpcArgs;
  const invoked = await flushSoloMatchResultOutbox({
    rpc: async (name, args) => { invokedRpcArgs = { name, args }; return { data: 'accepted', error: null }; },
  }, userId);
  assert.equal(invoked.accepted, 1);
  assert.equal(invokedRpcArgs.args.p_night_invocations, 2);

  const rejectedSession = 'session-r1-rejected';
  assert.equal(enqueueSoloMatchResult(userId, rejectedSession, result, true), true);
  const rejected = await flushSoloMatchResultOutbox({
    rpc: async () => ({ data: 'rejected', error: null }),
  }, userId);
  assert.equal(rejected.rejected, 1);
  assert.equal(rejected.pending, 0);

  storage.set('fibula-solo-match-result-outbox', JSON.stringify([{
    userId, sessionId: 'session-legacy-no-night-field', kills: 3, survivalNights: 1,
    createdAt: new Date().toISOString(),
  }]));
  assert.equal(readSoloMatchResultOutbox()[0].nightInvocations, 0,
    'Entradas antigas sem nightInvocations devem ser lidas como zero.');
  let legacyRpcArgs;
  const legacyFlush = await flushSoloMatchResultOutbox({
    rpc: async (name, args) => { legacyRpcArgs = { name, args }; return { data: 'accepted', error: null }; },
  }, userId);
  assert.equal(legacyFlush.accepted, 1);
  assert.equal(legacyRpcArgs.args.p_night_invocations, 0);
  storage.delete('fibula-solo-match-result-outbox');

  console.log('OK: persistência local, idempotência, retry de rede e confirmações accepted/duplicate/rejected.');
} finally {
  await server.close();
}
