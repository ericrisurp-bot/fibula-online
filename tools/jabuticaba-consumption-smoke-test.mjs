import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

try {
  const { getJabuticabaMultiplier, getPlayerAttributes, getAccountPointsPerLevel } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');

const app = readFileSync('src/App.tsx', 'utf8');
const attributes = readFileSync('src/game/attributes.ts', 'utf8');
const engine = readFileSync('src/game/engine.ts', 'utf8');
const profile = readFileSync('src/ui/PlayerProfileModal.tsx', 'utf8');

assert.match(attributes, /export const JABUTICABA_MAX = 100;/);
assert.match(attributes, /export function getJabuticabaMultiplier\(consumed: number\)/);
assert.match(attributes, /1 \+ 4 \* \(1 - \(1 - n \/ JABUTICABA_MAX\) \*\* 2\)/);
assert.match(attributes, /getAccountMultiplier\(consumed: number\): number \{\s*return getJabuticabaMultiplier\(consumed\);/);
assert.match(attributes, /getAccountPointsPerLevel\(consumed: number\): number \{\s*return CONFIG\.rulesV2\.enabled \? getAccountMultiplier\(consumed\) : 1;/);
assert.doesNotMatch(attributes, /accountLevel \* 0\.05|\+2,5% por nível/);

const multiplier = getJabuticabaMultiplier;
for (const [consumed, expected] of [[0, 1], [1, 1.0796], [10, 1.76], [25, 2.75], [50, 4], [75, 4.75], [100, 5]]) {
  assert.ok(Math.abs(multiplier(consumed) - expected) < 0.000001, `fórmula incorreta para ${consumed}`);
}
assert.equal(multiplier(101), 5);
assert.equal(multiplier(1000), 5);
assert.equal(getAccountPointsPerLevel(0), 1);
assert.equal(getAccountPointsPerLevel(100), CONFIG.rulesV2.enabled ? 5 : 1);
const warriorAtZero = getPlayerAttributes('guerreiro', 30, multiplier(0));
const warriorAtMax = getPlayerAttributes('guerreiro', 30, multiplier(100));
assert.equal(warriorAtMax.vida, 2070);
assert.equal(warriorAtZero.vida, 534);
for (const key of ['forca', 'armadura', 'velocidadeMovimento', 'esquiva', 'inteligencia', 'destreza']) {
  assert.equal(warriorAtMax[key], warriorAtZero[key], `jabuticaba não pode alterar ${key}`);
}

assert.match(app, /const JABUTICABA_CONSUMPTION_ENABLED = false;/);
assert.match(app, /select\('jabuticabas_consumed,display_name'\)/);
assert.doesNotMatch(app, /select\('level,jabuticaba_progress'\)|jabuticaba_progress|jabuticabaLevelCost/);
assert.match(app, /rpc\('fibula_consume_jabuticaba'\)/);
assert.match(app, /result\.consumed/);
assert.match(app, /result\.max/);
assert.match(app, /result\.maxed/);
assert.match(app, /Consumir 1 jabuticaba\? Isso é permanente e não pode ser desfeito\./);
assert.match(app, /Bônus máximo atingido/);
assert.match(app, /Consumir jabuticaba em breve\./);
assert.match(app, /fibula_duo_partner_jabuticaba_level/);
assert.match(app, /Nível \{duoPartnerJabuticabaLevel\}/);
assert.match(profile, /getJabuticabaMultiplier/);
assert.match(profile, /Bônus: ×/);
assert.match(engine, /setAccountLevel\(level: number\)/);
assert.match(engine, /this\.state\.player\.level,\s*1,\s*this\.getAccessoryAttributeBonuses\(\)/);
assert.match(app, /pointsPerLevel=\{1\}/);
assert.match(profile, /Nível: \{Math\.min\(100/);

console.log('Jabuticaba account counter, multiplier, RPC gate, confirmation, cap and profile/lobby display: OK');
} finally {
  await server.close();
}
