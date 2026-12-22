export const COIN_DROP_CHANCE = 0.004;
export const COIN_DROP_LIFETIME = 60;

/** Sorteio puro: não consome o PRNG sequencial da simulação. */
export function rollCoinDrop(seed: number, enemyId: number): boolean {
  let value = (seed ^ Math.imul(enemyId, 0x9E3779B1)) >>> 0;
  value = (value + 0x6D2B79F5) >>> 0;
  let mixed = value;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  const random = ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000;
  return random < COIN_DROP_CHANCE;
}
