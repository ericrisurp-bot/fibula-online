export const CHRISTMAS_TREE_GEOMETRY = {
  imageWidth: 400,
  imageHeight: 714,
  displayHeight: 340,
  baseAnchorRatio: 0.91,
  collisionBaseOffset: 112,
  cullingCenterYOffset: -27.4,
  cullingMargin: 190,
} as const;

const IMAGE_SRC = '/icons/arvore-natal.png';
const DISPLAY_SCALE = CHRISTMAS_TREE_GEOMETRY.displayHeight / CHRISTMAS_TREE_GEOMETRY.imageHeight;
const DISPLAY_WIDTH = CHRISTMAS_TREE_GEOMETRY.imageWidth * DISPLAY_SCALE;
const BASE_ANCHOR_Y = CHRISTMAS_TREE_GEOMETRY.imageHeight * CHRISTMAS_TREE_GEOMETRY.baseAnchorRatio * DISPLAY_SCALE;

let christmasTreeImage: HTMLImageElement | null = null;
let christmasTreeImagePromise: Promise<HTMLImageElement | null> | null = null;

/** Carrega e decodifica o sprite uma vez, antes da partida começar. Falhas deixam a árvore invisível. */
export function preloadChristmasTreeImage(): Promise<HTMLImageElement | null> {
  if (christmasTreeImage) return Promise.resolve(christmasTreeImage);
  if (christmasTreeImagePromise) return christmasTreeImagePromise;
  if (typeof Image === 'undefined') return Promise.resolve(null);

  christmasTreeImagePromise = (async () => {
    try {
      const image = new Image();
      image.src = IMAGE_SRC;
      await image.decode();
      if (image.naturalWidth !== CHRISTMAS_TREE_GEOMETRY.imageWidth
        || image.naturalHeight !== CHRISTMAS_TREE_GEOMETRY.imageHeight) return null;
      christmasTreeImage = image;
      return image;
    } catch {
      return null;
    }
  })();
  return christmasTreeImagePromise;
}

export function drawChristmasGift(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const half = size / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#bd3038'; ctx.strokeStyle = '#74202a'; ctx.lineWidth = 1.2;
  ctx.fillRect(-half, -half * 0.55, size, size * 0.78); ctx.strokeRect(-half, -half * 0.55, size, size * 0.78);
  ctx.fillStyle = '#f4c84a'; ctx.fillRect(-size * 0.09, -half * 0.55, size * 0.18, size * 0.78);
  ctx.fillRect(-half, -size * 0.13, size, size * 0.16);
  ctx.beginPath(); ctx.ellipse(-size * 0.13, -half * 0.7, size * 0.16, size * 0.09, -0.55, 0, Math.PI * 2); ctx.ellipse(size * 0.13, -half * 0.7, size * 0.16, size * 0.09, 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Desenha somente o sprite já decodificado; o pivô do balanço é a base do tronco. */
export function drawChristmasTree(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number, swing: number): void {
  const image = christmasTreeImage;
  if (!image) return;

  const swingAge = swing > 0 ? Math.max(0, 1 - (elapsed - swing) / 0.65) : 0;
  const sway = Math.sin(elapsed * 5.5) * 0.018 + Math.sin(elapsed * 19) * swingAge * 0.12;

  ctx.save();
  ctx.translate(x, y + CHRISTMAS_TREE_GEOMETRY.collisionBaseOffset);
  ctx.rotate(sway);
  ctx.drawImage(image, -DISPLAY_WIDTH / 2, -BASE_ANCHOR_Y, DISPLAY_WIDTH, CHRISTMAS_TREE_GEOMETRY.displayHeight);
  ctx.restore();
}
