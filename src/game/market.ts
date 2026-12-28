import type { SupabaseClient } from '@supabase/supabase-js';
import { parseCookingMealSnapshot } from './cookingMealSchema';
import { parseCookingServerState, type CookingMeal, type CookingServerState } from './cooking';

export const MARKET_SELLING_ENABLED = true;
export const MARKET_MAX_PACKS = 10;
export const getMarketMaxPacks = (quantity: number): number => Math.min(MARKET_MAX_PACKS, Math.floor(quantity / 5));
export const getMarketSellButtonLabel = () => 'Vender no Market';

export const MARKET_SCOPES = ['browse', 'mine', 'bidding'] as const;
export type MarketScope = typeof MARKET_SCOPES[number];

export const MARKET_CATEGORIES = [
  'material', 'ingrediente', 'food', 'nucleo_fechado', 'nucleo_aberto', 'arma',
  'capacete', 'peitoral', 'calca', 'bota', 'luva', 'acessorio',
] as const;
export type MarketCategory = typeof MARKET_CATEGORIES[number];

export const MARKET_CLASSES = ['guerreiro', 'mago', 'arqueiro', 'druida'] as const;
export type MarketClassKey = typeof MARKET_CLASSES[number];
export type MarketRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' | null;
export type MarketKind = 'stack' | 'rcore' | 'weapon' | 'armor' | 'accessory' | 'meal';

export type MarketAttribute = { key: string; value: number };
export type MarketWeapon = {
  id: string; model: 'espada' | 'arco' | 'cajado' | 'bastao'; rarity: Exclude<MarketRarity, null>;
  tier: 1 | 2; damage: number; surp: boolean; core_surp: boolean;
  core_affinity: 'dano' | 'natureza' | null; attributes: MarketAttribute[];
  crafted_by: string | null; created_at: string;
};
export type MarketArmor = {
  id: string; piece: 'capacete' | 'peitoral' | 'calca' | 'bota' | 'luva';
  type: 'couro' | 'bronze'; rarity: Exclude<MarketRarity, null>; stars: number; surp: boolean;
  attributes: MarketAttribute[]; lining: 'algodao' | 'linho' | 'couro_refinado'; lining_value: number;
  crafted_by: string | null; created_at: string;
};
export type MarketAccessory = {
  id: string; type: 'colar' | 'pulseira' | 'cinto'; rarity: Exclude<MarketRarity, null>; metal: 'bronze' | 'ferro';
  stars: number; surp: boolean; attributes: MarketAttribute[]; lining: 'linho' | 'couro_refinado';
  crafted_by: string | null; created_at: string;
};
export type MarketEquipment = MarketWeapon | MarketArmor | MarketAccessory;

export type MarketListing = {
  id: string;
  kind: MarketKind;
  category: MarketCategory;
  classKey: MarketClassKey | null;
  rarity: MarketRarity;
  itemId: string | null;
  quantity: number;
  equipment: MarketEquipment | null;
  meal?: CookingMeal;
  startPrice: number;
  currentBid: number | null;
  bidCount: number;
  createdAt: string;
  expiresAt: string | null;
  endsAt: string | null;
  status: 'active';
  isMine: boolean;
  isHighBidder: boolean;
};

export type MarketConfig = {
  lotSize: number;
  maxActiveListings: number;
  listingDays: number;
  auctionHours: number;
  minIncrement: number;
  feePct: number;
  maxPrice: number;
  serverNow: string;
};

export type MarketListResult = { listings: MarketListing[]; serverNow: string };

const CATEGORY_SET = new Set<string>(MARKET_CATEGORIES);
// Ingredientes vendáveis. Receitas prontas virão em uma categoria própria.
const MARKET_INGREDIENT_ITEM_IDS = new Set(['wolf_meat', 'chicken_meat', 'tomato', 'cabbage', 'herbs', 'sugarcane', 'potato', 'carrot']);
const MARKET_UNSELLABLE_STACK_ITEM_ID = /^(?:moeda$|presente_natal$|meal(?:[:_-]|$)|cooking-meal:)/;
const CLASS_SET = new Set<string>(MARKET_CLASSES);
const RARITY_SET = new Set<string>(['normal', 'common', 'uncommon', 'rare', 'legendary']);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}
function text(value: unknown, max = 256): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
function nullableText(value: unknown, max = 256): value is string | null {
  return value === null || text(value, max);
}
function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function finite(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function isoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
function nullableDate(value: unknown): value is string | null {
  return value === null || isoDate(value);
}
function rarity(value: unknown): value is MarketRarity {
  return value === null || (typeof value === 'string' && RARITY_SET.has(value));
}
const CORE_ATTRIBUTE_KEYS = new Set(['forca', 'velocidadeAtaque', 'inteligencia', 'destreza', 'vida', 'armadura', 'resistenciaMagica', 'velocidadeMovimento', 'esquiva']);
const ARMOR_ATTRIBUTE_KEYS = new Set(['armadura', 'vida', 'mobilidade', 'esquiva']);
const ACCESSORY_ATTRIBUTE_KEYS = new Set(['forca', 'inteligencia', 'destreza', 'vida', 'armadura', 'mobilidade', 'esquiva']);
function parseAttributes(value: unknown, allowed: Set<string>, minItems = 1, maxItems = 16): MarketAttribute[] | null {
  if (!Array.isArray(value) || value.length < minItems || value.length > maxItems) return null;
  const result: MarketAttribute[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!record(entry) || !exactKeys(entry, ['key', 'value']) || !text(entry.key, 64)
      || !allowed.has(entry.key) || seen.has(entry.key) || !finite(entry.value, 0, 1_000_000)) return null;
    seen.add(entry.key);
    result.push({ key: entry.key, value: entry.value });
  }
  return result;
}
function parseWeapon(value: unknown): MarketWeapon | null {
  const keys = ['id', 'model', 'rarity', 'tier', 'damage', 'surp', 'core_surp', 'core_affinity', 'attributes', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['espada', 'arco', 'cajado', 'bastao'].includes(String(value.model))
    || !RARITY_SET.has(String(value.rarity)) || !integer(value.tier, 1, 2)
    || !finite(value.damage, 0, 1_000_000) || typeof value.surp !== 'boolean'
    || typeof value.core_surp !== 'boolean'
    || !(value.core_affinity === null || value.core_affinity === 'dano' || value.core_affinity === 'natureza')
    || !nullableText(value.crafted_by, 128) || !isoDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes, CORE_ATTRIBUTE_KEYS, 1, 3);
  if (!attributes) return null;
  return { id: value.id, model: value.model as MarketWeapon['model'], rarity: value.rarity as Exclude<MarketRarity, null>,
    tier: value.tier as MarketWeapon['tier'], damage: value.damage, surp: value.surp, core_surp: value.core_surp,
    core_affinity: value.core_affinity as MarketWeapon['core_affinity'], attributes, crafted_by: value.crafted_by,
    created_at: value.created_at };
}
function parseArmor(value: unknown): MarketArmor | null {
  const keys = ['id', 'piece', 'type', 'rarity', 'stars', 'surp', 'attributes', 'lining', 'lining_value', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['capacete', 'peitoral', 'calca', 'bota', 'luva'].includes(String(value.piece))
    || (value.type !== 'couro' && value.type !== 'bronze') || !RARITY_SET.has(String(value.rarity))
    || !integer(value.stars, 1, 100) || typeof value.surp !== 'boolean'
    || !['algodao', 'linho', 'couro_refinado'].includes(String(value.lining))
    || !finite(value.lining_value, 0, 1_000_000)
    || !nullableText(value.crafted_by, 128) || !isoDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes, ARMOR_ATTRIBUTE_KEYS, 1, 3);
  if (!attributes) return null;
  return { id: value.id, piece: value.piece as MarketArmor['piece'], type: value.type as MarketArmor['type'],
    rarity: value.rarity as Exclude<MarketRarity, null>, stars: value.stars, surp: value.surp,
    attributes, lining: value.lining as MarketArmor['lining'], lining_value: value.lining_value,
    crafted_by: value.crafted_by, created_at: value.created_at };
}
function parseAccessory(value: unknown): MarketAccessory | null {
  const keys = ['id', 'type', 'rarity', 'metal', 'stars', 'surp', 'attributes', 'lining', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['colar', 'pulseira', 'cinto'].includes(String(value.type))
    || !RARITY_SET.has(String(value.rarity)) || (value.metal !== 'bronze' && value.metal !== 'ferro')
    || !integer(value.stars, 1, 100) || typeof value.surp !== 'boolean'
    || (value.lining !== 'linho' && value.lining !== 'couro_refinado')
    || !nullableText(value.crafted_by, 128) || !isoDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes, ACCESSORY_ATTRIBUTE_KEYS, 2, 4);
  if (!attributes) return null;
  return { id: value.id, type: value.type as MarketAccessory['type'], rarity: value.rarity as Exclude<MarketRarity, null>,
    metal: value.metal as MarketAccessory['metal'], stars: value.stars, surp: value.surp, attributes,
    lining: value.lining as MarketAccessory['lining'], crafted_by: value.crafted_by, created_at: value.created_at };
}
export function parseMarketConfig(value: unknown): MarketConfig {
  const keys = ['lotSize', 'maxActiveListings', 'listingDays', 'auctionHours', 'minIncrement', 'feePct', 'maxPrice', 'serverNow'];
  if (!record(value) || !exactKeys(value, keys)
    || !integer(value.lotSize, 1, 100_000) || !integer(value.maxActiveListings, 1, 10_000)
    || !integer(value.listingDays, 1, 365) || !integer(value.auctionHours, 1, 24 * 30)
    || !integer(value.minIncrement, 1) || !finite(value.feePct, 0, 100)
    || !integer(value.maxPrice, 1) || !isoDate(value.serverNow)
    || value.minIncrement > value.maxPrice) throw new Error('Configuração do Market inválida.');
  return { lotSize: value.lotSize, maxActiveListings: value.maxActiveListings, listingDays: value.listingDays,
    auctionHours: value.auctionHours, minIncrement: value.minIncrement, feePct: value.feePct,
    maxPrice: value.maxPrice, serverNow: value.serverNow };
}

export function parseMarketListing(value: unknown, maxPrice: number): MarketListing {
  const isMeal = record(value) && value.kind === 'meal';
  const keys = ['id', 'kind', 'category', 'classKey', 'rarity', 'itemId', 'quantity', 'equipment',
    ...(isMeal ? ['meal'] : []), 'startPrice', 'currentBid', 'bidCount', 'createdAt', 'expiresAt', 'endsAt', 'status', 'isMine', 'isHighBidder'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['stack', 'rcore', 'weapon', 'armor', 'accessory', 'meal'].includes(String(value.kind))
    || typeof value.category !== 'string' || !CATEGORY_SET.has(value.category)
    || !(value.classKey === null || (typeof value.classKey === 'string' && CLASS_SET.has(value.classKey)))
    || !rarity(value.rarity) || !nullableText(value.itemId, 1000)
    || !integer(value.quantity, 1, 1_000_000)
    || !integer(value.startPrice, 1, maxPrice)
    || !(value.currentBid === null || integer(value.currentBid, 1, maxPrice))
    || (value.currentBid !== null && value.currentBid < value.startPrice)
    || !integer(value.bidCount, 0, 1_000_000)
    || !isoDate(value.createdAt) || !nullableDate(value.expiresAt) || !nullableDate(value.endsAt)
    || value.status !== 'active' || typeof value.isMine !== 'boolean' || typeof value.isHighBidder !== 'boolean') {
    throw new Error('Anúncio do Market inválido.');
  }
  const kind = value.kind as MarketKind;
  const category = value.category as MarketCategory;
  const isJabuticaba = kind === 'stack' && (value.itemId ?? '').split(':', 1)[0] === 'jabuticaba';
  const meal = kind === 'meal' ? parseCookingMealSnapshot(value.meal) : undefined;
  if (kind === 'meal' && (category !== 'food' || value.classKey !== null || !text(value.itemId, 80)
    || value.quantity !== 1 || value.equipment !== null || meal?.id !== value.itemId || meal?.rarity !== value.rarity)) {
    throw new Error('Anúncio de refeição inválido.');
  }
  if (isJabuticaba && value.quantity !== 1) throw new Error('Anúncio do Market inválido.');
  const compatible = kind === 'meal' ? category === 'food'
    : kind === 'stack' ? (!MARKET_UNSELLABLE_STACK_ITEM_ID.test(value.itemId ?? '') && (isJabuticaba ? category === 'food' : MARKET_INGREDIENT_ITEM_IDS.has(value.itemId ?? '') ? category === 'ingrediente' : category === 'material'))
    : kind === 'rcore' ? category === 'nucleo_fechado' || category === 'nucleo_aberto'
    : kind === 'weapon' ? category === 'arma'
    : kind === 'armor' ? ['capacete', 'peitoral', 'calca', 'bota', 'luva'].includes(category)
    : category === 'acessorio';
  if (!compatible) throw new Error('Categoria incompatível com o tipo do anúncio.');
  if (kind !== 'weapon' && value.classKey !== null) throw new Error('Classe inválida para este anúncio.');
  let equipment: MarketEquipment | null = null;
  if (kind === 'weapon') equipment = parseWeapon(value.equipment);
  else if (kind === 'armor') equipment = parseArmor(value.equipment);
  else if (kind === 'accessory') equipment = parseAccessory(value.equipment);
  else if (value.equipment !== null) throw new Error('Equipamento inesperado no anúncio.');
  if ((kind === 'weapon' || kind === 'armor' || kind === 'accessory') && !equipment) throw new Error('Equipamento do anúncio inválido.');
  if (kind === 'weapon' && equipment && 'model' in equipment) {
    const expectedClass: Record<MarketWeapon['model'], MarketClassKey> = {
      espada: 'guerreiro', arco: 'arqueiro', cajado: 'mago', bastao: 'druida',
    };
    if (value.classKey !== null && value.classKey !== expectedClass[equipment.model]) throw new Error('Classe incompatível com a arma.');
    if (equipment.rarity !== value.rarity) throw new Error('Raridade incompatível com a arma.');
  }
  if (kind === 'armor' && equipment && 'piece' in equipment) {
    if (category !== equipment.piece || equipment.rarity !== value.rarity) throw new Error('Categoria ou raridade incompatível com a armadura.');
  }
  if (kind === 'accessory' && equipment && 'type' in equipment && equipment.rarity !== value.rarity) {
    throw new Error('Raridade incompatível com o acessório.');
  }
  if (value.endsAt !== null && value.expiresAt !== null) throw new Error('Anúncio não pode ter dois prazos.');
  if (value.endsAt === null && value.expiresAt === null) throw new Error('Anúncio sem prazo de expiração.');
  return { id: value.id, kind, category, classKey: value.classKey as MarketClassKey | null,
    rarity: value.rarity, itemId: value.itemId, quantity: value.quantity, equipment,
    startPrice: value.startPrice, currentBid: value.currentBid as number | null, bidCount: value.bidCount,
    createdAt: value.createdAt, expiresAt: value.expiresAt, endsAt: value.endsAt,
    ...(meal ? { meal } : {}), status: 'active', isMine: value.isMine, isHighBidder: value.isHighBidder };
}

export function parseMarketListResult(value: unknown, maxPrice: number, limit: number): MarketListResult {
  if (!record(value) || !exactKeys(value, ['listings', 'serverNow']) || !Array.isArray(value.listings)
    || value.listings.length > limit || !isoDate(value.serverNow)) throw new Error('Resposta do Market inválida.');
  return { listings: value.listings.map(item => parseMarketListing(item, maxPrice)), serverNow: value.serverNow };
}

export async function getMarketConfig(client: SupabaseClient): Promise<MarketConfig> {
  const { data, error } = await client.rpc('fibula_market_config_get');
  if (error) throw error;
  return parseMarketConfig(data);
}

export async function getMarketListings(
  client: SupabaseClient,
  input: { scope: MarketScope; category: MarketCategory | null; classKey: MarketClassKey | null; limit: number; offset: number; maxPrice: number },
): Promise<MarketListResult> {
  if (!MARKET_SCOPES.includes(input.scope) || (input.category !== null && !CATEGORY_SET.has(input.category))
    || (input.classKey !== null && (!CLASS_SET.has(input.classKey) || input.category !== 'arma'))
    || !integer(input.limit, 1, 100) || !integer(input.offset, 0) || !integer(input.maxPrice, 1)) throw new Error('Filtros do Market inválidos.');
  const { data, error } = await client.rpc('fibula_market_list', {
    p_scope: input.scope,
    p_category: input.category,
    p_class_key: input.classKey,
    p_limit: input.limit,
    p_offset: input.offset,
    p_meals: true,
  });
  if (error) throw error;
  return parseMarketListResult(data, input.maxPrice, input.limit);
}

export function formatMarketCountdown(target: string | null, now: number): string {
  if (!target) return '—';
  const remaining = Date.parse(target) - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return 'Encerrado';
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Stable key for listings that have crossed their end time; used to refresh once per expiry transition. */
export function getExpiredMarketListingsKey(listings: MarketListing[], serverNow: number): string | null {
  const expired = listings
    .map(listing => {
      const target = listing.endsAt ?? listing.expiresAt;
      return target && Number.isFinite(Date.parse(target)) && Date.parse(target) <= serverNow
        ? listing.id + ':' + target
        : null;
    })
    .filter((key): key is string => key !== null)
    .sort();
  return expired.length ? expired.join('|') : null;
}


function parseMarketActionListing(value: unknown): { listing: MarketListing; serverNow: string } {
  if (!record(value) || !exactKeys(value, ['listing', 'serverNow']) || !isoDate(value.serverNow)) {
    throw new Error('Resposta do Market inválida.');
  }
  return { listing: parseMarketListing(value.listing, Number.MAX_SAFE_INTEGER), serverNow: value.serverNow };
}
function validMarketUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
const CLOSED_CORE_ITEM_ID = /^core:(normal|common|uncommon|rare|legendary):closed$/;
const MATERIAL_ITEM_ID = /^(?!moeda$)(?!presente_natal$)(?!meal(?:[:_-]|$))(?!cooking-meal:)[a-z][a-z0-9_-]*(?::(?:normal|common|uncommon|rare|legendary))?$/;
export type CreateMarketListingInput = { kind: MarketKind; itemId?: string; equipmentId?: string; startPrice: number; packs?: number };

export async function createMarketListing(client: SupabaseClient, input: CreateMarketListingInput): Promise<{ listing: MarketListing; serverNow: string }> {
  const allowed = ['kind', 'itemId', 'equipmentId', 'startPrice', 'packs'];
  if (!record(input) || Object.keys(input).some(key => !allowed.includes(key))
    || !['stack', 'rcore', 'weapon', 'armor', 'accessory', 'meal'].includes(input.kind)
    || !integer(input.startPrice, 1)
    || (input.kind === 'meal' && (!text(input.itemId, 80) || input.equipmentId !== undefined || (input.packs !== undefined && input.packs !== 1)))
    || (input.kind === 'stack' && typeof input.itemId === 'string' && input.itemId.split(':', 1)[0] === 'jabuticaba' && input.packs !== undefined && input.packs !== 1)
    || (input.packs !== undefined && (input.kind !== 'stack' ? input.packs !== 1 : !integer(input.packs, 1, MARKET_MAX_PACKS)))
    || (input.kind === 'stack' && (!text(input.itemId, 128) || !(MATERIAL_ITEM_ID.test(input.itemId) || CLOSED_CORE_ITEM_ID.test(input.itemId)) || input.equipmentId !== undefined))
    || (input.kind === 'rcore' && (!text(input.itemId, 128) || !input.itemId.startsWith('rcore:') || input.equipmentId !== undefined))
    || (['weapon', 'armor', 'accessory'].includes(input.kind) && (!validMarketUuid(input.equipmentId) || input.itemId !== undefined))) {
    throw new Error('Dados do anúncio inválidos.');
  }
  const { data, error } = await client.rpc('fibula_market_create_listing', {
    p_kind: input.kind, p_item_id: input.itemId ?? null, p_equipment_id: input.equipmentId ?? null,
    p_start_price: input.startPrice, p_packs: input.packs ?? 1,
  });
  if (error) throw new Error(error.message);
  return parseMarketActionListing(data);
}

export async function placeMarketBid(client: SupabaseClient, input: { listingId: string; amount: number }): Promise<{ listing: MarketListing; serverNow: string }> {
  if (!record(input) || !exactKeys(input, ['listingId', 'amount']) || !validMarketUuid(input.listingId) || !integer(input.amount, 1)) {
    throw new Error('Dados do lance inválidos.');
  }
  const { data, error } = await client.rpc('fibula_market_bid', {
    p_listing_id: input.listingId, p_amount: input.amount,
  });
  if (error) throw new Error(error.message);
  return parseMarketActionListing(data);
}

export async function cancelMarketListing(client: SupabaseClient, listingId: string): Promise<{ ok: true; serverNow: string }> {
  if (!validMarketUuid(listingId)) throw new Error('Anúncio inválido.');
  const { data, error } = await client.rpc('fibula_market_cancel', { p_listing_id: listingId });
  if (error) throw new Error(error.message);
  if (!record(data) || !exactKeys(data, ['ok', 'serverNow']) || data.ok !== true || !isoDate(data.serverNow)) {
    throw new Error('Resposta do Market inválida.');
  }
  return { ok: true, serverNow: data.serverNow };
}


/** Pure client guard shared by the Baú and Arsenal sell entry points. */
export function isMarketSellAllowed(enabled: boolean, input: { kind: MarketKind; itemId?: string; equipmentId?: string; quantity?: number; equipped?: boolean }): boolean {
  if (!enabled || input.itemId === 'presente_natal') return false;
  if (input.kind === 'meal') return typeof input.itemId === 'string' && input.itemId.length >= 1 && input.itemId.length <= 80
    && input.equipmentId === undefined && input.quantity === 1;
  if (input.kind === 'stack') {
    if (!input.itemId || input.itemId === 'moeda' || input.itemId === 'presente_natal' || /^(?:meal(?:[:_-]|$)|cooking-meal:)/.test(input.itemId)) return false;
    if (input.itemId.split(':', 1)[0] === 'jabuticaba') return input.quantity !== undefined && input.quantity >= 1;
    return input.quantity !== undefined && input.quantity >= 5;
  }
  if (input.kind === 'rcore') return typeof input.itemId === 'string' && input.itemId.startsWith('rcore:');
  return validMarketUuid(input.equipmentId) && input.equipped !== true;
}


export function acquireMarketActionLock(lock: { current: boolean }): boolean {
  if (lock.current) return false;
  lock.current = true;
  return true;
}
export function releaseMarketActionLock(lock: { current: boolean }): void {
  lock.current = false;
}


export function getMarketMinimumBid(listing: Pick<MarketListing, 'startPrice' | 'currentBid'>, minIncrement: number): number {
  return listing.currentBid === null ? listing.startPrice : listing.currentBid + minIncrement;
}
export function isMarketBidAmountValid(
  amount: number,
  listing: Pick<MarketListing, 'startPrice' | 'currentBid'>,
  coinCount: number,
  config: Pick<MarketConfig, 'minIncrement' | 'maxPrice'>,
): boolean {
  return Number.isSafeInteger(amount) && amount >= getMarketMinimumBid(listing, config.minIncrement)
    && amount <= coinCount && amount <= config.maxPrice;
}


export type MarketClaimType = 'item_returned' | 'item_won' | 'coins_sale' | 'coins_refund';
export type MarketClaim = {
  id: string; type: MarketClaimType; kind: MarketKind | null; itemId: string | null;
  quantity: number | null; equipment: MarketEquipment | null; meal?: CookingMeal; coins: number | null; createdAt: string;
};
export type MarketClaimsResult = { claims: MarketClaim[]; serverNow: string };
export type MarketClaimResult = { inventory: Array<{ itemId: string; quantity: number }>; serverNow: string; cooking?: CookingServerState };

export function parseMarketClaimsResult(value: unknown): MarketClaimsResult {
  if (!record(value) || !exactKeys(value, ['claims', 'serverNow']) || !Array.isArray(value.claims)
    || value.claims.length > 500 || !isoDate(value.serverNow)) throw new Error('Resposta de resgates do Market inválida.');
  const claims: MarketClaim[] = value.claims.map(entry => {
    const isMeal = record(entry) && entry.kind === 'meal';
    const keys = ['id', 'type', 'kind', 'itemId', 'quantity', 'equipment', ...(isMeal ? ['meal'] : []), 'coins', 'createdAt'];
    if (!record(entry) || !exactKeys(entry, keys) || !validMarketUuid(entry.id)
      || !['item_returned', 'item_won', 'coins_sale', 'coins_refund'].includes(String(entry.type))
      || !isoDate(entry.createdAt)) throw new Error('Resgate do Market inválido.');
    const type = entry.type as MarketClaimType;
    if (type === 'coins_sale' || type === 'coins_refund') {
      if (entry.kind !== null || entry.itemId !== null || entry.quantity !== null || entry.equipment !== null
        || !integer(entry.coins, 1)) throw new Error('Resgate de moedas inválido.');
      return { id: entry.id, type, kind: null, itemId: null, quantity: null, equipment: null, coins: entry.coins, createdAt: entry.createdAt };
    }
    if (!['stack', 'rcore', 'weapon', 'armor', 'accessory', 'meal'].includes(String(entry.kind)) || entry.coins !== null) {
      throw new Error('Resgate de item inválido.');
    }
    const kind = entry.kind as MarketKind;
    let equipment: MarketEquipment | null = null;
    const meal = kind === 'meal' ? parseCookingMealSnapshot(entry.meal) : undefined;
    if (kind === 'meal') {
      if (!text(entry.itemId, 80) || entry.quantity !== 1 || entry.equipment !== null || meal?.id !== entry.itemId) {
        throw new Error('Item do resgate inválido.');
      }
    } else if (kind === 'stack' || kind === 'rcore') {
      if (!text(entry.itemId, 1000) || !integer(entry.quantity, 1, 1_000_000) || entry.equipment !== null) {
        throw new Error('Item do resgate inválido.');
      }
    } else {
      if (entry.itemId !== null || entry.quantity !== null) throw new Error('Peça do resgate inválida.');
      equipment = kind === 'weapon' ? parseWeapon(entry.equipment)
        : kind === 'armor' ? parseArmor(entry.equipment) : parseAccessory(entry.equipment);
      if (!equipment) throw new Error('Equipamento do resgate inválido.');
    }
    return { id: entry.id, type, kind, itemId: entry.itemId as string | null,
      quantity: entry.quantity as number | null, equipment, ...(meal ? { meal } : {}), coins: null, createdAt: entry.createdAt };
  });
  return { claims, serverNow: value.serverNow };
}

export function parseMarketClaimResult(value: unknown, expectedKind: MarketKind | null): MarketClaimResult {
  const hasCooking = record(value) && Object.prototype.hasOwnProperty.call(value, 'cooking');
  const keys = ['inventory', 'serverNow', ...(hasCooking ? ['cooking'] : [])];
  if (!record(value) || !exactKeys(value, keys) || !Array.isArray(value.inventory)
    || value.inventory.length > 10_000 || !isoDate(value.serverNow)
    || (expectedKind === 'meal' && !hasCooking) || (expectedKind !== undefined && expectedKind !== 'meal' && hasCooking)) {
    throw new Error('Resposta do resgate inválida.');
  }
  const seen = new Set<string>();
  const inventory = value.inventory.map(entry => {
    if (!record(entry) || !exactKeys(entry, ['itemId', 'quantity']) || !text(entry.itemId, 1000)
      || !integer(entry.quantity, 1, 1_000_000) || seen.has(entry.itemId)) throw new Error('Inventário do resgate inválido.');
    seen.add(entry.itemId);
    return { itemId: entry.itemId, quantity: entry.quantity };
  });
  return { inventory, serverNow: value.serverNow, ...(hasCooking ? { cooking: parseCookingServerState(value.cooking) } : {}) };
}

export async function getMarketClaims(client: SupabaseClient): Promise<MarketClaimsResult> {
  const { data, error } = await client.rpc('fibula_market_claims_list', { p_meals: true });
  if (error) throw new Error(error.message);
  return parseMarketClaimsResult(data);
}

export async function claimMarketClaim(client: SupabaseClient, claimId: string, expectedKind: MarketKind | null): Promise<MarketClaimResult> {
  if (!validMarketUuid(claimId)) throw new Error('Resgate inválido.');
  const { data, error } = await client.rpc('fibula_market_claim', { p_claim_id: claimId });
  if (error) throw new Error(error.message);
  return parseMarketClaimResult(data, expectedKind);
}
