export type CartIndicatorState = 'stopped' | 'moving' | 'working';

/** Estado visual da carroça construída; null significa que não deve existir bolinha. */
export function getCartIndicatorState(
  cartBuilt: boolean,
  cartCarried: boolean,
  automationWorking: boolean,
  physicallyMoving: boolean,
): CartIndicatorState | null {
  if (!cartBuilt || cartCarried) return null;
  if (automationWorking) return 'working';
  return physicallyMoving ? 'moving' : 'stopped';
}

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

export function shouldDrawCartFlagEdgeIndicator(attachedToCart: boolean, _cartEverBuilt: boolean, cartCarried: boolean): boolean {
  // A bandeira continua apontando para a carroça quebrada; a construção controla apenas a bolinha.
  return attachedToCart && !cartCarried;
}

/** A bolinha de status só acompanha a seta de borda quando a carroça está fora da tela. */
export function shouldDrawCartStatusAtEdge(
  cartStatusMarker: boolean,
  cartEverBuilt: boolean,
  cartCarried: boolean,
  cartOffscreen: boolean,
): boolean {
  return cartStatusMarker && cartEverBuilt && !cartCarried && cartOffscreen;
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
