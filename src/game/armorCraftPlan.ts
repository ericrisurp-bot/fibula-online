import { ARMOR_CORE_EQUIPMENT_TO_PIECE, type ArmorLining, type ArmorPiece, type ArmorType } from './armor';
import { armorMaterialItemIds } from './armorCrafting';

export type ArmorSlot = 'base' | 'lining';
export type ArmorCraftSelection = Partial<Record<ArmorSlot, string>>;
export type ArmorCraftBlock = 'busy' | 'invalid-core' | 'offline' | 'chest-not-ready' | 'incomplete' | 'missing-material';
export type ArmorCraftRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';

// Materiais que cabem em cada espaço. O tipo da armadura vem do material base escolhido.
// Para novos metais/forros, basta acrescentar aqui (e a receita correspondente no servidor).
export const ARMOR_BASE_CANDIDATES: ReadonlyArray<{ type: ArmorType }> = [{ type: 'couro' }, { type: 'bronze' }];
export const ARMOR_LINING_CANDIDATES: readonly ArmorLining[] = ['algodao', 'linho', 'couro_refinado'];

export type ArmorCraftCore = {
  rarity: ArmorCraftRarity;
  equipmentType?: string;
};

export type ArmorCraftOption = { itemId: string; available: number; required: number; enough: boolean };

export type ArmorCraftRow = {
  slot: ArmorSlot;
  label: string;
  required: number;
  options: ArmorCraftOption[];
  selectedItemId: string | null;
  selectedAvailable: number;
  filled: boolean;
};

export type ArmorCraftPlan = {
  piece: ArmorPiece | null;
  rarity: ArmorCraftRarity;
  type: ArmorType | null;
  lining: ArmorLining | null;
  rows: ArmorCraftRow[];
  blocked: ArmorCraftBlock | null;
  message: string;
};

type Stack = { itemId: string; quantity: number };

export function armorPieceFromCore(core: Pick<ArmorCraftCore, 'equipmentType'>): ArmorPiece | null {
  const type = core.equipmentType;
  if (!type || !Object.prototype.hasOwnProperty.call(ARMOR_CORE_EQUIPMENT_TO_PIECE, type)) return null;
  return ARMOR_CORE_EQUIPMENT_TO_PIECE[type as keyof typeof ARMOR_CORE_EQUIPMENT_TO_PIECE];
}

function countItem(inventory: ReadonlyArray<Stack>, itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId && stack.quantity > 0 ? total + stack.quantity : total, 0);
}

export function planArmorCraft(input: {
  core: ArmorCraftCore;
  selection: ArmorCraftSelection;
  inventory: ReadonlyArray<Stack>;
  online: boolean;
  chestReady: boolean;
  busy?: boolean;
}): ArmorCraftPlan {
  const rarity = input.core.rarity;
  const piece = armorPieceFromCore(input.core);
  if (!piece) {
    return { piece: null, rarity, type: null, lining: null, rows: [], blocked: input.busy ? 'busy' : 'invalid-core', message: 'Este núcleo de armadura não é válido.' };
  }

  // Base: cada candidato tem o seu tipo e a sua quantidade.
  const baseCandidates = ARMOR_BASE_CANDIDATES.map(candidate => {
    const recipe = armorMaterialItemIds(candidate.type, piece, 'algodao', rarity).base;
    return { type: candidate.type, itemId: recipe.itemId, required: recipe.quantity, available: countItem(input.inventory, recipe.itemId) };
  });
  const chosenBase = baseCandidates.find(candidate => candidate.itemId === input.selection.base) ?? null;
  const type: ArmorType | null = chosenBase?.type ?? null;

  // Forro: a quantidade depende do tipo escolhido (sem base escolhida, mostra a do couro).
  const liningType: ArmorType = type ?? 'couro';
  const liningCandidates = ARMOR_LINING_CANDIDATES.map(lining => {
    const recipe = armorMaterialItemIds(liningType, piece, lining, rarity).lining;
    return { lining, itemId: recipe.itemId, required: recipe.quantity, available: countItem(input.inventory, recipe.itemId) };
  });
  const chosenLining = liningCandidates.find(candidate => candidate.itemId === input.selection.lining) ?? null;

  const baseRow: ArmorCraftRow = {
    slot: 'base',
    label: 'Base',
    required: chosenBase?.required ?? Math.min(...baseCandidates.map(candidate => candidate.required)),
    options: baseCandidates
      .filter(candidate => candidate.available > 0)
      .map(candidate => ({ itemId: candidate.itemId, available: candidate.available, required: candidate.required, enough: candidate.available >= candidate.required })),
    selectedItemId: chosenBase?.itemId ?? null,
    selectedAvailable: chosenBase?.available ?? 0,
    filled: !!chosenBase && chosenBase.available >= chosenBase.required,
  };
  const liningRow: ArmorCraftRow = {
    slot: 'lining',
    label: 'Forro',
    required: liningCandidates[0].required,
    options: liningCandidates
      .filter(candidate => candidate.available > 0)
      .map(candidate => ({ itemId: candidate.itemId, available: candidate.available, required: candidate.required, enough: candidate.available >= candidate.required })),
    selectedItemId: chosenLining?.itemId ?? null,
    selectedAvailable: chosenLining?.available ?? 0,
    filled: !!chosenLining && chosenLining.available >= chosenLining.required,
  };
  const rows = [baseRow, liningRow];

  let blocked: ArmorCraftBlock | null = null;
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
  return { piece, rarity, type, lining: chosenLining?.lining ?? null, rows, blocked, message };
}
