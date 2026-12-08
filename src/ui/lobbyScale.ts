export type LobbyScaleInput = {
  cssW: number;
  cssH: number;
  dpr: number;
  pointerCoarse: boolean;
};

export function computeLobbyScale({
  cssW,
  cssH,
  dpr,
  pointerCoarse,
}: LobbyScaleInput): number {
  if (
    !Number.isFinite(cssW) || cssW <= 0 ||
    !Number.isFinite(cssH) || cssH <= 0 ||
    !Number.isFinite(dpr) || dpr <= 0 ||
    pointerCoarse !== true
  ) {
    return 1;
  }

  const shortSide = Math.min(cssW, cssH);
  if (shortSide <= 480 || shortSide > 900) return 1;

  return Number(Math.min(shortSide / 412, 1.5).toFixed(2));
}
