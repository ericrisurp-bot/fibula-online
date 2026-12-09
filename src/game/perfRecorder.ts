export type PerfRecorderArrays = {
  frameMs: Float32Array;
  stepMs: Float32Array;
  canvasMs: Float32Array;
  drawablesMs: Float32Array;
  overlayMs: Float32Array;
  baseMs: Float32Array;
  slimes: Float32Array;
  trees: Float32Array;
  rocks: Float32Array;
  drops: Float32Array;
  xpOrbs: Float32Array;
  damageTexts: Float32Array;
  dyingEnemies: Float32Array;
  shots: Float32Array;
  drawables: Float32Array;
};

export type PerfRecorderFrame = {
  index: number;
  frameMs: number;
  stepMs: number;
  canvasMs: number;
  drawablesMs: number;
  overlayMs: number;
  baseMs: number;
  slimes: number;
  trees: number;
  rocks: number;
  drops: number;
  xpOrbs: number;
  damageTexts: number;
  dyingEnemies: number;
  shots: number;
  drawables: number;
};

export type PerfRecorderSummary = {
  sampleCount: number;
  capacity: number;
  frameMs: { p50: number | null; p95: number | null; p99: number | null; over33Percent: number; over50Percent: number };
  averages: { stepMs: number; canvasMs: number; drawablesMs: number; overlayMs: number; baseMs: number };
  worstFrames: PerfRecorderFrame[];
  longTaskCount: number;
  heapUsedStart: number | null;
  heapUsedEnd: number | null;
  reactRenders: number;
};

export function createPerfRecorder(capacity: number) {
  const safeCapacity = Number.isFinite(capacity) ? Math.max(0, Math.floor(capacity)) : 0;
  const arrays: PerfRecorderArrays = {
    frameMs: new Float32Array(safeCapacity),
    stepMs: new Float32Array(safeCapacity),
    canvasMs: new Float32Array(safeCapacity),
    drawablesMs: new Float32Array(safeCapacity),
    overlayMs: new Float32Array(safeCapacity),
    baseMs: new Float32Array(safeCapacity),
    slimes: new Float32Array(safeCapacity),
    trees: new Float32Array(safeCapacity),
    rocks: new Float32Array(safeCapacity),
    drops: new Float32Array(safeCapacity),
    xpOrbs: new Float32Array(safeCapacity),
    damageTexts: new Float32Array(safeCapacity),
    dyingEnemies: new Float32Array(safeCapacity),
    shots: new Float32Array(safeCapacity),
    drawables: new Float32Array(safeCapacity),
  };
  let count = 0;
  let longTaskCount = 0;
  let heapUsedStart: number | null = null;
  let heapUsedEnd: number | null = null;
  let reactRenders = 0;

  const record = (
    frameMs: number, stepMs: number, canvasMs: number, drawablesMs: number, overlayMs: number,
    slimes: number, trees: number, rocks: number, drops: number, xpOrbs: number,
    damageTexts: number, dyingEnemies: number, shots: number, drawableCount: number,
  ): boolean => {
    if (count >= safeCapacity) return false;
    const i = count;
    arrays.frameMs[i] = frameMs;
    arrays.stepMs[i] = stepMs;
    arrays.canvasMs[i] = canvasMs;
    arrays.drawablesMs[i] = drawablesMs;
    arrays.overlayMs[i] = overlayMs;
    arrays.baseMs[i] = canvasMs - drawablesMs - overlayMs;
    arrays.slimes[i] = slimes;
    arrays.trees[i] = trees;
    arrays.rocks[i] = rocks;
    arrays.drops[i] = drops;
    arrays.xpOrbs[i] = xpOrbs;
    arrays.damageTexts[i] = damageTexts;
    arrays.dyingEnemies[i] = dyingEnemies;
    arrays.shots[i] = shots;
    arrays.drawables[i] = drawableCount;
    count = i + 1;
    return true;
  };

  const setRuntimeMetrics = (longTasks: number, heapStart: number | null, heapEnd: number | null, renderCount: number) => {
    longTaskCount = longTasks;
    heapUsedStart = heapStart;
    heapUsedEnd = heapEnd;
    reactRenders = renderCount;
  };

  const percentile = (sorted: number[], p: number): number | null => {
    if (sorted.length === 0) return null;
    if (sorted.length === 1) return sorted[0];
    const position = (sorted.length - 1) * p;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const fraction = position - lower;
    return sorted[lower] + (sorted[upper] - sorted[lower]) * fraction;
  };

  const summarize = (): PerfRecorderSummary => {
    const sortedFrames = Array.from(arrays.frameMs.subarray(0, count)).sort((a, b) => a - b);
    let over33 = 0;
    let over50 = 0;
    let stepTotal = 0;
    let canvasTotal = 0;
    let drawablesTotal = 0;
    let overlayTotal = 0;
    let baseTotal = 0;
    for (let i = 0; i < count; i += 1) {
      if (arrays.frameMs[i] > 33) over33 += 1;
      if (arrays.frameMs[i] > 50) over50 += 1;
      stepTotal += arrays.stepMs[i];
      canvasTotal += arrays.canvasMs[i];
      drawablesTotal += arrays.drawablesMs[i];
      overlayTotal += arrays.overlayMs[i];
      baseTotal += arrays.baseMs[i];
    }
    const worstIndices = Array.from({ length: count }, (_, index) => index)
      .sort((a, b) => arrays.frameMs[b] - arrays.frameMs[a])
      .slice(0, 5);
    const worstFrames = worstIndices.map(index => ({
      index: index + 1,
      frameMs: arrays.frameMs[index],
      stepMs: arrays.stepMs[index],
      canvasMs: arrays.canvasMs[index],
      drawablesMs: arrays.drawablesMs[index],
      overlayMs: arrays.overlayMs[index],
      baseMs: arrays.baseMs[index],
      slimes: arrays.slimes[index],
      trees: arrays.trees[index],
      rocks: arrays.rocks[index],
      drops: arrays.drops[index],
      xpOrbs: arrays.xpOrbs[index],
      damageTexts: arrays.damageTexts[index],
      dyingEnemies: arrays.dyingEnemies[index],
      shots: arrays.shots[index],
      drawables: arrays.drawables[index],
    }));
    const divisor = count || 1;
    return {
      sampleCount: count,
      capacity: safeCapacity,
      frameMs: {
        p50: percentile(sortedFrames, 0.5),
        p95: percentile(sortedFrames, 0.95),
        p99: percentile(sortedFrames, 0.99),
        over33Percent: count ? over33 * 100 / count : 0,
        over50Percent: count ? over50 * 100 / count : 0,
      },
      averages: {
        stepMs: stepTotal / divisor,
        canvasMs: canvasTotal / divisor,
        drawablesMs: drawablesTotal / divisor,
        overlayMs: overlayTotal / divisor,
        baseMs: baseTotal / divisor,
      },
      worstFrames,
      longTaskCount,
      heapUsedStart,
      heapUsedEnd,
      reactRenders,
    };
  };

  return { capacity: safeCapacity, arrays, record, summarize, setRuntimeMetrics, get count() { return count; } };
}
