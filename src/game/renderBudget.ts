export const MAX_PIXELS = 1_000_000;
const MAX_DPR = 1.5;

export type RenderBudgetInput = {
  cssW: number;
  cssH: number;
  dpr: number;
  /** Kept in the input contract for callers; zoom never affects buffer sizing. */
  zoom?: number;
};

export type RenderBudget = {
  bufferDpr: number;
};

/**
 * Limits only the canvas backing buffer. Camera scale and world visibility are
 * intentionally owned by the renderer and are not changed by this budget.
 */
export function computeRenderBudget({ cssW, cssH, dpr }: RenderBudgetInput): RenderBudget {
  const width = Number.isFinite(cssW) && cssW > 0 ? cssW : 1;
  const height = Number.isFinite(cssH) && cssH > 0 ? cssH : 1;
  const requestedDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const portrait = height > width;
  const maxWidth = portrait ? 1080 : 1920;
  const maxHeight = portrait ? 1920 : 1080;

  const existingLimit = Math.min(
    requestedDpr,
    MAX_DPR,
    maxWidth / width,
    maxHeight / height,
  );
  const pixelLimit = Math.sqrt(MAX_PIXELS / (width * height));
  let bufferDpr = Math.min(existingLimit, pixelLimit);

  // Canvas dimensions are rounded by the renderer. Account for that rounding
  // so the allocated integer backing store also stays at or below MAX_PIXELS.
  if (Math.round(width * bufferDpr) * Math.round(height * bufferDpr) > MAX_PIXELS) {
    let low = 0;
    let high = bufferDpr;
    for (let i = 0; i < 40; i += 1) {
      const middle = (low + high) / 2;
      if (Math.round(width * middle) * Math.round(height * middle) <= MAX_PIXELS) low = middle;
      else high = middle;
    }
    bufferDpr = low;
  }

  return { bufferDpr };
}
