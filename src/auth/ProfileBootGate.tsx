import { useEffect, useState, type ReactNode } from 'react';
import { useArenaAuth } from './AuthGate';
import { fibulaSupabase } from './supabase';
import { listProfiles } from '../game/profiles';
import { readCachedActiveProfileSlot, setActiveProfileSlot } from '../game/activeProfile';
import LoadingSpinner from '../ui/LoadingSpinner';
import { setProfileEpoch } from '../game/profileEpoch.ts';

type Props = { children: ReactNode };

/**
 * Resolve o slot ativo antes de montar o App, para que qualquer leitura local
 * futura já use o namespace correto. Falhas de rede recorrem ao último cache.
 */
export default function ProfileBootGate({ children }: Props) {
  const { session } = useArenaAuth();
  const userId = session.user.sub;
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setResolvedUserId(null);

    const resolve = async () => {
      try {
        if (!fibulaSupabase) throw new Error('Supabase do Fíbula não configurado.');
        const result = await listProfiles(fibulaSupabase);
        if (!active) return;
        setProfileEpoch(result.epoch);
        setActiveProfileSlot(userId, result.activeSlot);
      } catch {
        if (!active) return;
        setProfileEpoch(null);
        setActiveProfileSlot(userId, readCachedActiveProfileSlot(userId) ?? 1);
      }
      if (active) setResolvedUserId(userId);
    };

    void resolve();
    return () => { active = false; };
  }, [userId]);

  if (resolvedUserId !== userId) {
    return <main className="fibula-loading-screen"><LoadingSpinner /></main>;
  }
  return <>{children}</>;
}
