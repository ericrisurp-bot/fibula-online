import assert from 'node:assert/strict';
import {
  waitForProfileSwitchSafeWithDependencies,
} from '../src/game/profileSwitchGuardCore.ts';
import { isProfileSwitcherEnabled } from '../src/game/profiles.ts';

function makeDependencies(overrides = {}) {
  const state = {
    results: [],
    stats: [],
    house: [],
    pendingBatch: null,
    flushResults: async () => {},
    flushStats: async () => {},
    flushProficiencies: async () => true,
    online: true,
    lastExcludeKeys: new Set(),
    ...overrides,
  };
  return {
    state,
    dependencies: {
      isOnline: () => state.online,
      flushSoloMatchResults: () => state.flushResults(),
      flushSoloMatchStats: () => state.flushStats(),
      readSoloMatchResults: () => state.results,
      readSoloMatchStats: () => state.stats,
      flushProficiencies: () => state.flushProficiencies(),
      prepareProficiencyBatch: async excludeKeys => {
        state.lastExcludeKeys = excludeKeys;
        return state.pendingBatch;
      },
      readHouseOutbox: () => state.house,
    },
  };
}

{
  const { dependencies } = makeDependencies();
  assert.deepEqual(await waitForProfileSwitchSafeWithDependencies(dependencies), { ok: true });
}
{
  const resultEntry = { userId: 'u1', sessionId: 'pending-result' };
  const { state, dependencies } = makeDependencies({ results: [resultEntry] });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies);
  assert.equal(result.ok, false);
  assert.match(result.reason, /resultados de partida pendentes/i);
  assert.deepEqual(state.results, [resultEntry], 'a fila de resultado não pode ser apagada');
}
{
  const { dependencies } = makeDependencies({
    pendingBatch: { userId: 'u1#slot2', batchId: 'pending', deltas: { sword: 4 } },
  });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies);
  assert.equal(result.ok, false);
  assert.match(result.reason, /proficiências pendente/i);
}
{
  const blockedKeys = new Set(['espada']);
  const { state, dependencies } = makeDependencies({ pendingBatch: { deltas: { espada: 12 } } });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies, { blockedKeys });
  assert.deepEqual(result, { ok: true });
  assert.equal(state.lastExcludeKeys, blockedKeys);
}
{
  const blockedKeys = new Set(['espada']);
  const { dependencies } = makeDependencies({ pendingBatch: { deltas: { espada: 12, arco: 3 } } });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies, { blockedKeys });
  assert.equal(result.ok, false);
  assert.match(result.reason, /proficiências pendente/i);
}
{
  const { dependencies } = makeDependencies({ house: [{ operationId: 'house-pending' }] });
  assert.deepEqual(await waitForProfileSwitchSafeWithDependencies(dependencies), { ok: true });
}
{
  const { dependencies } = makeDependencies({ online: false });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies);
  assert.equal(result.ok, false);
  assert.match(result.reason, /sem conexão/i);
}
{
  const { dependencies } = makeDependencies({
    flushProficiencies: () => new Promise(() => {}),
  });
  const result = await waitForProfileSwitchSafeWithDependencies(dependencies, { timeoutMs: 10 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /demorou demais/i);
}
{
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value = null;
  const storage = {
    getItem: key => key === 'fibula-profiles' ? value : null,
  };
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    value = null;
    assert.equal(isProfileSwitcherEnabled(), true, 'padrão habilitado');
    value = '0';
    assert.equal(isProfileSwitcherEnabled(), false, 'kill switch');
    value = '1';
    assert.equal(isProfileSwitcherEnabled(), true, 'valor 1 habilita');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('storage indisponível'); },
    });
    assert.equal(isProfileSwitcherEnabled(), true, 'storage indisponível mantém padrão habilitado');
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage');
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
  }
}

console.log('profile-switch-guard-smoke-test: OK');
