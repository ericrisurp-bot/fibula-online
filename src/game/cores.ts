import { armorCoreAttributeKeys } from './armor';
import type { ArmorCoreEquipmentType } from './armor';
import type { AddItemResult, InventoryLimits, InventoryStack } from './inventory';
export type CoreRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';
export type CoreCategory = 'weapon' | 'armor' | 'accessory';
export type CoreWeaponModel = 'espada' | 'arco' | 'cajado';
export type CoreEquipmentType = 'capacete' | 'peitoral' | 'leggings' | 'bota' | 'luva' | 'colar' | 'pulseira' | 'cinto';
export type CoreAttributeKey = 'forca' | 'velocidadeAtaque' | 'inteligencia' | 'destreza' | 'vida' | 'armadura' | 'resistenciaMagica' | 'velocidadeMovimento' | 'esquiva';
export type CoreAttribute = { key: CoreAttributeKey; value: number };
export type ClosedCore = { category: CoreCategory; rarity: CoreRarity; weaponModel?: CoreWeaponModel };
export type CoreComposition = { espada: number; arco: number; cajado: number; armor: number; accessory: number };
export type ClosedCoreContents = Pick<ClosedCore, 'category' | 'rarity' | 'weaponModel'>;
export type Core = { id: string; category: CoreCategory; rarity: CoreRarity; surp: boolean; attributes: CoreAttribute[]; weaponModel?: CoreWeaponModel; affinity?: 'dano' | 'natureza'; equipmentType?: CoreEquipmentType };
export type CoreDrop = { id: number; x: number; y: number; age: number; core: ClosedCore };
export const CORE_DROP_CHANCE = 0.02;
// Após o teste de drop de 2%, somente 1/3.6 das tentativas gera um núcleo.
export const CORE_DROP_APPEARANCE_CHANCE = 1 / 3.6;
export const CORE_SURP_CHANCE = 0.02;
export const CORE_CATEGORY_CHANCES: ReadonlyArray<{ category: CoreCategory; chance: number }> = [
  { category: 'weapon', chance: 1 / 3 }, { category: 'armor', chance: 1 / 3 }, { category: 'accessory', chance: 1 / 3 },
];
export const CORE_RARITY_CHANCES: ReadonlyArray<{ rarity: CoreRarity; chance: number }> = [
  { rarity: 'normal', chance: 50 }, { rarity: 'common', chance: 25 }, { rarity: 'uncommon', chance: 15 }, { rarity: 'rare', chance: 8 }, { rarity: 'legendary', chance: 2 },
];
export const CORE_RARITY_REFERENCE: Record<CoreRarity, number> = { normal: 0.2, common: 0.4, uncommon: 0.6, rare: 0.8, legendary: 1 };
const WEAPON_ATTRIBUTES: CoreAttributeKey[] = ['forca', 'inteligencia', 'destreza'];
const ARMOR_ATTRIBUTES: CoreAttributeKey[] = ['vida', 'armadura', 'velocidadeMovimento', 'esquiva'];
const ACCESSORY_ATTRIBUTES: CoreAttributeKey[] = [...WEAPON_ATTRIBUTES, ...ARMOR_ATTRIBUTES];
// Pools históricos aceitos somente na leitura de núcleos já existentes.
const LEGACY_ACCESSORY_ATTRIBUTES: CoreAttributeKey[] = [...ACCESSORY_ATTRIBUTES, 'velocidadeAtaque'];
const WEAPON_MODEL_ATTRIBUTES: Record<CoreWeaponModel, readonly CoreAttributeKey[]> = {
  espada: ['forca'],
  arco: ['forca', 'destreza'],
  cajado: ['inteligencia'],
};
const LEGACY_WEAPON_MODEL_ATTRIBUTES: Record<CoreWeaponModel, readonly CoreAttributeKey[]> = {
  espada: ['forca', 'velocidadeAtaque'],
  arco: ['forca', 'destreza', 'velocidadeAtaque'],
  cajado: ['inteligencia', 'velocidadeAtaque'],
};
const isCategory = (v: unknown): v is CoreCategory => v === 'weapon' || v === 'armor' || v === 'accessory';
const isRarity = (v: unknown): v is CoreRarity => CORE_RARITY_CHANCES.some(entry => entry.rarity === v);
const isWeaponModel = (v: unknown): v is CoreWeaponModel => v === 'espada' || v === 'arco' || v === 'cajado';
const ARMOR_EQUIPMENT_TYPES = ['capacete', 'peitoral', 'leggings', 'bota', 'luva'] as const;
const ACCESSORY_EQUIPMENT_TYPES = ['colar', 'pulseira', 'cinto'] as const;
const isEquipmentType = (v: unknown, category: CoreCategory): v is CoreEquipmentType =>
  category === 'armor' ? ARMOR_EQUIPMENT_TYPES.includes(v as typeof ARMOR_EQUIPMENT_TYPES[number])
    : category === 'accessory' ? ACCESSORY_EQUIPMENT_TYPES.includes(v as typeof ACCESSORY_EQUIPMENT_TYPES[number]) : false;
const randomEquipmentType = (random: () => number, category: Exclude<CoreCategory, 'weapon'>): CoreEquipmentType => {
  const types = category === 'armor' ? ARMOR_EQUIPMENT_TYPES : ACCESSORY_EQUIPMENT_TYPES;
  return types[Math.min(types.length - 1, Math.floor(random() * types.length))];
};
const poolFor = (category: CoreCategory) => category === 'weapon' ? WEAPON_ATTRIBUTES : category === 'armor' ? ARMOR_ATTRIBUTES : ACCESSORY_ATTRIBUTES;
export function createClosedCore(random: () => number): ClosedCore {
  const categoryRoll = random(); let categoryTotal = 0;
  const category = CORE_CATEGORY_CHANCES.find(entry => { categoryTotal += entry.chance; return categoryRoll < categoryTotal; })?.category ?? 'accessory';
  const weaponModel = category === 'weapon'
    ? (['espada', 'arco', 'cajado'] as const)[Math.min(2, Math.floor(random() * 3))]
    : undefined;
  const rarityRoll = random() * 100; let rarityTotal = 0;
  const rarity = CORE_RARITY_CHANCES.find(entry => { rarityTotal += entry.chance; return rarityRoll < rarityTotal; })?.rarity ?? 'normal';
  return { category, rarity, ...(weaponModel ? { weaponModel } : {}) };
}
export function coreCompositionCount(c: CoreComposition): number {
  return c.espada + c.arco + c.cajado + c.armor + c.accessory;
}
export function addCoreCompositions(a: CoreComposition, b: CoreComposition): CoreComposition {
  return { espada: a.espada + b.espada, arco: a.arco + b.arco, cajado: a.cajado + b.cajado, armor: a.armor + b.armor, accessory: a.accessory + b.accessory };
}
export function scaleCoreComposition(c: CoreComposition, quantity: number): CoreComposition {
  return { espada: c.espada * quantity, arco: c.arco * quantity, cajado: c.cajado * quantity, armor: c.armor * quantity, accessory: c.accessory * quantity };
}
export function closedCoreStackItemId(rarity: CoreRarity, c: CoreComposition): string {
  return 'core:' + rarity + ':bag:' + [c.espada, c.arco, c.cajado, c.armor, c.accessory].join('-');
}
export function closedCoreItemId(core: ClosedCore): string {
  return `core:${core.rarity}:closed`;
}
export function closedCoreContentsFromComposition(rarity: CoreRarity, composition: CoreComposition): ClosedCoreContents[] {
  const contents: ClosedCoreContents[] = [];
  for (let i = 0; i < composition.espada; i++) contents.push({ category: 'weapon', rarity, weaponModel: 'espada' });
  for (let i = 0; i < composition.arco; i++) contents.push({ category: 'weapon', rarity, weaponModel: 'arco' });
  for (let i = 0; i < composition.cajado; i++) contents.push({ category: 'weapon', rarity, weaponModel: 'cajado' });
  for (let i = 0; i < composition.armor; i++) contents.push({ category: 'armor', rarity });
  for (let i = 0; i < composition.accessory; i++) contents.push({ category: 'accessory', rarity });
  return contents;
}
export function revealCore(random: () => number, category: CoreCategory, rarity: CoreRarity, id: string, weaponModel?: CoreWeaponModel): Core {
  const surp = random() < CORE_SURP_CHANCE;
  const ref = CORE_RARITY_REFERENCE[rarity];
  if (category === 'weapon') {
    const model = weaponModel ?? 'espada';
    const attributes = WEAPON_MODEL_ATTRIBUTES[model].map(key => ({
      key,
      value: ref * (surp ? 1 : 0.5 + random() * 0.5),
    }));
    const affinity = model === 'cajado' ? (random() < 0.5 ? 'dano' : 'natureza') : undefined;
    return { id, category, rarity, surp, attributes, weaponModel: model, ...(affinity ? { affinity } : {}) };
  }
  const equipmentType = randomEquipmentType(random, category);
  if (category === 'armor') {
    const attributes = armorCoreAttributeKeys(equipmentType as ArmorCoreEquipmentType).map(key => ({
      key,
      value: ref * (surp ? 1 : 0.5 + random() * 0.5),
    }));
    return { id, category, rarity, surp, attributes, equipmentType };
  }
  const count = surp ? 4 : 2, pool = [...poolFor(category)];
  const attributes: CoreAttribute[] = [];
  while (attributes.length < count && pool.length) {
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length)), [key] = pool.splice(index, 1);
    const potency = surp ? 1 : 0.5 + random() * 0.5;
    attributes.push({ key, value: ref * potency });
  }
  return { id, category, rarity, surp, attributes, equipmentType };
}
export function armorCoreRoll(core: Core): number | null {
  if (core.category !== 'armor' || !core.equipmentType || !isEquipmentType(core.equipmentType, 'armor')) return null;
  const expectedKeys = armorCoreAttributeKeys(core.equipmentType as ArmorCoreEquipmentType);
  if (core.attributes.length !== expectedKeys.length
    || !core.attributes.every((attribute, index) => attribute.key === expectedKeys[index])) return null;
  if (core.surp) return 1.0;
  const ref = CORE_RARITY_REFERENCE[core.rarity];
  const average = core.attributes.reduce((total, attribute) => total + attribute.value / ref, 0) / core.attributes.length;
  return Math.max(0.5, Math.min(1.0, average));
}

export function coreAttributeTier(value: number, rarity: CoreRarity): 'ruim' | 'medio' | 'bom' | 'maximo' {
  const potency = value / CORE_RARITY_REFERENCE[rarity];
  if (potency >= 1) return 'maximo';
  if (potency >= 0.834) return 'bom';
  if (potency >= 0.667) return 'medio';
  return 'ruim';
}
export function coreToItemId(core: Core): string { return `rcore:${core.rarity}:${encodeURIComponent(JSON.stringify(core))}`; }
function parseOldCore(encoded: string): Core | null {
  try {
    const value: unknown = JSON.parse(decodeURIComponent(encoded)); if (!value || typeof value !== 'object') return null;
    const core = value as Partial<Core>;
    if (typeof core.id !== 'string' || !isCategory(core.category) || core.category === 'weapon' || !isRarity(core.rarity) || typeof core.surp !== 'boolean'
      || (core.equipmentType !== undefined && !isEquipmentType(core.equipmentType, core.category))
      || !Array.isArray(core.attributes) || core.attributes.length === 0) return null;
    const pool = core.category === 'accessory' ? LEGACY_ACCESSORY_ATTRIBUTES : poolFor(core.category), seen = new Set<CoreAttributeKey>(), ref = CORE_RARITY_REFERENCE[core.rarity];
    for (const a of core.attributes) {
      if (!a || typeof a.key !== 'string' || !pool.includes(a.key as CoreAttributeKey) || seen.has(a.key as CoreAttributeKey)
        || !Number.isFinite(a.value) || a.value < ref * 0.5 - 0.005 || a.value > ref + 0.005) return null;
      seen.add(a.key as CoreAttributeKey);
    }
    return core as Core;
  } catch { return null; }
}
function parseNewCore(encoded: string, rarityPart: string): Core | null {
  try {
    const value: unknown = JSON.parse(decodeURIComponent(encoded)); if (!value || typeof value !== 'object') return null;
    const core = value as Partial<Core>;
    if (typeof core.id !== 'string' || !isCategory(core.category) || !isRarity(core.rarity) || core.rarity !== rarityPart
      || typeof core.surp !== 'boolean' || !Array.isArray(core.attributes)) return null;
    const ref = CORE_RARITY_REFERENCE[core.rarity];
    if (core.category === 'weapon') {
      if (!isWeaponModel(core.weaponModel) || (core.affinity !== undefined && (core.weaponModel !== 'cajado' || (core.affinity !== 'dano' && core.affinity !== 'natureza')))) return null;
      const current = WEAPON_MODEL_ATTRIBUTES[core.weaponModel];
      const legacy = LEGACY_WEAPON_MODEL_ATTRIBUTES[core.weaponModel];
      const keys = core.attributes.map(a => a?.key);
      const matchesPool = (pool: readonly CoreAttributeKey[]) =>
        keys.length === pool.length && keys.every(key => pool.includes(key as CoreAttributeKey))
          && new Set(keys).size === pool.length;
      const acceptedPool = matchesPool(current) ? current : matchesPool(legacy) ? legacy : null;
      if (!acceptedPool) return null;
      let allMaximum = true;
      for (const a of core.attributes) {
        if (!a || typeof a.key !== 'string' || !acceptedPool.includes(a.key as CoreAttributeKey)
          || !Number.isFinite(a.value) || a.value < ref * 0.5 - 0.005 || a.value > ref + 0.005) return null;
        if (a.value < ref - 0.000001) allMaximum = false;
      }
      if (core.surp !== allMaximum) return null;
    } else if (core.category === 'armor' && core.equipmentType !== undefined) {
      if (core.weaponModel !== undefined || core.affinity !== undefined
        || !isEquipmentType(core.equipmentType, 'armor')) return null;
      const expectedKeys = armorCoreAttributeKeys(core.equipmentType as ArmorCoreEquipmentType);
      const keys = core.attributes.map(attribute => attribute?.key);
      const isNewArmorFormat = keys.length === expectedKeys.length
        && keys.every((key, index) => key === expectedKeys[index])
        && new Set(keys).size === expectedKeys.length;
      if (isNewArmorFormat) {
        let allMaximum = true;
        for (const attribute of core.attributes) {
          if (!attribute || typeof attribute.key !== 'string'
            || !Number.isFinite(attribute.value)
            || attribute.value < ref * 0.5 - 0.005 || attribute.value > ref + 0.005) return null;
          if (attribute.value < ref - 0.000001) allMaximum = false;
        }
        if (core.surp !== allMaximum) return null;
      } else {
        if (![2, 4].includes(core.attributes.length) || core.surp !== (core.attributes.length === 4)) return null;
        const pool = poolFor('armor'), seen = new Set<CoreAttributeKey>();
        for (const attribute of core.attributes) {
          if (!attribute || typeof attribute.key !== 'string' || !pool.includes(attribute.key as CoreAttributeKey)
            || seen.has(attribute.key as CoreAttributeKey) || !Number.isFinite(attribute.value)
            || attribute.value < ref * 0.5 - 0.005 || attribute.value > ref + 0.005) return null;
          seen.add(attribute.key as CoreAttributeKey);
        }
      }
    } else {
      if (core.weaponModel !== undefined || core.affinity !== undefined || ![2, 4].includes(core.attributes.length)
        || (core.equipmentType !== undefined && !isEquipmentType(core.equipmentType, core.category))
        || core.surp !== (core.attributes.length === 4)) return null;
      const pool = core.category === 'accessory' ? LEGACY_ACCESSORY_ATTRIBUTES : poolFor(core.category), seen = new Set<CoreAttributeKey>();
      for (const a of core.attributes) {
        if (!a || typeof a.key !== 'string' || !pool.includes(a.key as CoreAttributeKey) || seen.has(a.key as CoreAttributeKey)
          || !Number.isFinite(a.value) || a.value < ref * 0.5 - 0.005 || a.value > ref + 0.005) return null;
        seen.add(a.key as CoreAttributeKey);
      }
    }
    return core as Core;
  } catch { return null; }
}
export type ParsedCoreItemId =
  | { kind: 'closed'; rarity: CoreRarity; composition: CoreComposition; grouped: boolean }
  | { kind: 'revealed'; core: Core };
export function parseCoreItemId(itemId: string): ParsedCoreItemId | null {
  const parts = itemId.split(':');
  if (parts[0] === 'core' && isRarity(parts[1])) {
    if (parts.length === 3 && parts[2] === 'closed') return { kind: 'closed', rarity: parts[1], composition: { espada: 0, arco: 0, cajado: 0, armor: 0, accessory: 0 }, grouped: true };
    const bag = /^core:(normal|common|uncommon|rare|legendary):bag:(\d+)-(\d+)-(\d+)-(\d+)-(\d+)$/.exec(itemId);
    if (bag) {
      const composition: CoreComposition = { espada: Number(bag[2]), arco: Number(bag[3]), cajado: Number(bag[4]), armor: Number(bag[5]), accessory: Number(bag[6]) };
      if (Object.values(composition).every(Number.isSafeInteger) && Object.values(composition).every(value => value >= 0) && coreCompositionCount(composition) > 0) {
        return { kind: 'closed', rarity: parts[1], composition, grouped: true };
      }
      return null;
    }
    if (parts.length === 3 && parts[2] === 'weapon') {
      return { kind: 'closed', rarity: parts[1], composition: { espada: 1, arco: 0, cajado: 0, armor: 0, accessory: 0 }, grouped: false };
    }
    if (parts.length === 4 && parts[2] === 'weapon' && isWeaponModel(parts[3])) {
      return { kind: 'closed', rarity: parts[1], composition: { espada: parts[3] === 'espada' ? 1 : 0, arco: parts[3] === 'arco' ? 1 : 0, cajado: parts[3] === 'cajado' ? 1 : 0, armor: 0, accessory: 0 }, grouped: false };
    }
    if (parts.length === 3 && (parts[2] === 'armor' || parts[2] === 'accessory')) {
      return { kind: 'closed', rarity: parts[1], composition: { espada: 0, arco: 0, cajado: 0, armor: parts[2] === 'armor' ? 1 : 0, accessory: parts[2] === 'accessory' ? 1 : 0 }, grouped: false };
    }
    if (parts.length === 4 && parts[2] === 'armor'
      && ['capacete', 'peitoral', 'leggings', 'bota', 'luva'].includes(parts[3])) {
      return { kind: 'closed', rarity: parts[1], composition: { espada: 0, arco: 0, cajado: 0, armor: 1, accessory: 0 }, grouped: false };
    }
    if (parts.length === 4 && parts[2] === 'accessory'
      && ['colar', 'pulseira', 'cinto'].includes(parts[3])) {
      return { kind: 'closed', rarity: parts[1], composition: { espada: 0, arco: 0, cajado: 0, armor: 0, accessory: 1 }, grouped: false };
    }
    const legacy = parseOldCore(parts.slice(2).join(':')); return legacy ? { kind: 'revealed', core: legacy } : null;
  }
  if (parts[0] === 'rcore' && isRarity(parts[1])) {
    const core = parseNewCore(parts.slice(2).join(':'), parts[1]); return core ? { kind: 'revealed', core } : null;
  }
  return null;
}

export function addClosedCoreToInventory(inventory: InventoryStack[], core: ClosedCore, limits: InventoryLimits): AddItemResult {
  const next = inventory.map(stack => ({ ...stack }));
  const incoming = parseCoreItemId(closedCoreItemId(core));
  if (incoming?.kind !== 'closed') return { inventory: next, added: 0 };
  for (let index = 0; index < next.length; index++) {
    const stack = next[index], parsed = parseCoreItemId(stack.itemId);
    if (parsed?.kind !== 'closed' || parsed.rarity !== core.rarity || stack.quantity >= limits.maxPerSlot) continue;
    const currentContents = Array.isArray(stack.coreContents) ? stack.coreContents : closedCoreContentsFromComposition(core.rarity, parsed.grouped ? parsed.composition : scaleCoreComposition(parsed.composition, stack.quantity));
    if (currentContents.length !== stack.quantity) continue;
    next[index] = { itemId: closedCoreItemId(core), quantity: stack.quantity + 1, coreContents: [...currentContents, { category: core.category, rarity: core.rarity, ...(core.weaponModel ? { weaponModel: core.weaponModel } : {}) }] };
    return { inventory: next, added: 1 };
  }
  if (next.length >= limits.maxSlots) return { inventory: next, added: 0 };
  next.push({ itemId: closedCoreItemId(core), quantity: 1, coreContents: [{ category: core.category, rarity: core.rarity, ...(core.weaponModel ? { weaponModel: core.weaponModel } : {}) }] });
  return { inventory: next, added: 1 };
}

export function coreFromItemId(itemId: string): Core | null {
  const parsed = parseCoreItemId(itemId); return parsed?.kind === 'revealed' ? parsed.core : null;
}
export function coreRarityLabel(rarity: CoreRarity): string {
  return ({ normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Raro', legendary: 'Lendário' })[rarity];
}
