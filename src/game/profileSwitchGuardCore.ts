export type ProfileSwitchGuardResult =
  | { ok: true }
  | { ok: false; reason: string };

export type ProfileSwitchGuardPendingBatch = {
  deltas?: object;
};

export type ProfileSwitchGuardDependencies<K extends string = string> = {
  isOnline: () => boolean;
  flushSoloMatchResults: () => Promise<unknown>;
  flushSoloMatchStats: () => Promise<unknown>;
  readSoloMatchResults: () => readonly unknown[];
  readSoloMatchStats: () => readonly unknown[];
  flushProficiencies: () => Promise<boolean>;
  prepareProficiencyBatch: (excludeKeys: ReadonlySet<K>) => Promise<ProfileSwitchGuardPendingBatch | null>;
  readHouseOutbox: () => readonly unknown[];
};

export async function waitForProfileSwitchSafeWithDependencies<K extends string = string>(
  dependencies: ProfileSwitchGuardDependencies<K>,
  options: { timeoutMs?: number; blockedKeys?: ReadonlySet<K> } = {},
): Promise<ProfileSwitchGuardResult> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const blockedKeys = options.blockedKeys ?? new Set<K>();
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
    if (!await dependencies.flushProficiencies()) {
      return { ok: false, reason: 'Não foi possível sincronizar as proficiências pendentes. Tente novamente com conexão.' };
    }
    const pendingBatch = await dependencies.prepareProficiencyBatch(blockedKeys);
    const hasUnblockedPendingKeys = pendingBatch
      ? Object.keys(pendingBatch.deltas ?? {}).some(key => !(blockedKeys as ReadonlySet<string>).has(key))
      : false;
    if (hasUnblockedPendingKeys) {
      return { ok: false, reason: 'Ainda há um lote de proficiências pendente de envio. Tente novamente com conexão.' };
    }

    try {
      dependencies.readHouseOutbox();
    } catch {
      // A fila da casa pertence à conta e nunca bloqueia a troca de perfil.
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
