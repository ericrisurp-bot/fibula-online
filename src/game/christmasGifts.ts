import type { CookingMeal, CookingServerState } from './cooking';
import type { Core, CoreRarity } from './cores';
import type { CraftedWeapon } from './weapons';
import type { CraftedArmor } from './armorCrafting';

export type ChristmasGiftKind = 'material' | 'meal' | 'equipment' | 'core';
export type ChristmasGiftStatus = {
  can_open: boolean; open_day: string; today: string;
  earned: number; opened: number; available: number; in_chest: number;
};
export type ChristmasGiftReward =
  | { kind: 'material'; rarity: CoreRarity; reward: { itemId: string; quantity: number } }
  | { kind: 'meal'; rarity: CoreRarity; reward: { meal: CookingMeal } }
  | { kind: 'equipment'; rarity: CoreRarity; reward: { weapon: CraftedWeapon } | { armor: CraftedArmor } }
  | { kind: 'core'; rarity: CoreRarity; reward: { itemId: string; quantity: number; core: Core } };
export type ChristmasGiftOpenResult = ChristmasGiftReward & {
  inventory: Array<{ itemId: string; quantity: number }>;
  cooking: CookingServerState;
  earned: number; opened: number; available: number;
};

const RARITIES: readonly CoreRarity[] = ['normal', 'common', 'uncommon', 'rare', 'legendary'];
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const invalid = (detail: string) => new Error('O servidor retornou dados inválidos para o presente de Natal: ' + detail);
const readCount = (value: unknown, field: string) => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw invalid('o campo "' + field + '" está ausente ou inválido.');
  return value as number;
};
const readRarity = (value: unknown): CoreRarity => {
  if (!RARITIES.includes(value as CoreRarity)) throw invalid('a raridade está ausente ou é desconhecida.');
  return value as CoreRarity;
};
function readInventory(value: unknown) {
  if (!Array.isArray(value) || !value.every(entry => isObject(entry)
    && typeof entry.itemId === 'string' && entry.itemId.length > 0
    && Number.isSafeInteger(entry.quantity) && (entry.quantity as number) > 0)) {
    throw invalid('o inventário atualizado está ausente ou inválido.');
  }
  return value as Array<{ itemId: string; quantity: number }>;
}
function readMeal(value: unknown): CookingMeal {
  if (!isObject(value) || typeof value.id !== 'string' || !value.id
    || (value.slot !== 'quick' && value.slot !== 'pan') || typeof value.name !== 'string' || !value.name
    || typeof value.icon !== 'string' || typeof value.rarity !== 'string'
    || !isObject(value.effects) || !Array.isArray(value.ingredients)
    || !value.ingredients.every(entry => isObject(entry) && typeof entry.itemId === 'string'
      && Number.isSafeInteger(entry.quantity) && (entry.quantity as number) > 0)
    || (value.durationSeconds !== undefined && (typeof value.durationSeconds !== 'number' || !Number.isFinite(value.durationSeconds)))
    || (value.herbExtended !== undefined && typeof value.herbExtended !== 'boolean')) {
    throw invalid('a refeição recebida está ausente ou inválida.');
  }
  if (!Object.values(value.effects).every(effect => typeof effect === 'number' && Number.isFinite(effect))) {
    throw invalid('os efeitos da refeição contêm valores inválidos.');
  }
  return value as unknown as CookingMeal;
}
function readCooking(value: unknown): CookingServerState {
  if (!isObject(value) || typeof value.now_ms !== 'number' || !Number.isFinite(value.now_ms)) {
    throw invalid('o estado da cozinha está ausente ou inválido.');
  }
  const readMeals = (key: 'prepared' | 'ready' | 'pending') => {
    const list = value[key];
    if (!Array.isArray(list)) throw invalid('a lista "' + key + '" da cozinha está ausente ou inválida.');
    return list.map(readMeal);
  };
  return { now_ms: value.now_ms, prepared: readMeals('prepared'), ready: readMeals('ready'), pending: readMeals('pending') };
}
function readCore(value: unknown): Core {
  const coreAttributeKeys = ['forca', 'velocidadeAtaque', 'inteligencia', 'destreza', 'vida', 'armadura', 'resistenciaMagica', 'velocidadeMovimento', 'esquiva'];
  const armorEquipmentTypes = ['capacete', 'peitoral', 'leggings', 'bota', 'luva'];
  if (!isObject(value) || typeof value.id !== 'string' || !value.id
    || (value.category !== 'weapon' && value.category !== 'armor')
    || !RARITIES.includes(value.rarity as CoreRarity) || typeof value.surp !== 'boolean'
    || !Array.isArray(value.attributes) || value.attributes.length === 0
    || !value.attributes.every(entry => isObject(entry) && typeof entry.key === 'string'
      && coreAttributeKeys.includes(entry.key)
      && typeof entry.value === 'number' && Number.isFinite(entry.value) && entry.value > 0)
    || (value.weaponModel !== undefined && !['espada', 'arco', 'cajado'].includes(String(value.weaponModel)))
    || (value.affinity !== undefined && value.affinity !== 'dano' && value.affinity !== 'natureza')
    || (value.equipmentType !== undefined && !armorEquipmentTypes.includes(String(value.equipmentType)))
    || (value.category === 'weapon' && value.equipmentType !== undefined)
    || (value.category === 'armor' && (value.weaponModel !== undefined || value.affinity !== undefined))) {
    throw invalid('o núcleo revelado está ausente ou inválido.');
  }
  return value as unknown as Core;
}
function readWeapon(value: unknown): CraftedWeapon {
  if (!isObject(value) || typeof value.id !== 'string' || !value.id
    || !['espada', 'arco', 'cajado', 'bastao'].includes(String(value.model))
    || !RARITIES.includes(value.rarity as CoreRarity) || (value.tier !== 1 && value.tier !== 2)
    || typeof value.damage !== 'number' || !Number.isFinite(value.damage) || value.damage < 0
    || typeof value.surp !== 'boolean' || typeof value.core_surp !== 'boolean'
    || (value.core_affinity !== null && value.core_affinity !== 'dano' && value.core_affinity !== 'natureza')
    || typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))
    || !Array.isArray(value.attributes) || !value.attributes.every(entry => isObject(entry)
      && typeof entry.key === 'string' && typeof entry.value === 'number' && Number.isFinite(entry.value))) {
    throw invalid('a arma recebida está ausente ou inválida.');
  }
  return {
    id: value.id, model: value.model as CraftedWeapon['model'], rarity: value.rarity as CoreRarity,
    tier: value.tier, damage: value.damage, surp: value.surp, coreSurp: value.core_surp,
    coreAffinity: value.core_affinity as CraftedWeapon['coreAffinity'],
    attributes: value.attributes as CraftedWeapon['attributes'],
    craftedBy: typeof value.crafted_by === 'string' ? value.crafted_by : null, createdAt: value.created_at,
  };
}
function readArmor(value: unknown): CraftedArmor {
  if (!isObject(value) || typeof value.id !== 'string' || !value.id
    || !['capacete', 'peitoral', 'calca', 'bota', 'luva'].includes(String(value.piece))
    || !['couro', 'bronze'].includes(String(value.type)) || !RARITIES.includes(value.rarity as CoreRarity)
    || !Number.isSafeInteger(value.stars) || (value.stars as number) < 1
    || typeof value.surp !== 'boolean' || !['algodao', 'linho', 'couro_refinado'].includes(String(value.lining))
    || typeof value.lining_value !== 'number' || !Number.isFinite(value.lining_value) || value.lining_value <= 0
    || typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))
    || !Array.isArray(value.attributes) || !value.attributes.every(entry => isObject(entry)
      && typeof entry.key === 'string' && typeof entry.value === 'number' && Number.isFinite(entry.value))) {
    throw invalid('a armadura recebida está ausente ou inválida.');
  }
  return {
    id: value.id, piece: value.piece as CraftedArmor['piece'], type: value.type as CraftedArmor['type'],
    rarity: value.rarity as CoreRarity, stars: value.stars as number, surp: value.surp,
    attributes: value.attributes as CraftedArmor['attributes'], lining: value.lining as CraftedArmor['lining'],
    liningValue: value.lining_value, craftedBy: typeof value.crafted_by === 'string' ? value.crafted_by : null,
    createdAt: value.created_at,
  };
}

export function parseChristmasGiftStatus(value: unknown): ChristmasGiftStatus {
  if (!isObject(value) || typeof value.can_open !== 'boolean'
    || typeof value.open_day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.open_day)
    || typeof value.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.today)) {
    throw invalid('a situação dos presentes está ausente ou inválida.');
  }
  return {
    can_open: value.can_open, open_day: value.open_day, today: value.today,
    earned: readCount(value.earned, 'earned'), opened: readCount(value.opened, 'opened'),
    available: readCount(value.available, 'available'), in_chest: readCount(value.in_chest, 'in_chest'),
  };
}

export function parseChristmasGiftOpenResult(value: unknown): ChristmasGiftOpenResult {
  if (!isObject(value)) throw invalid('a resposta não é um objeto.');
  const kind = value.kind;
  if (kind !== 'material' && kind !== 'meal' && kind !== 'equipment' && kind !== 'core') {
    throw invalid('o tipo de prêmio é desconhecido.');
  }
  const rarity = readRarity(value.rarity);
  const inventory = readInventory(value.inventory);
  const cooking = readCooking(value.cooking);
  const earned = readCount(value.earned, 'earned');
  const opened = readCount(value.opened, 'opened');
  const available = readCount(value.available, 'available');
  if (!isObject(value.reward)) throw invalid('os dados do prêmio estão ausentes ou inválidos.');
  let result: ChristmasGiftReward;
  if (kind === 'material') {
    if (typeof value.reward.itemId !== 'string' || !value.reward.itemId
      || !Number.isSafeInteger(value.reward.quantity) || (value.reward.quantity as number) < 1) {
      throw invalid('o material recebido está ausente ou inválido.');
    }
    result = { kind, rarity, reward: { itemId: value.reward.itemId, quantity: value.reward.quantity as number } };
  } else if (kind === 'meal') {
    const meal = readMeal(value.reward.meal);
    if (meal.slot !== 'quick') throw invalid('a refeição do presente não pertence ao espaço de refeições rápidas.');
    if (meal.rarity !== rarity) throw invalid('a raridade da refeição não corresponde à raridade do prêmio.');
    result = { kind, rarity, reward: { meal } };
  } else if (kind === 'core') {
    if (typeof value.reward.itemId !== 'string' || !value.reward.itemId
      || !Number.isSafeInteger(value.reward.quantity) || value.reward.quantity !== 1) {
      throw invalid('o item do núcleo está ausente ou inválido.');
    }
    const core = readCore(value.reward.core);
    if (core.category !== 'weapon' && core.category !== 'armor') throw invalid('o núcleo recebido não é de arma ou armadura.');
    if (core.rarity !== rarity) throw invalid('a raridade do núcleo não corresponde à raridade do prêmio.');
    result = { kind, rarity, reward: { itemId: value.reward.itemId, quantity: 1, core } };
  } else if ('weapon' in value.reward) {
    const weapon = readWeapon(value.reward.weapon);
    if (weapon.rarity !== rarity) throw invalid('a raridade da arma não corresponde à raridade do prêmio.');
    result = { kind, rarity, reward: { weapon } };
  } else if ('armor' in value.reward) {
    const armor = readArmor(value.reward.armor);
    if (armor.rarity !== rarity) throw invalid('a raridade da armadura não corresponde à raridade do prêmio.');
    result = { kind, rarity, reward: { armor } };
  } else {
    throw invalid('o equipamento recebido não contém arma nem armadura.');
  }
  return { ...result, inventory, cooking, earned, opened, available };
}

export const CHRISTMAS_GIFT_RARITY_LABELS: Record<CoreRarity, string> = {
  normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Rara', legendary: 'Lendária',
};
export const CHRISTMAS_GIFT_RARITY_COLORS: Record<CoreRarity, string> = {
  normal: '#a5a5a5', common: '#36d66f', uncommon: '#348cff', rare: '#a34be8', legendary: '#ff8a24',
};
const MATERIAL_NAMES: Record<string, string> = {
  wood: 'Madeira', stone: 'Pedra', tin: 'Estanho', charcoal: 'Carvão', bronze: 'Bronze',
  cotton: 'Algodão', linen: 'Linho', refined_leather: 'Couro refinado', wolf_hide: 'Couro de lobo',
  tomato: 'Tomate', cabbage: 'Repolho', herbs: 'Ervas', wolf_meat: 'Carne de lobo',
  chicken_meat: 'Frango', feather: 'Pena', jabuticaba: 'Jabuticaba', sugarcane: 'Cana-de-açúcar',
  potato: 'Batata', carrot: 'Cenoura', tilapia: 'Tilápia', tambaqui: 'Tambaqui',
  pintado_surubim: 'Pintado / Surubim', lambari: 'Lambari', tucunare: 'Tucunaré',
};
export function christmasGiftMaterialName(itemId: string): string {
  const base = itemId.split(':')[0];
  return MATERIAL_NAMES[base] ?? base.replace(/_/g, ' ').replace(/^./, letter => letter.toLocaleUpperCase('pt-BR'));
}
export function christmasGiftTitle(result: ChristmasGiftReward): string {
  if (result.kind === 'material') return christmasGiftMaterialName(result.reward.itemId);
  if (result.kind === 'meal') return result.reward.meal.name;
  if (result.kind === 'core') return 'Núcleo revelado';
  return 'weapon' in result.reward
    ? ({ espada: 'Espada', arco: 'Arco', cajado: 'Cajado', bastao: 'Bastão da Natureza' } as const)[result.reward.weapon.model]
    : ({ capacete: 'Capacete', peitoral: 'Peitoral', calca: 'Calça', bota: 'Bota', luva: 'Luva' } as const)[result.reward.armor.piece];
}
export function christmasGiftDescription(result: ChristmasGiftReward): string {
  if (result.kind === 'material') return 'Quantidade: ' + result.reward.quantity;
  if (result.kind === 'meal') return 'A refeição foi para o seu Baú.';
  if (result.kind === 'core') return 'Os atributos do núcleo já foram revelados.';
  return 'Equipamento salvo no seu Arsenal.';
}
export function christmasGiftIcon(result: ChristmasGiftReward): string {
  if (result.kind === 'material') return '🎁';
  if (result.kind === 'meal') return result.reward.meal.icon;
  if (result.kind === 'core') return '💠';
  return 'weapon' in result.reward ? '⚔️' : '🛡️';
}
