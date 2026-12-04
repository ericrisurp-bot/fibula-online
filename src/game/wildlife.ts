export type WildlifePoint = { x: number; y: number };

/** Busca o alvo mais próximo sem criar arrays intermediários nem ordenar candidatos. */
export function nearestWildlifeTarget<T extends WildlifePoint>(
  origin: WildlifePoint,
  candidates: readonly T[],
  maxDistance = Infinity,
): { target: T; distance: number } | undefined {
  let target: T | undefined;
  let nearestDistance = Infinity;

  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - origin.x, candidate.y - origin.y);
    if (distance > maxDistance || distance >= nearestDistance) continue;
    target = candidate;
    nearestDistance = distance;
  }

  return target ? { target, distance: nearestDistance } : undefined;
}
