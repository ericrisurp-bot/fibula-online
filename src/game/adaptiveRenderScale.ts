export const ADAPTIVE_RENDER_MIN_SCALE = 0.75;
export const ADAPTIVE_RENDER_SLOW_FRAME_MS = 40;
export const ADAPTIVE_RENDER_HEALTHY_FRAME_MS = 29;
export const ADAPTIVE_RENDER_SLOW_WINDOW_MS = 1_800;
export const ADAPTIVE_RENDER_RECOVERY_WINDOW_MS = 12_000;

const SCALE_DOWN_STEP = 0.1;
const SCALE_UP_STEP = 0.05;
const MAX_TRACKED_FRAME_MS = 100;

/**
 * Ajusta somente a resolução interna do Canvas após lentidão sustentada.
 * A escala é mantida durante pausas/abas em segundo plano e usa histerese
 * para evitar oscilações perto do limite de desempenho.
 */
export function createAdaptiveRenderScaleController() {
  let scale = 1;
  let slowDurationMs = 0;
  let healthyDurationMs = 0;

  const update = (frameMs: number): number => {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > MAX_TRACKED_FRAME_MS) {
      return scale;
    }

    if (frameMs > ADAPTIVE_RENDER_SLOW_FRAME_MS) {
      slowDurationMs += frameMs;
      healthyDurationMs = 0;
      if (slowDurationMs >= ADAPTIVE_RENDER_SLOW_WINDOW_MS) {
        scale = Math.max(ADAPTIVE_RENDER_MIN_SCALE, Math.round((scale - SCALE_DOWN_STEP) * 100) / 100);
        slowDurationMs = 0;
      }
    } else if (frameMs < ADAPTIVE_RENDER_HEALTHY_FRAME_MS) {
      healthyDurationMs += frameMs;
      slowDurationMs = 0;
      if (healthyDurationMs >= ADAPTIVE_RENDER_RECOVERY_WINDOW_MS) {
        scale = Math.min(1, Math.round((scale + SCALE_UP_STEP) * 100) / 100);
        healthyDurationMs = 0;
      }
    } else {
      slowDurationMs = 0;
      healthyDurationMs = 0;
    }

    return scale;
  };

  return {
    update,
    get scale() { return scale; },
  };
}
