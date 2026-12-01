import { Capacitor } from '@capacitor/core';

export type ScreenOrientationTarget = 'portrait' | 'landscape';

type ScreenOrientationAdapter = {
  isNative: () => boolean;
  lock: (options: { orientation: ScreenOrientationTarget }) => Promise<void>;
  unlock: () => Promise<void>;
};

type PendingLock = {
  key: string;
  generation: number;
  promise: Promise<boolean>;
};

let adapterForTests: ScreenOrientationAdapter | null = null;
let lastSuccessfulLock: string | null = null;
let lockGeneration = 0;
let pendingLock: PendingLock | null = null;

export function setScreenOrientationAdapterForTests(adapter: ScreenOrientationAdapter | null): void {
  adapterForTests = adapter;
  lastSuccessfulLock = null;
  pendingLock = null;
  lockGeneration += 1;
}

function getPlatform(): string {
  return Capacitor.getPlatform();
}

function isNativePlatform(): boolean {
  return adapterForTests?.isNative() ?? getPlatform() === 'android';
}

export function isNativeLockAvailable(): boolean {
  if (adapterForTests) return adapterForTests.isNative();
  return getPlatform() === 'android' && Capacitor.isPluginAvailable('ScreenOrientation');
}

async function lockNative(target: ScreenOrientationTarget): Promise<void> {
  if (adapterForTests) {
    await adapterForTests.lock({ orientation: target });
    return;
  }
  const { ScreenOrientation } = await import('@capacitor/screen-orientation');
  if (!Capacitor.isPluginAvailable('ScreenOrientation')) {
    throw new Error('O plugin nativo ScreenOrientation não está registrado. Gere e instale um novo APK.');
  }
  await ScreenOrientation.lock({ orientation: target });
}

async function unlockNative(): Promise<void> {
  if (adapterForTests) {
    await adapterForTests.unlock();
    return;
  }
  const { ScreenOrientation } = await import('@capacitor/screen-orientation');
  if (!Capacitor.isPluginAvailable('ScreenOrientation')) {
    throw new Error('O plugin nativo ScreenOrientation não está registrado.');
  }
  await ScreenOrientation.unlock();
}

async function applyLock(target: ScreenOrientationTarget): Promise<boolean> {
  const native = isNativePlatform();
  const platform = native ? 'android' : getPlatform();
  const key = `${platform}:${target}`;
  if (lastSuccessfulLock === key && !pendingLock) return true;
  if (pendingLock?.key === key) return pendingLock.promise;

  const previousPending = pendingLock?.promise.catch(() => false);
  const generation = ++lockGeneration;
  const entry: PendingLock = {
    key,
    generation,
    promise: Promise.resolve(false),
  };
  entry.promise = (async () => {
    if (previousPending) await previousPending;
    try {
      if (native) {
        await lockNative(target);
      } else {
        if (typeof window === 'undefined') throw new Error('A API de orientação do navegador não está disponível.');
        const orientation = window.screen.orientation as unknown as {
          type: string;
          lock: (value: ScreenOrientationTarget) => Promise<void>;
        };
        if (target === 'portrait' && orientation.type.startsWith('portrait')) {
          if (generation === lockGeneration) lastSuccessfulLock = key;
          return true;
        }
        await orientation.lock(target);
      }
      if (generation === lockGeneration) lastSuccessfulLock = key;
      return true;
    } catch (error) {
      console.warn(`[Fíbula] Falha ao travar a orientação em ${target} (${platform}).`, error);
      if (generation === lockGeneration) lastSuccessfulLock = null;
      return false;
    } finally {
      if (pendingLock?.generation === generation) pendingLock = null;
    }
  })();
  pendingLock = entry;
  return entry.promise;
}

export function lockPortrait(): Promise<boolean> {
  return applyLock('portrait');
}

export function lockLandscape(): Promise<boolean> {
  return applyLock('landscape');
}

export async function unlock(): Promise<boolean> {
  const platform = isNativePlatform() ? 'android' : getPlatform();
  try {
    if (isNativePlatform()) {
      await unlockNative();
    } else {
      const orientation = typeof window !== 'undefined' ? window.screen.orientation : undefined;
      if (!orientation || typeof orientation.unlock !== 'function') {
        throw new Error('Este navegador/WebView não oferece screen.orientation.unlock().');
      }
      orientation.unlock();
    }
    lockGeneration += 1;
    lastSuccessfulLock = null;
    return true;
  } catch (error) {
    console.warn(`[Fíbula] Falha ao destravar a orientação (${platform}).`, error);
    return false;
  }
}
