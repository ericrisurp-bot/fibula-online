import type { Lake } from './lake';

type ShorePoint = { x: number; y: number };
type StaticLakeCache = { key: string; canvas: HTMLCanvasElement };

const SHORELINE: ShorePoint[] = createShoreline();
const LAKE_CACHE_SCALE = 2;
let staticLakeCache: StaticLakeCache | null = null;

function shorePath(ctx: CanvasRenderingContext2D, points: ShorePoint[], scale = 1): void {
  ctx.beginPath();
  points.forEach((point, index) => {
    const x = point.x * scale, y = point.y * scale;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function createShoreline(): ShorePoint[] {
  const points: ShorePoint[] = [];
  const count = 72;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const variation = 1
      + Math.sin(angle * 3 + 0.45) * 0.025
      + Math.sin(angle * 5 - 1.1) * 0.018
      + Math.sin(angle * 9 + 0.8) * 0.009;
    points.push({ x: Math.cos(angle) * variation, y: Math.sin(angle) * variation });
  }
  return points;
}

/** Desenha todos os elementos do lago que não mudam com o tempo. */
function drawStaticLake(ctx: CanvasRenderingContext2D): void {
  // A borda externa escurece a grama aos poucos, como solo encharcado.
  shorePath(ctx, SHORELINE, 1.24);
  ctx.fillStyle = 'rgba(53, 66, 43, 0.25)';
  ctx.fill();

  // Areia irregular, sem uma linha geométrica perfeita separando o mapa do lago.
  shorePath(ctx, SHORELINE, 1.15);
  ctx.fillStyle = '#9a8a68';
  ctx.fill();

  // Faixa úmida entre a areia seca e a água.
  shorePath(ctx, SHORELINE, 1.075);
  ctx.fillStyle = '#756f55';
  ctx.fill();

  // Manchas de areia e terra presas à margem.
  ctx.save();
  shorePath(ctx, SHORELINE, 1.15);
  ctx.clip();
  ctx.globalAlpha = 0.32;
  let seed = 9137;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 110; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 1.025 + random() * 0.115;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const rotation = random() * Math.PI;
    ctx.fillStyle = random() > 0.5 ? '#c0ad80' : '#4d5942';
    ctx.beginPath();
    ctx.ellipse(x, y, 0.009 + random() * 0.009, 0.007 + random() * 0.006, rotation, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Água estática: profundidade, manchas fixas e reflexo amplo.
  shorePath(ctx, SHORELINE, 1);
  ctx.save();
  ctx.clip();
  const depth = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1.12);
  depth.addColorStop(0, '#244a55');
  depth.addColorStop(0.48, '#326777');
  depth.addColorStop(0.82, '#568b8b');
  depth.addColorStop(1, '#789b8a');
  ctx.fillStyle = depth;
  ctx.fillRect(-1.25, -1.25, 2.5, 2.5);

  ctx.globalAlpha = 0.12;
  for (let i = 0; i < 24; i++) {
    const angle = i * 2.399963;
    const radius = 0.18 + ((i * 37) % 67) / 100;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    ctx.fillStyle = i % 2 === 0 ? '#b6d0b5' : '#173e4b';
    ctx.beginPath();
    ctx.ellipse(x, y, 0.022 + (i % 3) * 0.008, 0.014 + (i % 2) * 0.004,
      ((i * 17) % 13) * Math.PI / 13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const sheen = ctx.createLinearGradient(-0.7, -0.55, 0.65, 0.5);
  sheen.addColorStop(0, 'rgba(202, 220, 190, 0.08)');
  sheen.addColorStop(0.45, 'rgba(202, 220, 190, 0)');
  sheen.addColorStop(1, 'rgba(17, 47, 55, 0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function getStaticLakeSprite(lake: Lake): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${lake.rx}:${lake.ry}`;
  if (staticLakeCache?.key === key) return staticLakeCache.canvas;

  const width = Math.ceil(2.5 * lake.rx * LAKE_CACHE_SCALE);
  const height = Math.ceil(2.5 * lake.ry * LAKE_CACHE_SCALE);
  if (width <= 0 || height <= 0 || width * height > 16_000_000) return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const spriteContext = canvas.getContext('2d');
    if (!spriteContext) return null;

    spriteContext.scale(LAKE_CACHE_SCALE * lake.rx, LAKE_CACHE_SCALE * lake.ry);
    spriteContext.translate(1.25, 1.25);
    drawStaticLake(spriteContext);
    staticLakeCache = { key, canvas };
    return canvas;
  } catch {
    return null;
  }
}

/** Desenha o lago como uma depressão orgânica integrada à textura do terreno. */
export function drawLake(ctx: CanvasRenderingContext2D, lake: Lake, elapsed: number,
  viewLeft: number, viewTop: number, viewWidth: number, viewHeight: number): void {
  if (lake.rx <= 0 || lake.ry <= 0) return;
  const shore = 34;
  if (lake.x + lake.rx + shore < viewLeft || lake.x - lake.rx - shore > viewLeft + viewWidth
    || lake.y + lake.ry + shore < viewTop || lake.y - lake.ry - shore > viewTop + viewHeight) return;

  ctx.save();
  ctx.translate(lake.x, lake.y);
  ctx.scale(lake.rx, lake.ry);

  const staticSprite = getStaticLakeSprite(lake);
  if (staticSprite) {
    ctx.drawImage(staticSprite, -1.25, -1.25, 2.5, 2.5);
  } else {
    // Fallback vetorial preserva o desenho se canvas offscreen não estiver disponível.
    drawStaticLake(ctx);
  }

  // Somente a pulsação permanece dinâmica. Seu alcance normalizado máximo é
  // |0.34| + 0.225 = 0.565 (eixo) e 0.225 * 0.62 = 0.1395 (transversal),
  // abaixo da margem da água (~0.97); portanto o traço nunca alcança a areia.
  const pulseDuration = 6;
  const pulseIndex = Math.floor(elapsed / pulseDuration) % 3;
  const pulseProgress = (elapsed % pulseDuration) / pulseDuration;
  const pulseAxis = lake.rx >= lake.ry;
  const pulseOffset = [-0.34, 0, 0.34][pulseIndex];
  const pulseX = pulseAxis ? pulseOffset : 0;
  const pulseY = pulseAxis ? 0 : pulseOffset;
  const pulseRadius = 0.035 + pulseProgress * 0.19;
  const pulseAlpha = Math.pow(1 - pulseProgress, 1.25) * 0.5;

  ctx.beginPath();
  ctx.ellipse(pulseX, pulseY, pulseRadius, pulseRadius * 0.62, 0, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(211, 232, 211, ${pulseAlpha})`;
  ctx.lineWidth = 0.008;
  ctx.stroke();
  ctx.restore();
}
