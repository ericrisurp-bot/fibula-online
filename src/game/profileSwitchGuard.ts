import type { SupabaseClient } from '@supabase/supabase-js';
import {
  flushSoloMatchResultOutbox,
  flushSoloMatchStatsOutbox,
  readHouseOutbox,
  readSoloMatchResultOutbox,
  readSoloMatchStatsOutbox,
} from './persistence';
import { prepareProficiencyBatch } from './proficiencyStorage';

export type ProfileSwitchGuardResult =
  | { ok: true }
  | { ok: false; reason: string };

export type ProfileSwitchGuardDependencies = {
  isOnline: () => boolean;
  flushSoloMatchResults: () => Promise<unknown>;
  flushSoloMatchStats: () => Promise<unknown>;
  readSoloMatchResults: () => readonly unknown[];
  readSoloMatchStats: () => readonly unknown[];
  flushProficiencies: () => Promise<boolean>;
  prepareProficiencyBatch: () => Promise<unknown | null>;
  readHouseOutbox: () => readonly unknown[];
};

export async function waitForProfileSwitchSafeWithDependencies(
  dependencies: ProfileSwitchGuardDependencies,
  options: { timeoutMs?: number } = {},
): Promise<ProfileSwitchGuardResult> {
  const timeoutMs = options.timeoutMs ?? 15000;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const work = (async (): Promise<ProfileSwitchGuardResult> => {
    if (!dependencies.isOnline()) {
      return { ok: false, reason: 'Sem conexão com a internet. Conecte-se e tente trocar de perfil novamente.' };
    }

    await dependencies.flushSoloMatchResults();
    await dependencies.flushSoloMatchStats();

    if (dependencies.readSoloMatchResults().length > 0) {
      return { ok: false, reason: 'Ainda há resultados de partida pendentes de envio. Tente novamente com conexão.' };
    }
    if (dependencies.readSoloMatchStats().length > 0) {
      return { ok: false, reason: 'Ainda há estatísticas de partida pendentes de envio. Tente novamente com conexão.' };
    }

    if (!dependencies.isOnline()) {
      return { ok: false, reason: 'Sem conexão com a internet. Conecte-se e tente trocar de perfil novamente.' };
    }
    const proficiencyFlushSucceeded = await dependencies.flushProficiencies();
    if (!proficiencyFlushSucceeded) {
      return { ok: false, reason: 'Não foi possível sincronizar as proficiências pendentes. Tente novamente com conexão.' };
    }
    const pendingBatch = await dependencies.prepareProficiencyBatch();
    if (pendingBatch) {
      return { ok: false, reason: 'Ainda há um lote de proficiências pendente de envio. Tente novamente com conexão.' };
    }

    // A fila da casa pertence à conta, não ao perfil. A leitura é intencional,
    // mas operações pendentes da casa não impedem a troca.
    try {
      dependencies.readHouseOutbox();
    } catch {
      // Falha de leitura da fila da casa também não bloqueia a troca de perfil.
    }
    return { ok: true };
  })();

  const timedOut = new Promise<ProfileSwitchGuardResult>(resolve => {
    timeout = setTimeout(() => resolve({
      ok: false,
      reason: 'A sincronização demorou demais. Verifique sua conexão e tente novamente.',
    }), timeoutMs);
  });

  try {
    return await Promise.race([work, timedOut]);
  } catch {
    return { ok: false, reason: 'Não foi possível confirmar a sincronização dos dados. Tente novamente com conexão.' };
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export async function waitForProfileSwitchSafe(
  client: SupabaseClient,
  userId: string,
  options: {
    timeoutMs?: number;
    flushProficiencies?: () => Promise<boolean>;
  } = {},
): Promise<ProfileSwitchGuardResult> {
  if (!userId.trim()) {
    return { ok: false, reason: 'Não foi possível identificar a conta atual. Entre novamente e tente trocar de perfil.' };
  }

  return waitForProfileSwitchSafeWithDependencies({
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    flushSoloMatchResults: () => flushSoloMatchResultOutbox(client, userId),
    flushSoloMatchStats: () => flushSoloMatchStatsOutbox(client, userId),
    readSoloMatchResults: () => readSoloMatchResultOutbox(),
    readSoloMatchStats: () => readSoloMatchStatsOutbox(),
    flushProficiencies: options.flushProficiencies ?? (async () => false),
    prepareProficiencyBatch: () => prepareProficiencyBatch(userId),
    readHouseOutbox: () => readHouseOutbox(),
  }, { timeoutMs: options.timeoutMs ?? 15000 });
}
