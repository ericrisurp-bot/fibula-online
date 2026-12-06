import { createClient } from '@supabase/supabase-js';
import { getArenaAccessToken } from './arenaOAuth';
import {
  getProfileEpoch,
  isProfileEpochHeaderDisabled,
  isStaleProfileError,
  notifyProfileStale,
  setProfileEpochHeaderDisabled,
} from '../game/profileEpoch.ts';

const PROFILE_EPOCH_HEADER = 'x-fibula-profile-epoch';
let corsFallbackWarned = false;

function observeProfileEpochResponse(response: Response): Response {
  if (!response.ok) {
    void response.clone().json().then((payload: unknown) => {
      if (isStaleProfileError(payload)) notifyProfileStale();
    }).catch(() => undefined);
  }
  return response;
}

/** Fetch compartilhado pelos clientes Supabase; o fallback cobre CORS sem persistir o kill switch. */
export const profileEpochFetch: typeof fetch = async (input, init) => {
  const epoch = getProfileEpoch();
  if (epoch === null || isProfileEpochHeaderDisabled()) {
    return observeProfileEpochResponse(await fetch(input, init));
  }

  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const headers = new Headers(request?.headers);
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  headers.set(PROFILE_EPOCH_HEADER, String(epoch));
  const requestInput = request ? request.clone() : input;

  try {
    return observeProfileEpochResponse(await fetch(requestInput, { ...init, headers }));
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;

    const retryHeaders = new Headers(headers);
    retryHeaders.delete(PROFILE_EPOCH_HEADER);
    try {
      const retryInput = request ? request.clone() : input;
      const response = await fetch(retryInput, { ...init, headers: retryHeaders });
      setProfileEpochHeaderDisabled(true);
      if (!corsFallbackWarned) {
        corsFallbackWarned = true;
        console.warn('[Fíbula] O cabeçalho de época do perfil foi desativado nesta sessão porque o servidor não aceitou o cabeçalho em CORS.');
      }
      return observeProfileEpochResponse(response);
    } catch {
      throw error;
    }
  }
};

const supabaseUrl = import.meta.env.VITE_FIBULA_SUPABASE_URL?.trim() ?? '';
const publishableKey = import.meta.env.VITE_FIBULA_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

export const isFibulaSupabaseConfigured = Boolean(supabaseUrl && publishableKey);

export const fibulaSupabase = isFibulaSupabaseConfigured
  ? createClient(supabaseUrl, publishableKey, {
      accessToken: getArenaAccessToken,
      global: { fetch: profileEpochFetch },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    })
  : null;
