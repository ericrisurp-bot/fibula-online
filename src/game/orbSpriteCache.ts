type OrbKind = 'xp' | 'cura';
type OrbPoint = { x: number; y: number };
type OrbLike = { kind: OrbKind; trail?: OrbPoint[] };

const ORB_SPRITE_SCALE = 2;
const ORB_SPRITE_PADDING = 2;
const orbSpriteCache = new Map<string, HTMLCanvasElement>();
const orbNightGlowCache = new Map<string, HTMLCanvasElement>();
const ORB_COLORS: Record<OrbKind, { core: string; outline: string; halo: string; trail: string }> = {
  xp: { core: '#d4202c', outline: '#ff7a7a', halo: '#a3121c', trail: '#d4202c' },
  cura: { core: '#4dff82', outline: '#eafff0', halo: '#1fbf55', trail: '#4dff82' },
};
const FRAME_HALO_INTENSITY = [0.7, 1, 0.7] as const;

/** Três variantes por tipo/raio são pré-renderizadas e reutilizadas entre quadros. */
export function drawOrbSprite(
  target: CanvasRenderingContext2D,
  kind: OrbKind,
  x: number,
  y: number,
  radius: number,
  frame = 1,
): boolean {
  const normalizedFrame = Math.max(0, Math.min(2, Math.trunc(frame)));
  const key = `${kind}:${radius}:${normalizedFrame}`;
  let sprite = orbSpriteCache.get(key);
  const logicalSize = radius * 2.9 + ORB_SPRITE_PADDING;
  if (!sprite && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    canvas.height = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ORB_SPRITE_SCALE, ORB_SPRITE_SCALE);
      const center = logicalSize / 2;
      const colors = ORB_COLORS[kind];
      ctx.globalAlpha = (kind === 'xp' ? 0.3 : 0.5) * FRAME_HALO_INTENSITY[normalizedFrame];
      ctx.fillStyle = colors.halo;
      ctx.beginPath(); ctx.arc(center, center, radius * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.core;
      ctx.beginPath(); ctx.arc(center, center, radius * 0.82, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = colors.outline;
      ctx.lineWidth = Math.max(1, radius * 0.22);
      ctx.beginPath(); ctx.arc(center, center, radius * 0.82, 0, Math.PI * 2); ctx.stroke();
      if (normalizedFrame === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.beginPath();
        ctx.arc(center - radius * 0.22, center - radius * 0.28, Math.max(0.65, radius * 0.12), 0, Math.PI * 2);
        ctx.fill();
      }
      sprite = canvas;
      orbSpriteCache.set(key, canvas);
    }
  }
  if (!sprite) return false;
  target.drawImage(sprite, x - logicalSize / 2, y - logicalSize / 2, logicalSize, logicalSize);
  return true;
}

/** Halo noturno radial pré-renderizado; o gradiente só é criado ao popular o cache. */
export function drawOrbNightGlow(
  target: CanvasRenderingContext2D,
  kind: OrbKind,
  x: number,
  y: number,
  radius: number,
  darkness: number,
): boolean {
  if (darkness <= 0) return false;
  const key = `${kind}:${radius}`;
  let sprite = orbNightGlowCache.get(key);
  const glowRadius = radius * 2.2;
  const logicalSize = glowRadius * 2 + ORB_SPRITE_PADDING;
  if (!sprite && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    canvas.height = Math.ceil(logicalSize * ORB_SPRITE_SCALE);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ORB_SPRITE_SCALE, ORB_SPRITE_SCALE);
      const center = logicalSize / 2;
      const gradient = ctx.createRadialGradient(center, center, 0, center, center, glowRadius);
      gradient.addColorStop(0, kind === 'xp' ? 'rgba(212,32,44,0.18)' : 'rgba(77,255,130,0.18)');
      gradient.addColorStop(0.45, kind === 'xp' ? 'rgba(212,32,44,0.07)' : 'rgba(77,255,130,0.07)');
      gradient.addColorStop(1, kind === 'xp' ? 'rgba(212,32,44,0)' : 'rgba(77,255,130,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, logicalSize, logicalSize);
      sprite = canvas;
      orbNightGlowCache.set(key, canvas);
    }
  }
  if (!sprite) return false;
  target.save();
  target.globalCompositeOperation = 'lighter';
  target.globalAlpha = Math.min(1, darkness);
  target.drawImage(sprite, x - logicalSize / 2, y - logicalSize / 2, logicalSize, logicalSize);
  target.restore();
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

/** Exposto para smoke tests: confirma as seis variantes (3 frames × 2 tipos). */
export function getOrbSpriteCacheSize(): number {
  return orbSpriteCache.size;
}
