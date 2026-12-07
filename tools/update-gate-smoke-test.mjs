import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkGateWithTimeout, decideGate } from '../src/ui/updateGateLogic.ts';

const installed = { versionName: '1.4.0', versionCode: 104 };
const newer = { versionName: '1.5.0', versionCode: 105 };
const equal = { versionName: '1.4.0', versionCode: 104 };
assert.equal(decideGate({ installed, remote: newer, status: 'success' }), 'block', 'versão mais nova bloqueia');
assert.equal(decideGate({ installed, remote: equal, status: 'success' }), 'allow', 'versão igual libera');
assert.equal(decideGate({ installed, remote: newer, status: 'failed' }), 'allow', 'falha libera');
assert.equal(decideGate({ installed, remote: newer, status: 'timeout' }), 'allow', 'timeout libera');
assert.equal(decideGate({ installed, remote: { versionName: 'inválida', versionCode: null }, status: 'success' }), 'allow', 'remoto inválido libera');

const simulatedLatest = (manifest) => async () => {
  const mockedLatestJsonResponse = { ok: true, json: async () => manifest };
  if (!mockedLatestJsonResponse.ok) throw new Error('latest.json indisponível');
  return mockedLatestJsonResponse.json();
};
const blocked = await checkGateWithTimeout({ installed, fetchRemote: await simulatedLatest(newer), timeoutMs: 50 });
assert.equal(blocked.decision, 'block', 'latest.json simulado mais novo bloqueia entrada');
assert.equal(blocked.remote?.versionName, '1.5.0', 'manifesto simulado alimenta o modal');
const allowed = await checkGateWithTimeout({ installed, fetchRemote: await simulatedLatest(equal), timeoutMs: 50 });
assert.equal(allowed.decision, 'allow', 'latest.json simulado igual libera entrada');
const invalid = await checkGateWithTimeout({ installed, fetchRemote: await simulatedLatest({ versionName: 'vNext', versionCode: null }), timeoutMs: 50 });
assert.equal(invalid.decision, 'allow', 'manifesto inválido não bloqueia');
const timeout = await checkGateWithTimeout({ installed, fetchRemote: () => new Promise(() => {}), timeoutMs: 5 });
assert.equal(timeout.status, 'timeout');
assert.equal(timeout.decision, 'allow');
const gateUi = readFileSync(new URL('../src/ui/UpdateGate.tsx', import.meta.url), 'utf8');
const appUi = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(gateUi, /isBlocked && blockedRelease \? <div className="update-gate-backdrop"/, 'versão nova confirmada renderiza modal bloqueante');
assert.match(gateUi, /Baixar e instalar/, 'modal oferece download e instalação');
assert.doesNotMatch(gateUi, /onClose|Fechar|Jogar agora/, 'modal não oferece saída para o jogo');
assert.match(appUi, /const handleLobbyPlay = async \(\) => \{(?:\s|\/\/[^\n]*\n)*if \(!\(await ensureAllowed\(\)\)\) return;/, 'Play valida o gate antes de abrir partida');
assert.match(appUi, /const beginLobbyPlay = async \(\) => \{(?:\s|\/\/[^\n]*\n)*if \(!\(await ensureAllowed\(\)\)\) return;/, 'início de lobby revalida o gate');
assert.match(appUi, /const closeGamePage = async \(\) => \{(?:\s|\/\/[^\n]*\n)*if \(!\(await ensureAllowed\(\)\)\) return;/, 'retorno ao lobby revalida o gate');
assert.match(appUi, /const syncGameRoute = async \(\) => \{[\s\S]*?if \(!\(await ensureAllowed\(\)\)\) return;/, 'navegação de volta ao lobby revalida o gate');
console.log('update-gate: OK');
