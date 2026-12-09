import type { createPerfRecorder } from './perfRecorder';

export type PerfTelemetryPhase = 'day' | 'night' | 'dawn';

export type PerfWindowSnapshot = {
  matchElapsedSeconds: number;
  phase: PerfTelemetryPhase;
  nightNumber: number;
  phaseElapsedSeconds: number;
};

export const PERF_WINDOW_OPEN = 1;
export const PERF_WINDOW_CLOSE = 2;
export const PERF_WINDOW_DISCARD = 4;

export type PerfWindowScheduler = ReturnType<typeof createPerfWindowScheduler>;

export function createPerfWindowScheduler(startedAtDay: boolean) {
  let activePhase: 'day' | 'night' | null = null;
  let activeNightNumber = 0;
  let captureStartElapsed = 0;
  let phaseStartElapsed = 0;
  let dayUsed = !startedAtDay;
  let nightMask = 0;
  let lastElapsed = 0;
  let windowCount = 0;

  const update = (snapshot: PerfWindowSnapshot): number => {
    const elapsed = Number.isFinite(snapshot.matchElapsedSeconds) ? Math.max(0, snapshot.matchElapsedSeconds) : lastElapsed;
    lastElapsed = elapsed;
    let events = 0;

    if (activePhase !== null
      && (snapshot.phase !== activePhase
        || (activePhase === 'night' && snapshot.nightNumber !== activeNightNumber))) {
      const phaseDuration = Math.max(0, elapsed - phaseStartElapsed);
      events |= phaseDuration < 20 ? PERF_WINDOW_DISCARD : PERF_WINDOW_CLOSE;
      activePhase = null;
    }

    if (activePhase !== null && elapsed - captureStartElapsed >= 60) {
      events |= PERF_WINDOW_CLOSE;
      activePhase = null;
    }

    if (activePhase === null && windowCount < 9) {
      if (snapshot.phase === 'day' && !dayUsed && elapsed < 60) {
        activePhase = 'day';
        activeNightNumber = 0;
        captureStartElapsed = elapsed;
        phaseStartElapsed = elapsed - Math.max(0, snapshot.phaseElapsedSeconds || 0);
        dayUsed = true;
        windowCount += 1;
        events |= PERF_WINDOW_OPEN;
      } else if (snapshot.phase === 'night'
        && snapshot.nightNumber >= 1 && snapshot.nightNumber <= 8
        && (nightMask & (1 << snapshot.nightNumber)) === 0) {
        activePhase = 'night';
        activeNightNumber = snapshot.nightNumber;
        captureStartElapsed = elapsed;
        phaseStartElapsed = elapsed - Math.max(0, snapshot.phaseElapsedSeconds || 0);
        nightMask |= 1 << snapshot.nightNumber;
        windowCount += 1;
        events |= PERF_WINDOW_OPEN;
      }
    }

    return events;
  };

  const finish = (matchElapsedSeconds: number): number => {
    if (activePhase === null) return 0;
    const elapsed = Number.isFinite(matchElapsedSeconds) ? Math.max(lastElapsed, matchElapsedSeconds) : lastElapsed;
    const captureSeconds = Math.max(0, elapsed - captureStartElapsed);
    const phaseSeconds = Math.max(0, elapsed - phaseStartElapsed);
    activePhase = null;
    lastElapsed = elapsed;
    return captureSeconds < 20 || phaseSeconds < 20 ? PERF_WINDOW_DISCARD : PERF_WINDOW_CLOSE;
  };

  return {
    update,
    finish,
    get activePhase() { return activePhase; },
    get nightNumber() { return activeNightNumber; },
    get captureSeconds() { return Math.min(60, Math.max(0, lastElapsed - captureStartElapsed)); },
    get windowCount() { return windowCount; },
  };
}

export type PerfTelemetryDevice = {
  platform: string;
  app_version: string;
  version_code: number;
  user_agent: string;
  hardware_concurrency: number;
  device_memory_gb: number;
  dpr: number;
  window_w: number;
  window_h: number;
  canvas_css_w: number;
  canvas_css_h: number;
  buffer_w: number;
  buffer_h: number;
  zoom: number;
  night_layer: 'css' | 'canvas';
};

export type PerfTelemetryRuntimeMetrics = {
  longTasks: number;
  heapStartMb: number;
  heapEndMb: number;
  reactRenders: number;
};

type PerfRecorder = ReturnType<typeof createPerfRecorder>;

const rounded = (value: number | null | undefined, digits = 2): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export function buildPerfTelemetryPayload(
  recorder: PerfRecorder,
  window: { phase: 'day' | 'night'; nightNumber: number; seconds: number },
  runtime: PerfTelemetryRuntimeMetrics,
  device: PerfTelemetryDevice,
) {
  const summary = recorder.summarize();
  const arrays = recorder.arrays;
  let slimesTotal = 0;
  let slimesMax = 0;
  let drawablesTotal = 0;
  for (let i = 0; i < recorder.count; i += 1) {
    const slimes = arrays.slimes[i];
    slimesTotal += slimes;
    if (slimes > slimesMax) slimesMax = slimes;
    drawablesTotal += arrays.drawables[i];
  }
  const divisor = recorder.count || 1;
  const worstFrames = summary.worstFrames.slice(0, 5).map(frame => ({
    frame_ms: rounded(frame.frameMs),
    step_ms: rounded(frame.stepMs),
    canvas_ms: rounded(frame.canvasMs),
    drawables_ms: rounded(frame.drawablesMs),
    overlay_ms: rounded(frame.overlayMs),
    slimes: Math.round(frame.slimes),
    drawables: Math.round(frame.drawables),
  }));

  return {
    schema: 1,
    mode: 'solo' as 'solo' | 'duo',
    window: {
      phase: window.phase,
      night_number: window.phase === 'night' ? window.nightNumber : 0,
      seconds: rounded(Math.min(60, window.seconds), 1),
      samples: recorder.count,
    },
    frame_ms: {
      p50: rounded(summary.frameMs.p50),
      p95: rounded(summary.frameMs.p95),
      p99: rounded(summary.frameMs.p99),
      over33_percent: rounded(summary.frameMs.over33Percent, 1),
      over50_percent: rounded(summary.frameMs.over50Percent, 1),
    },
    averages_ms: {
      step: rounded(summary.averages.stepMs),
      canvas: rounded(summary.averages.canvasMs),
      drawables: rounded(summary.averages.drawablesMs),
      overlay: rounded(summary.averages.overlayMs),
      base: rounded(summary.averages.baseMs),
    },
    counts: {
      slimes_avg: rounded(slimesTotal / divisor, 1),
      slimes_max: slimesMax,
      drawables_avg: rounded(drawablesTotal / divisor, 1),
    },
    long_tasks: Math.max(0, Math.round(runtime.longTasks)),
    heap_start_mb: rounded(runtime.heapStartMb, 1),
    heap_end_mb: rounded(runtime.heapEndMb, 1),
    react_renders: Math.max(0, Math.round(runtime.reactRenders)),
    worst_frames: worstFrames,
    device: {
      platform: String(device.platform).slice(0, 24),
      app_version: String(device.app_version).slice(0, 24),
      version_code: Math.max(0, Math.round(device.version_code)),
      user_agent: String(device.user_agent).slice(0, 200),
      hardware_concurrency: Math.max(0, Math.round(device.hardware_concurrency)),
      device_memory_gb: rounded(device.device_memory_gb, 1),
      dpr: rounded(device.dpr, 2),
      window_w: Math.max(0, Math.round(device.window_w)),
      window_h: Math.max(0, Math.round(device.window_h)),
      canvas_css_w: Math.max(0, Math.round(device.canvas_css_w)),
      canvas_css_h: Math.max(0, Math.round(device.canvas_css_h)),
      buffer_w: Math.max(0, Math.round(device.buffer_w)),
      buffer_h: Math.max(0, Math.round(device.buffer_h)),
      zoom: rounded(device.zoom, 2),
      night_layer: device.night_layer,
    },
  };
}

export async function callPerfTelemetrySafely<T>(operation: () => Promise<T>): Promise<T | null> {
  try {
    return await operation();
  } catch {
    return null;
  }
}
