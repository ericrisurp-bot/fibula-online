import { weaponMaterialItemId } from './weapons';

export const CORE_REVEAL_COTTON_COST = 5;

export type CoreRevealRarity = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';
export type CoreRevealBlock = 'offline' | 'chest-not-ready' | 'missing-material' | 'busy';

export type CoreRevealPlan = {
  cottonItemId: string;
  required: number;
  available: number;
  missing: number;
  blocked: CoreRevealBlock | null;
  message: string;
};

const RARITY_LABELS: Record<CoreRevealRarity, string> = {
  normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Rara', legendary: 'Lendária',
};

export function planCoreReveal(input: {
  rarity: CoreRevealRarity;
  inventory: ReadonlyArray<{ itemId: string; quantity: number }>;
  online: boolean;
  chestReady: boolean;
  busy?: boolean;
}): CoreRevealPlan {
  const cottonItemId = weaponMaterialItemId('cotton', input.rarity);
  const available = input.inventory.reduce(
    (total, stack) => stack.itemId === cottonItemId && stack.quantity > 0 ? total + stack.quantity : total,
    0,
  );
  const required = CORE_REVEAL_COTTON_COST;
  const missing = Math.max(0, required - available);
  let blocked: CoreRevealBlock | null = null;
  let message = '';
  if (input.busy) {
    blocked = 'busy';
  } else if (!input.online) {
    blocked = 'offline';
    message = 'Sem internet: revelar núcleos exige conexão.';
  } else if (!input.chestReady) {
    blocked = 'chest-not-ready';
    message = 'Aguarde o Baú terminar de carregar.';
  } else if (missing > 0) {
    blocked = 'missing-material';
    message = `Faltam ${missing} algodões ${RARITY_LABELS[input.rarity]} para revelar.`;
  }
  return { cottonItemId, required, available, missing, blocked, message };
}
