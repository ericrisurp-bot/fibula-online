const GUIDE_ENABLED_KEY = 'fibula-adventurer-guide-enabled';
const GAME_ZOOM_KEY = 'fibula-game-zoom';

export function getGameZoomLevels(): readonly [number, number, number] {
  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return isTouch ? [1.75, 1.6, 1.45] : [1.45, 1.3, 1.15];
}

function getDefaultGameZoom(): number {
  return getGameZoomLevels()[1];
}

export function snapGameZoom(zoom: number): number {
  const levels = getGameZoomLevels();
  if (!Number.isFinite(zoom)) return levels[1];
  return levels.reduce((closest, level) =>
    Math.abs(level - zoom) < Math.abs(closest - zoom) ? level : closest
  , levels[0]);
}

export function stepGameZoom(current: number, direction: -1 | 1): number {
  const levels = getGameZoomLevels();
  const snapped = snapGameZoom(current);
  const currentIndex = levels.indexOf(snapped as (typeof levels)[number]);
  const nextIndex = Math.max(0, Math.min(levels.length - 1, currentIndex - direction));
  return levels[nextIndex];
}

export function readAdventurerGuideEnabled(): boolean {
  try {
    return window.localStorage.getItem(GUIDE_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeAdventurerGuideEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(GUIDE_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // A preferência continua valendo durante a sessão se o armazenamento estiver indisponível.
  }
}

export function readGameZoom(): number {
  const fallback = getDefaultGameZoom();
  try {
    const saved = window.localStorage.getItem(GAME_ZOOM_KEY);
    if (saved === null || saved.trim() === '') return fallback;
    const parsed = Number(saved);
    if (!Number.isFinite(parsed)) return fallback;
    return snapGameZoom(parsed);
  } catch {
    return fallback;
  }
}

export function writeGameZoom(zoom: number): void {
  if (!Number.isFinite(zoom)) return;
  try {
    window.localStorage.setItem(GAME_ZOOM_KEY, String(snapGameZoom(zoom)));
  } catch {
    // O zoom permanece aplicado na partida atual mesmo sem persistência local.
  }
}


const LANDSCAPE_MODE_KEY = 'fibula-landscape-mode';

export function readLandscapeMode(): boolean {
  try {
    return window.localStorage.getItem(LANDSCAPE_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeLandscapeMode(enabled: boolean): void {
  try {
    window.localStorage.setItem(LANDSCAPE_MODE_KEY, enabled ? '1' : '0');
  } catch {
    // A preferência continua valendo durante a sessão se o armazenamento estiver indisponível.
  }
}
