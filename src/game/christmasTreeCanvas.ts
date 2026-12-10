import { drawLargeTreeScaled } from './environment';

export const CHRISTMAS_TREE_GEOMETRY = {
  extraScale: 1.3,
  largeScale: 3.25,
  crownTopY: -39,
  trunkBaseY: 30,
  collisionBaseOffset: 112,
} as const;
const CHRISTMAS_TREE_EXTRA_SCALE = CHRISTMAS_TREE_GEOMETRY.extraScale;
const CHRISTMAS_TREE_SCALE = CHRISTMAS_TREE_GEOMETRY.largeScale * CHRISTMAS_TREE_EXTRA_SCALE;
const TREE_TRUNK_BASE_Y = CHRISTMAS_TREE_GEOMETRY.trunkBaseY * CHRISTMAS_TREE_SCALE;
const TREE_BASE_OFFSET = CHRISTMAS_TREE_GEOMETRY.collisionBaseOffset;

type ChristmasTreeSprite = {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
  width: number;
  height: number;
};

let christmasTreeSprite: ChristmasTreeSprite | null = null;

function drawChristmasOrnaments(ctx: CanvasRenderingContext2D): void {
  const ornaments: Array<{ x: number; y: number; color: string }> = [
    { x: -2, y: -27, color: '#d94745' },
    { x: 3, y: -28, color: '#397fc2' },
    { x: -8, y: -18, color: '#e7b83e' },
    { x: 6, y: -18, color: '#d94745' },
    { x: -13, y: -6, color: '#397fc2' },
    { x: 0, y: -9, color: '#e7b83e' },
    { x: 13, y: -7, color: '#d94745' },
    { x: -8, y: 1, color: '#397fc2' },
    { x: 7, y: 2, color: '#e7b83e' },
  ];

  for (const ornament of ornaments) {
    ctx.fillStyle = ornament.color;
    ctx.beginPath();
    ctx.arc(ornament.x, ornament.y, 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.arc(ornament.x - 0.52, ornament.y - 0.58, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f6c84d';
  ctx.strokeStyle = '#9d6b21';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 === 0 ? 3.1 : 1.45;
    const px = Math.cos(angle) * radius;
    const py = -40 + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function getChristmasTreeSprite(): ChristmasTreeSprite | null {
  if (christmasTreeSprite) return christmasTreeSprite;
  if (typeof document === 'undefined') return null;

  const left = -22 * CHRISTMAS_TREE_SCALE;
  const top = (-41 - 30) * CHRISTMAS_TREE_SCALE;
  const right = 22 * CHRISTMAS_TREE_SCALE;
  const bottom = (39 - 30) * CHRISTMAS_TREE_SCALE;
  const width = right - left;
  const height = bottom - top;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * 2);
    canvas.height = Math.ceil(height * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(2, 2);
    ctx.translate(-left, -top);
    drawLargeTreeScaled(ctx, 0, -TREE_TRUNK_BASE_Y, CHRISTMAS_TREE_EXTRA_SCALE);
    ctx.save();
    ctx.translate(0, -TREE_TRUNK_BASE_Y);
    ctx.scale(CHRISTMAS_TREE_EXTRA_SCALE, CHRISTMAS_TREE_EXTRA_SCALE);
    drawChristmasOrnaments(ctx);
    ctx.restore();

    christmasTreeSprite = { canvas, left, top, width, height };
    return christmasTreeSprite;
  } catch {
    return null;
  }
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

/** O sprite estático é composto uma vez; cada quadro executa somente drawImage. */
export function drawChristmasTree(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number, swing: number): void {
  const swingAge = swing > 0 ? Math.max(0, 1 - (elapsed - swing) / 0.65) : 0;
  const sway = Math.sin(elapsed * 5.5) * 0.018 + Math.sin(elapsed * 19) * swingAge * 0.12;
  const sprite = getChristmasTreeSprite();
  if (!sprite) return;

  ctx.save();
  ctx.translate(x, y + TREE_BASE_OFFSET);
  ctx.rotate(sway);
  ctx.drawImage(sprite.canvas, sprite.left, sprite.top, sprite.width, sprite.height);
  ctx.restore();
}
