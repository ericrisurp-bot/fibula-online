import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAndroidRelease, type AndroidRelease } from './AndroidRelease';
import { checkGateWithTimeout, type UpdateGateDecision } from './updateGateLogic';

type UpdateGateContextValue = { isBlocked: boolean; ensureAllowed: () => Promise<boolean> };
const UpdateGateContext = createContext<UpdateGateContextValue>({ isBlocked: false, ensureAllowed: async () => true });
const GATE_TIMEOUT_MS = 4000;
const GATE_CACHE_MS = 5 * 60 * 1000;

export function useUpdateGate(): UpdateGateContextValue {
  return useContext(UpdateGateContext);
}

export default function UpdateGate({ children }: { children: ReactNode }) {
  const { isAndroid, forceCheck, release, currentVersionName, currentVersionCode, downloadLatest, downloading, downloadProgress, pendingApkPath } = useAndroidRelease();
  const [initialized, setInitialized] = useState(!isAndroid);
  const [checking, setChecking] = useState(false);
  const [showChecking, setShowChecking] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedRelease, setBlockedRelease] = useState<AndroidRelease | null>(null);
  const lastCheckAt = useRef(0);
  const decisionRef = useRef<UpdateGateDecision>('allow');
  const runningCheck = useRef<Promise<boolean> | null>(null);
  const started = useRef(false);

  const performForcedCheck = useCallback(async (): Promise<boolean> => {
    if (!isAndroid) return true;
    if (runningCheck.current) return runningCheck.current;
    const task = (async () => {
      setChecking(true);
      const installedPromise = App.getInfo().catch(() => null);
      const result = await checkGateWithTimeout({
        installed: { versionName: currentVersionName, versionCode: currentVersionCode },
        fetchRemote: async () => {
          const [remote, info] = await Promise.all([forceCheck(), installedPromise]);
          if (!info) throw new Error('Não foi possível identificar a versão instalada.');
          // Atualiza a referência de versão instalada com os dados nativos atuais.
          resultInstalled.current = { versionName: info.version || null, versionCode: Number.parseInt(info.build, 10) || null };
          return remote;
        },
        timeoutMs: GATE_TIMEOUT_MS,
      });
      const installed = resultInstalled.current ?? { versionName: currentVersionName, versionCode: currentVersionCode };
      const decision = result.status === 'success' && result.remote
        ? (await import('./updateGateLogic')).decideGate({ installed, remote: result.remote, status: result.status })
        : result.decision;
      decisionRef.current = decision;
      lastCheckAt.current = Date.now();
      setBlockedRelease(decision === 'block' ? result.remote as AndroidRelease : null);
      setIsBlocked(decision === 'block');
      setChecking(false);
      setInitialized(true);
      return decision !== 'block';
    })();
    runningCheck.current = task;
    try { return await task; } finally { runningCheck.current = null; }
  }, [currentVersionCode, currentVersionName, forceCheck, isAndroid]);

  const resultInstalled = useRef<{ versionName: string | null; versionCode: number | null } | null>(null);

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
          <div className="update-gate-version"><span>VERSÃO INSTALADA</span><strong>{currentVersionName ?? 'Atual'}</strong></div>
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
