export type ReleaseVersion = { versionName?: unknown; versionCode?: unknown };
function validCode(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0; }
function compareNames(left: unknown, right: unknown): number | null {
  if (typeof left !== 'string' || typeof right !== 'string') return null;
  const pattern = /^(\\d+)\\.(\\d+)\\.(\\d+)$/;
  const a = pattern.exec(left), b = pattern.exec(right);
  if (!a || !b) return null;
  for (let i = 1; i <= 3; i += 1) { const diff = Number(a[i]) - Number(b[i]); if (diff !== 0) return diff; }
  return 0;
}
export function isNewerRelease(installed: ReleaseVersion, remote: ReleaseVersion): boolean {
  if (validCode(installed.versionCode) && validCode(remote.versionCode)) return remote.versionCode > installed.versionCode;
  const comparison = compareNames(installed.versionName, remote.versionName);
  return comparison !== null && comparison < 0;
}
