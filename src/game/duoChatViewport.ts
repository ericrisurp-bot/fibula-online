export type DuoChatViewportMetrics = {
  layoutHeight: number;
};

export type DuoChatPanelGeometry = {
  maxHeight: number;
};

export function getDuoChatPanelGeometry({ layoutHeight }: DuoChatViewportMetrics): DuoChatPanelGeometry {
  const safeLayoutHeight = Math.max(0, Number.isFinite(layoutHeight) ? layoutHeight : 0);
  const keyboardReserve = safeLayoutHeight * 0.5;
  const verticalMargins = 24;

  return {
    maxHeight: Math.max(160, Math.min(420, safeLayoutHeight - keyboardReserve - verticalMargins)),
  };
}
