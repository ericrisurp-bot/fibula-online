export function shouldDrawNightLayer(enabled: boolean, darkness: number, hasOverlayContext: boolean): boolean {
  return enabled && darkness > 0.01 && hasOverlayContext;
}
