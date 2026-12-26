import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf8');

assert.match(app, /const JABUTICABA_CONSUMPTION_ENABLED = false;/);

const consumeStart = app.indexOf('const consumeJabuticaba = async () => {');
assert.notEqual(consumeStart, -1, 'consumeJabuticaba precisa existir');
const consumeEnd = app.indexOf('\n  };', consumeStart);
assert.ok(consumeEnd > consumeStart, 'fim de consumeJabuticaba precisa existir');
const consume = app.slice(consumeStart, consumeEnd);
assert.match(consume, /if \(!JABUTICABA_CONSUMPTION_ENABLED\) return;/);
assert.ok(consume.indexOf('if (!JABUTICABA_CONSUMPTION_ENABLED) return;') < consume.indexOf("rpc('fibula_consume_jabuticaba')"), 'bloqueio deve ocorrer antes da RPC');

const jabuticabaActionsStart = app.indexOf("bauAction.item.itemId==='jabuticaba'");
assert.notEqual(jabuticabaActionsStart, -1, 'ações da jabuticaba precisam existir');
const jabuticabaActions = app.slice(jabuticabaActionsStart, jabuticabaActionsStart + 900);
assert.match(jabuticabaActions, /disabled=\{!JABUTICABA_CONSUMPTION_ENABLED\|\|/);
assert.match(jabuticabaActions, /Consumir \(em breve\)/);
assert.match(jabuticabaActions, /O nível da conta ainda está em ajuste\./);
assert.match(jabuticabaActions, /showBauActionDetails/);

console.log('Jabuticaba consumption gate: OK');
