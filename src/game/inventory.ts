export type InventoryStack = {
  itemId: string;
  quantity: number;
  coreContents?: import('./cores').ClosedCoreContents[];
};

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export function getBaseItemId(itemId: string): string {
  return itemId.split(':', 1)[0];
}

export function getItemRarity(itemId: string): ItemRarity | undefined {
  const rarity = itemId.split(':')[1];
  return rarity === 'common' || rarity === 'uncommon' || rarity === 'rare' || rarity === 'legendary'
    ? rarity
    : undefined;
}

export function getRarityItemId(itemId: string, rarity?: ItemRarity): string {
  return rarity ? `${getBaseItemId(itemId)}:${rarity}` : getBaseItemId(itemId);
}

export type InventoryLimits = {
  maxSlots: number;
  maxPerSlot: number;
};

export type AddItemResult = {
  inventory: InventoryStack[];
  added: number;
};

/**
 * Fills partial stacks of the same item first, then creates new slots.
 * Any amount that does not fit remains in the world as a drop.
 */
export function addToInventory(
  inventory: InventoryStack[],
  itemId: string,
  requested: number,
  limits: InventoryLimits,
  coreContents?: import('./cores').ClosedCoreContents[],
): AddItemResult {
  const amount = Math.max(0, Math.floor(requested));
  const next = inventory.map(stack => ({ ...stack }));
  if (!itemId || amount === 0) return { inventory: next, added: 0 };

  let remaining = amount;
  let coreContentOffset = 0;
  for (const stack of next) {
    if (stack.itemId !== itemId || remaining <= 0) continue;
    const room = Math.max(0, limits.maxPerSlot - stack.quantity);
    const added = Math.min(room, remaining);
    stack.quantity += added;
    if (coreContents?.length && added > 0) {
      stack.coreContents = [...(stack.coreContents ?? []), ...coreContents.slice(coreContentOffset, coreContentOffset + added)];
      coreContentOffset += added;
    }
    remaining -= added;
  }

  while (remaining > 0 && next.length < limits.maxSlots) {
    const added = Math.min(limits.maxPerSlot, remaining);
    next.push({ itemId, quantity: added, ...(coreContents?.length ? { coreContents: coreContents.slice(coreContentOffset, coreContentOffset + added) } : {}) });
    coreContentOffset += added;
    remaining -= added;
  }

  return { inventory: next, added: amount - remaining };
}

export function getItemQuantity(inventory: InventoryStack[], itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId ? total + stack.quantity : total, 0);
}
