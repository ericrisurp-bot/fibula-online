export type AudioDiagnosticEvent = { seconds: number; type: string; detail: string; durationMs: number };
const KEY = 'fibula-audio-diagnostics';
const CAPACITY = 60;
const ring: AudioDiagnosticEvent[] = Array.from({ length: CAPACITY }, () => ({ seconds: 0, type: '', detail: '', durationMs: 0 }));
const listeners = new Set<() => void>();
let enabled = false;
let writeIndex = 0;
let count = 0;
let matchSeconds = 0;
let lastFrameAt = 0;
let contextInfoRecorded = false;
try { enabled = localStorage.getItem(KEY) === '1'; } catch { enabled = false; }
export const audioDiagnostics = {
  get enabled() { return enabled; },
  get currentSeconds() { return matchSeconds; },
  setEnabled(value: boolean) {
    enabled = value;
    try { localStorage.setItem(KEY, value ? '1' : '0'); } catch { /* local-only preference */ }
    if (!value) { lastFrameAt = 0; contextInfoRecorded = false; }
    for (const listener of listeners) listener();
  },
  record(type: string, detail = '', durationMs = 0, seconds = matchSeconds) {
    if (!enabled) return;
    const slot = ring[writeIndex]!;
    slot.seconds = seconds; slot.type = type; slot.detail = detail; slot.durationMs = durationMs;
    writeIndex = (writeIndex + 1) % CAPACITY; count = Math.min(CAPACITY, count + 1);
    for (const listener of listeners) listener();
  },
  recordFrame(timestamp: number, seconds: number) {
    if (!enabled) return;
    matchSeconds = seconds;
    if (lastFrameAt > 0) {
      const interval = timestamp - lastFrameAt;
      if (interval > 80) this.record('frame', 'intervalo entre quadros', interval, seconds);
    }
    lastFrameAt = timestamp;
  },
  recordContext(context: AudioContext) {
    if (!enabled || contextInfoRecorded) return;
    contextInfoRecorded = true;
    this.record('audio-context', 'sampleRate=' + context.sampleRate + '; baseLatency=' + (context.baseLatency ?? 'n/a') + '; outputLatency=' + (context.outputLatency ?? 'n/a'));
  },
  getRecent(limit = CAPACITY) {
    const result: AudioDiagnosticEvent[] = [];
    const start = (writeIndex - count + CAPACITY) % CAPACITY;
    for (let i = Math.max(0, count - limit); i < count; i++) {
      const event = ring[(start + i) % CAPACITY]!;
      result.push({ seconds: event.seconds, type: event.type, detail: event.detail, durationMs: event.durationMs });
    }
    return result;
  },
  getReport() {
    return this.getRecent(CAPACITY).map(event => event.seconds.toFixed(2) + 's | ' + event.type + ' | ' + event.detail + (event.durationMs ? ' | ' + event.durationMs.toFixed(1) + 'ms' : '')).join('\n');
  },
  subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); },
};
