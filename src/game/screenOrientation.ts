import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';

type ScreenOrientationTarget = 'portrait' | 'landscape';

type LockKey = `${string}:${ScreenOrientationTarget}`;

let lastSuccessfulLock: LockKey | null = null;
let lockGeneration = 0;
let pendingLock: { key: LockKey; promise: Promise<boolean> } | null = null;

function getPlatform(): string {
  return Capacitor.getPlatform();
}

export function isNativeLockAvailable(): boolean {
  return getPlatform() === 'android' && Capacitor.isPluginAvailable('ScreenOrientation');
}

async function applyLock(target: ScreenOrientationTarget): Promise<boolean> {
  const platform = getPlatform();
  const key = `${platform}:${target}` as LockKey;
  if (lastSuccessfulLock === key && !pendingLock) return true;
  if (pendingLock?.key === key) return pendingLock.promise;

  const previousPending = pendingLock?.promise.catch(() => false);
  const generation = ++lockGeneration;
  let promise: Promise<boolean>;
  promise = (async () => {
    if (previousPending) await previousPending;
    try {
      if (platform === 'android') {
        if (!Capacitor.isPluginAvailable('ScreenOrientation')) {
          throw new Error('O plugin nativo ScreenOrientation não está registrado. Gere e instale um novo APK.');
        }
        await ScreenOrientation.lock({ orientation: target });
      } else {
        if (typeof window === 'undefined') throw new Error('A API de orientação do navegador não está disponível.');
        const orientation = window.screen.orientation as unknown as {
          type?: string;
          lock?: (value: ScreenOrientationTarget) => Promise<void>;
        };
        if (target === 'portrait' && orientation.type?.startsWith('portrait')) {
          if (generation === lockGeneration) lastSuccessfulLock = key;
          return true;
        }
        if (typeof orientation.lock !== 'function') {
          throw new Error('Este navegador/WebView não oferece screen.orientation.lock().');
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
      if (pendingLock?.promise === promise) pendingLock = null;
    }
  })();
  pendingLock = { key, promise };
  return promise;
}

export function lockPortrait(): Promise<boolean> {
  return applyLock('portrait');
}

export function lockLandscape(): Promise<boolean> {
  return applyLock('landscape');
}

export async function unlock(): Promise<boolean> {
  const platform = getPlatform();
  try {
    if (platform === 'android') {
      if (!Capacitor.isPluginAvailable('ScreenOrientation')) {
        throw new Error('O plugin nativo ScreenOrientation não está registrado.');
      }
      await ScreenOrientation.unlock();
    } else {
      const orientation = typeof window !== 'undefined'
        ? window.screen.orientation as unknown as { unlock?: () => void }
        : undefined;
      if (typeof orientation?.unlock !== 'function') {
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
