let currentProfileEpoch: number | null = null;
let profileEpochHeaderDisabled = false;
let profileStaleHandler: (() => void) | null = null;

export function setProfileEpoch(epoch: number | null): void {
  currentProfileEpoch = typeof epoch === 'number' && Number.isSafeInteger(epoch) && epoch >= 0
    ? epoch
    : null;
}

export function getProfileEpoch(): number | null {
  return currentProfileEpoch;
}

export function setProfileEpochHeaderDisabled(disabled: boolean): void {
  profileEpochHeaderDisabled = disabled;
}

export function isProfileEpochHeaderDisabled(): boolean {
  return profileEpochHeaderDisabled;
}

export function isStaleProfileError(error: unknown): boolean {
  if (typeof error === 'string') return error.includes('PERFIL_DESATUALIZADO');
  if (!error || typeof error !== 'object') return false;
  const value = error as { message?: unknown; details?: unknown; hint?: unknown };
  return [value.message, value.details, value.hint]
    .some(part => typeof part === 'string' && part.includes('PERFIL_DESATUALIZADO'));
}

export function registerProfileStaleHandler(handler: () => void): () => void {
  profileStaleHandler = handler;
  return () => {
    if (profileStaleHandler === handler) profileStaleHandler = null;
  };
}

export function notifyProfileStale(): void {
  profileStaleHandler?.();
}
