export const DUO_INVITE_TIMEOUT_MS = 30_000;

/** Returns a whole-second countdown, clamped to the server's 30-second invite window. */
export function getDuoInviteSecondsRemaining(invitedAt: number, now = Date.now()): number {
  if (!Number.isFinite(invitedAt) || !Number.isFinite(now)) return 30;
  return Math.max(0, Math.min(30, Math.ceil((invitedAt + DUO_INVITE_TIMEOUT_MS - now) / 1000)));
}
