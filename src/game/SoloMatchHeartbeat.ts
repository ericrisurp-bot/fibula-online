import type { SupabaseClient } from '@supabase/supabase-js';

export const SOLO_MATCH_HEARTBEAT_INTERVAL_MS = 30_000;

export function isSoloMatchHeartbeatTerminal(status: unknown): boolean {
  return status !== 'started';
}

/**
 * Keeps a Solo session alive using the database clock. Network errors are
 * retried on the next tick; a server-side timeout remains the final authority.
 */
export function startSoloMatchHeartbeat(
  client: SupabaseClient,
  sessionId: string,
  onAbandoned: () => void,
): () => void {
  let stopped = false;
  let pending = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer !== null) clearInterval(timer);
    timer = null;
  };

  const send = async () => {
    if (stopped || pending) return;
    pending = true;
    try {
      const { data, error } = await client.rpc('fibula_solo_match_heartbeat', {
        p_session_id: sessionId,
      });
      if (error || stopped) return;
      if (!isSoloMatchHeartbeatTerminal(data)) return;
      stop();
      if (data === 'abandoned') onAbandoned();
    } catch {
      // A transient network failure must not kill the heartbeat loop.
    } finally {
      pending = false;
    }
  };

  timer = setInterval(() => { void send(); }, SOLO_MATCH_HEARTBEAT_INTERVAL_MS);
  void send();
  return stop;
}
