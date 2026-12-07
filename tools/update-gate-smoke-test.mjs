import assert from 'node:assert/strict';
import { checkGateWithTimeout, decideGate } from '../src/ui/updateGateLogic.ts';

const installed = { versionName: '1.4.0', versionCode: 104 };
const newer = { versionName: '1.5.0', versionCode: 105 };
const equal = { versionName: '1.4.0', versionCode: 104 };
assert.equal(decideGate({ installed, remote: newer, status: 'success' }), 'block', 'versão mais nova bloqueia');
assert.equal(decideGate({ installed, remote: equal, status: 'success' }), 'allow', 'versão igual libera');
assert.equal(decideGate({ installed, remote: newer, status: 'failed' }), 'allow', 'falha libera');
assert.equal(decideGate({ installed, remote: newer, status: 'timeout' }), 'allow', 'timeout libera');
assert.equal(decideGate({ installed, remote: { versionName: 'inválida', versionCode: null }, status: 'success' }), 'allow', 'remoto inválido libera');

const simulatedLatest = async (manifest) => async () => manifest;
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
console.log('update-gate: OK');
