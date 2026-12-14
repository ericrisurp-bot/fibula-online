export type InventoryStack = {
  itemId: string;
  quantity: number;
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
): AddItemResult {
  const amount = Math.max(0, Math.floor(requested));
  const next = inventory.map(stack => ({ ...stack }));
  if (!itemId || amount === 0) return { inventory: next, added: 0 };

  let remaining = amount;
  for (const stack of next) {
    if (stack.itemId !== itemId || remaining <= 0) continue;
    const room = Math.max(0, limits.maxPerSlot - stack.quantity);
    const added = Math.min(room, remaining);
    stack.quantity += added;
    remaining -= added;
  }

  while (remaining > 0 && next.length < limits.maxSlots) {
    const added = Math.min(limits.maxPerSlot, remaining);
    next.push({ itemId, quantity: added });
    remaining -= added;
  }

  return { inventory: next, added: amount - remaining };
}

export function getItemQuantity(inventory: InventoryStack[], itemId: string): number {
  return inventory.reduce((total, stack) => stack.itemId === itemId ? total + stack.quantity : total, 0);
}


export type CartInventoryLimits = {
  maxSlots: number;
  maxTotal: number;
};

/** Agrupa stacks antigos pelo itemId exato, preservando a quantidade total. */
export function normalizeCartInventory(inventory: readonly InventoryStack[]): InventoryStack[] {
  const totals = new Map<string, number>();
  for (const stack of inventory) {
    if (!stack || typeof stack.itemId !== 'string' || !stack.itemId || !Number.isFinite(stack.quantity) || stack.quantity <= 0) continue;
    const quantity = Math.floor(stack.quantity);
    if (quantity <= 0) continue;
    totals.set(stack.itemId, (totals.get(stack.itemId) ?? 0) + quantity);
  }
  return Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
}

/**
 * Insere na carroça agrupando por itemId exato (incluindo raridade), limitado
 * simultaneamente por tipos/slots e pelo total de unidades. Excedentes existentes
 * são preservados; enquanto o total estiver acima do limite, nenhuma entrada ocorre.
 */
export function addToCartInventory(
  inventory: readonly InventoryStack[],
  itemId: string,
  requested: number,
  limits: CartInventoryLimits,
): AddItemResult {
  const next = normalizeCartInventory(inventory);
  const amount = Math.max(0, Math.floor(requested));
  if (!itemId || amount <= 0) return { inventory: next, added: 0 };

  const total = next.reduce((sum, stack) => sum + stack.quantity, 0);
  const room = Math.max(0, limits.maxTotal - total);
  if (room <= 0) return { inventory: next, added: 0 };
  const existing = next.find(stack => stack.itemId === itemId);
  if (!existing && next.length >= limits.maxSlots) return { inventory: next, added: 0 };

  const added = Math.min(amount, room);
  if (existing) existing.quantity += added;
  else next.push({ itemId, quantity: added });
  return { inventory: next, added };
}
