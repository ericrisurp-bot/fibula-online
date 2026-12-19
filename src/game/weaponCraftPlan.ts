import { WEAPON_RECIPES, weaponCoreCompatibility, weaponMaterialItemId, type WeaponModel } from './weapons';

export type WeaponMineral = 'stone' | 'bronze';
export type WeaponCraftBlock = 'busy' | 'incompatible' | 'offline' | 'chest-not-ready' | 'missing-material';
export type WeaponCraftRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';

export type WeaponCraftCore = {
  rarity: WeaponCraftRarity;
  weaponModel?: string;
  affinity?: 'dano' | 'natureza';
};

export type WeaponCraftRow = {
  slot: 'wood' | 'linen' | 'mineral';
  itemId: string;
  required: number;
  available: number;
  enough: boolean;
};

export type WeaponCraftPlan = {
  model: WeaponModel;
  rarity: WeaponCraftRarity;
  mineral: WeaponMineral;
  tier: 1 | 2;
  rows: WeaponCraftRow[];
  mineralOptions: Array<{ base: WeaponMineral; itemId: string; available: number; enough: boolean }>;
  compatibilityError: string | null;
  blocked: WeaponCraftBlock | null;
  message: string;
};

type Stack = { itemId: string; quantity: number };

export function weaponModelFromCore(core: Pick<WeaponCraftCore, 'weaponModel' | 'affinity'>): WeaponModel {
  if (core.weaponModel === 'espada') return 'espada';
  if (core.weaponModel === 'arco') return 'arco';
  return core.affinity === 'natureza' ? 'bastao' : 'cajado';
}

function countItem(inventory: ReadonlyArray<Stack>, itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId && stack.quantity > 0 ? total + stack.quantity : total, 0);
}

function mineralRequired(model: WeaponModel): number {
  return WEAPON_RECIPES[model].materials.find(material => material.base === 'mineral')?.quantity ?? 0;
}

// Pedra se houver o suficiente; senão bronze se houver; senão pedra (para mostrar a falta).
export function defaultWeaponMineral(core: WeaponCraftCore, inventory: ReadonlyArray<Stack>): WeaponMineral {
  const model = weaponModelFromCore(core);
  const required = mineralRequired(model);
  if (countItem(inventory, weaponMaterialItemId('stone', core.rarity)) >= required) return 'stone';
  if (countItem(inventory, weaponMaterialItemId('bronze', core.rarity)) >= required) return 'bronze';
  return 'stone';
}

export function planWeaponCraft(input: {
  core: WeaponCraftCore;
  mineral: WeaponMineral;
  inventory: ReadonlyArray<Stack>;
  online: boolean;
  chestReady: boolean;
  busy?: boolean;
}): WeaponCraftPlan {
  const model = weaponModelFromCore(input.core);
  const rarity = input.core.rarity;
  const rows: WeaponCraftRow[] = WEAPON_RECIPES[model].materials.map(material => {
    const base = material.base === 'mineral' ? input.mineral : material.base;
    const itemId = weaponMaterialItemId(base, rarity);
    const available = countItem(input.inventory, itemId);
    return { slot: material.base, itemId, required: material.quantity, available, enough: available >= material.quantity };
  });
  const required = mineralRequired(model);
  const mineralOptions = (['stone', 'bronze'] as const).map(base => {
    const itemId = weaponMaterialItemId(base, rarity);
    const available = countItem(input.inventory, itemId);
    return { base, itemId, available, enough: available >= required };
  });
  const compatibilityError = weaponCoreCompatibility(model, input.core);
  let blocked: WeaponCraftBlock | null = null;
  let message = '';
  if (input.busy) {
    blocked = 'busy';
  } else if (compatibilityError) {
    blocked = 'incompatible';
    message = compatibilityError;
  } else if (!input.online) {
    blocked = 'offline';
    message = 'Sem conexão: fabricar exige internet.';
  } else if (!input.chestReady) {
    blocked = 'chest-not-ready';
    message = 'Aguarde o Baú terminar de carregar.';
  } else if (rows.some(row => !row.enough)) {
    blocked = 'missing-material';
    message = 'Faltam materiais da receita.';
  }
  return { model, rarity, mineral: input.mineral, tier: input.mineral === 'bronze' ? 2 : 1, rows, mineralOptions, compatibilityError, blocked, message };
}
