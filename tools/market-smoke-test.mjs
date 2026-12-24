import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  getMarketConfig, getMarketListings, MARKET_CATEGORIES, formatMarketCountdown, parseMarketConfig, parseMarketListResult, parseMarketListing,
} from '../src/game/market.ts';

const config = {
  lotSize: 20, maxActiveListings: 5, listingDays: 7, auctionHours: 24,
  minIncrement: 10, feePct: 5, maxPrice: 1_000_000, serverNow: '2026-12-23T12:00:00.000Z',
};
const base = {
  id: 'listing-1', kind: 'stack', category: 'material', classKey: null, rarity: 'common',
  itemId: 'wood', quantity: 12, equipment: null, startPrice: 100, currentBid: null,
  bidCount: 0, createdAt: '2026-12-23T10:00:00.000Z', expiresAt: '2026-12-30T10:00:00.000Z',
  endsAt: null, status: 'active', isMine: false, isHighBidder: false,
};
assert.deepEqual(parseMarketConfig(config), config);
assert.deepEqual(MARKET_CATEGORIES, ['material', 'nucleo_fechado', 'nucleo_aberto', 'arma', 'capacete', 'peitoral', 'calca', 'bota', 'luva', 'acessorio']);
assert.equal(parseMarketListing(base, config.maxPrice).quantity, 12);
const weaponListing = {
  ...base, id: 'weapon-1', kind: 'weapon', category: 'arma', classKey: 'druida', rarity: 'rare',
  itemId: null, quantity: 1, equipment: {
    id: 'weapon-e1', model: 'bastao', rarity: 'rare', tier: 2, damage: 55, surp: true,
    core_surp: false, core_affinity: 'natureza', attributes: [{ key: 'inteligencia', value: 4 }],
    crafted_by: null, created_at: '2026-12-23T10:00:00.000Z',
  }, startPrice: 300, currentBid: 400, bidCount: 2, expiresAt: null,
  endsAt: '2026-12-23T13:00:00.000Z', isHighBidder: true,
};
assert.equal(parseMarketListing(weaponListing, config.maxPrice).equipment.model, 'bastao');
const armorListing = {
  ...base, id: 'armor-1', kind: 'armor', category: 'calca', rarity: 'rare', itemId: null,
  quantity: 1, equipment: {
    id: 'armor-e1', piece: 'calca', type: 'couro', rarity: 'rare', stars: 3, surp: false,
    attributes: [{ key: 'vida', value: 5 }], lining: 'linho', lining_value: 2,
    crafted_by: null, created_at: '2026-12-23T10:00:00.000Z',
  },
};
assert.equal(parseMarketListing(armorListing, config.maxPrice).equipment.piece, 'calca');
const accessoryListing = {
  ...base, id: 'accessory-1', kind: 'accessory', category: 'acessorio', rarity: 'common', itemId: null,
  quantity: 1, equipment: {
    id: 'accessory-e1', type: 'colar', rarity: 'common', metal: 'ferro', stars: 2, surp: true,
    attributes: [{ key: 'vida', value: 2 }, { key: 'armadura', value: 1 }],
    lining: 'linho', crafted_by: null, created_at: '2026-12-23T10:00:00.000Z',
  },
};
assert.equal(parseMarketListing(accessoryListing, config.maxPrice).equipment.type, 'colar');
assert.throws(() => parseMarketListing({ ...armorListing, equipment: { ...armorListing.equipment, piece: 'leggings' } }, config.maxPrice));

assert.throws(() => parseMarketListing({ ...weaponListing, equipment: { ...weaponListing.equipment, model: 'invalid' } }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...weaponListing, classKey: 'guerreiro' }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...armorListing, category: 'bota' }, config.maxPrice));

assert.deepEqual(parseMarketListResult({ listings: [base], serverNow: config.serverNow }, config.maxPrice, 50).listings.map(item => item.id), ['listing-1']);
assert.equal(formatMarketCountdown('2026-12-23T12:00:05.000Z', Date.parse(config.serverNow)), '5s');
assert.equal(formatMarketCountdown('2026-12-29T17:00:00.000Z', Date.parse(config.serverNow)), '6d 5h');
assert.equal(formatMarketCountdown('2026-12-23T11:59:59.000Z', Date.parse(config.serverNow)), 'Encerrado');
assert.throws(() => parseMarketConfig({ ...config, feePct: 101 }));
assert.throws(() => parseMarketConfig({ ...config, extra: true }));
assert.throws(() => parseMarketListing({ ...base, kind: 'unknown' }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, category: 'arma' }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, quantity: 0 }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, quantity: 1.5 }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, startPrice: 0 }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, startPrice: config.maxPrice + 1 }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, currentBid: 99 }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, status: 'cancelled' }, config.maxPrice));
assert.throws(() => parseMarketListing({ ...base, seller: 'private-user-id' }, config.maxPrice));
assert.throws(() => parseMarketListResult({ listings: [base, base], serverNow: config.serverNow }, config.maxPrice, 1));

const rpcCalls = [];
const fakeClient = { rpc: async (name, args) => {
  rpcCalls.push({ name, args });
  return { data: { listings: [base], serverNow: config.serverNow }, error: null };
} };
await getMarketConfig({ rpc: async name => { rpcCalls.push({ name, args: undefined }); return { data: config, error: null }; } });
assert.deepEqual(rpcCalls, [{ name: 'fibula_market_config_get', args: undefined }]);
rpcCalls.length = 0;
await getMarketListings(fakeClient, { scope: 'bidding', category: 'arma', classKey: 'druida', limit: 50, offset: 100, maxPrice: config.maxPrice });
assert.deepEqual(rpcCalls, [{ name: 'fibula_market_list', args: {
  p_scope: 'bidding', p_category: 'arma', p_class_key: 'druida', p_limit: 50, p_offset: 100,
} }]);
await assert.rejects(() => getMarketListings(fakeClient, { scope: 'browse', category: 'material', classKey: 'druida', limit: 50, offset: 0, maxPrice: config.maxPrice }));

const marketSource = await readFile(new URL('../src/game/market.ts', import.meta.url), 'utf8');
const pageSource = await readFile(new URL('../src/ui/MarketPage.tsx', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const cssSource = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
assert.match(marketSource, /fibula_market_config_get/);
assert.match(marketSource, /fibula_market_list/);
assert.match(marketSource, /p_scope:[\s\S]*p_category:[\s\S]*p_class_key:[\s\S]*p_limit:[\s\S]*p_offset:/);
assert.match(marketSource, /MARKET_SCOPES = \['browse', 'mine', 'bidding'\]/);
assert.match(pageSource, /currentBid \?\? listing\.startPrice/);
assert.match(pageSource, /serverOffset/);
assert.match(pageSource, /PAGE_SIZE = 50/);
assert.match(pageSource, /Seu lance é o melhor/);
assert.match(pageSource, /Lance inicial: \\${formatCoins\\(price\\)} 🪙/);
assert.match(pageSource, /Melhor lance: \\${formatCoins\\(price\\)} 🪙/);
assert.match(pageSource, /Sem lances · expira em/);
assert.match(pageSource, /Termina em/);
assert.match(pageSource, /Melhor lance/);
assert.match(pageSource, /O Market precisa de internet/);
assert.match(pageSource, /itemRarityGlow/);
assert.match(pageSource, /listingDetails/);
assert.match(pageSource, /Bastão da Natureza/);
assert.doesNotMatch(pageSource, /\.rpc\(['"]fibula_market_(?:create|bid|cancel|claim)/);
assert.doesNotMatch(pageSource, /setListings\([\s\S]*sort\(/);
assert.match(appSource, /lobby-market-trigger/);
assert.match(cssSource, /top:calc\(41% \+ 78px\)!important/);
assert.match(cssSource, /top:calc\(37% \+ 69px\)!important/);
assert.match(cssSource, /top:calc\(max\(8px,env\(safe-area-inset-top\)\) \+ 56px\)!important/);
assert.match(cssSource, /top:calc\(41% \+ 86px\)!important/);
assert.ok(MARKET_CATEGORIES_TEST_GUARD());
function MARKET_CATEGORIES_TEST_GUARD() { return marketSource.includes("'nucleo_fechado'") && marketSource.includes("'acessorio'"); }
console.log('Market smoke test: schema estrito, filtros/RPC somente leitura, cards, paginação e countdown passaram.');
