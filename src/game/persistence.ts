import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassId } from './config';
import { closedCoreStackItemId, parseCoreItemId, type CoreRarity } from './cores';
import { isValidMatchStatsPayload, type MatchStatsPayload } from './matchStats';
import { coalescePendingOperations } from './houseOutbox';

export type PersistedHouseStack = { itemId: string; quantity: number };
export type SoloMatchResult = {
  kills: number;
  survivalNights: number;
  nightInvocations: number;
};

export const SOLO_MATCH_RULESET_VERSION = 'solo-v1';

const HOUSE_STORAGE_KEY = 'fibula-house-storage';
const HOUSE_STORAGE_CONFIRMED_KEY = 'fibula-house-storage-confirmed';
const HOUSE_STORAGE_DIRTY_KEY = 'fibula-house-storage-dirty';

export function normalizeHouseInventory(value: unknown): PersistedHouseStack[] {
  if (!Array.isArray(value)) return [];
  const result: PersistedHouseStack[] = [];
  const ordinaryIndexes = new Map<string, number>();
  const coreGroups = new Map<CoreRarity, { index: number; quantity: number }>();
  for (const item of value) {
    if (!item || typeof item.itemId !== 'string' || !item.itemId.trim() || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) continue;
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind === 'closed') {
      const group = coreGroups.get(parsed.rarity);
      if (group) group.quantity += item.quantity;
      else {
        coreGroups.set(parsed.rarity, { index: result.length, quantity: item.quantity });
        result.push({ itemId: '', quantity: 0 });
      }
      continue;
    }
    const existing = ordinaryIndexes.get(item.itemId);
    if (existing !== undefined) result[existing].quantity += item.quantity;
    else {
      ordinaryIndexes.set(item.itemId, result.length);
      result.push({ itemId: item.itemId, quantity: item.quantity });
    }
  }
  for (const [rarity, group] of coreGroups) result[group.index] = {
    itemId: closedCoreStackItemId(rarity), quantity: group.quantity,
  };
  return result.slice(0, 120);
}

export type HouseDeltaEntry = { itemId: string; quantity: number };
export type HouseOutboxOperation = { opId: string; delta: HouseDeltaEntry[]; sessionId?: string; attempted?: boolean };
export type HouseDeltaApplyResult =
  | { kind: 'ok'; inventory: PersistedHouseStack[]; applied: boolean; overflow: HouseDeltaEntry[]; shortfall: HouseDeltaEntry[] }
  | { kind: 'rejected'; message: string }
  | { kind: 'network'; warning?: boolean };

const HOUSE_OUTBOX_KEY = 'fibula-house-outbox';

function isValidHouseSessionId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
let persistenceResetGeneration = 0;

/** Invalida respostas de outboxes iniciadas antes da limpeza de época. */
export function discardPendingPersistenceOutboxes(): void {
  persistenceResetGeneration += 1;
}

function normalizeHouseDelta(value: unknown): HouseDeltaEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): HouseDeltaEntry[] => {
    if (!entry || typeof entry.itemId !== 'string' || entry.itemId.length < 1 || entry.itemId.length > 1000
      || !Number.isSafeInteger(entry.quantity) || entry.quantity === 0 || Math.abs(entry.quantity) > 999999) return [];
    return [{ itemId: entry.itemId, quantity: entry.quantity }];
  });
}

export function computeHouseDelta(before: unknown, after: unknown): HouseDeltaEntry[] {
  const beforeInventory = normalizeHouseInventory(before);
  const afterInventory = normalizeHouseInventory(after);
  const beforeByItem = new Map<string, number>(beforeInventory.map(item => [item.itemId, item.quantity] as const));
  const afterByItem = new Map<string, number>(afterInventory.map(item => [item.itemId, item.quantity] as const));
  const itemIds = new Set([...beforeByItem.keys(), ...afterByItem.keys()]);
  const delta: HouseDeltaEntry[] = [];
  for (const itemId of itemIds) {
    let remaining = (afterByItem.get(itemId) ?? 0) - (beforeByItem.get(itemId) ?? 0);
    while (remaining !== 0) {
      const quantity = Math.sign(remaining) * Math.min(Math.abs(remaining), 999999);
      delta.push({ itemId, quantity });
      remaining -= quantity;
    }
  }
  return delta;
}

/** Aplica localmente um delta ao snapshot, preservando a ordem dos itens já existentes. */
export function applyHouseDeltaLocally(before: PersistedHouseStack[], delta: HouseDeltaEntry[]): PersistedHouseStack[] {
  const inventory = new Map<string, number>(before.map(item => [item.itemId, item.quantity] as const));
  for (const entry of delta) {
    const current = inventory.get(entry.itemId) ?? 0;
    const next = current + entry.quantity;
    if (next <= 0) inventory.delete(entry.itemId);
    else if (inventory.has(entry.itemId) || inventory.size < 120) inventory.set(entry.itemId, next);
  }
  return Array.from(inventory, ([itemId, quantity]) => ({ itemId, quantity }));
}

export function readHouseOutbox(): HouseOutboxOperation[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(HOUSE_OUTBOX_KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored.flatMap((entry): HouseOutboxOperation[] => {
      if (!entry || typeof entry.opId !== 'string' || !entry.opId) return [];
      const delta = normalizeHouseDelta(entry.delta);
      return delta.length > 0 && delta.length <= 100
        ? [{ opId: entry.opId, delta, ...(isValidHouseSessionId(entry.sessionId) ? { sessionId: entry.sessionId } : {}), ...(typeof entry.attempted === 'boolean' ? { attempted: entry.attempted } : {}) }]
        : [];
    });
  } catch {
    return [];
  }
}

export function addHouseOutboxOperation(delta: HouseDeltaEntry[], sessionId?: string | null): HouseOutboxOperation | null {
  if (typeof window === 'undefined' || delta.length < 1 || delta.length > 100
    || delta.some(entry => !entry || typeof entry.itemId !== 'string' || entry.itemId.length < 1
      || entry.itemId.length > 1000 || !Number.isSafeInteger(entry.quantity)
      || entry.quantity === 0 || Math.abs(entry.quantity) > 999999)) return null;
  try {
    const operation: HouseOutboxOperation = {
      opId: window.crypto.randomUUID(),
      delta: delta.map(entry => ({ ...entry })),
      attempted: false,
      ...(isValidHouseSessionId(sessionId) ? { sessionId } : {}),
    };
    const outbox = readHouseOutbox();
    outbox.push(operation);
    window.localStorage.setItem(HOUSE_OUTBOX_KEY, JSON.stringify(outbox));
    return operation;
  } catch {
    return null;
  }
}

/** Substitui toda a fila em uma única gravação local, sem janela de perda parcial. */
export function coalesceHouseOutboxPendingOperations(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const current = readHouseOutbox();
    const next = coalescePendingOperations(current);
    if (JSON.stringify(current) === JSON.stringify(next)) return true;
    window.localStorage.setItem(HOUSE_OUTBOX_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** Marca antes da primeira RPC; falha ao persistir impede o envio. */
export function markHouseOutboxOperationAttempted(opId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const outbox = readHouseOutbox();
    const index = outbox.findIndex(operation => operation.opId === opId);
    if (index < 0) return false;
    if (outbox[index].attempted !== false) return true;
    const next = outbox.map((operation, currentIndex) => currentIndex === index
      ? { ...operation, attempted: true }
      : operation);
    window.localStorage.setItem(HOUSE_OUTBOX_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function removeHouseOutboxOperation(opId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const outbox = readHouseOutbox().filter(operation => operation.opId !== opId);
    window.localStorage.setItem(HOUSE_OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // A operação permanece na fila se o armazenamento local estiver indisponível.
  }
}

export async function applyHouseDelta(
  client: SupabaseClient,
  opId: string,
  delta: HouseDeltaEntry[],
  sessionId?: string,
): Promise<HouseDeltaApplyResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { kind: 'network' };
  const resetGeneration = persistenceResetGeneration;
  try {
    const { data, error } = await client.rpc('fibula_house_apply_delta', {
      p_op_id: opId,
      p_delta: delta,
      ...(sessionId ? { p_session_id: sessionId } : {}),
    });
    if (resetGeneration !== persistenceResetGeneration) return { kind: 'network' };
    if (error) {
      const rejectedCodes = new Set(['P0001', '22P02', '22003', '23514']);
      if (typeof error.code === 'string' && rejectedCodes.has(error.code)) {
        return { kind: 'rejected', message: error.message || 'O servidor recusou a alteração do Baú.' };
      }
      return { kind: 'network', ...(typeof error.code === 'string' && error.code ? { warning: true } : {}) };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { kind: 'network' };
    const result = data as Record<string, unknown>;
    if (typeof result.applied !== 'boolean' || !Array.isArray(result.inventory)) return { kind: 'network' };
    return {
      kind: 'ok',
      inventory: normalizeHouseInventory(result.inventory),
      applied: result.applied,
      overflow: normalizeHouseDelta(result.overflow),
      shortfall: normalizeHouseDelta(result.shortfall),
    };
  } catch {
    return { kind: 'network' };
  }
}


export function readLocalHouseInventory(): PersistedHouseStack[] {
  if (typeof window === 'undefined') return [];
  try {
    return normalizeHouseInventory(JSON.parse(window.localStorage.getItem(HOUSE_STORAGE_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export function readConfirmedHouseInventory(): PersistedHouseStack[] {
  if (typeof window === 'undefined') return [];
  try {
    const confirmed = window.localStorage.getItem(HOUSE_STORAGE_CONFIRMED_KEY);
    if (confirmed !== null) return normalizeHouseInventory(JSON.parse(confirmed));
    // Compatibilidade: versões anteriores usavam o cache local como último
    // estado confirmado e marcavam explicitamente quando havia escrita pendente.
    return window.localStorage.getItem(HOUSE_STORAGE_DIRTY_KEY) === '1'
      ? []
      : readLocalHouseInventory();
  } catch {
    return [];
  }
}

export async function loadHouseInventory(
  client: SupabaseClient,
  userId: string,
): Promise<{ inventory: PersistedHouseStack[]; source: 'cloud' | 'local' }> {
  try {
    // A sessão e o perfil são provisionados pela RPC segura ao iniciar a partida.
    // Não tente inserir o perfil durante a leitura do baú: o cliente não tem escrita
    // de progressão e essa tentativa fazia a leitura do armazenamento cair no fallback local.
    const { data, error } = await client
      .from('fibula_house_storage')
      .select('inventory')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (data) {
      const inventory = normalizeHouseInventory(data.inventory);
      try {
        const serialized = JSON.stringify(inventory);
        window.localStorage.setItem(HOUSE_STORAGE_KEY, serialized);
        window.localStorage.setItem(HOUSE_STORAGE_CONFIRMED_KEY, serialized);
        window.localStorage.removeItem(HOUSE_STORAGE_DIRTY_KEY);
      } catch { /* Cache local indisponível. */ }
      return { inventory, source: 'cloud' };
    }
  } catch {
    // A partida solo continua usando o estado local quando a internet/banco não responde.
    return { inventory: readLocalHouseInventory(), source: 'local' };
  }
  if (window.localStorage.getItem(HOUSE_STORAGE_DIRTY_KEY) === '1') {
    try {
      window.localStorage.setItem(HOUSE_STORAGE_KEY, '[]');
      window.localStorage.setItem(HOUSE_STORAGE_CONFIRMED_KEY, '[]');
      window.localStorage.removeItem(HOUSE_STORAGE_DIRTY_KEY);
    } catch { /* Cache local indisponível. */ }
    return { inventory: [], source: 'cloud' };
  }
  return { inventory: readLocalHouseInventory(), source: 'local' };
}

export async function loadCloudHouseInventory(
  client: SupabaseClient,
  userId: string,
): Promise<PersistedHouseStack[]> {
  const { data, error } = await client
    .from('fibula_house_storage')
    .select('inventory')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const inventory = window.localStorage.getItem(HOUSE_STORAGE_DIRTY_KEY) === '1'
      ? []
      : readLocalHouseInventory();
    if (inventory.length > 0) {
      throw new Error('Seu baú ainda não foi sincronizado com o servidor. Entre no jogo e aguarde a sincronização.');
    }
    try {
      window.localStorage.setItem(HOUSE_STORAGE_KEY, '[]');
      window.localStorage.setItem(HOUSE_STORAGE_CONFIRMED_KEY, '[]');
      window.localStorage.removeItem(HOUSE_STORAGE_DIRTY_KEY);
    } catch { /* Cache local indisponível. */ }
    return [];
  }
  const inventory = normalizeHouseInventory(data.inventory);
  try {
    const serialized = JSON.stringify(inventory);
    window.localStorage.setItem(HOUSE_STORAGE_KEY, serialized);
    window.localStorage.setItem(HOUSE_STORAGE_CONFIRMED_KEY, serialized);
    window.localStorage.removeItem(HOUSE_STORAGE_DIRTY_KEY);
  } catch { /* Cache local indisponível. */ }
  return inventory;
}

export async function transferHouseStackToDuo(
  client: SupabaseClient,
  roomId: string,
  itemId: string,
  quantity: number,
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('É necessário estar conectado para enviar itens pelo lobby.');
  }
  if (!roomId || !itemId || !Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Selecione um item e uma quantidade válida.');
  }
  const { data, error } = await client.rpc('fibula_duo_house_transfer', {
    p_room_id: roomId,
    p_item_id: itemId,
    p_quantity: quantity,
  });
  if (error) throw error;
  if (data !== true) throw new Error('O servidor não confirmou a transferência do item.');
}

export async function startSoloMatchSession(client: SupabaseClient): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('É necessário estar conectado para iniciar uma partida validada.');
  }
  const { data, error } = await client.rpc('fibula_start_solo_match');
  if (error) throw error;
  if (typeof data !== 'string' || !data) {
    throw new Error('O servidor não confirmou o início da partida.');
  }
  return data;
}

export async function abandonSoloMatchSession(
  client: SupabaseClient,
  sessionId: string,
): Promise<'accepted' | 'duplicate' | 'rejected'> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Sem conexão: o servidor não confirmou o abandono da partida.');
  }
  const { data, error } = await client.rpc('fibula_abandon_solo_match', {
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message || 'Não foi possível confirmar o abandono da partida.');
  if (data !== 'accepted' && data !== 'duplicate' && data !== 'rejected') {
    throw new Error('O servidor retornou uma resposta inválida para o abandono da partida.');
  }
  return data;
}

export async function finishSoloMatchSession(
  client: SupabaseClient,
  sessionId: string,
  result: SoloMatchResult,
): Promise<'accepted' | 'duplicate' | 'rejected'> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Sem conexão no encerramento; o resultado não foi validado nem salvo.');
  }
  const { data, error } = await client.rpc('fibula_finish_solo_match', {
    p_session_id: sessionId,
    p_kills: result.kills,
    p_survival_nights: result.survivalNights,
    p_night_invocations: result.nightInvocations,
    p_ruleset_version: SOLO_MATCH_RULESET_VERSION,
  });
  if (error) throw error;
  if (data !== 'accepted' && data !== 'duplicate' && data !== 'rejected') {
    throw new Error('O servidor retornou uma resposta inválida para a partida.');
  }
  return data;
}


type SoloMatchResultOutboxEntry = {
  userId: string;
  sessionId: string;
  kills: number;
  survivalNights: number;
  nightInvocations: number;
  createdAt: string;
};

const SOLO_MATCH_RESULT_OUTBOX_KEY = 'fibula-solo-match-result-outbox';

type SoloMatchStatsOutboxEntry = {
  userId: string;
  sessionId: string;
  payload: MatchStatsPayload;
  ready: boolean;
  attempts: number;
  createdAt: string;
};

const SOLO_MATCH_STATS_OUTBOX_KEY = 'fibula-solo-match-stats-outbox';
const SOLO_MATCH_STATS_MAX_PENDING = 20;
const SOLO_MATCH_STATS_MAX_ATTEMPTS = 3;

function isValidSoloMatchStatsOutboxEntry(value: unknown): value is SoloMatchStatsOutboxEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.userId === 'string' && entry.userId.length > 0
    && typeof entry.sessionId === 'string' && entry.sessionId.length > 0
    && isValidMatchStatsPayload(entry.payload)
    && typeof entry.ready === 'boolean'
    && Number.isSafeInteger(entry.attempts) && (entry.attempts as number) >= 0
    && (entry.attempts as number) < SOLO_MATCH_STATS_MAX_ATTEMPTS
    && typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt));
}

export function readSoloMatchStatsOutbox(): SoloMatchStatsOutboxEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(SOLO_MATCH_STATS_OUTBOX_KEY) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter(isValidSoloMatchStatsOutboxEntry).slice(-SOLO_MATCH_STATS_MAX_PENDING)
      : [];
  } catch {
    return [];
  }
}

export function enqueueSoloMatchStats(
  userId: string,
  sessionId: string,
  payload: MatchStatsPayload,
  ready: boolean,
): boolean {
  if (typeof window === 'undefined' || !userId || !sessionId || !isValidMatchStatsPayload(payload)) return false;
  try {
    const outbox = readSoloMatchStatsOutbox();
    const existingIndex = outbox.findIndex(entry => entry.userId === userId && entry.sessionId === sessionId);
    if (existingIndex >= 0) {
      const existing = outbox[existingIndex];
      if (JSON.stringify(existing.payload) !== JSON.stringify(payload)) return false;
      if (ready && !existing.ready) outbox[existingIndex] = { ...existing, ready: true };
    } else {
      outbox.push({
        userId,
        sessionId,
        payload,
        ready,
        attempts: 0,
        createdAt: new Date().toISOString(),
      });
    }
    window.localStorage.setItem(
      SOLO_MATCH_STATS_OUTBOX_KEY,
      JSON.stringify(outbox.slice(-SOLO_MATCH_STATS_MAX_PENDING)),
    );
    return true;
  } catch {
    return false;
  }
}

function markSoloMatchStatsReady(userId: string, sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const outbox = readSoloMatchStatsOutbox().map(entry =>
      entry.userId === userId && entry.sessionId === sessionId ? { ...entry, ready: true } : entry,
    );
    window.localStorage.setItem(SOLO_MATCH_STATS_OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // A telemetria é best-effort e nunca interfere no resultado da partida.
  }
}

function removeSoloMatchStatsOutboxEntry(userId: string, sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const outbox = readSoloMatchStatsOutbox().filter(entry =>
      entry.userId !== userId || entry.sessionId !== sessionId,
    );
    window.localStorage.setItem(SOLO_MATCH_STATS_OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // A confirmação será idempotente se o armazenamento local estiver indisponível.
  }
}

function recordSoloMatchStatsAttempt(entry: SoloMatchStatsOutboxEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const nextAttempts = entry.attempts + 1;
    if (nextAttempts >= SOLO_MATCH_STATS_MAX_ATTEMPTS) {
      removeSoloMatchStatsOutboxEntry(entry.userId, entry.sessionId);
      return;
    }
    const outbox = readSoloMatchStatsOutbox().map(current =>
      current.userId === entry.userId && current.sessionId === entry.sessionId
        ? { ...current, attempts: nextAttempts }
        : current,
    );
    window.localStorage.setItem(SOLO_MATCH_STATS_OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // Não propaga falhas locais de telemetria para o fluxo do jogo.
  }
}

export async function flushSoloMatchStatsOutbox(
  client: SupabaseClient,
  userId: string,
): Promise<{ sent: number; pending: number }> {
  let sent = 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent, pending: readSoloMatchStatsOutbox().filter(entry => entry.userId === userId).length };
  }
  const resetGeneration = persistenceResetGeneration;
  const pending = readSoloMatchStatsOutbox().filter(entry => entry.userId === userId && entry.ready);
  for (const entry of pending) {
    try {
      const { data, error } = await client.rpc('fibula_record_match_stats', {
        p_session_id: entry.sessionId,
        p_stats: entry.payload,
      });
      if (resetGeneration !== persistenceResetGeneration) break;
      if (error) throw error;
      if (data === 'recorded' || data === 'duplicate' || data === 'rejected') {
        removeSoloMatchStatsOutboxEntry(userId, entry.sessionId);
        sent += 1;
      } else {
        recordSoloMatchStatsAttempt(entry);
        break;
      }
    } catch {
      recordSoloMatchStatsAttempt(entry);
      // Uma falha de rede encerra este ciclo; não fazemos retry agressivo.
      break;
    }
  }
  return {
    sent,
    pending: readSoloMatchStatsOutbox().filter(entry => entry.userId === userId).length,
  };
}

function isValidSoloMatchResultOutboxEntry(value: unknown): value is SoloMatchResultOutboxEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.userId === 'string' && entry.userId.length > 0
    && typeof entry.sessionId === 'string' && entry.sessionId.length > 0
    && Number.isSafeInteger(entry.kills) && (entry.kills as number) >= 0
    && Number.isSafeInteger(entry.survivalNights) && (entry.survivalNights as number) >= 0
    && (entry.nightInvocations === undefined || (Number.isSafeInteger(entry.nightInvocations) && (entry.nightInvocations as number) >= 0))
    && typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt));
}

export function readSoloMatchResultOutbox(): SoloMatchResultOutboxEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(SOLO_MATCH_RESULT_OUTBOX_KEY) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter(isValidSoloMatchResultOutboxEntry).map(entry => ({
        ...entry,
        nightInvocations: Number.isSafeInteger(entry.nightInvocations) ? entry.nightInvocations : 0,
      }))
      : [];
  } catch {
    return [];
  }
}

export function enqueueSoloMatchResult(
  userId: string,
  sessionId: string,
  result: SoloMatchResult,
  deathConfirmed: boolean,
): boolean {
  if (deathConfirmed !== true || typeof window === 'undefined' || !userId || !sessionId
    || !Number.isSafeInteger(result.kills) || result.kills < 0
    || !Number.isSafeInteger(result.survivalNights) || result.survivalNights < 0
    || !Number.isSafeInteger(result.nightInvocations) || result.nightInvocations < 0) return false;
  try {
    const outbox = readSoloMatchResultOutbox();
    const existing = outbox.find(entry => entry.userId === userId && entry.sessionId === sessionId);
    if (existing) {
      return existing.kills === result.kills && existing.survivalNights === result.survivalNights
        && existing.nightInvocations === result.nightInvocations;
    }
    outbox.push({
      userId,
      sessionId,
      kills: result.kills,
      survivalNights: result.survivalNights,
      nightInvocations: result.nightInvocations,
      createdAt: new Date().toISOString(),
    });
    window.localStorage.setItem(SOLO_MATCH_RESULT_OUTBOX_KEY, JSON.stringify(outbox));
    return true;
  } catch {
    return false;
  }
}

export async function flushSoloMatchResultOutbox(
  client: SupabaseClient,
  userId: string,
): Promise<{ accepted: number; duplicate: number; rejected: number; pending: number }> {
  let accepted = 0;
  let duplicate = 0;
  let rejected = 0;
  const resetGeneration = persistenceResetGeneration;
  const pending = readSoloMatchResultOutbox().filter(entry => entry.userId === userId);
  for (const entry of pending) {
    try {
      const result = await finishSoloMatchSession(client, entry.sessionId, {
        kills: entry.kills,
        survivalNights: entry.survivalNights,
        nightInvocations: entry.nightInvocations,
      });
      if (resetGeneration !== persistenceResetGeneration) break;
      if (result === 'accepted') {
        accepted += 1;
        markSoloMatchStatsReady(userId, entry.sessionId);
      } else if (result === 'duplicate') {
        duplicate += 1;
        markSoloMatchStatsReady(userId, entry.sessionId);
      } else {
        rejected += 1;
        removeSoloMatchStatsOutboxEntry(userId, entry.sessionId);
      }
      removeSoloMatchResultOutboxEntry(userId, entry.sessionId);
    } catch {
      // Falhas de rede ou respostas inesperadas mantêm o resultado para nova tentativa.
      break;
    }
  }
  // Envia apenas telemetrias já liberadas após confirmação do finish/abandono.
  try {
    await flushSoloMatchStatsOutbox(client, userId);
  } catch {
    // Falhas de telemetria nunca podem afetar o resultado da partida.
  }
  return {
    accepted,
    duplicate,
    rejected,
    pending: readSoloMatchResultOutbox().filter(entry => entry.userId === userId).length,
  };
}

function removeSoloMatchResultOutboxEntry(userId: string, sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const outbox = readSoloMatchResultOutbox().filter(entry =>
      entry.userId !== userId || entry.sessionId !== sessionId,
    );
    window.localStorage.setItem(SOLO_MATCH_RESULT_OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // Se a confirmação não puder ser removida localmente, o retry será idempotente.
  }
}


export type ClassChoice = {
  primary: ClassId;
  secondary: ClassId;
  source: 'player' | 'grandfathered';
};

export type ClassChoiceRequestResult = {
  choice: ClassChoice | null;
  error: string | null;
};

const CLASS_CHOICE_IDS = ['guerreiro', 'mago', 'arqueiro', 'druida'] as const;

function isClassChoiceId(value: unknown): value is ClassId {
  return typeof value === 'string' && (CLASS_CHOICE_IDS as readonly string[]).includes(value);
}

function parseClassChoice(value: unknown): ClassChoice | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data.chosen !== true || !isClassChoiceId(data.primary) || !isClassChoiceId(data.secondary)
    || data.primary === data.secondary || (data.source !== 'player' && data.source !== 'grandfathered')) return null;
  return { primary: data.primary, secondary: data.secondary, source: data.source };
}

export async function fetchClassChoice(client: SupabaseClient): Promise<ClassChoice | null | undefined> {
  try {
    const { data, error } = await client.rpc('fibula_get_class_choice');
    if (error) return undefined;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
    const response = data as Record<string, unknown>;
    if (response.chosen === false) return null;
    return parseClassChoice(data) ?? undefined;
  } catch {
    return undefined;
  }
}

export function friendlyClassChoiceError(message: string): string {
  switch (message) {
    case 'Perfil não encontrado.':
      return 'Não foi possível criar sua conta de jogador. Tente novamente em instantes.';
    case 'Sessão não autorizada.':
      return 'Sua sessão expirou. Saia e entre pela Arena novamente.';
    case 'As classes desta conta já foram escolhidas e são definitivas.':
      return 'As classes desta conta já foram escolhidas e são definitivas.';
    default:
      return message;
  }
}

export async function chooseClasses(
  client: SupabaseClient,
  primary: ClassId,
  secondary: ClassId,
): Promise<ClassChoiceRequestResult> {
  if (!isClassChoiceId(primary) || !isClassChoiceId(secondary) || primary === secondary) {
    return { choice: null, error: 'Escolha duas classes diferentes.' };
  }
  try {
    const { data, error } = await client.rpc('fibula_choose_classes', {
      p_primary_class: primary,
      p_secondary_class: secondary,
    });
    if (error) return { choice: null, error: friendlyClassChoiceError(error.message) || 'O servidor não aceitou a escolha. Tente novamente.' };
    const choice = parseClassChoice(data);
    if (!choice) return { choice: null, error: 'O servidor retornou uma confirmação inválida. Tente novamente.' };
    return { choice, error: null };
  } catch {
    return { choice: null, error: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.' };
  }
}

export type PdLoadout = {
  primaryClass: string | null;
  secondaryClass: string | null;
  weapons: object;
  armors: object;
  accessories: object;
};

function isLoadoutObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isLoadoutStringMap(value: unknown): value is Record<string, string> {
  return isLoadoutObject(value) && Object.values(value).every(
    entry => typeof entry === 'string' && entry.trim().length > 0,
  );
}

function isLoadoutNestedStringMap(value: unknown): value is Record<string, Record<string, string>> {
  return isLoadoutObject(value) && Object.values(value).every(isLoadoutStringMap);
}

export async function fetchPdLoadout(client: SupabaseClient): Promise<PdLoadout | null | undefined> {
  try {
    const { data, error } = await client.rpc('fibula_get_pd_loadout');
    if (error) return undefined;
    if (data === null) return null;
    if (!isLoadoutObject(data)
      || !(data.primary_class === null || (typeof data.primary_class === 'string' && data.primary_class.trim().length > 0))
      || !(data.secondary_class === null || (typeof data.secondary_class === 'string' && data.secondary_class.trim().length > 0))
      || !isLoadoutStringMap(data.weapons)
      || !isLoadoutNestedStringMap(data.armors)
      || !isLoadoutNestedStringMap(data.accessories)) return undefined;
    return {
      primaryClass: data.primary_class,
      secondaryClass: data.secondary_class,
      weapons: data.weapons,
      armors: data.armors,
      accessories: data.accessories,
    };
  } catch {
    return undefined;
  }
}

export type PdLoadoutSaveResult = { saved: true; message: null } | { saved: false; message: string };

export async function savePdLoadout(client: SupabaseClient, loadout: PdLoadout): Promise<PdLoadoutSaveResult> {
  try {
    const { data, error } = await client.rpc('fibula_save_pd_loadout', {
      p_primary_class: loadout.primaryClass,
      p_secondary_class: loadout.secondaryClass,
      p_weapons: loadout.weapons,
      p_armors: loadout.armors,
      p_accessories: loadout.accessories,
    });
    if (error) {
      return { saved: false, message: error.message || 'O servidor recusou o equipamento. Tente novamente.' };
    }
    if (data !== true) {
      return { saved: false, message: 'O servidor não confirmou o equipamento. A seleção anterior foi restaurada.' };
    }
    return { saved: true, message: null };
  } catch {
    return { saved: false, message: 'Não foi possível salvar o equipamento. Verifique sua conexão e tente novamente.' };
  }
}

export async function reportHighestPd(client: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await client.rpc('fibula_report_pd');
    if (error || typeof data !== 'number' || !Number.isSafeInteger(data)) return null;
    return data;
  } catch {
    return null;
  }
}
