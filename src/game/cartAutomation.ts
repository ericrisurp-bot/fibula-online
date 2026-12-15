import { addToCartInventory, type CartInventoryLimits, type InventoryStack } from './inventory';

/**
 * Tenta devolver um lote completo à carroça.
 * A operação é atômica: se qualquer produto não couber, nenhum produto é inserido.
 */
export function tryAddCartOutputBatch(
  inventory: readonly InventoryStack[],
  outputs: readonly InventoryStack[],
  limits: CartInventoryLimits,
): { ok: true; inventory: InventoryStack[] } | { ok: false; inventory: InventoryStack[] } {
  let next = inventory.map(stack => ({ ...stack }));

  for (const output of outputs) {
    const quantity = Math.max(0, Math.floor(output.quantity));
    if (!output.itemId || quantity <= 0) continue;

    const result = addToCartInventory(next, output.itemId, quantity, limits);
    if (result.added !== quantity) {
      return { ok: false, inventory: inventory.map(stack => ({ ...stack })) };
    }
    next = result.inventory;
  }

  return { ok: true, inventory: next };
}

/**
 * Calcula somente lotes completos de carvão no modo automático.
 * Diferente do modo manual legado, madeira excedente não é consumida.
 */
export function calculateCampfireAutomationBatch(woodAvailable: number): {
  woodConsumed: number;
  charcoalProduced: number;
  woodRemaining: number;
} {
  const available = Math.max(0, Math.floor(woodAvailable));
  const batches = Math.floor(available / 4);
  const woodConsumed = batches * 4;

  return {
    woodConsumed,
    charcoalProduced: batches * 2,
    woodRemaining: available - woodConsumed,
  };
}
