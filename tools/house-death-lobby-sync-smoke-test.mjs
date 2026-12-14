import assert from 'node:assert/strict';
import { waitForHouseDeathSync } from '../src/game/houseDeathLobbySync.ts';

let resolveFinalize;
let finished = false;
const pendingWait = waitForHouseDeathSync(
  () => new Promise(resolve => { resolveFinalize = resolve; }),
  () => false,
).then(result => { finished = true; return result; });
await Promise.resolve();
assert.equal(finished, false, 'a volta ao lobby espera a confirmação da sincronização');
resolveFinalize(true);
assert.equal(await pendingWait, true, 'confirma quando o envio terminou e não há operações pendentes');

assert.equal(
  await waitForHouseDeathSync(async () => true, () => true),
  false,
  'não considera salvo enquanto ainda houver operações na fila',
);
assert.equal(
  await waitForHouseDeathSync(async () => false, () => false),
  false,
  'preserva o estado pendente quando o envio não foi confirmado',
);
assert.equal(
  await waitForHouseDeathSync(async () => { throw new Error('offline'); }, () => false),
  false,
  'trata falhas de rede sem liberar a confirmação',
);

console.log('House death lobby sync smoke test: OK.');
