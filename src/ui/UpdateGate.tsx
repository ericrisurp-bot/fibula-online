import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { App } from '@capacitor/app';
import { useAndroidRelease, type AndroidRelease } from './AndroidRelease';
import { decideGate, type UpdateGateDecision } from './updateGateLogic';

type UpdateGateContextValue = { isBlocked: boolean; ensureAllowed: () => Promise<boolean> };
const UpdateGateContext = createContext<UpdateGateContextValue>({ isBlocked: false, ensureAllowed: async () => true });
const GATE_TIMEOUT_MS = 4000;
const GATE_CACHE_MS = 5 * 60 * 1000;

export function useUpdateGate(): UpdateGateContextValue {
  return useContext(UpdateGateContext);
}

export default function UpdateGate({ children }: { children: ReactNode }) {
  const { isAndroid, forceCheck, currentVersionName, currentVersionCode, downloadLatest, downloading, downloadProgress, pendingApkPath } = useAndroidRelease();
  const [initialized, setInitialized] = useState(!isAndroid);
  const [showChecking, setShowChecking] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedRelease, setBlockedRelease] = useState<AndroidRelease | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string | null>(currentVersionName);
  const lastCheckAt = useRef(0);
  const decisionRef = useRef<UpdateGateDecision>('allow');
  const runningCheck = useRef<Promise<boolean> | null>(null);
  const started = useRef(false);

  const performForcedCheck = useCallback(async (): Promise<boolean> => {
    if (!isAndroid) return true;
    if (runningCheck.current) return runningCheck.current;
    const task = (async () => {
      const request = Promise.all([App.getInfo(), forceCheck()]);
      let timeoutId: number | undefined;
      const timeoutResult = new Promise<{ info: null; remote: null; status: 'timeout' }>((resolve) => {
        timeoutId = window.setTimeout(() => resolve({ info: null, remote: null, status: 'timeout' }), GATE_TIMEOUT_MS);
      });
      const result = await Promise.race([
        request.then(([info, remote]) => ({ info, remote, status: remote ? 'success' as const : 'failed' as const })),
        timeoutResult,
      ]).catch(() => ({ info: null, remote: null, status: 'failed' as const }));
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      const installed = result.info ? {
        versionName: result.info.version || null,
        versionCode: Number.parseInt(result.info.build, 10) > 0 ? Number.parseInt(result.info.build, 10) : null,
      } : { versionName: currentVersionName, versionCode: currentVersionCode };
      const decision = decideGate({ installed, remote: result.remote, status: result.status });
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
  }, [currentVersionCode, currentVersionName, forceCheck, isAndroid]);

  const ensureAllowed = useCallback(async (): Promise<boolean> => {
    if (!isAndroid) return true;
    if (Date.now() - lastCheckAt.current < GATE_CACHE_MS) return decisionRef.current !== 'block';
    return performForcedCheck();
  }, [isAndroid, performForcedCheck]);

  useEffect(() => {
    if (!isAndroid || started.current) return;
    started.current = true;
    const revealTimer = window.setTimeout(() => setShowChecking(true), 300);
    void performForcedCheck().finally(() => window.clearTimeout(revealTimer));
    return () => window.clearTimeout(revealTimer);
  }, [isAndroid, performForcedCheck]);

  const value = { isBlocked, ensureAllowed };
  if (isAndroid && !initialized) {
    return <UpdateGateContext.Provider value={value}>
      {showChecking && <div className="update-gate-checking" role="status"><div className="update-gate-checking-inner"><span className="update-gate-spinner" aria-hidden="true" />Verificando atualização…</div></div>}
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
