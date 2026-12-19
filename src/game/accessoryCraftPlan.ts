import { ACCESSORY_LININGS, ACCESSORY_RECIPE, accessoryMaterialItemIds, accessoryTypeFromCore } from './accessories';
import type { AccessoryLining } from './accessoryCrafting';
import type { CoreEquipmentType } from './cores';

export type AccessorySlot = 'base' | 'lining';
export type AccessoryCraftSelection = Partial<Record<AccessorySlot, string>>;
export type AccessoryCraftBlock = 'busy' | 'invalid-core' | 'offline' | 'chest-not-ready' | 'incomplete' | 'missing-material';
export type AccessoryCraftRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';
export type AccessoryCraftType = 'colar' | 'pulseira' | 'cinto';

export type AccessoryCraftCore = {
  rarity: AccessoryCraftRarity;
  equipmentType?: string;
};

export type AccessoryCraftOption = { itemId: string; available: number; required: number; enough: boolean };

export type AccessoryCraftRow = {
  slot: AccessorySlot;
  label: string;
  required: number;
  options: AccessoryCraftOption[];
  selectedItemId: string | null;
  selectedAvailable: number;
  filled: boolean;
};

export type AccessoryCraftPlan = {
  type: AccessoryCraftType | null;
  rarity: AccessoryCraftRarity;
  lining: AccessoryLining | null;
  rows: AccessoryCraftRow[];
  blocked: AccessoryCraftBlock | null;
  message: string;
};

type Stack = { itemId: string; quantity: number };

function countItem(inventory: ReadonlyArray<Stack>, itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId && stack.quantity > 0 ? total + stack.quantity : total, 0);
}

export function planAccessoryCraft(input: {
  core: AccessoryCraftCore;
  selection: AccessoryCraftSelection;
  inventory: ReadonlyArray<Stack>;
  online: boolean;
  chestReady: boolean;
  busy?: boolean;
}): AccessoryCraftPlan {
  const rarity = input.core.rarity;
  const type = accessoryTypeFromCore(input.core.equipmentType as CoreEquipmentType | undefined);
  if (!type) {
    return { type: null, rarity, lining: null, rows: [], blocked: input.busy ? 'busy' : 'invalid-core', message: 'O núcleo não possui um tipo válido de acessório.' };
  }
  const recipe = ACCESSORY_RECIPE[rarity];

  // Base: hoje só a barra de bronze. Para novos metais, acrescente candidatos aqui (e a receita no servidor).
  const baseItemId = accessoryMaterialItemIds(rarity, 'linho').base.itemId;
  const baseAvailable = countItem(input.inventory, baseItemId);
  const baseSelected = input.selection.base === baseItemId;
  const baseRow: AccessoryCraftRow = {
    slot: 'base',
    label: 'Base',
    required: recipe.base,
    options: baseAvailable > 0 ? [{ itemId: baseItemId, available: baseAvailable, required: recipe.base, enough: baseAvailable >= recipe.base }] : [],
    selectedItemId: baseSelected ? baseItemId : null,
    selectedAvailable: baseSelected ? baseAvailable : 0,
    filled: baseSelected && baseAvailable >= recipe.base,
  };

  const liningCandidates = ACCESSORY_LININGS.map(lining => {
    const itemId = accessoryMaterialItemIds(rarity, lining).lining.itemId;
    return { lining, itemId, available: countItem(input.inventory, itemId) };
  });
  const chosenLining = liningCandidates.find(candidate => candidate.itemId === input.selection.lining) ?? null;
  const liningRow: AccessoryCraftRow = {
    slot: 'lining',
    label: 'Alça',
    required: recipe.lining,
    options: liningCandidates
      .filter(candidate => candidate.available > 0)
      .map(candidate => ({ itemId: candidate.itemId, available: candidate.available, required: recipe.lining, enough: candidate.available >= recipe.lining })),
    selectedItemId: chosenLining?.itemId ?? null,
    selectedAvailable: chosenLining?.available ?? 0,
    filled: !!chosenLining && chosenLining.available >= recipe.lining,
  };
  const rows = [baseRow, liningRow];

  let blocked: AccessoryCraftBlock | null = null;
  let message = '';
  if (input.busy) {
    blocked = 'busy';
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
  return { type, rarity, lining: chosenLining?.lining ?? null, rows, blocked, message };
}
