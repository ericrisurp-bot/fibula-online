import { isNewerRelease, type ReleaseVersion } from './releaseVersion.ts';

export type UpdateGateStatus = 'success' | 'failed' | 'timeout';
export type UpdateGateDecision = 'allow' | 'block';

export function decideGate({
  installed,
  remote,
  status,
}: {
  installed: ReleaseVersion;
  remote: ReleaseVersion | null | undefined;
  status: UpdateGateStatus;
}): UpdateGateDecision {
  if (status !== 'success' || !remote
    || typeof remote.versionName !== 'string'
    || !/^\d+\.\d+\.\d+$/.test(remote.versionName)) return 'allow';
  return isNewerRelease(installed, remote) ? 'block' : 'allow';
}

export async function checkGateWithTimeout<T extends ReleaseVersion>({
  installed,
  fetchRemote,
  timeoutMs = 4000,
}: {
  installed: ReleaseVersion | (() => ReleaseVersion);
  fetchRemote: () => Promise<T | null>;
  timeoutMs?: number;
}): Promise<{ decision: UpdateGateDecision; status: UpdateGateStatus; remote: T | null }> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    fetchRemote().then((remote) => ({ remote, status: remote ? 'success' as const : 'failed' as const }))
      .catch(() => ({ remote: null, status: 'failed' as const })),
    new Promise<{ remote: null; status: 'timeout' }>((resolve) => {
      timeout = setTimeout(() => resolve({ remote: null, status: 'timeout' }), timeoutMs);
    }),
  ]);
  if (timeout) clearTimeout(timeout);
  return {
    ...result,
    decision: decideGate({ installed: typeof installed === 'function' ? installed() : installed, remote: result.remote, status: result.status }),
  };
}
