import type { HouseDeltaEntry } from './persistence';

export type HouseDeltaGuardResult = {
  allowed: HouseDeltaEntry[];
  blocked: HouseDeltaEntry[];
};

/**
 * Permite positivos e limita cada subtração à retirada legítima registrada
 * para o mesmo itemId exato. O excedente é bloqueado sem trocar sinais
 * ou misturar itens. A soma por item permanece idêntica à entrada.
 */
export function filterUnauthorizedHouseDelta(
  delta: HouseDeltaEntry[],
  authorized: Record<string, number>,
): HouseDeltaGuardResult {
  const allowed: HouseDeltaEntry[] = [];
  const blocked: HouseDeltaEntry[] = [];
  const remaining = new Map<string, number>();

  for (const entry of delta) {
    if (!Number.isSafeInteger(entry.quantity) || entry.quantity === 0) continue;
    if (entry.quantity > 0) {
      allowed.push({ ...entry });
      continue;
    }

    const available = remaining.has(entry.itemId)
      ? remaining.get(entry.itemId)!
      : Math.max(0, Number.isSafeInteger(authorized[entry.itemId]) ? authorized[entry.itemId] : 0);
    const requested = -entry.quantity;
    const permitted = Math.min(requested, available);
    remaining.set(entry.itemId, available - permitted);

    if (permitted > 0) allowed.push({ itemId: entry.itemId, quantity: -permitted });
    if (requested > permitted) blocked.push({ itemId: entry.itemId, quantity: -(requested - permitted) });
  }

  return { allowed, blocked };
}
