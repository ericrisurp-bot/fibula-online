export type HouseServerSnapshotGuard = {
  snapshot: string;
  expiresAt: number;
};

export type HouseSyncGuardDecision = {
  shouldSync: boolean;
  nextGuard: HouseServerSnapshotGuard | null;
};

/**
 * Evita calcular diferenças enquanto o React ainda exibe o inventário anterior
 * ao snapshot autoritativo aplicado diretamente ao motor.
 */
export function evaluateHouseSyncGuard(
  currentSnapshot: string,
  guard: HouseServerSnapshotGuard | null,
  now: number,
): HouseSyncGuardDecision {
  if (!guard) return { shouldSync: true, nextGuard: null };
  if (currentSnapshot === guard.snapshot || now >= guard.expiresAt) {
    return { shouldSync: true, nextGuard: null };
  }
  return { shouldSync: false, nextGuard: guard };
}

/**
 * Só libera uma fabricação quando o drain confirmou todas as operações locais.
 * O callback de drain também aguarda uma sincronização que já esteja em andamento.
 */
export async function drainHouseOutboxBeforeCraft(
  drain: () => Promise<'done' | 'network' | 'closed'>,
  hasPendingOperations: () => boolean,
): Promise<boolean> {
  const outcome = await drain();
  return outcome === 'done' && !hasPendingOperations();
}


/** Atualiza o snapshot React usado quando o motor está desmontado. */
export function applyHouseInventoryToSnapshot<T extends { house: { inventory: Array<{ itemId: string; quantity: number }> } }>(
  snapshot: T,
  inventory: Array<{ itemId: string; quantity: number }>,
): T {
  return {
    ...snapshot,
    house: { ...snapshot.house, inventory: inventory.map(item => ({ ...item })) },
  } as T;
}

/** Impede que um efeito/closure criado para uma geração anterior enfileire deltas. */
export function isHouseInventoryGenerationCurrent(capturedGeneration: number, currentGeneration: number): boolean {
  return capturedGeneration === currentGeneration;
}
