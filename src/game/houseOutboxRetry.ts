export const HOUSE_OUTBOX_RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 300_000] as const;

export function nextHouseOutboxRetryDelay(attempt: number): number {
  const index = Math.max(0, Math.min(HOUSE_OUTBOX_RETRY_DELAYS_MS.length - 1, Math.floor(attempt)));
  return HOUSE_OUTBOX_RETRY_DELAYS_MS[index];
}
