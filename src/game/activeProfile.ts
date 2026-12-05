import type { ProfileSlotId } from './profiles.ts';
import { profileStorageKey } from './profiles.ts';

const activeSlotsByUser = new Map<string, ProfileSlotId>();

function isProfileSlotId(value: unknown): value is ProfileSlotId {
  return value === 1 || value === 2 || value === 3;
}

function cacheKey(userId: string): string {
  return `fibula-active-profile-slot:${userId}`;
}

/** Retorna o slot resolvido em memória para o usuário; usuários novos começam no Perfil 1. */
export function getActiveProfileSlot(userId: string): ProfileSlotId {
  return activeSlotsByUser.get(userId) ?? 1;
}

/** Atualiza o slot em memória e tenta persistir um cache local tolerante a falhas. */
export function setActiveProfileSlot(userId: string, slot: ProfileSlotId): void {
  if (!userId.trim() || !isProfileSlotId(slot)) return;
  activeSlotsByUser.set(userId, slot);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(cacheKey(userId), String(slot));
  } catch {
    // O estado em memória continua válido quando o armazenamento não está disponível.
  }
}

/** Lê somente valores de slot válidos do cache; não altera o estado em memória. */
export function readCachedActiveProfileSlot(userId: string): ProfileSlotId | null {
  if (!userId.trim()) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const value = localStorage.getItem(cacheKey(userId));
    if (value === '1') return 1;
    if (value === '2') return 2;
    if (value === '3') return 3;
    return null;
  } catch {
    return null;
  }
}

/** Resolve uma chave local usando o slot ativo já inicializado para o usuário. */
export function activeProfileKey(base: string, userId: string): string {
  return profileStorageKey(base, userId, getActiveProfileSlot(userId));
}

/** Mantém o namespace legado no Perfil 1 e isola IndexedDB nos perfis adicionais. */
export function profileScopedUserId(userId: string, slot?: ProfileSlotId): string {
  const resolvedSlot = slot ?? getActiveProfileSlot(userId);
  return resolvedSlot === 1 ? userId : `${userId}#slot${resolvedSlot}`;
}
