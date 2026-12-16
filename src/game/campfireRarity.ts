import { getItemRarity, getRarityItemId, getBaseItemId, type InventoryStack } from './inventory';
import { CONFIG, type ResourceRarity } from './config';

const NEXT_RARITY: Record<ResourceRarity, ResourceRarity | null> = {
  common: 'uncommon',
  uncommon: 'rare',
  rare: 'legendary',
  legendary: null,
};

export const CAMPFIRE_SUPERIOR_WOOD_CHANCE = CONFIG.campfire.superiorWoodChance;
export const CAMPFIRE_WOOD_PER_SUPERIOR_GUARANTEE = CONFIG.campfire.woodPerSuperiorGuarantee;

export type CampfireWoodRewardResult = {
  outputs: InventoryStack[];
  progress: number;
};

/**
 * Calcula recompensas por unidade de madeira consumida, respeitando a ordem
 * das pilhas e a raridade de cada entrada. O chamador só confirma o progresso
 * quando o lote de produção é efetivamente iniciado.
 */
export function calculateCampfireSuperiorWoodRewards(
  inventory: readonly InventoryStack[],
  woodConsumed: number,
  progress: number,
  random: () => number,
): CampfireWoodRewardResult {
  const remainingToProcess = Math.max(0, Math.floor(woodConsumed));
  let remaining = remainingToProcess;
  let nextProgress = Math.min(CAMPFIRE_WOOD_PER_SUPERIOR_GUARANTEE - 1,
    Math.max(0, Math.floor(Number.isFinite(progress) ? progress : 0)));
  const outputs = new Map<string, number>();

  for (const stack of inventory) {
    if (remaining <= 0) break;
    if (getBaseItemId(stack.itemId) !== 'wood') continue;
    const quantity = Math.min(remaining, Math.max(0, Math.floor(stack.quantity)));
    if (quantity <= 0) continue;
    const inputRarity = getItemRarity(stack.itemId);
    // Madeira sem sufixo é Normal: sua primeira recompensa superior é Comum.
    const superiorRarity = inputRarity ? NEXT_RARITY[inputRarity] : 'common';
    const superiorItemId = superiorRarity ? getRarityItemId('wood', superiorRarity) : null;

    for (let index = 0; index < quantity; index += 1) {
      nextProgress += 1;
      const guaranteed = nextProgress >= CAMPFIRE_WOOD_PER_SUPERIOR_GUARANTEE;
      if (guaranteed) nextProgress = 0;
      const bonus = superiorItemId !== null && random() < CAMPFIRE_SUPERIOR_WOOD_CHANCE;
      if (superiorItemId && (guaranteed || bonus)) {
        outputs.set(superiorItemId, (outputs.get(superiorItemId) ?? 0) + 1);
      }
    }
    remaining -= quantity;
  }

  return {
    outputs: Array.from(outputs, ([itemId, quantity]) => ({ itemId, quantity })),
    progress: nextProgress,
  };
}
