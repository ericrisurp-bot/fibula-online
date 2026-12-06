import { profileStorageKey, type ProfileSlotId } from './profiles.ts';

const PROFILE_SLOTS: readonly ProfileSlotId[] = [1, 2, 3];
const EQUIPMENT_STORAGE_BASES = [
  'fibula-equipped-weapons',
  'fibula:equipped-armors',
  'fibula:equipped-accessories',
  'fibula-arsenal-equipped-by-class',
  'fibula-arsenal-equipped',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readJson(key: string): unknown {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function collectStringIds(value: unknown, ids: Set<string>): void {
  if (typeof value === 'string' && value.length > 0) {
    ids.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectStringIds(entry, ids);
    return;
  }
  if (isRecord(value)) {
    for (const entry of Object.values(value)) collectStringIds(entry, ids);
  }
}

function readProfileEquipmentIds(userId: string, slot: ProfileSlotId): Set<string> {
  const ids = new Set<string>();
  if (!userId.trim()) return ids;

  for (const base of EQUIPMENT_STORAGE_BASES.slice(0, 3)) {
    collectStringIds(readJson(profileStorageKey(base, userId, slot)), ids);
  }

  const byClass = readJson(profileStorageKey('fibula-arsenal-equipped-by-class', userId, slot));
  if (isRecord(byClass)) {
    collectStringIds(byClass, ids);
  } else {
    // Compatibilidade com o formato antigo de loadout sem separação por classe.
    collectStringIds(readJson(profileStorageKey('fibula-arsenal-equipped', userId, slot)), ids);
  }

  return ids;
}

/** IDs reservados por outros perfis; o inventário atual continua sendo derivado do estado React ativo. */
export function getEquipmentIdsEquippedInOtherProfiles(
  userId: string,
  activeSlot: ProfileSlotId,
): Set<string> {
  const ids = new Set<string>();
  if (!userId.trim()) return ids;
  for (const slot of PROFILE_SLOTS) {
    if (slot === activeSlot) continue;
    for (const id of readProfileEquipmentIds(userId, slot)) ids.add(id);
  }
  return ids;
}

/** Informa qual outro perfil está reservando o item, se houver. */
export function findEquipmentOwnerInOtherProfile(
  userId: string,
  itemId: string,
  activeSlot: ProfileSlotId,
): ProfileSlotId | null {
  if (!userId.trim() || !itemId) return null;
  for (const slot of PROFILE_SLOTS) {
    if (slot === activeSlot) continue;
    if (readProfileEquipmentIds(userId, slot).has(itemId)) return slot;
  }
  return null;
}

/** Ao excluir um perfil, libera seus equipamentos sem tocar no inventário compartilhado. */
export function clearProfileEquipmentSelections(userId: string, slot: ProfileSlotId): void {
  if (!userId.trim()) return;
  for (const base of EQUIPMENT_STORAGE_BASES) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(profileStorageKey(base, userId, slot));
      }
    } catch {
      // A limpeza local é best-effort; não altera o inventário compartilhado.
    }
  }
}
