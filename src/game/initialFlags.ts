export type CartIndicatorState = 'stopped' | 'moving' | 'working';

export type InitialCartFlag = {
  colorId: string;
  color: string;
  x: number;
  y: number;
  attachedToCart: true;
  cartStatusMarker: true;
};

type CartPosition = { x: number; y: number };
type FlagColor = { id: string; color: string };

/** Resolve a requested state after its transition has remained stable long enough. */
export function resolveCartIndicatorState(
  stableState: CartIndicatorState,
  requestedState: CartIndicatorState,
  elapsedMs: number,
  minimumTransitionMs = 240,
): CartIndicatorState {
  if (requestedState === stableState) return stableState;
  return elapsedMs >= minimumTransitionMs ? requestedState : stableState;
}

export function shouldDrawCartFlagEdgeIndicator(attachedToCart: boolean, cartEverBuilt: boolean, cartCarried: boolean): boolean {
  return attachedToCart && cartEverBuilt && !cartCarried;
}

export function getCartStatusColor(state: CartIndicatorState): string {
  if (state === 'working') return '#a855f7';
  return state === 'moving' ? '#39d878' : '#ff4d4d';
}

export function createInitialCartFlag(
  cart: CartPosition,
  colors: readonly FlagColor[],
): InitialCartFlag {
  const yellow = colors.find(color => color.id === 'yellow');
  if (!yellow) throw new Error("A cor amarela não está configurada para as bandeiras.");

  return {
    colorId: yellow.id,
    color: yellow.color,
    x: cart.x,
    y: cart.y - 34,
    attachedToCart: true,
    cartStatusMarker: true,
  };
}
