import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { App } from '@capacitor/app';
import { useAndroidRelease, type AndroidRelease } from './AndroidRelease';
import { checkGateWithTimeout, type UpdateGateDecision } from './updateGateLogic';
import ChristmasBackdrop from './ChristmasBackdrop';
import { isChristmasSplashActive } from '../game/christmasSplash';

type UpdateGateContextValue = { isBlocked: boolean; ensureAllowed: () => Promise<boolean> };
const UpdateGateContext = createContext<UpdateGateContextValue>({ isBlocked: false, ensureAllowed: async () => true });
const GATE_TIMEOUT_MS = 4000;
const GATE_CACHE_MS = 5 * 60 * 1000;

export function useUpdateGate(): UpdateGateContextValue {
  return useContext(UpdateGateContext);
}

export default function UpdateGate({ children }: { children: ReactNode }) {
  const { isAndroid, forceCheck, currentVersionName, currentVersionCode, downloadLatest, downloading, downloadProgress, pendingApkPath } = useAndroidRelease();
  const christmasActive = isChristmasSplashActive(new Date());
  const [initialized, setInitialized] = useState(!isAndroid);
  const [showChecking, setShowChecking] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedRelease, setBlockedRelease] = useState<AndroidRelease | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string | null>(currentVersionName);
  const lastCheckAt = useRef(0);
  const decisionRef = useRef<UpdateGateDecision>('allow');
  const runningCheck = useRef<Promise<boolean> | null>(null);
  const started = useRef(false);
  const installedRef = useRef<{ versionName: string | null; versionCode: number | null }>({ versionName: currentVersionName, versionCode: currentVersionCode });

  const performForcedCheck = useCallback(async (): Promise<boolean> => {
    if (!isAndroid) return true;
    if (runningCheck.current) return runningCheck.current;
    const task = (async () => {
      const result = await checkGateWithTimeout({
        installed: () => installedRef.current,
        fetchRemote: async () => {
          const [info, remote] = await Promise.all([App.getInfo(), forceCheck()]);
          const build = Number.parseInt(info.build, 10);
          installedRef.current = {
            versionName: info.version || null,
            versionCode: Number.isSafeInteger(build) && build > 0 ? build : null,
          };
          return remote;
        },
        timeoutMs: GATE_TIMEOUT_MS,
      });
      const installed = installedRef.current;
      const decision = result.decision;
      setInstalledVersion(installed.versionName);
      decisionRef.current = decision;
      lastCheckAt.current = Date.now();
      setBlockedRelease(decision === 'block' ? result.remote as AndroidRelease : null);
      setIsBlocked(decision === 'block');
      setInitialized(true);
      return decision !== 'block';
    })();
    runningCheck.current = task;
    try { return await task; } finally { runningCheck.current = null; }
  }, [forceCheck, isAndroid]);

  const ensureAllowed = useCallback(async (): Promise<boolean> => {
    if (!isAndroid) return true;
    if (Date.now() - lastCheckAt.current < GATE_CACHE_MS) return decisionRef.current !== 'block';
    return performForcedCheck();
  }, [isAndroid, performForcedCheck]);

  useEffect(() => {
    if (christmasActive) {
      const image = new Image();
      image.src = '/icons/natal.jpg';
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.href = '/icons/natal.jpg';
      if (!document.querySelector('link[rel="preload"][href="/icons/natal.jpg"]')) document.head.appendChild(link);
    }
  }, [christmasActive]);

  useEffect(() => {
    if (!isAndroid || started.current) return;
    started.current = true;
    const revealTimer = christmasActive ? null : window.setTimeout(() => setShowChecking(true), 300);
    if (christmasActive) setShowChecking(true);
    void performForcedCheck().finally(() => {
      if (revealTimer !== null) window.clearTimeout(revealTimer);
    });
    return () => { if (revealTimer !== null) window.clearTimeout(revealTimer); };
  }, [christmasActive, isAndroid, performForcedCheck]);

  const value = { isBlocked, ensureAllowed };
  if (isAndroid && !initialized) {
    return <UpdateGateContext.Provider value={value}>
      {(showChecking || christmasActive) && <div className={`update-gate-checking${christmasActive ? ' is-christmas-checking' : ''}`} role="status">
        {christmasActive && <ChristmasBackdrop />}
        <div className="update-gate-checking-inner"><span className="update-gate-spinner" aria-hidden="true" />{christmasActive ? 'Buscando atualização…' : 'Verificando atualização…'}</div>
      </div>}
    </UpdateGateContext.Provider>;
  }

  return <UpdateGateContext.Provider value={value}>
    {isBlocked && blockedRelease ? <div className="update-gate-backdrop">
      <section className="update-gate-dialog" role="dialog" aria-modal="true" aria-labelledby="update-gate-title">
        <h1 id="update-gate-title">Atualização obrigatória</h1>
        <p>Uma nova versão do Fíbula Online está disponível. Baixe e instale para continuar jogando.</p>
        <div className="update-gate-versions">
          <div className="update-gate-version"><span>VERSÃO INSTALADA</span><strong>{installedVersion ?? 'Atual'}</strong></div>
          <div className="update-gate-version"><span>NOVA VERSÃO</span><strong>{blockedRelease.versionName}</strong></div>
        </div>
        {downloading && <><p>Baixando APK oficial: {downloadProgress}%</p><div className="update-gate-progress"><span style={{ width: `${downloadProgress}%` }} /></div></>}
        <button className="update-gate-download" type="button" disabled={downloading} onClick={() => void downloadLatest(blockedRelease)}>
          {downloading ? `Baixando… ${downloadProgress}%` : pendingApkPath ? 'Concluir instalação' : 'Baixar e instalar'}
        </button>
        <p>O jogo será liberado após instalar a atualização e abrir novamente o aplicativo.</p>
      </section>
    </div> : children}
  </UpdateGateContext.Provider>;
}
