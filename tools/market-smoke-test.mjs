import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { ARMOR_PIECE_SPRITE_NAMES, WEAPON_SPRITE_FILES, armorSpriteUrl, weaponSpriteUrl } from '../src/game/equipmentSprites.ts';
import { INGREDIENT_SPRITE_FILES } from '../src/game/preloadAssets.ts';
import { claimRarityKey, isEquipmentKind, listingRarityKey } from '../src/game/marketRarity.ts';
import {
  getMarketConfig, getMarketListings, createMarketListing, MARKET_CATEGORIES, formatMarketCountdown, getExpiredMarketListingsKey, parseMarketConfig, parseMarketListResult, parseMarketListing,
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
const mealSnapshot = { id: 'meal-ready-1', slot: 'quick', name: 'Sopa de tomate', icon: '🍅', rarity: 'rare',
  effects: { healingPerSecond: 12 }, effectVersion: 7, ingredients: [{ itemId: 'tomato', quantity: 10 }],
  durationSeconds: 1800, herbExtended: false };
const mealListing = { ...base, id: 'listing-meal', kind: 'meal', category: 'food', classKey: null, rarity: 'rare',
  itemId: mealSnapshot.id, quantity: 1, equipment: null, meal: mealSnapshot };
assert.equal(parseMarketListing(mealListing, config.maxPrice).meal.name, 'Sopa de tomate');
assert.throws(() => { const { meal, ...withoutMeal } = mealListing; return parseMarketListing(withoutMeal, config.maxPrice); }, /Anúncio do Market inválido/);
assert.throws(() => parseMarketListing({ ...base, meal: mealSnapshot }, config.maxPrice), /Anúncio do Market inválido/);
assert.throws(() => parseMarketListing({ ...mealListing, equipment: { unexpected: true } }, config.maxPrice), /Anúncio de refeição inválido/);
assert.deepEqual(MARKET_CATEGORIES, ['material', 'ingrediente', 'food', 'nucleo_fechado', 'nucleo_aberto', 'arma', 'capacete', 'peitoral', 'calca', 'bota', 'luva', 'acessorio']);
const expectedIngredientIds = ['wolf_meat', 'chicken_meat', 'tomato', 'cabbage', 'herbs', 'sugarcane', 'potato', 'carrot'];
const marketIngredientIds = Object.keys(INGREDIENT_SPRITE_FILES).filter(key => key !== 'jabuticaba' && key !== 'feather');
assert.deepEqual(marketIngredientIds, expectedIngredientIds, 'ingredientes vendáveis devem corresponder às chaves de INGREDIENT_SPRITE_FILES, exceto jabuticaba e feather');
assert.equal(parseMarketListing(base, config.maxPrice).quantity, 12);
for (const itemId of expectedIngredientIds) {
  const ingredientListing = { ...base, id: `ingredient-${itemId}`, category: 'ingrediente', itemId };
  assert.equal(parseMarketListing(ingredientListing, config.maxPrice).category, 'ingrediente');
  assert.throws(() => parseMarketListing({ ...ingredientListing, category: 'food' }, config.maxPrice), /Categoria incompatível/);
  assert.throws(() => parseMarketListing({ ...ingredientListing, category: 'material' }, config.maxPrice), /Categoria incompatível/);
}
assert.equal(parseMarketListing({ ...base, id: 'feather-1', category: 'material', itemId: 'feather' }, config.maxPrice).category, 'material');
const jabuticabaListing = { ...base, id: 'jabuticaba-1', category: 'food', itemId: 'jabuticaba', quantity: 1 };
assert.equal(parseMarketListing(jabuticabaListing, config.maxPrice).category, 'food');
for (const itemId of ['jabuticaba:normal', 'jabuticaba:rare']) assert.equal(parseMarketListing({ ...jabuticabaListing, itemId }, config.maxPrice).quantity, 1);
for (const category of ['ingrediente', 'material']) assert.throws(() => parseMarketListing({ ...jabuticabaListing, category }, config.maxPrice), /Categoria incompatível/);
assert.throws(() => parseMarketListing({ ...jabuticabaListing, quantity: 2 }, config.maxPrice), /Anúncio do Market inválido/);
for (const itemId of ['meal', 'meal:roasted-meat', 'cooking-meal:stew', 'moeda', 'presente_natal']) {
  assert.throws(() => parseMarketListing({ ...base, id: `meal-${itemId}`, category: 'material', itemId }, config.maxPrice), /Categoria incompatível/);
}
const jabuticabaCreateCalls = [];
const jabuticabaCreateClient = { rpc: async (name, args) => { jabuticabaCreateCalls.push({ name, args }); return { data: { listing: jabuticabaListing, serverNow: config.serverNow }, error: null }; } };
await createMarketListing(jabuticabaCreateClient, { kind: 'stack', itemId: 'jabuticaba', startPrice: 100 });
assert.equal(jabuticabaCreateCalls[0].args.p_packs, 1);
await assert.rejects(() => createMarketListing(jabuticabaCreateClient, { kind: 'stack', itemId: 'jabuticaba', startPrice: 100, packs: 2 }), /Dados do anúncio inválidos/);
await assert.rejects(() => createMarketListing(jabuticabaCreateClient, { kind: 'stack', itemId: 'jabuticaba:rare', startPrice: 100, packs: 0 }), /Dados do anúncio inválidos/);
for (const itemId of ['meal', 'meal:roasted-meat', 'cooking-meal:stew', 'moeda', 'presente_natal']) await assert.rejects(() => createMarketListing(jabuticabaCreateClient, { kind: 'stack', itemId, startPrice: 100 }), /Dados do anúncio inválidos/);
assert.throws(() => parseMarketListing({ ...base, category: 'unknown' }, config.maxPrice), /Anúncio do Market inválido/);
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
  p_scope: 'bidding', p_category: 'arma', p_class_key: 'druida', p_limit: 50, p_offset: 100, p_meals: true,
} }]);
await assert.rejects(() => getMarketListings(fakeClient, { scope: 'browse', category: 'material', classKey: 'druida', limit: 50, offset: 0, maxPrice: config.maxPrice }));
const mealCreateCalls = [];
const mealCreateClient = { rpc: async (name, args) => {
  mealCreateCalls.push({ name, args });
  return { data: { listing: mealListing, serverNow: config.serverNow }, error: null };
} };
await createMarketListing(mealCreateClient, { kind: 'meal', itemId: mealSnapshot.id, startPrice: 100 });
assert.equal(mealCreateCalls[0].args.p_kind, 'meal');
assert.equal(mealCreateCalls[0].args.p_item_id, mealSnapshot.id);
assert.equal(mealCreateCalls[0].args.p_equipment_id, null);
assert.equal(mealCreateCalls[0].args.p_packs, 1);
await assert.rejects(() => createMarketListing(mealCreateClient, { kind: 'meal', itemId: mealSnapshot.id, startPrice: 100, packs: 2 }), /Dados do anúncio inválidos/);

const marketSource = await readFile(new URL('../src/game/market.ts', import.meta.url), 'utf8');
const pageSource = await readFile(new URL('../src/ui/MarketPage.tsx', import.meta.url), 'utf8');
const raritySource = await readFile(new URL('../src/game/marketRarity.ts', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const cssSource = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
const layoutSource = await readFile(new URL('./lobby-duo-layout-check.mjs', import.meta.url), 'utf8');
const marketLayoutSource = await readFile(new URL('./market-layout-playwright.mjs', import.meta.url), 'utf8');
const sideNavSource = await readFile(new URL('../src/ui/SideNav.tsx', import.meta.url), 'utf8');
assert.match(marketSource, /fibula_market_config_get/);
assert.match(marketSource, /fibula_market_list/);
assert.match(marketSource, /p_scope:[\s\S]*p_category:[\s\S]*p_class_key:[\s\S]*p_limit:[\s\S]*p_offset:/);
assert.match(marketSource, /MARKET_SCOPES = \['browse', 'mine', 'bidding'\]/);
assert.match(pageSource, /currentBid \?\? listing\.startPrice/);
assert.match(pageSource, /<PageFrame[\s\S]*?hideHeader[\s\S]*?stateClassName="side-page market-page"/);
assert.match(pageSource, /<SideNav current=\{null\} onLobby=\{onBack\} onOpenPage=\{onOpenSidePage\} \/>/);
assert.doesNotMatch(pageSource, /BackToLobbyButton/);
assert.doesNotMatch(cssSource, /\.side-page\.market-page \.back-to-lobby-button/);
assert.match(pageSource, /onOpenSidePage: \(id: SideNavId\) => void/);
assert.match(sideNavSource, /current: SideNavId \| null/);
assert.match(sideNavSource, /current !== null && SIDE_NAV_ITEMS\.map/);
assert.match(sideNavSource, /side-nav-lobby-only/);
assert.match(sideNavSource, /className=\{`side-nav\$\{current === null \? ' side-nav-lobby-only' : ''\}`\}/);
assert.match(sideNavSource, /<button type="button" className=\{`side-nav-button side-nav-lobby/);
assert.match(sideNavSource, /aria-label="Voltar ao Lobby" onClick=\{onLobby\}>Lobby<\/button>/);
assert.match(cssSource, /\.side-nav\s*\{[\s\S]*position:fixed/);
assert.match(cssSource, /\.side-nav\.side-nav-lobby-only\s*\{[\s\S]*right:max\(8px,env\(safe-area-inset-right\)\)[\s\S]*bottom:max\(8px,env\(safe-area-inset-bottom\)\)/);
assert.match(sideNavSource, /aria-current=\{isActive \? 'page' : undefined\}/);
assert.match(sideNavSource, /if \(!isActive\) onOpenPage\(id\)/);
assert.match(sideNavSource, /side-nav-lobby\$\{current === null \? ' is-inactive' : ''\}/);
assert.match(appSource, /<MarketPage onBack=\{closeGamePage\} onOpenSidePage=\{openSidePage\}/);
assert.match(appSource, /setActiveGameRoute\(\{ page: id \}\)/);
assert.doesNotMatch(pageSource, /<button[^>]*>← Lobby<\/button>/);
assert.match(pageSource, /<div className="market-results-body">[\s\S]*?<footer className="market-pagination">[\s\S]*?<nav className="market-bottom-filters"/);
assert.doesNotMatch(pageSource, /<select/);
assert.doesNotMatch(pageSource, /market-filters ranking-category-tabs|market-class-filters/);
assert.match(pageSource, /aria-label="Filtrar por categoria"/);
assert.match(pageSource, /aria-haspopup="dialog"/);
assert.match(pageSource, /aria-expanded=\{categoryDialogOpen\}/);
assert.match(pageSource, /role="dialog" aria-modal="true" aria-label="Escolher categoria"/);
assert.match(pageSource, /market-category-options/);
assert.match(pageSource, /changeCategory\(option\.value\)/);
assert.match(pageSource, /changeClass\(key\)/);
assert.match(pageSource, /document\.addEventListener\('keydown', onKeyDown\)/);
assert.match(pageSource, /document\.addEventListener\('focusin', onFocusIn\)/);
assert.match(pageSource, /event\.key === 'Escape'/);
assert.match(pageSource, /categoryTriggerRef\.current\?\.focus\(\)/);
assert.match(pageSource, /market-active-filters/);
assert.match(pageSource, /category === 'arma' && classKey/);
const categoryOptionsBlock = pageSource.match(/const CATEGORY_OPTIONS:[\s\S]*?\];/)?.[0] ?? '';
const renderedCategoryOrder = [...categoryOptionsBlock.matchAll(/value: '([^']+)'/g)].map(match => match[1]);
assert.deepEqual(renderedCategoryOrder, ['nucleo_fechado','nucleo_aberto','capacete','peitoral','calca','bota','luva','acessorio','arma','material','ingrediente','food']);
assert.match(categoryOptionsBlock, /value: 'ingrediente', label: 'Ingredientes'/);
assert.match(categoryOptionsBlock, /value: 'food', label: 'Food'/);
assert.ok(categoryOptionsBlock.indexOf("value: 'food'") > categoryOptionsBlock.indexOf("value: 'ingrediente'"));
for (const label of ['Todas','Núcleo fechado','Núcleo aberto','Capacete','Armadura/Peitoral','Calça','Bota','Luva','Acessório','Arma','Material','Ingredientes','Food']) {
  assert.ok(pageSource.includes(label), `Categoria ausente: ${label}`);
}
// Tokens reais compartilhados pelo :root/.side-page; nenhum fallback pode divergir deles.
const sharedTokenStart = cssSource.indexOf('/* L4a — Tokens compartilhados da identidade Royale.');
assert.notEqual(sharedTokenStart, -1, 'tokens compartilhados Royale precisam existir');
const sharedTokenOpen = cssSource.indexOf('{', sharedTokenStart);
const sharedTokenEnd = cssSource.indexOf('}', sharedTokenOpen);
const sharedTokenBlock = cssSource.slice(sharedTokenOpen + 1, sharedTokenEnd);
const marketTokens = Object.fromEntries([...sharedTokenBlock.matchAll(/(--rl-[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)].map(match => [match[1], match[2].toLowerCase()]));
for (const required of ['--rl-bg','--rl-panel','--rl-panel-soft','--rl-card','--rl-card-fg','--rl-card-muted','--rl-border','--rl-text','--rl-head','--rl-head-fg','--rl-gold','--rl-gold-fg','--rl-down']) {
  assert.ok(marketTokens[required], 'Token real ausente: ' + required);
}
const marketCssStart = cssSource.indexOf('.market-');
assert.notEqual(marketCssStart, -1, 'CSS do Market precisa existir');
const marketCssEnd = cssSource.indexOf('/* Baú: refeições prontas', marketCssStart);
assert.ok(marketCssEnd > marketCssStart, 'fim dos estilos do Market precisa existir antes dos estilos do Baú');
const marketCss = cssSource.slice(marketCssStart, marketCssEnd);
const marketCssWithoutTokenFallbacks = marketCss.replace(/var\((--rl-[\w-]+)\s*,\s*(#[0-9a-fA-F]{3,8})\)/g, (full, token, fallback) => {
  assert.equal(fallback.toLowerCase(), marketTokens[token], 'Fallback diferente do token real ' + token);
  return 'var(' + token + ')';
});
const rawMarketColors = marketCssWithoutTokenFallbacks.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? [];
assert.deepEqual(rawMarketColors, [], 'CSS do Market não pode usar cores literais fora de var(--rl-*)');
assert.match(marketCss, /\.market-error[^}]*border[^;]*var\(--rl-down\)/);
assert.doesNotMatch(marketCss, /\.market-offline/);
assert.match(marketCss, /\.market-wallet>div>span\{color:var\(--rl-muted\)/);
assert.match(marketCss, /\.side-page\.market-page \.market-panel\s*\{[\s\S]*?background:var\(--rl-bg\)!important/);
assert.match(marketCss, /\.market-empty strong\{color:var\(--rl-text\)/);
assert.match(marketCss, /\.market-empty p\{margin:0;color:var\(--rl-muted\)/);
assert.match(marketCss, /\.market-pagination span\{color:var\(--rl-text\)/);
assert.match(marketCss, /\.market-listing-price strong\{color:var\(--rl-card-fg\)/);
assert.match(marketCss, /\.market-listing-prices\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)/);
assert.match(marketCss, /\.market-details-dialog\{width:min\(360px,100%\)\}/);
assert.match(marketCss, /\.market-listing-meta b\{color:var\(--rl-card-fg\)/);
assert.match(marketCss, /\.market-wallet>div>strong\{color:var\(--rl-text\)!important\}/);
assert.match(marketCss, /\.market-category-dialog\{[\s\S]*?background:var\(--rl-panel/);
assert.match(marketCss, /\.market-category-backdrop\{[\s\S]*?z-index:1300[\s\S]*?color-mix\(in srgb,var\(--rl-bg\) 78%,transparent\)/);
assert.match(marketCss, /\.market-action-backdrop\{[^}]*background:color-mix\(in srgb,var\(--rl-bg\) 78%,transparent\)/, 'modais de ação usam fundo translúcido');
assert.match(marketCss, /\.market-category-options button\{[^}]*min-height:44px/);
assert.match(marketCss, /\.market-category-trigger\{[^}]*width:44px;height:44px/);
assert.match(marketCss, /\.market-pagination button:disabled\{opacity:\.96/);
assert.match(marketCss, /\.market-refresh:disabled,\.market-pagination button:disabled\{opacity:\.96/);
const contrastRatio = (foreground, background) => {
  const luminance = hex => {
    const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  };
  const a = luminance(foreground), b = luminance(background);
  return Number(((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2));
};
const contrastPairs = [
  ['Cabeçalho do modal', marketTokens['--rl-head-fg'], marketTokens['--rl-head']],
  ['Texto do cartão e input', marketTokens['--rl-card-fg'], marketTokens['--rl-card']],
  ['Texto secundário do cartão', marketTokens['--rl-card-muted'], marketTokens['--rl-card']],
  ['Resumo do item', marketTokens['--rl-text'], marketTokens['--rl-panel-soft']],
  ['Botão primário', marketTokens['--rl-gold-fg'], marketTokens['--rl-gold']],
  ['Aviso de erro', marketTokens['--rl-down'], marketTokens['--rl-card']],
];
for (const [element, foreground, background] of contrastPairs) {
  const ratio = contrastRatio(foreground, background);
  assert.ok(ratio >= 4.5, `${element}: contraste ${ratio}:1 abaixo de 4,5:1`);
}

assert.match(cssSource, /\.side-page\.market-page\s*\{[\s\S]*?background:var\(--rl-bg\)!important/);
assert.match(cssSource, /\.side-page\.market-page \.station-page-content,[\s\S]*?\.side-page\.market-page \.side-page-content\s*\{[\s\S]*?background:var\(--rl-bg\)!important[\s\S]*?color:var\(--rl-text\)!important/);
assert.match(cssSource, /\.side-page\.market-page \.market-results-body\s*\{[\s\S]*?overflow-y:auto/);
assert.match(cssSource, /\.side-page\.market-page \.market-bottom-filters\s*\{[\s\S]*?position:fixed[\s\S]*?bottom:calc\(var\(--side-nav-clearance\) \+ 6px\)/);
assert.match(cssSource, /\.market-claims-body\{display:flex;flex:1 1 auto;[\s\S]*?overflow:auto/);
assert.match(cssSource, /\.side-page\.market-page \.market-scope-tabs\s*\{[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
assert.match(cssSource, /@media\(orientation:landscape\) and \(max-height:520px\)/);
assert.match(cssSource, /padding:[^;]*var\(--side-nav-clearance\)/);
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
assert.match(pageSource, /Seu lance é o maior/);
assert.match(pageSource, /Inicial: <strong>\{formatCoins\(listing\.startPrice\)\}/);
assert.match(pageSource, /Atual: <strong>\{hasBids \?/);
assert.match(pageSource, /Expira em/);
assert.match(pageSource, /detailsTarget/);
assert.match(pageSource, /Detalhes do anúncio/);
assert.doesNotMatch(pageSource, /crafted_by|craftedBy/);
assert.doesNotMatch(pageSource, /\.sort\s*\(/, 'MarketPage não deve reordenar anúncios no cliente');
const listingCardSource = pageSource.slice(pageSource.indexOf('function ListingCard'), pageSource.indexOf('type Props'));
assert.doesNotMatch(listingCardSource, /market-listing-details/);
assert.match(pageSource, /listingDetails\(detailsListing\)\.map/, 'modal lista os detalhes do anúncio atualizado');
assert.match(pageSource, /detailsListing && <div className="market-action-backdrop"[\s\S]*?detailsListing\.bidCount/, 'modal usa o anúncio atualizado da lista');
assert.doesNotMatch(pageSource, /bidTarget/, 'o lance usa o modal de detalhes, sem estado separado');
assert.match(pageSource, /aria-label="Detalhes do anúncio"/, 'o modal unificado mantém o rótulo de detalhes');
assert.doesNotMatch(pageSource, /aria-label="Dar lance"/, 'não existe modal separado de lance');
assert.match(pageSource, /detailsListing\.isHighBidder \? <p>Seu lance é o maior<\/p>/, 'maior lance aparece dentro do modal unificado');
assert.match(pageSource, /detailsListing\.bidCount > 0 \? 'Cobrir lance' : 'Dar lance'/, 'o botão muda conforme a existência de lances');
assert.match(pageSource, /onBid=\{item => \{ setDetailsTarget\(item\); setBidAmount\(String\(item\.currentBid === null \? item\.startPrice : item\.currentBid \+ \(config\?\.minIncrement \?\? 1\)\)\)/, 'Dar lance no card abre o modal unificado com o mínimo');
assert.match(pageSource, /onDetails=\{item => \{ setDetailsTarget\(item\); setBidAmount\(String\(item\.currentBid === null \? item\.startPrice : item\.currentBid \+ \(config\?\.minIncrement \?\? 1\)\)\)/, 'Detalhes abre o modal com o valor mínimo preenchido');
assert.match(pageSource, /getMarketMinimumBid\(detailsListing/);
assert.match(pageSource, /isMarketBidAmountValid\(parsedBidAmount, detailsListing, coinCount, config\)/);
assert.match(pageSource, /setDetailsTarget\(null\); setBidAmount\(''\)/, 'lance concluído fecha o modal unificado');
assert.match(pageSource, /disabled=\{actionBusy\} onClick=\{\(\) => setDetailsTarget\(null\)\}>×/);
assert.match(pageSource, /event\.target === event\.currentTarget && !actionBusy\) setDetailsTarget\(null\)/);
assert.match(pageSource, /listingRarityKey\(listing\)/);
assert.match(pageSource, /data-rarity=\{listingRarityKey\(detailsListing\)\}/);
assert.match(pageSource, /data-rarity=\{claimRarityKey\(claim\)\}/);
assert.ok(pageSource.includes("import { inventoryItemIcon, itemLabel, itemRarityKey, rarityGlowStyle } from '../game/itemPresentation';"));
assert.ok(pageSource.includes("import { claimRarityKey as claimRarityKeyOf, listingRarityKey as listingRarityKeyOf } from '../game/marketRarity';"));
assert.ok(pageSource.includes('const listingRarityKey = (listing: MarketListing) => listingRarityKeyOf(listing, itemRarityKey);'));
assert.ok(pageSource.includes('const claimRarityKey = (claim: MarketClaim) => claimRarityKeyOf(claim, itemRarityKey);'));
assert.ok(pageSource.includes('const listingGlowStyle = (listing: MarketListing) => rarityGlowStyle(listingRarityKey(listing));'));
assert.ok(pageSource.includes('className="market-listing-icon" data-rarity={listingRarityKey(listing)}'), 'card do anúncio expõe a chave de raridade no ícone');
assert.ok(pageSource.includes('const iconStyle = listingGlowStyle(listing);') && pageSource.includes('data-rarity={listingRarityKey(listing)} style={iconStyle}'), 'card usa o brilho derivado da mesma chave de raridade');
assert.ok(pageSource.includes('style={listingGlowStyle(detailsListing)}'), 'modal usa o brilho derivado da mesma chave de raridade');
assert.doesNotMatch(pageSource, /itemRarityGlow/, 'MarketPage não calcula brilho por item_id diretamente');
assert.ok(raritySource.includes('if (isEquipmentKind(listing.kind)) return normalizeRarityKey(listing.rarity ?? listing.equipment?.rarity);'));
assert.ok(raritySource.includes('if (isEquipmentKind(claim.kind)) return normalizeRarityKey(claim.equipment?.rarity);'));
const listingEquipmentOrder = raritySource.indexOf('if (isEquipmentKind(listing.kind))');
const listingItemOrder = raritySource.indexOf('if (listing.itemId)');
const claimEquipmentOrder = raritySource.indexOf('if (isEquipmentKind(claim.kind))');
const claimItemOrder = raritySource.indexOf('if (claim.itemId)');
assert.ok(listingEquipmentOrder >= 0 && listingItemOrder > listingEquipmentOrder, 'listingRarityKey verifica equipamento antes de itemRarityKey/itemId');
assert.ok(claimEquipmentOrder >= 0 && claimItemOrder > claimEquipmentOrder, 'claimRarityKey verifica equipamento antes de itemRarityKey/itemId');


const stubItemRarity = itemId => {
  const r = itemId.split(':')[1];
  return ['common','uncommon','rare','legendary'].includes(r) ? r : 'normal';
};
const weaponRarityFixture = { kind: 'weapon', itemId: 'arco', rarity: 'common', equipment: { rarity: 'common' } };
const armorRarityFixture = { kind: 'armor', itemId: 'luva', rarity: 'uncommon' };
const normalStackFixture = { kind: 'stack', itemId: 'wood', rarity: 'normal' };
const rareStackFixture = { kind: 'stack', itemId: 'wood:rare' };
const legendaryMealFixture = { kind: 'meal', itemId: 'meal-ready-1', meal: { rarity: 'legendary' } };
assert.equal(isEquipmentKind('weapon'), true);
assert.equal(isEquipmentKind('armor'), true);
assert.equal(isEquipmentKind('accessory'), true);
assert.equal(isEquipmentKind('stack'), false);
assert.equal(listingRarityKey(weaponRarityFixture, stubItemRarity), 'common', 'item_id preenchido com modelo não pode sobrescrever raridade de arma');
assert.equal(listingRarityKey(armorRarityFixture, stubItemRarity), 'uncommon', 'item_id preenchido com modelo não pode sobrescrever raridade de armadura');
assert.equal(listingRarityKey(normalStackFixture, stubItemRarity), 'normal');
assert.equal(listingRarityKey(rareStackFixture, stubItemRarity), 'rare');
assert.equal(listingRarityKey(legendaryMealFixture, stubItemRarity), 'legendary');
assert.equal(listingRarityKey({ kind: 'stack', itemId: 'wood', rarity: null }, stubItemRarity), 'normal');
assert.equal(listingRarityKey({ kind: 'stack', itemId: null, rarity: 'invalid' }, stubItemRarity), 'normal');
assert.equal(claimRarityKey({ kind: 'weapon', itemId: 'arco', equipment: { rarity: 'common' } }, stubItemRarity), 'common');
assert.equal(claimRarityKey({ kind: 'armor', itemId: 'luva', equipment: { rarity: 'uncommon' } }, stubItemRarity), 'uncommon');
assert.equal(claimRarityKey({ kind: 'stack', itemId: 'wood' }, stubItemRarity), 'normal');
assert.equal(claimRarityKey({ kind: 'stack', itemId: 'wood:rare' }, stubItemRarity), 'rare');
assert.equal(claimRarityKey({ kind: 'meal', itemId: 'meal-ready-1', meal: { rarity: 'legendary' } }, stubItemRarity), 'legendary');
assert.equal(claimRarityKey({ kind: 'stack', itemId: 'wood', equipment: null }, stubItemRarity), 'normal');
assert.match(pageSource, /const listingGlowStyle = \(listing: MarketListing\) => rarityGlowStyle\(listingRarityKey\(listing\)\)/, 'brilho do Market usa a mesma chave de raridade na camada UI');
for (const [rarity, token] of [['normal','--rl-border'],['common','--rl-f-common'],['uncommon','--rl-f-uncommon'],['rare','--rl-f-rare'],['legendary','--rl-f-legend']]) {
  assert.ok(marketCss.includes('border-width:2px!important;border-style:solid!important;border-color:var(' + token + ')!important'), 'borda da raridade ' + rarity + ' usa o token correto');
}
assert.match(marketCss, /\.market-claim-icon\{[^}]*border:2px solid var\(--rl-border\)/, 'ícone do Resgate recebe borda base');

for (const rarity of ['normal','common','uncommon','rare','legendary']) {
  assert.ok(marketCss.includes('.market-listing-icon[data-rarity="' + rarity + '"]'), 'ícone do anúncio precisa ter borda para raridade ' + rarity);
  assert.ok(marketCss.includes('.market-claim-icon[data-rarity="' + rarity + '"]'), 'ícone do resgate precisa ter borda para raridade ' + rarity);
}
assert.match(pageSource, /listing\.quantity > 1/, 'quantidade só acompanha o nome quando maior que um');
assert.match(pageSource, /detailsListing\.kind === 'meal' \? '1 refeição'/, 'refeição continua identificada como uma refeição');
assert.match(pageSource, /listingDetails\(listing\)\.length > 0 \|\| Boolean\(listing\.classKey\)/, 'Detalhes só aparece quando há detalhes ou classe');
assert.match(pageSource, /detailsTarget && !listings\.some\(listing => listing\.id === detailsTarget\.id\)/, 'modal fecha quando o anúncio sai da lista');
assert.match(pageSource, /Termina em/);
assert.match(pageSource, /O Market precisa de internet/);
assert.match(pageSource, /listingGlowStyle/);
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
for (const viewport of ['width: 360, height: 640','width: 390, height: 844','width: 412, height: 915','width: 800, height: 360']) assert.ok(marketLayoutSource.includes(viewport), 'Auditoria Market sem viewport '+viewport);
assert.match(marketLayoutSource, /market-category-trigger/);
assert.match(marketLayoutSource, /\.side-nav/);
assert.match(marketLayoutSource, /market-side-nav/);
assert.match(marketLayoutSource, /artifacts\/market-side-nav/);
assert.match(marketLayoutSource, /tabsAboveSide/);
assert.match(marketLayoutSource, /paginationAboveTabs/);
assert.match(marketLayoutSource, /categoryAboveTabs/);
assert.match(layoutSource, /main-css-local-server/);
assert.ok(MARKET_CATEGORIES_TEST_GUARD());
function MARKET_CATEGORIES_TEST_GUARD() { return marketSource.includes("'nucleo_fechado'") && marketSource.includes("'acessorio'"); }

assert.equal(weaponSpriteUrl('espada'), '/assets/weapons/sword-stone.png');
assert.equal(weaponSpriteUrl('arco'), '/assets/weapons/arch-stone.png');
assert.equal(weaponSpriteUrl('cajado'), '/assets/weapons/staff-stone.png');
assert.equal(weaponSpriteUrl('bastao'), '/assets/weapons/rod-nature.png');
assert.equal(armorSpriteUrl('couro', 'capacete'), '/assets/armors/zeryn-helmet.png');
assert.equal(armorSpriteUrl('bronze', 'luva'), '/assets/armors/vark-gloves.png');
assert.deepEqual(ARMOR_PIECE_SPRITE_NAMES, {
  capacete: 'helmet', peitoral: 'chest', calca: 'leggs', bota: 'boots', luva: 'gloves',
});
for (const [piece, spriteName] of Object.entries(ARMOR_PIECE_SPRITE_NAMES)) {
  assert.equal(armorSpriteUrl('couro', piece), '/assets/armors/zeryn-' + spriteName + '.png');
  assert.equal(armorSpriteUrl('bronze', piece), '/assets/armors/vark-' + spriteName + '.png');
}
for (const file of Object.values(WEAPON_SPRITE_FILES)) {
  assert.ok(existsSync(new URL('../public/assets/weapons/' + file, import.meta.url)), 'PNG de arma ausente: ' + file);
}
for (const piece of Object.values(ARMOR_PIECE_SPRITE_NAMES)) {
  for (const family of ['zeryn', 'vark']) {
    const file = family + '-' + piece + '.png';
    assert.ok(existsSync(new URL('../public/assets/armors/' + file, import.meta.url)), 'PNG de armadura ausente: ' + file);
  }
}
const formatNumberBody = pageSource.match(/function formatMarketNumber\(value: number\): string \{([\s\S]*?)\n\}/)?.[1];
assert.ok(formatNumberBody, 'formatMarketNumber precisa existir no MarketPage');
const formatMarketNumber = new Function('value', formatNumberBody);
for (const [value, expected] of [
  [0.343286278226019, '0.34'],
  [0.353590665575026, '0.35'],
  [8.058, '8.06'],
  [6.997, '7'],
  [3, '3'],
  [0.5, '0.5'],
  [-0, '0'],
]) assert.equal(formatMarketNumber(value), expected, 'arredondamento de ' + value);
assert.match(pageSource, /equipmentIcon\(listing\.equipment, listing\.kind\)/, 'ícone da listagem deve usar o helper compartilhado');
assert.match(pageSource, /equipmentIcon\(claim\.equipment, claim\.kind\)/, 'ícone do resgate deve usar o helper compartilhado');
const equipmentIconSource = pageSource.match(/function equipmentIcon\([\s\S]*?\n\}/)?.[0] ?? '';
assert.match(equipmentIconSource, /weaponSpriteUrl\(equipment\.model\)/);
assert.match(equipmentIconSource, /armorSpriteUrl\(equipment\.type, equipment\.piece\)/);
assert.match(equipmentIconSource, /💍/, 'acessório deve continuar com emoji');
assert.match(pageSource, /formatMarketNumber\(attribute\.value\)/, 'atributos devem ser arredondados somente na exibição');
assert.match(pageSource, /Dano \$\{formatMarketNumber\(equipment\.damage\)\}/, 'dano deve ser arredondado na exibição');

console.log('Market smoke test: schema estrito, filtros/RPC somente leitura, modal, acessibilidade e contraste >= 4,5:1 passaram.');
console.log('Contrastes Market (elemento -> cor do texto -> cor do fundo -> contraste):');
for (const [element, foreground, background] of contrastPairs) console.log(`- ${element} -> ${foreground} -> ${background} -> ${contrastRatio(foreground, background)}:1`);
