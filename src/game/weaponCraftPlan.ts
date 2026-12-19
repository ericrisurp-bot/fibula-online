import { WEAPON_RECIPES, weaponCoreCompatibility, weaponMaterialItemId, type WeaponModel } from './weapons';

export type WeaponSlot = 'wood' | 'linen' | 'mineral';
export type WeaponCraftSelection = Partial<Record<WeaponSlot, string>>;
export type WeaponCraftBlock = 'busy' | 'incompatible' | 'offline' | 'chest-not-ready' | 'incomplete' | 'missing-material';
export type WeaponCraftRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';

// Materiais que cabem em cada espaço da receita. Para novos metais, basta acrescentar aqui.
export const WEAPON_SLOT_BASES: Record<WeaponSlot, readonly string[]> = {
  wood: ['wood'],
  linen: ['linen'],
  mineral: ['stone', 'bronze'],
};

export type WeaponCraftCore = {
  rarity: WeaponCraftRarity;
  weaponModel?: string;
  affinity?: 'dano' | 'natureza';
};

export type WeaponCraftOption = { itemId: string; available: number; enough: boolean };

export type WeaponCraftRow = {
  slot: WeaponSlot;
  label: string;
  required: number;
  options: WeaponCraftOption[];
  selectedItemId: string | null;
  selectedAvailable: number;
  filled: boolean;
};

export type WeaponCraftPlan = {
  model: WeaponModel;
  rarity: WeaponCraftRarity;
  tier: 1 | 2;
  rows: WeaponCraftRow[];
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

export function weaponSlotLabel(model: WeaponModel, slot: WeaponSlot): string {
  if (slot === 'mineral') return model === 'espada' ? 'Lâmina' : 'Ponta';
  if (slot === 'linen') return 'Corda';
  return model === 'arco' ? 'Haste' : 'Cabo';
}

function countItem(inventory: ReadonlyArray<Stack>, itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId && stack.quantity > 0 ? total + stack.quantity : total, 0);
}

export function planWeaponCraft(input: {
  core: WeaponCraftCore;
  selection: WeaponCraftSelection;
  inventory: ReadonlyArray<Stack>;
  online: boolean;
  chestReady: boolean;
  busy?: boolean;
}): WeaponCraftPlan {
  const model = weaponModelFromCore(input.core);
  const rarity = input.core.rarity;
  const rows: WeaponCraftRow[] = WEAPON_RECIPES[model].materials.map(material => {
    const slot = material.base as WeaponSlot;
    const candidateIds = WEAPON_SLOT_BASES[slot].map(base => weaponMaterialItemId(base, rarity));
    const options = candidateIds
      .map(itemId => {
        const available = countItem(input.inventory, itemId);
        return { itemId, available, enough: available >= material.quantity };
      })
      .filter(option => option.available > 0);
    const chosen = input.selection[slot];
    const selectedItemId = chosen && candidateIds.includes(chosen) ? chosen : null;
    const selectedAvailable = selectedItemId ? countItem(input.inventory, selectedItemId) : 0;
    return {
      slot,
      label: weaponSlotLabel(model, slot),
      required: material.quantity,
      options,
      selectedItemId,
      selectedAvailable,
      filled: !!selectedItemId && selectedAvailable >= material.quantity,
    };
  });
  const compatibilityError = weaponCoreCompatibility(model, input.core);
  const mineralChoice = rows.find(row => row.slot === 'mineral')?.selectedItemId ?? null;
  const tier: 1 | 2 = mineralChoice === weaponMaterialItemId('bronze', rarity) ? 2 : 1;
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
  } else if (rows.some(row => !row.selectedItemId)) {
    blocked = 'incomplete';
    message = 'Escolha os materiais nos espaços da receita.';
  } else if (rows.some(row => !row.filled)) {
    blocked = 'missing-material';
    message = 'Faltam materiais da receita.';
  }
  return { model, rarity, tier, rows, compatibilityError, blocked, message };
}
