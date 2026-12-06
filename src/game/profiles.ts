import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassId } from './config';

export type ProfileSlotId = 1 | 2 | 3;

export type ProfileSlot = {
  slot: ProfileSlotId;
  exists: boolean;
  active: boolean;
  primary: ClassId | null;
  secondary: ClassId | null;
  level: number;
  highestPd: number;
  highestSurvivalLevel: number;
};

export type ProfileListResult = {
  activeSlot: ProfileSlotId;
  epoch: number;
  profiles: ProfileSlot[];
};

export type ProfileMutationResult = {
  activeSlot: ProfileSlotId;
  epoch: number;
  changed: boolean;
};

export type ProfileDeleteResult = {
  activeSlot: ProfileSlotId;
  epoch: number;
  deleted: boolean;
};

const PROFILE_SLOTS: readonly ProfileSlotId[] = [1, 2, 3];
const CLASS_IDS: readonly ClassId[] = ['guerreiro', 'mago', 'arqueiro', 'druida'];
const CLASS_LABELS: Record<ClassId, string> = {
  guerreiro: 'Guerreiro',
  mago: 'Mago',
  arqueiro: 'Arqueiro',
  druida: 'Druida',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isSlotId(value: unknown): value is ProfileSlotId {
  return value === 1 || value === 2 || value === 3;
}

function isClassId(value: unknown): value is ClassId {
  return typeof value === 'string' && CLASS_IDS.includes(value as ClassId);
}

function safeCounter(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function emptyProfileSlot(slot: ProfileSlotId, active = false): ProfileSlot {
  return {
    slot,
    exists: false,
    active,
    primary: null,
    secondary: null,
    level: 0,
    highestPd: 0,
    highestSurvivalLevel: 0,
  };
}

/** Normaliza qualquer resposta válida/parcial para exatamente três posições ordenadas. */
export function normalizeProfileSlots(value: unknown, activeSlot: ProfileSlotId): ProfileSlot[] {
  const rows = Array.isArray(value) ? value : [];
  const bySlot = new Map<number, unknown>();
  for (const row of rows) {
    if (isRecord(row) && isSlotId(row.slot)) bySlot.set(row.slot, row);
  }

  return PROFILE_SLOTS.map(slot => {
    const row = bySlot.get(slot);
    if (!isRecord(row)) return emptyProfileSlot(slot);
    const exists = row.exists === true;
    const primary = isClassId(row.primary) ? row.primary : null;
    const secondary = isClassId(row.secondary) ? row.secondary : null;
    return {
      slot,
      exists,
      active: exists && slot === activeSlot,
      primary: exists ? primary : null,
      secondary: exists ? secondary : null,
      level: exists ? safeCounter(row.level) : 0,
      highestPd: exists ? safeCounter(row.highest_pd) : 0,
      highestSurvivalLevel: exists ? safeCounter(row.highest_survival_level) : 0,
    };
  });
}

function normalizeSlotId(value: unknown): ProfileSlotId {
  if (!isSlotId(value)) throw new Error('O servidor retornou um perfil ativo inválido.');
  return value;
}

function normalizeEpoch(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('O servidor retornou uma época de perfil inválida.');
  }
  return value;
}

function throwRpcError(error: { message?: string } | null): void {
  if (error) throw new Error(typeof error.message === 'string' ? error.message : 'Falha na operação de perfil.');
}

/** Lista os três slots e normaliza os dados enviados pela RPC. */
export async function listProfiles(client: SupabaseClient): Promise<ProfileListResult> {
  const { data, error } = await client.rpc('fibula_list_profiles');
  throwRpcError(error);
  if (!isRecord(data)) throw new Error('O servidor retornou uma lista de perfis inválida.');
  const activeSlot = normalizeSlotId(data.active_slot);
  return {
    activeSlot,
    epoch: normalizeEpoch(data.epoch),
    profiles: normalizeProfileSlots(data.profiles, activeSlot),
  };
}

export async function createProfile(
  client: SupabaseClient,
  slot: ProfileSlotId,
  primary: ClassId,
  secondary: ClassId,
): Promise<ProfileMutationResult> {
  if (!isSlotId(slot)) throw new Error('Slot de perfil inválido.');
  if (!isValidClassPair(primary, secondary)) throw new Error('Escolha duas classes diferentes entre as quatro disponíveis.');
  const { data, error } = await client.rpc('fibula_create_profile', {
    p_slot: slot,
    p_primary_class: primary,
    p_secondary_class: secondary,
  });
  throwRpcError(error);
  return normalizeMutationResult(data);
}

export async function switchProfile(
  client: SupabaseClient,
  slot: ProfileSlotId,
): Promise<ProfileMutationResult> {
  if (!isSlotId(slot)) throw new Error('Slot de perfil inválido.');
  const { data, error } = await client.rpc('fibula_switch_profile', { p_slot: slot });
  throwRpcError(error);
  return normalizeMutationResult(data);
}

export async function deleteProfile(
  client: SupabaseClient,
  slot: ProfileSlotId,
): Promise<ProfileDeleteResult> {
  if (!isSlotId(slot)) throw new Error('Slot de perfil inválido.');
  const { data, error } = await client.rpc('fibula_delete_profile', { p_slot: slot });
  throwRpcError(error);
  if (!isRecord(data)) throw new Error('O servidor retornou uma confirmação de exclusão inválida.');
  if (data.deleted !== slot) {
    throw new Error(
      `O servidor confirmou a exclusão do slot ${String(data.deleted)}, mas foi solicitado excluir o slot ${slot}.`,
    );
  }
  return {
    activeSlot: normalizeSlotId(data.active_slot),
    epoch: normalizeEpoch(data.epoch),
    deleted: true,
  };
}

function normalizeMutationResult(value: unknown): ProfileMutationResult {
  if (!isRecord(value)) throw new Error('O servidor retornou uma confirmação de perfil inválida.');
  return {
    activeSlot: normalizeSlotId(value.active_slot),
    epoch: normalizeEpoch(value.epoch),
    changed: value.changed === true,
  };
}

export function profileLabel(slot: ProfileSlotId): string {
  return `Perfil ${slot}`;
}

export type ProfileTile =
  | { kind: 'profile'; slot: ProfileSlotId; primary: ClassId | null; highestPd: number; active: boolean }
  | { kind: 'create'; slot: ProfileSlotId };

/** Produz os perfis existentes e um único atalho no primeiro slot vazio. */
export function buildProfileTiles(slots: readonly ProfileSlot[]): ProfileTile[] {
  const tiles: ProfileTile[] = [];
  let createAdded = false;
  for (const slotId of PROFILE_SLOTS) {
    const slot = slots.find(item => item.slot === slotId);
    if (slot?.exists) {
      tiles.push({
        kind: 'profile',
        slot: slot.slot,
        primary: slot.primary,
        highestPd: slot.highestPd,
        active: slot.active,
      });
    } else if (!createAdded) {
      tiles.push({ kind: 'create', slot: slotId });
      createAdded = true;
    }
  }
  return tiles;
}

export function profileClassesSummary(primary: ClassId | null, secondary: ClassId | null): string {
  if (!primary || !secondary) return 'Classes não definidas';
  return `${CLASS_LABELS[primary]} + ${CLASS_LABELS[secondary]}`;
}

export function nextEmptyProfileSlot(profiles: readonly ProfileSlot[]): ProfileSlotId | null {
  for (const slot of PROFILE_SLOTS) {
    if (!profiles.some(profile => profile.slot === slot && profile.exists)) return slot;
  }
  return null;
}

export function isValidClassPair(primary: unknown, secondary: unknown): boolean {
  return isClassId(primary) && isClassId(secondary) && primary !== secondary;
}

export function canCreateProfile(slot: ProfileSlotId, profiles: readonly ProfileSlot[]): boolean {
  return isSlotId(slot) && !profiles.some(profile => profile.slot === slot && profile.exists);
}

export function canDeleteProfile(slot: ProfileSlotId, profiles: readonly ProfileSlot[]): boolean {
  return isSlotId(slot) && profiles.some(profile => profile.slot === slot && profile.exists && !profile.active);
}

export function canSwitchProfile(slot: ProfileSlotId, profiles: readonly ProfileSlot[]): boolean {
  return isSlotId(slot) && profiles.some(profile => profile.slot === slot && profile.exists && !profile.active);
}

/**
 * Produz a chave legada no slot 1 e acrescenta :slotN nos slots adicionais.
 * Para bases já específicas do usuário, passe a chave-base sem o sufixo do usuário;
 * as chaves globais legadas do Arsenal permanecem literais no slot 1.
 */
export function profileStorageKey(base: string, userId: string, slot: ProfileSlotId): string {
  if (!base.trim() || !userId.trim() || !isSlotId(slot)) throw new Error('Chave de armazenamento de perfil inválida.');
  const accountGlobalLegacyKeys = new Set([
    'fibula-arsenal-equipped-by-class',
    'fibula-arsenal-equipped',
    'fibula-character-preferences',
  ]);
  const legacyKey = accountGlobalLegacyKeys.has(base) ? base : `${base}:${userId}`;
  return slot === 1 ? legacyKey : `${legacyKey}:slot${slot}`;
}


/** Ativo por padrão; definir fibula-profiles=0 no localStorage desliga o seletor como kill switch. */
export function isProfileSwitcherEnabled(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem('fibula-profiles') !== '0';
  } catch {
    return true;
  }
}

export function profileCreationChoiceText(
  slot: ProfileSlotId,
  primary: ClassId | null,
  secondary: ClassId | null,
): { footer: string; confirmation: string } {
  const primaryLabel = primary ? CLASS_LABELS[primary] : '—';
  const secondaryLabel = secondary ? CLASS_LABELS[secondary] : '—';
  return {
    footer: `Escolha uma classe principal e uma secundária para o Perfil ${slot}.`,
    confirmation: `Esta escolha é definitiva para o Perfil ${slot}. Principal: ${primaryLabel}. Secundária: ${secondaryLabel}. Não será possível trocar depois.`,
  };
}

export type ProfileModalActions = {
  showPlay: boolean;
  canPlay: boolean;
  showDelete: boolean;
  canDelete: boolean;
  playClosesModal: boolean;
  reason: string | null;
};

/** Deriva as ações disponíveis para o perfil atualmente selecionado. */
export function getProfileModalActions(
  selectedSlot: ProfileSlotId | null,
  slots: readonly ProfileSlot[],
  busy: boolean,
  blockedReason: string | null,
): ProfileModalActions {
  const selected = selectedSlot === null ? null : slots.find(slot => slot.slot === selectedSlot && slot.exists) ?? null;
  if (!selected) {
    return { showPlay: false, canPlay: false, showDelete: false, canDelete: false, playClosesModal: false, reason: null };
  }
  const canAct = !busy && !blockedReason;
  return {
    showPlay: true,
    canPlay: canAct,
    showDelete: !selected.active,
    canDelete: !selected.active && canAct,
    playClosesModal: selected.active,
    reason: blockedReason || (busy ? 'Aguarde a operação de perfil terminar para continuar.' : null),
  };
}

export type ProfileModalSelectionState = {
  selectedSlot: ProfileSlotId | null;
  confirmation: ProfileDeleteConfirmationState;
};

/** Selecionar outro perfil ou abrir criação sempre cancela uma confirmação pendente. */
export function transitionProfileModalSelection(
  state: ProfileModalSelectionState,
  action: 'select' | 'create' | 'clear' | 'cancel',
  slot?: ProfileSlotId,
): ProfileModalSelectionState {
  if (action === 'select') {
    return slot === undefined ? state : { selectedSlot: slot, confirmation: { step: 'idle' } };
  }
  if (action === 'cancel') return { ...state, confirmation: { step: 'idle' } };
  return { selectedSlot: null, confirmation: { step: 'idle' } };
}

export type ProfileDeleteConfirmationState =
  | { step: 'idle' }
  | { step: 'confirm'; slot: ProfileSlotId };

export function transitionProfileDeleteConfirmation(
  state: ProfileDeleteConfirmationState,
  action: 'request' | 'cancel' | 'confirm',
  slot?: ProfileSlotId,
): ProfileDeleteConfirmationState {
  if (action === 'request') {
    return slot === undefined ? state : { step: 'confirm', slot };
  }
  if (action === 'cancel') return { step: 'idle' };
  return state.step === 'confirm' ? { step: 'idle' } : state;
}
