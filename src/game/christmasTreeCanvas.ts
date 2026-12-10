let christmasTreeSprite: HTMLCanvasElement | null = null;

function drawChristmasTreeBase(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#684329'; ctx.fillRect(-6, 82, 12, 31);
  ctx.fillStyle = '#17633e'; ctx.strokeStyle = '#0c452f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -83); ctx.lineTo(-35, -24); ctx.lineTo(-19, -24); ctx.lineTo(-49, 23); ctx.lineTo(-25, 23); ctx.lineTo(-59, 72); ctx.lineTo(59, 72); ctx.lineTo(25, 23); ctx.lineTo(49, 23); ctx.lineTo(19, -24); ctx.lineTo(35, -24); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#23834d';
  ctx.beginPath(); ctx.moveTo(0, -64); ctx.lineTo(-23, -25); ctx.lineTo(-10, -25); ctx.lineTo(-35, 15); ctx.lineTo(-17, 15); ctx.lineTo(-45, 58); ctx.lineTo(0, 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e64b50'; ctx.beginPath(); ctx.arc(-18, -8, 5, 0, Math.PI * 2); ctx.arc(21, 16, 5, 0, Math.PI * 2); ctx.arc(-29, 43, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4ca9e8'; ctx.beginPath(); ctx.arc(16, -39, 4.5, 0, Math.PI * 2); ctx.arc(-4, 29, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4c84a'; ctx.beginPath(); ctx.arc(1, -57, 4, 0, Math.PI * 2); ctx.arc(32, 48, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6c84d'; ctx.strokeStyle = '#9d6b21'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5; const radius = i % 2 === 0 ? 12 : 5.5; const px = Math.cos(a) * radius; const py = -91 + Math.sin(a) * radius; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function getChristmasTreeSprite(): HTMLCanvasElement | null {
  if (christmasTreeSprite) return christmasTreeSprite;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 270;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(80, 120);
  ctx.scale(1.3, 1.3);
  drawChristmasTreeBase(ctx);
  christmasTreeSprite = canvas;
  return christmasTreeSprite;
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

/** A copa e os enfeites são rasterizados uma vez; cada quadro só compõe o sprite e quatro luzes. */
export function drawChristmasTree(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number, swing: number): void {
  const swingAge = swing > 0 ? Math.max(0, 1 - (elapsed - swing) / 0.65) : 0;
  const sway = Math.sin(elapsed * 5.5) * 0.018 + Math.sin(elapsed * 19) * swingAge * 0.12;
  const sprite = getChristmasTreeSprite();
  ctx.save();
  ctx.translate(x, y + 3);
  ctx.rotate(sway);
  if (sprite) ctx.drawImage(sprite, -80, -120);
  else {
    ctx.save(); ctx.scale(1.3, 1.3); drawChristmasTreeBase(ctx); ctx.restore();
  }
  ctx.scale(1.3, 1.3);
  ctx.globalAlpha = 0.42 + (Math.sin(elapsed * 4.4) + 1) * 0.25;
  ctx.fillStyle = '#fff4a8'; ctx.shadowColor = '#ffe68a'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(-7, -28, 2.4, 0, Math.PI * 2); ctx.arc(27, -3, 2.4, 0, Math.PI * 2); ctx.arc(-37, 32, 2.4, 0, Math.PI * 2); ctx.arc(5, 49, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
