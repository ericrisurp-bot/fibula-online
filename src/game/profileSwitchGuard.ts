import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProficiencyKey } from './engine';
import { waitForProfileSwitchSafeWithDependencies, type ProfileSwitchGuardResult } from './profileSwitchGuardCore.ts';
import {
  flushSoloMatchResultOutbox,
  flushSoloMatchStatsOutbox,
  readHouseOutbox,
  readSoloMatchResultOutbox,
  readSoloMatchStatsOutbox,
} from './persistence';
import { prepareProficiencyBatch } from './proficiencyStorage';

export async function waitForProfileSwitchSafe(
  client: SupabaseClient,
  userId: string,
  options: {
    timeoutMs?: number;
    flushProficiencies?: () => Promise<boolean>;
    blockedKeys?: ReadonlySet<ProficiencyKey>;
  } = {},
): Promise<ProfileSwitchGuardResult> {
  if (!userId.trim()) {
    return { ok: false, reason: 'Não foi possível identificar a conta atual. Entre novamente e tente trocar de perfil.' };
  }

  return waitForProfileSwitchSafeWithDependencies<ProficiencyKey>({
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    flushSoloMatchResults: () => flushSoloMatchResultOutbox(client, userId),
    flushSoloMatchStats: () => flushSoloMatchStatsOutbox(client, userId),
    readSoloMatchResults: () => readSoloMatchResultOutbox(),
    readSoloMatchStats: () => readSoloMatchStatsOutbox(),
    flushProficiencies: options.flushProficiencies ?? (async () => false),
    prepareProficiencyBatch: excludeKeys => prepareProficiencyBatch(userId, { excludeKeys }),
    readHouseOutbox: () => readHouseOutbox(),
  }, { timeoutMs: options.timeoutMs ?? 15000, blockedKeys: options.blockedKeys });
}
