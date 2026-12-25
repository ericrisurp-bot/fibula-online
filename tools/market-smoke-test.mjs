import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  getMarketConfig, getMarketListings, MARKET_CATEGORIES, formatMarketCountdown, getExpiredMarketListingsKey, parseMarketConfig, parseMarketListResult, parseMarketListing,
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
assert.equal(getExpiredMarketListingsKey([base], Date.parse('2026-12-23T11:59:59.000Z')), null);
const expiredKey = getExpiredMarketListingsKey([base], Date.parse('2026-12-30T10:00:00.000Z'));
assert.equal(expiredKey, 'listing-1:2026-12-30T10:00:00.000Z');
assert.equal(getExpiredMarketListingsKey([base], Date.parse('2026-12-30T10:00:01.000Z')), expiredKey, 'a listing that stays expired must keep one stable refresh key');
assert.equal(getExpiredMarketListingsKey([{ ...base, id: 'listing-2' }, base], Date.parse('2026-12-30T10:00:00.000Z')), 'listing-1:2026-12-30T10:00:00.000Z|listing-2:2026-12-30T10:00:00.000Z');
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
const layoutSource = await readFile(new URL('./lobby-duo-layout-check.mjs', import.meta.url), 'utf8');
assert.match(marketSource, /fibula_market_config_get/);
assert.match(marketSource, /fibula_market_list/);
assert.match(marketSource, /p_scope:[\s\S]*p_category:[\s\S]*p_class_key:[\s\S]*p_limit:[\s\S]*p_offset:/);
assert.match(marketSource, /MARKET_SCOPES = \['browse', 'mine', 'bidding'\]/);
assert.match(pageSource, /currentBid \?\? listing\.startPrice/);
assert.match(pageSource, /<PageFrame[\s\S]*?hideHeader[\s\S]*?stateClassName="side-page market-page"/);
assert.match(pageSource, /<BackToLobbyButton onClick=\{onBack\} \/>/);
assert.doesNotMatch(pageSource, /<button[^>]*>← Lobby<\/button>/);
assert.match(pageSource, /<div className="market-results-body">[\s\S]*?<footer className="market-pagination">[\s\S]*?<nav className="market-bottom-filters"/);
assert.doesNotMatch(pageSource, /<select/);
assert.match(pageSource, /className="market-filters ranking-category-tabs"/);
// O CSS do Market herda a paleta Royale do Ranking; somente moeda/raridade podem manter cores literais.
const marketCssStart = cssSource.indexOf('.market-');
assert.notEqual(marketCssStart, -1, 'CSS do Market precisa existir');
const marketCss = cssSource.slice(marketCssStart);
const MARKET_ALLOWED_COLOR_LITERALS = new Set([
  '#ffe3a0', // dourado histórico de moeda; preferir --rl-gold quando declarado no CSS
  '#5fe08f', '#6db3ff', '#c995ff', '#ffaa4d', // raridades de itemPresentation
]);
const marketColorLiterals = marketCss.match(/#[0-9a-fA-F]{3,8}\\b|rgba?\\([^)]*\\)/g) ?? [];
assert.deepEqual(
  marketColorLiterals.filter(color => !MARKET_ALLOWED_COLOR_LITERALS.has(color.toLowerCase())),
  [],
  'CSS do Market não pode introduzir cores literais fora da allowlist explícita de moeda/raridade',
);
assert.match(marketCss, /\.market-error[^}]*border[^;]*var\\(--rl-down\\)/);
assert.doesNotMatch(marketCss, /\.market-offline/);

assert.match(cssSource, /\.side-page\.market-page\s*\{[\s\S]*?background:var\(--rl-bg\)!important/);
assert.match(cssSource, /\.side-page\.market-page \.station-page-content,[\s\S]*?\.side-page\.market-page \.side-page-content\s*\{[\s\S]*?background:var\(--rl-bg\)!important[\s\S]*?color:var\(--rl-text\)!important/);
assert.match(cssSource, /\.side-page\.market-page \.market-results-body\s*\{[\s\S]*?overflow-y:auto/);
assert.match(cssSource, /@media\(orientation:landscape\) and \(max-height:520px\)/);
assert.match(cssSource, /var\(--back-button-clearance\)/);
assert.match(cssSource, /env\(safe-area-inset-bottom\)/);
assert.match(pageSource, /serverOffset/);
assert.match(pageSource, /const requestId = \+\+listingsRequestIdRef\.current/);
assert.match(pageSource, /listingsRequestIdRef\.current === requestId/);
assert.match(pageSource, /listingsRequestIdRef\.current \+= 1/);
assert.match(pageSource, /if \(isLatestRequest\(\)\) \{\s*setListings/);
assert.match(pageSource, /if \(isLatestRequest\(\)\) setError/);
assert.match(pageSource, /if \(isLatestRequest\(\)\) \{\s*setLoading/);
assert.match(pageSource, /expiryRefreshInFlightRef\.current/);
assert.match(pageSource, /lastExpiryRefreshKeyRef\.current === expiredListingsKey/);
assert.match(pageSource, /void loadListings\(true\)\.finally/);
assert.match(pageSource, /PAGE_SIZE = 50/);
assert.match(pageSource, /Seu lance é o melhor/);
assert.ok(pageSource.includes('Lance inicial: ${formatCoins(price)} 🪙'));
assert.ok(pageSource.includes('Melhor lance: ${formatCoins(price)} 🪙'));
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
const lobbyRouteLists = [...appSource.matchAll(/\['classes', 'status', 'arsenal', 'amigos', 'bau', 'jogador', 'ranking'[^\]]*\]\.includes\(activeGameRoute\.page\)/g)];
assert.equal(lobbyRouteLists.length, 3, 'App deve manter exatamente as três listas de páginas com backdrop');
for (const list of lobbyRouteLists) assert.match(list[0], /'market'/, 'market precisa estar nas três listas de backdrop');
assert.doesNotMatch(pageSource, /market-rules|Taxa|fee_pct|market-readonly-note|somente para consulta/i);
assert.doesNotMatch(cssSource, /market-rules|market-readonly-note|market-offline|market-listing-start/);
assert.match(layoutSource, /width: 640, height: 360/);
assert.match(layoutSource, /width: 1280, height: 500/);
assert.match(layoutSource, /const viewports = \[\s*\{ width: 640, height: 360 \},[\s\S]*\{ width: 1280, height: 500 \},\s*\];/);
assert.doesNotMatch(layoutSource, /width: 360, height: 640|width: 1280, height: 720/);
assert.match(layoutSource, /\.lobby-menu-trigger,\.lobby-release-button/);
assert.match(layoutSource, /area\.toFixed\(2\)/);
assert.match(cssSource, /top:calc\(41% \+ 78px\)!important/);
assert.match(cssSource, /top:calc\(37% \+ 69px\)!important/);
assert.match(cssSource, /top:calc\(max\(8px,env\(safe-area-inset-top\)\) \+ 56px\)!important/);
assert.match(cssSource, /top:calc\(max\(8px,env\(safe-area-inset-top\)\) \+ 76px\)!important/);
assert.match(cssSource, /top:calc\(max\(8px,env\(safe-area-inset-top\)\) \+ 80px\)!important/);
assert.match(cssSource, /right:calc\(max\(10px,env\(safe-area-inset-right\)\) \+ 42px \+ 8px\)!important/);
assert.match(layoutSource, /if \(overlap\.area > 0\)/);
assert.match(layoutSource, /Market: botão totalmente dentro do viewport/);
assert.match(layoutSource, /\.lobby-menu-trigger,\.lobby-release-button/);
assert.match(layoutSource, /width: 800, height: 360/);
assert.match(layoutSource, /width: 667, height: 375/);
assert.match(layoutSource, /width: 844, height: 390/);
assert.match(layoutSource, /width: 932, height: 430/);
assert.match(layoutSource, /Market: botão totalmente dentro do viewport/);
assert.match(layoutSource, /lobbyButtonRects/);
assert.match(layoutSource, /rankingMenuOverlapArea/);
assert.match(layoutSource, /FIBULA_LAYOUT_SKIP_MARKET/);
assert.match(layoutSource, /main-css-local-server/);
assert.ok(MARKET_CATEGORIES_TEST_GUARD());
function MARKET_CATEGORIES_TEST_GUARD() { return marketSource.includes("'nucleo_fechado'") && marketSource.includes("'acessorio'"); }
console.log('Market smoke test: schema estrito, filtros/RPC somente leitura, cards, paginação e countdown passaram.');
