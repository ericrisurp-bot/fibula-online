type OrbKind = 'xp' | 'cura';
type OrbPoint = { x: number; y: number };
type OrbLike = { kind: OrbKind; trail?: OrbPoint[] };

const ORB_SPRITE_SCALE = 2;
const ORB_SPRITE_PADDING = 2;
const orbSpriteCache = new Map<string, HTMLCanvasElement>();
const ORB_COLORS: Record<OrbKind, { core: string; outline: string; halo: string; trail: string }> = {
  xp: { core: '#d4202c', outline: '#ff7a7a', halo: '#7a0a12', trail: '#d4202c' },
  cura: { core: '#4dff82', outline: '#eafff0', halo: '#1fbf55', trail: '#4dff82' },
};

/** Corpo estático renderizado uma única vez em canvas 2x e reutilizado por drawImage. */
export function drawOrbSprite(target: CanvasRenderingContext2D, kind: OrbKind, x: number, y: number, radius: number): boolean {
  const key = `${kind}:${radius}`;
  let sprite = orbSpriteCache.get(key);
  const logicalSize = radius * 2 + ORB_SPRITE_PADDING * 2;
  if (!sprite && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    canvas.height = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ORB_SPRITE_SCALE, ORB_SPRITE_SCALE);
      const center = logicalSize / 2;
      const colors = ORB_COLORS[kind];
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = colors.halo;
      ctx.beginPath(); ctx.arc(center, center, radius * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.core;
      ctx.beginPath(); ctx.arc(center, center, radius * 0.82, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = colors.outline;
      ctx.lineWidth = Math.max(1, radius * 0.22);
      ctx.beginPath(); ctx.arc(center, center, radius * 0.82, 0, Math.PI * 2); ctx.stroke();
      sprite = canvas;
      orbSpriteCache.set(key, canvas);
    }
  }
  if (!sprite) return false;
  target.drawImage(sprite, x - logicalSize / 2, y - logicalSize / 2, logicalSize, logicalSize);
  return true;
}

/** Rastro transitório: no máximo cinco posições, desenhadas apenas durante atração. */
export function drawOrbTrail(target: CanvasRenderingContext2D, orb: OrbLike, radius: number): void {
  const trail = orb.trail;
  if (!trail?.length) return;
  const first = Math.max(0, trail.length - 5);
  const count = trail.length - first;
  target.save();
  target.fillStyle = ORB_COLORS[orb.kind].trail;
  for (let index = first; index < trail.length; index++) {
    const progress = (index - first + 1) / count;
    target.globalAlpha = 0.24 * (1 - progress * 0.72);
    target.beginPath();
    target.arc(trail[index].x, trail[index].y, radius * (0.8 - progress * 0.42), 0, Math.PI * 2);
    target.fill();
  }
  target.restore();
}
