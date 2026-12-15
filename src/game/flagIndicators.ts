export const EDGE_INDICATOR_WIDTH = 52;
export const EDGE_INDICATOR_HEIGHT = 48;

export type IndicatorEdgeProjection = { screenX: number; screenY: number; angle: number };

/** Projeta um alvo a partir do centro da tela até o retângulo seguro da borda. Mutação sem alocação. */
export function projectIndicatorToEdge(
  targetX: number,
  targetY: number,
  screenWidth: number,
  screenHeight: number,
  insetLeft: number,
  insetTop: number,
  insetRight: number,
  insetBottom: number,
  result: IndicatorEdgeProjection,
): IndicatorEdgeProjection {
  const centerX = screenWidth / 2;
  const centerY = screenHeight / 2;
  const left = Math.min(screenWidth / 2 - 1, Math.max(0, insetLeft));
  const right = Math.max(centerX + 1, screenWidth - Math.max(0, insetRight));
  const top = Math.min(screenHeight / 2 - 1, Math.max(0, insetTop));
  const bottom = Math.max(centerY + 1, screenHeight - Math.max(0, insetBottom));
  const dx = targetX - centerX;
  const dy = targetY - centerY;
  const factorX = Math.abs(dx) > 0.0001 ? (dx > 0 ? right - centerX : centerX - left) / Math.abs(dx) : Infinity;
  const factorY = Math.abs(dy) > 0.0001 ? (dy > 0 ? bottom - centerY : centerY - top) / Math.abs(dy) : Infinity;
  const factor = Math.min(factorX, factorY);
  result.screenX = centerX + dx * factor;
  result.screenY = centerY + dy * factor;
  result.angle = Math.atan2(dy, dx);
  return result;
}
