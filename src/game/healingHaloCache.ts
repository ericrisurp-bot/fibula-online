export const HEALING_HALO_DURATION = 0.35;
const HEALING_HALO_SIZE = 96;
let healingHaloSprite: HTMLCanvasElement | null = null;

export function getHealingHaloSprite(): HTMLCanvasElement | null {
  if (healingHaloSprite) return healingHaloSprite;
  if (typeof document === 'undefined') return null;
  const sprite = document.createElement('canvas');
  sprite.width = HEALING_HALO_SIZE;
  sprite.height = HEALING_HALO_SIZE;
  const context = sprite.getContext('2d');
  if (!context) return null;
  const gradient = context.createRadialGradient(48, 48, 16, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(77,255,130,0)');
  gradient.addColorStop(0.55, 'rgba(77,255,130,0.32)');
  gradient.addColorStop(1, 'rgba(77,255,130,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, HEALING_HALO_SIZE, HEALING_HALO_SIZE);
  healingHaloSprite = sprite;
  return healingHaloSprite;
}

export function drawHealingHalo(context: CanvasRenderingContext2D, x: number, y: number, alpha: number): void {
  if (!Number.isFinite(alpha) || alpha <= 0) return;
  const sprite = getHealingHaloSprite();
  if (!sprite) return;
  context.save();
  context.globalAlpha = Math.min(0.35, alpha);
  context.drawImage(sprite, x - HEALING_HALO_SIZE / 2, y - HEALING_HALO_SIZE / 2);
  context.restore();
}
