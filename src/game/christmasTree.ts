export const CHRISTMAS_MIN_NIGHT = 6;

export function resolveChristmasMinNight(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 100
    ? value as number
    : CHRISTMAS_MIN_NIGHT;
}

export type ChristmasTreePoint = { x: number; y: number };
export function canHitChristmasTree(
  phase: 'day' | 'night' | 'dawn',
  nightNumber: number,
  minNight = CHRISTMAS_MIN_NIGHT,
): boolean {
  return phase === 'night' && Number.isSafeInteger(nightNumber) && nightNumber >= minNight;
}

export type ChristmasTreeHitResult =
  | { status: 'ok'; gift: boolean; hits_left?: number }
  | { status: 'limit'; hits_left?: number }
  | { status: 'closed' }
  | { status: 'night_locked' }
  | { status: 'error' };

function seededRandom(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

/** Procura uma posição reproduzível, dentro do mapa, aprovada pelo validador de colisões. */
export function findChristmasTreePosition(
  world: number,
  wall: number,
  seed: number,
  isValid: (point: ChristmasTreePoint) => boolean,
  attempts = 1200,
): ChristmasTreePoint | null {
  const random = seededRandom(seed);
  const margin = wall + 210;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const point = {
      x: margin + random() * (world - margin * 2),
      y: margin + random() * (world - margin * 2),
    };
    if (point.x >= margin && point.y >= margin
      && point.x <= world - margin && point.y <= world - margin
      && isValid(point)) return point;
  }
  return null;
}

export type ChristmasHitQueue = {
  enqueue(nightNumber: number): boolean;
  readonly inFlight: boolean;
  readonly hasPending: boolean;
};

/** Um golpe em voo e, no máximo, um golpe aguardando; falhas são isoladas do jogo. */
export function createChristmasHitQueue(
  send: (nightNumber: number) => Promise<ChristmasTreeHitResult>,
  receive: (result: ChristmasTreeHitResult) => void,
  minNight = CHRISTMAS_MIN_NIGHT,
): ChristmasHitQueue {
  let active = false;
  const pending: number[] = [];
  const maxOutstanding = 20;
  const run = async (nightNumber: number): Promise<void> => {
    active = true;
    let result: ChristmasTreeHitResult;
    try { result = await send(nightNumber); }
    catch { result = { status: 'error' }; }
    try { receive(result); } catch { /* A integração visual nunca interrompe o jogo. */ }
    active = false;
    if (result.status !== 'ok') pending.length = 0;
    const next = pending.shift();
    if (next !== undefined) void run(next);
  };
  return {
    enqueue(nightNumber) {
      if (!Number.isSafeInteger(nightNumber) || nightNumber < minNight) return false;
      if (pending.length + (active ? 1 : 0) >= maxOutstanding) return false;
      if (!active) { void run(nightNumber); return true; }
      pending.push(nightNumber);
      return true;
    },
    get inFlight() { return active; },
    get hasPending() { return pending.length > 0; },
  };
}

export function christmasHitEffect(result: ChristmasTreeHitResult): 'gift' | 'limit' | 'inactive' | 'continue' {
  if (result.status === 'ok') return result.gift ? 'gift' : 'continue';
  if (result.status === 'limit') return 'limit';
  return 'inactive';
}
