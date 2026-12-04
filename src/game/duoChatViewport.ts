export type DuoChatViewportMetrics = {
  layoutHeight: number;
  viewportHeight: number;
  offsetTop: number;
};

export type DuoChatPanelGeometry = {
  keyboardHeight: number;
  bottom: number;
  maxHeight: number;
};

export function getDuoChatPanelGeometry({
  layoutHeight,
  viewportHeight,
  offsetTop,
}: DuoChatViewportMetrics): DuoChatPanelGeometry {
  const safeLayoutHeight = Math.max(0, Number.isFinite(layoutHeight) ? layoutHeight : 0);
  const safeViewportHeight = Math.max(0, Number.isFinite(viewportHeight) ? viewportHeight : 0);
  const safeOffsetTop = Math.max(0, Number.isFinite(offsetTop) ? offsetTop : 0);
  const keyboardHeight = Math.max(0, safeLayoutHeight - (safeViewportHeight + safeOffsetTop));
  const visibleHeight = safeViewportHeight || safeLayoutHeight;
  const availableHeight = keyboardHeight > 0
    ? visibleHeight - 16
    : visibleHeight * 0.5;

  return {
    keyboardHeight,
    bottom: keyboardHeight + 8,
    maxHeight: Math.min(420, Math.max(160, availableHeight)),
  };
}
