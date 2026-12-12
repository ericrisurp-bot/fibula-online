export const CAMPFIRE_WOOD_BATCH_SIZE = 4;
export const CAMPFIRE_CHARCOAL_PER_BATCH = 2;
export const CAMPFIRE_MAX_WOOD_PER_LOAD = 15;

/**
 * Cada grupo completo de quatro madeiras gera dois carvões e consome um dia.
 * Sobras são queimadas; não entram em uma produção futura.
 */
export function calculateCampfireWoodProduction(woodQuantity: number): {
  woodConsumed: number;
  charcoalProduced: number;
  productionDays: number;
  woodDiscarded: number;
} {
  const woodConsumed = Number.isFinite(woodQuantity)
    ? Math.min(CAMPFIRE_MAX_WOOD_PER_LOAD, Math.max(0, Math.floor(woodQuantity)))
    : 0;
  const completeBatches = Math.floor(woodConsumed / CAMPFIRE_WOOD_BATCH_SIZE);

  return {
    woodConsumed,
    charcoalProduced: completeBatches * CAMPFIRE_CHARCOAL_PER_BATCH,
    productionDays: completeBatches,
    woodDiscarded: woodConsumed % CAMPFIRE_WOOD_BATCH_SIZE,
  };
}
