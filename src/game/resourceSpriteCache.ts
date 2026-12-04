export type ResourceSpriteBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type CachedSprite = {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  bounds: ResourceSpriteBounds;
};

const RESOURCE_SPRITE_SCALE = 2;
const MAX_RESOURCE_SPRITE_PIXELS = 1_000_000;
const resourceSpriteCache = new Map<string, CachedSprite>();

/**
 * Draws an immutable world resource from a reusable 2x offscreen sprite.
 * The renderer receives a local context whose origin is the resource's world origin.
 * Dynamic rarity auras and other per-frame effects must remain outside this cache.
 */
export function drawResourceSprite(
  target: CanvasRenderingContext2D,
  key: string,
  x: number,
  y: number,
  bounds: ResourceSpriteBounds,
  render: (ctx: CanvasRenderingContext2D) => void,
): boolean {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  if (!(width > 0) || !(height > 0)) return false;

  let cached = resourceSpriteCache.get(key);
  if (!cached && typeof document !== 'undefined') {
    const pixelWidth = Math.ceil(width * RESOURCE_SPRITE_SCALE);
    const pixelHeight = Math.ceil(height * RESOURCE_SPRITE_SCALE);
    if (pixelWidth * pixelHeight <= MAX_RESOURCE_SPRITE_PIXELS) {
      const canvas = document.createElement('canvas');
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const spriteCtx = canvas.getContext('2d');
      if (spriteCtx) {
        spriteCtx.setTransform(
          RESOURCE_SPRITE_SCALE, 0, 0, RESOURCE_SPRITE_SCALE,
          -bounds.left * RESOURCE_SPRITE_SCALE,
          -bounds.top * RESOURCE_SPRITE_SCALE,
        );
        render(spriteCtx);
        cached = { canvas, width, height, bounds: { ...bounds } };
        resourceSpriteCache.set(key, cached);
      }
    }
  }

  if (!cached) {
    target.save();
    target.translate(x, y);
    render(target);
    target.restore();
    return false;
  }

  target.drawImage(
    cached.canvas,
    x + cached.bounds.left,
    y + cached.bounds.top,
    cached.width,
    cached.height,
  );
  return true;
}
