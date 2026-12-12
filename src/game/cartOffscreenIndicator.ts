export type CartIndicatorStatus = 'moving' | 'waiting' | 'stuck';

export type CartIndicatorMemory = {
  initialized: boolean;
  stableMoving: boolean;
  movingCandidateSinceMs: number;
  stationaryCandidateSinceMs: number;
  stoppedSinceMs: number;
  far: boolean;
  status: CartIndicatorStatus;
};

export type CartIndicatorResult = {
  show: boolean;
  status: CartIndicatorStatus;
  distance: number;
  roundedDistance: number;
  distanceLabel: string;
  screenX: number;
  screenY: number;
  angle: number;
};

export function createCartIndicatorMemory(): CartIndicatorMemory {
  return {
    initialized: false,
    stableMoving: false,
    movingCandidateSinceMs: -1,
    stationaryCandidateSinceMs: -1,
    stoppedSinceMs: -1,
    far: false,
    status: 'waiting',
  };
}

export function createCartIndicatorResult(): CartIndicatorResult {
  return {
    show: false,
    status: 'waiting',
    distance: 0,
    roundedDistance: 0,
    distanceLabel: '',
    screenX: 0,
    screenY: 0,
    angle: 0,
  };
}

/**
 * Atualiza o estado sem criar objetos. O chamador mantém memory e result entre frames.
 * A borda da câmera é inclusiva; um centro exatamente no limite ainda é considerado visível.
 */
export function updateCartOffscreenIndicator(
  memory: CartIndicatorMemory,
  result: CartIndicatorResult,
  cartX: number,
  cartY: number,
  playerX: number,
  playerY: number,
  cameraLeft: number,
  cameraTop: number,
  cameraScale: number,
  viewWidth: number,
  viewHeight: number,
  following: boolean,
  moving: boolean,
  cartBuilt: boolean,
  carried: boolean,
  playerDead: boolean,
  nowMs: number,
  screenWidth: number,
  screenHeight: number,
  interactRadius: number,
  cartVisibleRadius = 48,
): CartIndicatorResult {
  const active = following && cartBuilt && !carried && !playerDead;
  if (!active) {
    memory.initialized = false;
    memory.stableMoving = false;
    memory.movingCandidateSinceMs = -1;
    memory.stationaryCandidateSinceMs = -1;
    memory.stoppedSinceMs = -1;
    memory.far = false;
    memory.status = 'waiting';
    result.show = false;
    result.distance = 0;
    result.roundedDistance = 0;
    result.distanceLabel = '';
    return result;
  }

  const dxWorld = cartX - playerX;
  const dyWorld = cartY - playerY;
  const distance = Math.hypot(dxWorld, dyWorld);
  result.distance = distance;
  const roundedDistance = Math.round(distance / 10) * 10;
  if (roundedDistance !== result.roundedDistance) {
    result.roundedDistance = roundedDistance;
    result.distanceLabel = String(roundedDistance);
  }

  if (!memory.initialized) {
    memory.initialized = true;
    memory.stableMoving = moving;
    memory.stoppedSinceMs = moving ? 0 : nowMs;
    memory.far = distance >= interactRadius + 15;
    memory.status = moving ? 'moving' : 'waiting';
  } else if (moving) {
    memory.stationaryCandidateSinceMs = -1;
    if (!memory.stableMoving) {
      if (memory.movingCandidateSinceMs < 0) memory.movingCandidateSinceMs = nowMs;
      if (nowMs - memory.movingCandidateSinceMs >= 120) {
        memory.stableMoving = true;
        memory.stoppedSinceMs = 0;
        memory.movingCandidateSinceMs = -1;
      }
    }
  } else {
    memory.movingCandidateSinceMs = -1;
    if (memory.stableMoving) {
      if (memory.stationaryCandidateSinceMs < 0) memory.stationaryCandidateSinceMs = nowMs;
      if (nowMs - memory.stationaryCandidateSinceMs >= 180) {
        memory.stableMoving = false;
        memory.stoppedSinceMs = memory.stationaryCandidateSinceMs;
        memory.stationaryCandidateSinceMs = -1;
      }
    } else if (memory.stoppedSinceMs < 0) {
      memory.stoppedSinceMs = nowMs;
    }
  }

  if (distance >= interactRadius + 15) memory.far = true;
  else if (distance <= Math.max(0, interactRadius - 15)) memory.far = false;

  if (memory.stableMoving) {
    memory.status = 'moving';
  } else {
    const stoppedFor = memory.stoppedSinceMs >= 0 ? nowMs - memory.stoppedSinceMs : 0;
    if (memory.status === 'stuck') {
      if (stoppedFor < 2700 || !memory.far) memory.status = 'waiting';
    } else if (stoppedFor >= 3000 && memory.far) {
      memory.status = 'stuck';
    } else {
      memory.status = 'waiting';
    }
  }
  result.status = memory.status;

  const cameraRight = cameraLeft + viewWidth;
  const cameraBottom = cameraTop + viewHeight;
  const visible = cartX >= cameraLeft - cartVisibleRadius
    && cartX <= cameraRight + cartVisibleRadius
    && cartY >= cameraTop - cartVisibleRadius
    && cartY <= cameraBottom + cartVisibleRadius;
  result.show = !visible;
  if (visible) return result;

  const targetX = (cartX - cameraLeft) * cameraScale;
  const targetY = (cartY - cameraTop) * cameraScale;
  // Zona segura: preserva o painel de vida no topo e os controles inferiores/laterais.
  const insetX = Math.min(44, screenWidth * 0.15);
  const insetTop = Math.max(116, screenHeight * 0.22);
  const insetBottom = Math.max(170, screenHeight * 0.32);
  const safeLeft = insetX;
  const safeRight = Math.max(safeLeft + 1, screenWidth - insetX);
  const safeTop = insetTop;
  const safeBottom = Math.max(safeTop + 1, screenHeight - insetBottom);
  const safeCenterX = (safeLeft + safeRight) / 2;
  const safeCenterY = (safeTop + safeBottom) / 2;
  const safeHalfWidth = (safeRight - safeLeft) / 2;
  const safeHalfHeight = (safeBottom - safeTop) / 2;
  const rayX = targetX - safeCenterX;
  const rayY = targetY - safeCenterY;
  const factorX = Math.abs(rayX) > 0.0001 ? safeHalfWidth / Math.abs(rayX) : Infinity;
  const factorY = Math.abs(rayY) > 0.0001 ? safeHalfHeight / Math.abs(rayY) : Infinity;
  const factor = Math.min(factorX, factorY);
  result.screenX = safeCenterX + rayX * factor;
  result.screenY = safeCenterY + rayY * factor;
  result.angle = Math.atan2(rayY, rayX);
  return result;
}

/** Desenho barato no canvas: sem filtros, sombras ou estruturas temporárias. */
export function drawCartOffscreenIndicator(
  ctx: CanvasRenderingContext2D,
  result: CartIndicatorResult,
): void {
  if (!result.show) return;
  const color = result.status === 'moving' ? '#39d878'
    : result.status === 'stuck' ? '#ff4d4d' : '#f3c84b';
  const x = result.screenX;
  const y = result.screenY;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(result.angle);
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-9, 8);
  ctx.closePath();
  if (result.status === 'waiting') {
    ctx.fillStyle = 'rgba(12, 20, 18, 0.88)';
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fill();
    ctx.stroke();
  }
  if (result.status === 'stuck') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(-1.2, -4.5, 2.4, 6.5);
    ctx.beginPath();
    ctx.arc(0, 4.8, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const labelY = y + 23;
  ctx.save();
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 17, 16, 0.92)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - 22, labelY - 8, 44, 16, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f5f8f6';
  ctx.fillText(result.distanceLabel, x - 3, labelY);
  ctx.font = '700 8px system-ui, sans-serif';
  ctx.fillText('u', x + 14, labelY + 0.5);
  ctx.restore();
}
