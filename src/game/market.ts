import type { SupabaseClient } from '@supabase/supabase-js';

export const MARKET_SCOPES = ['browse', 'mine', 'bidding'] as const;
export type MarketScope = typeof MARKET_SCOPES[number];

export const MARKET_CATEGORIES = [
  'material', 'nucleo_fechado', 'nucleo_aberto', 'arma',
  'capacete', 'peitoral', 'calca', 'bota', 'luva', 'acessorio',
] as const;
export type MarketCategory = typeof MARKET_CATEGORIES[number];

export const MARKET_CLASSES = ['guerreiro', 'mago', 'arqueiro', 'druida'] as const;
export type MarketClassKey = typeof MARKET_CLASSES[number];
export type MarketRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' | null;
export type MarketKind = 'stack' | 'rcore' | 'weapon' | 'armor' | 'accessory';

export type MarketAttribute = { key: string; value: number };
export type MarketWeapon = {
  id: string; model: 'espada' | 'arco' | 'cajado'; rarity: Exclude<MarketRarity, null>;
  tier: number; damage: number; surp: boolean; core_surp: boolean | null;
  core_affinity: 'dano' | 'natureza' | null; attributes: MarketAttribute[];
  crafted_by: string | null; created_at: string | null;
};
export type MarketArmor = {
  id: string; piece: 'capacete' | 'peitoral' | 'leggings' | 'bota' | 'luva';
  type: string; rarity: Exclude<MarketRarity, null>; stars: number; surp: boolean;
  attributes: MarketAttribute[]; lining: string | null; lining_value: number | null;
  crafted_by: string | null; created_at: string | null;
};
export type MarketAccessory = {
  id: string; type: string; rarity: Exclude<MarketRarity, null>; metal: string;
  stars: number; surp: boolean; attributes: MarketAttribute[]; lining: string | null;
  crafted_by: string | null; created_at: string | null;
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
function parseAttributes(value: unknown): MarketAttribute[] | null {
  if (!Array.isArray(value) || value.length > 32) return null;
  const result: MarketAttribute[] = [];
  for (const entry of value) {
    if (!record(entry) || !exactKeys(entry, ['key', 'value']) || !text(entry.key, 64) || !finite(entry.value, -1_000_000, 1_000_000)) return null;
    result.push({ key: entry.key, value: entry.value });
  }
  return result;
}
function parseWeapon(value: unknown): MarketWeapon | null {
  const keys = ['id', 'model', 'rarity', 'tier', 'damage', 'surp', 'core_surp', 'core_affinity', 'attributes', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys)
    || !text(value.id, 128) || !['espada', 'arco', 'cajado'].includes(String(value.model))
    || !RARITY_SET.has(String(value.rarity)) || !integer(value.tier, 1, 100)
    || !finite(value.damage, 0, 1_000_000) || typeof value.surp !== 'boolean'
    || !(value.core_surp === null || typeof value.core_surp === 'boolean')
    || !(value.core_affinity === null || value.core_affinity === 'dano' || value.core_affinity === 'natureza')
    || !nullableText(value.crafted_by, 128) || !nullableDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes);
  if (!attributes) return null;
  return { id: value.id, model: value.model as MarketWeapon['model'], rarity: value.rarity as Exclude<MarketRarity, null>,
    tier: value.tier, damage: value.damage, surp: value.surp, core_surp: value.core_surp,
    core_affinity: value.core_affinity as MarketWeapon['core_affinity'], attributes, crafted_by: value.crafted_by,
    created_at: value.created_at };
}
function parseArmor(value: unknown): MarketArmor | null {
  const keys = ['id', 'piece', 'type', 'rarity', 'stars', 'surp', 'attributes', 'lining', 'lining_value', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['capacete', 'peitoral', 'leggings', 'bota', 'luva'].includes(String(value.piece))
    || !text(value.type, 64) || !RARITY_SET.has(String(value.rarity)) || !integer(value.stars, 1, 100)
    || typeof value.surp !== 'boolean' || !nullableText(value.lining, 64)
    || !(value.lining_value === null || finite(value.lining_value, 0, 1_000_000))
    || !nullableText(value.crafted_by, 128) || !nullableDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes);
  if (!attributes) return null;
  return { id: value.id, piece: value.piece as MarketArmor['piece'], type: value.type,
    rarity: value.rarity as Exclude<MarketRarity, null>, stars: value.stars, surp: value.surp,
    attributes, lining: value.lining, lining_value: value.lining_value as number | null,
    crafted_by: value.crafted_by, created_at: value.created_at };
}
function parseAccessory(value: unknown): MarketAccessory | null {
  const keys = ['id', 'type', 'rarity', 'metal', 'stars', 'surp', 'attributes', 'lining', 'crafted_by', 'created_at'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128) || !text(value.type, 64)
    || !RARITY_SET.has(String(value.rarity)) || !text(value.metal, 64) || !integer(value.stars, 1, 100)
    || typeof value.surp !== 'boolean' || !nullableText(value.lining, 64)
    || !nullableText(value.crafted_by, 128) || !nullableDate(value.created_at)) return null;
  const attributes = parseAttributes(value.attributes);
  if (!attributes) return null;
  return { id: value.id, type: value.type, rarity: value.rarity as Exclude<MarketRarity, null>,
    metal: value.metal, stars: value.stars, surp: value.surp, attributes, lining: value.lining,
    crafted_by: value.crafted_by, created_at: value.created_at };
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
  const keys = ['id', 'kind', 'category', 'classKey', 'rarity', 'itemId', 'quantity', 'equipment',
    'startPrice', 'currentBid', 'bidCount', 'createdAt', 'expiresAt', 'endsAt', 'status', 'isMine', 'isHighBidder'];
  if (!record(value) || !exactKeys(value, keys) || !text(value.id, 128)
    || !['stack', 'rcore', 'weapon', 'armor', 'accessory'].includes(String(value.kind))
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
  const compatible = kind === 'stack' ? category === 'material'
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
  if (value.endsAt !== null && value.expiresAt !== null) throw new Error('Anúncio não pode ter dois prazos.');
  if (value.endsAt === null && value.expiresAt === null) throw new Error('Anúncio sem prazo de expiração.');
  return { id: value.id, kind, category, classKey: value.classKey as MarketClassKey | null,
    rarity: value.rarity, itemId: value.itemId, quantity: value.quantity, equipment,
    startPrice: value.startPrice, currentBid: value.currentBid as number | null, bidCount: value.bidCount,
    createdAt: value.createdAt, expiresAt: value.expiresAt, endsAt: value.endsAt,
    status: 'active', isMine: value.isMine, isHighBidder: value.isHighBidder };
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
    || (input.classKey !== null && !CLASS_SET.has(input.classKey))
    || !integer(input.limit, 1, 100) || !integer(input.offset, 0)) throw new Error('Filtros do Market inválidos.');
  const { data, error } = await client.rpc('fibula_market_list', {
    p_scope: input.scope,
    p_category: input.category,
    p_class_key: input.classKey,
    p_limit: input.limit,
    p_offset: input.offset,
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
