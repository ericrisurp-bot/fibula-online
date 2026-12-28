import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MARKET_CATEGORIES, getMarketClaims, claimMarketClaim, parseMarketClaimsResult, parseMarketClaimResult } from '../src/game/market.ts';

const now = '2026-12-25T12:00:00.000Z';
const stackClaim = { id: '00000000-0000-4000-8000-000000000001', type: 'item_returned', kind: 'stack', itemId: 'wood', quantity: 5, equipment: null, coins: null, createdAt: now };
const coinClaim = { id: '00000000-0000-4000-8000-000000000002', type: 'coins_sale', kind: null, itemId: null, quantity: null, equipment: null, coins: 120, createdAt: now };
const meal = { id: 'meal-ready-1', slot: 'quick', name: 'Sopa de tomate', icon: '🍅', rarity: 'rare',
  effects: { healingPerSecond: 12 }, effectVersion: 7, ingredients: [{ itemId: 'tomato', quantity: 10 }],
  durationSeconds: 1800, herbExtended: false };
const mealClaim = { id: '00000000-0000-4000-8000-000000000003', type: 'item_won', kind: 'meal',
  itemId: meal.id, quantity: 1, equipment: null, meal, coins: null, createdAt: now };
const cooking = { now_ms: 1798200000000, prepared: [], ready: [meal], pending: [] };
assert.ok(MARKET_CATEGORIES.includes('ingrediente'), 'categoria Ingredientes precisa estar disponível no Market');
assert.ok(MARKET_CATEGORIES.includes('food'), 'categoria Food precisa estar disponível no Market');
assert.deepEqual(parseMarketClaimsResult({ claims: [stackClaim, coinClaim], serverNow: now }), { claims: [stackClaim, coinClaim], serverNow: now });
assert.deepEqual(parseMarketClaimResult({ inventory: [{ itemId: 'wood', quantity: 5 }], serverNow: now }, 'stack'), { inventory: [{ itemId: 'wood', quantity: 5 }], serverNow: now });
assert.equal(parseMarketClaimsResult({ claims: [mealClaim], serverNow: now }).claims[0].meal.name, meal.name);
assert.throws(() => { const { meal: omittedMeal, ...withoutMeal } = mealClaim; return parseMarketClaimsResult({ claims: [withoutMeal], serverNow: now }); }, /Resgate do Market inválido/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...stackClaim, meal }], serverNow: now }), /Resgate do Market inválido/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...mealClaim, equipment: { bad: true } }], serverNow: now }), /Item do resgate inválido/);
assert.deepEqual(parseMarketClaimResult({ inventory: [], serverNow: now, cooking }, 'meal').cooking, cooking);
assert.throws(() => parseMarketClaimResult({ inventory: [], serverNow: now }, 'meal'), /Resposta do resgate inválida/);
assert.throws(() => parseMarketClaimResult({ inventory: [], serverNow: now, cooking }, 'stack'), /Resposta do resgate inválida/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...stackClaim, type: 'unknown' }], serverNow: now }), /Resgate do Market inválido/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...stackClaim, quantity: 0 }], serverNow: now }), /Item do resgate inválido/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...coinClaim, kind: 'stack' }], serverNow: now }), /Resgate de moedas inválido/);
assert.throws(() => parseMarketClaimsResult({ claims: [{ ...stackClaim, id: 'bad' }], serverNow: now }), /Resgate do Market inválido/);
assert.throws(() => parseMarketClaimResult({ inventory: [{ itemId: 'wood', quantity: 0 }], serverNow: now }), /Inventário do resgate inválido/);

const calls = [];
const client = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { claims: [stackClaim], serverNow: now }, error: null }; } };
assert.deepEqual(await getMarketClaims(client), { claims: [stackClaim], serverNow: now });
assert.deepEqual(calls.pop(), { name: 'fibula_market_claims_list', args: { p_meals: true } });
const claimClient = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { inventory: [{ itemId: 'wood', quantity: 5 }], serverNow: now }, error: null }; } };
assert.deepEqual(await claimMarketClaim(claimClient, stackClaim.id, stackClaim.kind), { inventory: [{ itemId: 'wood', quantity: 5 }], serverNow: now });
assert.deepEqual(calls.pop(), { name: 'fibula_market_claim', args: { p_claim_id: stackClaim.id } });
let attempts = 0;
const failedClient = { rpc: async () => { attempts += 1; return { data: null, error: { message: 'Baú cheio: libere um espaço.' } }; } };
await assert.rejects(() => claimMarketClaim(failedClient, stackClaim.id, stackClaim.kind), error => error instanceof Error && error.message === 'Baú cheio: libere um espaço.');
assert.equal(attempts, 1, 'resgate não pode repetir RPC');
const mealFullMessage = 'Suas refeições prontas estão cheias: use ou descarte uma refeição e resgate de novo.';
const fullMealsClient = { rpc: async () => ({ data: null, error: { message: mealFullMessage } }) };
await assert.rejects(() => claimMarketClaim(fullMealsClient, mealClaim.id, 'meal'), error => error instanceof Error && error.message === mealFullMessage);
const mealMissingMessage = 'Esta refeição não está mais no seu Baú.';
const missingMealClient = { rpc: async () => ({ data: null, error: { message: mealMissingMessage } }) };
await assert.rejects(() => claimMarketClaim(missingMealClient, mealClaim.id, 'meal'), error => error instanceof Error && error.message === mealMissingMessage);
const malformedClient = { rpc: async () => ({ data: { inventory: [], serverNow: 'invalid' }, error: null }) };
await assert.rejects(() => claimMarketClaim(malformedClient, stackClaim.id), /Resposta do resgate inválida/);

const page = await readFile(new URL('../src/ui/MarketPage.tsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
assert.match(page, /claim\.type === 'item_returned'/);
assert.match(page, /claim\.type === 'item_won'/);
assert.match(page, /claim\.meal\.name/);
assert.match(page, /result\.cooking\) onCookingRefresh\?\.\(result\.cooking\)/);
assert.match(page, /cookingMealEffectsSummary\(claim\.meal\)/);
assert.match(page, /claim\.type === 'coins_sale' \|\| claim\.type === 'coins_refund'/);
assert.match(page, /Itens que voltaram/);
assert.match(page, /value: 'ingrediente', label: 'Ingredientes'/);
assert.match(page, /ingrediente: 'Ingredientes'/);
assert.match(page, /food: 'Food'/);
assert.match(page, /value: 'material', label: 'Material'/);
assert.match(page, /Itens arrematados/);
assert.match(page, /Moedas a receber/);
assert.match(page, /Moedas devolvidas/);
assert.match(page, /Nada para resgatar\./);
assert.match(page, /O Market precisa de internet/);
assert.match(page, /claimsRequestIdRef/);
assert.match(page, /window\.addEventListener\('focus', refreshClaims\)/);
assert.match(page, /acquireMarketActionLock\(actionBusyRef\)/);
assert.match(page, /setClaims\(current => current\.filter/);
assert.match(page, /setClaimErrors\(current => \(\{ \.\.\.current, \[claim\.id\]/);
assert.match(page, /void onWalletRefresh\?\.\(\)/);
assert.match(page, /onClaimEquipmentRefresh\?\.\(claim\.kind\)/);
assert.match(app, /itemId !== 'presente_natal'/);
assert.match(app, /onClaimEquipmentRefresh=/);
assert.doesNotMatch(page, /Taxa|fee/i);
assert.doesNotMatch(page, /notification|notificação|selo no lobby/i);

const claimsCssStart = css.indexOf('/* Market — resgates */');
assert.notEqual(claimsCssStart, -1, 'estilos da aba Resgate precisam existir');
const claimsCssEnd = css.indexOf('/* Baú: refeições prontas', claimsCssStart);
assert.ok(claimsCssEnd > claimsCssStart, 'fim dos estilos de resgates precisa existir antes dos estilos do Baú');
const claimsCss = css.slice(claimsCssStart, claimsCssEnd);
assert.doesNotMatch(claimsCss, /#[0-9a-f]{3,8}|rgba?\(/i, 'novos estilos não podem usar cores cruas');
const tokenStart = css.indexOf('/* L4a — Tokens compartilhados da identidade Royale.');
assert.notEqual(tokenStart, -1, 'tokens reais Royale precisam existir');
const tokenOpen = css.indexOf('{', tokenStart);
const tokenEnd = css.indexOf('}', tokenOpen);
const tokens = Object.fromEntries([...css.slice(tokenOpen + 1, tokenEnd).matchAll(/(--rl-[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)].map(match => [match[1], match[2]]));
const luminance = hex => {
  let value = hex.slice(1);
  if (value.length === 3) value = [...value].map(char => char + char).join('');
  const channels = value.match(/../g).map(part => parseInt(part, 16) / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};
const ratio = (foreground, background) => {
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
for (const [label, foreground, background] of [
  ['texto dos cards', '--rl-text', '--rl-panel-soft'],
  ['ícone do item', '--rl-card-fg', '--rl-card'],
  ['botão Retirar', '--rl-head-fg', '--rl-head'],
  ['mensagem de erro', '--rl-card-fg', '--rl-card'],
]) {
  assert.ok(tokens[foreground] && tokens[background], 'Tokens reais ausentes para ' + label);
  assert.ok(ratio(tokens[foreground], tokens[background]) >= 4.5, label + ' abaixo de 4,5:1');
}

console.log('market-claims: wrappers estritos, RPC sem retry, agrupamento, resgate, atualizações e interface OK.');
