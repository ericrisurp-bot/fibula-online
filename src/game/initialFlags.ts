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

export function getCartStatusColor(moving: boolean, working = false): string {
  if (working) return '#a855f7';
  return moving ? '#39d878' : '#ff4d4d';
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
