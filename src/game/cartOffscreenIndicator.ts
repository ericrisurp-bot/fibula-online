export const EDGE_INDICATOR_WIDTH = 52;
export const EDGE_INDICATOR_HEIGHT = 48;

export type IndicatorEdgeProjection = { screenX: number; screenY: number; angle: number };

/** Projeta um alvo a partir do centro da tela até o retângulo seguro da borda. Mutação sem alocação. */
export function projectIndicatorToEdge(
  targetX: number,
  targetY: number,
  screenWidth: number,
  screenHeight: number,
  insetLeft: number,
  insetTop: number,
  insetRight: number,
  insetBottom: number,
  result: IndicatorEdgeProjection,
): IndicatorEdgeProjection {
  const centerX = screenWidth / 2;
  const centerY = screenHeight / 2;
  const left = Math.min(screenWidth / 2 - 1, Math.max(0, insetLeft));
  const right = Math.max(centerX + 1, screenWidth - Math.max(0, insetRight));
  const top = Math.min(screenHeight / 2 - 1, Math.max(0, insetTop));
  const bottom = Math.max(centerY + 1, screenHeight - Math.max(0, insetBottom));
  const dx = targetX - centerX;
  const dy = targetY - centerY;
  const factorX = Math.abs(dx) > 0.0001 ? (dx > 0 ? right - centerX : centerX - left) / Math.abs(dx) : Infinity;
  const factorY = Math.abs(dy) > 0.0001 ? (dy > 0 ? bottom - centerY : centerY - top) / Math.abs(dy) : Infinity;
  const factor = Math.min(factorX, factorY);
  result.screenX = centerX + dx * factor;
  result.screenY = centerY + dy * factor;
  result.angle = Math.atan2(dy, dx);
  return result;
}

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
  _viewWidth: number,
  _viewHeight: number,
  following: boolean,
  moving: boolean,
  cartBuilt: boolean,
  carried: boolean,
  playerDead: boolean,
  nowMs: number,
  screenWidth: number,
  screenHeight: number,
  interactRadius: number,
  _cartVisibleRadius = 48,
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

  const targetX = (cartX - cameraLeft) * cameraScale;
  const targetY = (cartY - cameraTop) * cameraScale;
  // A bandeira e a carroça compartilham a mesma projeção do centro da tela até a borda.
  const visible = targetX >= 0 && targetX <= screenWidth && targetY >= 0 && targetY <= screenHeight;
  result.show = !visible;
  if (visible) return result;

  // Preserva o HUD superior e os controles inferiores/laterais já considerados no PR #840.
  const insetX = Math.min(44, screenWidth * 0.15);
  const insetTop = Math.max(116, screenHeight * 0.22);
  const insetBottom = Math.max(170, screenHeight * 0.32);
  projectIndicatorToEdge(
    targetX, targetY, screenWidth, screenHeight,
    insetX, insetTop, insetX, insetBottom, result,
  );
  return result;
}

/** Desenho barato no canvas: seta com a mesma caixa lógica da bandeira, sem filtros ou sombras. */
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
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  // Mesma dimensão lógica da bandeira (desenho centrado na caixa compartilhada).
  const centerX = EDGE_INDICATOR_WIDTH / 2;
  const centerY = EDGE_INDICATOR_HEIGHT / 2;
  ctx.beginPath();
  ctx.moveTo(centerX + 9, centerY);
  ctx.lineTo(centerX - 5, centerY - 4.5);
  ctx.lineTo(centerX - 5, centerY + 4.5);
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
    ctx.fillRect(centerX - 1.2, centerY - 4.5, 2.4, 6.5);
    ctx.beginPath();
    ctx.arc(centerX, centerY + 4.8, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Rótulo horizontal, pequeno e sempre contido na área visível; desloca-se para dentro da borda.
  ctx.save();
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = result.distanceLabel + ' u';
  const labelWidth = ctx.measureText(label).width;
  const halfWidth = labelWidth / 2 + 2;
  const halfHeight = 7;
  const leftDistance = x;
  const rightDistance = ctx.canvas.width / (ctx.getTransform().a || 1) - x;
  const topDistance = y;
  const bottomDistance = ctx.canvas.height / (ctx.getTransform().d || 1) - y;
  let labelX = x;
  let labelY = y;
  const nearest = Math.min(leftDistance, rightDistance, topDistance, bottomDistance);
  if (nearest === leftDistance) labelX = x + 30 + halfWidth;
  else if (nearest === rightDistance) labelX = x - 30 - halfWidth;
  else if (nearest === topDistance) labelY = y + 26;
  else labelY = y - 26;
  const logicalWidth = ctx.canvas.width / (ctx.getTransform().a || 1);
  const logicalHeight = ctx.canvas.height / (ctx.getTransform().d || 1);
  labelX = Math.max(halfWidth, Math.min(logicalWidth - halfWidth, labelX));
  labelY = Math.max(halfHeight, Math.min(logicalHeight - halfHeight, labelY));
  ctx.fillStyle = 'rgba(10, 17, 16, 0.88)';
  ctx.fillText(label, labelX, labelY);
  ctx.restore();
}
