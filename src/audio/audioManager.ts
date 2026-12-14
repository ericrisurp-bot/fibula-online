import type { SoundEvent, SoundEventOf, SoundType } from './types';
import { audioDiagnostics } from './diagnostics';

type BusName = 'sfx' | 'ambience';
export type AudioChannel = 'combate' | 'coleta' | 'passos' | 'ambiente' | 'itens' | 'outros';
const VOICE_LIMITS: Record<AudioChannel, number> = {
  combate: 8, coleta: 8, passos: 3, ambiente: 6, itens: 3, outros: 2,
};
type VoiceStats = Record<AudioChannel, { played: number; discarded: number; peak: number }>;
const emptyStats = (): VoiceStats => ({
  combate: { played: 0, discarded: 0, peak: 0 },
  coleta: { played: 0, discarded: 0, peak: 0 },
  passos: { played: 0, discarded: 0, peak: 0 },
  ambiente: { played: 0, discarded: 0, peak: 0 },
  itens: { played: 0, discarded: 0, peak: 0 },
  outros: { played: 0, discarded: 0, peak: 0 },
});
type SoundHandler<T extends SoundType> = (
  event: SoundEventOf<T>,
  context: AudioContext,
  buses: { sfxBus: GainNode; ambienceBus: GainNode; noiseBuffer: AudioBuffer },
) => void;

const VOLUME_KEY = 'fibula-audio-volume';
const MUTED_KEY = 'fibula-audio-muted';

class AudioManager {
  private context: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private handlers = new Map<SoundType, SoundHandler<SoundType>>();
  private voices: Record<AudioChannel, number> = {
    combate: 0, coleta: 0, passos: 0, ambiente: 0, itens: 0, outros: 0,
  };
  private currentChannel: AudioChannel = 'outros';
  private stats = emptyStats();
  private muted = this.readMuted();
  private volume = this.readVolume();
  private visibilityListenerInstalled = false;
  private manuallyPaused = false;

  private readMuted() {
    try { return localStorage.getItem(MUTED_KEY) === '1'; } catch { return false; }
  }

  private readVolume() {
    try {
      const stored = localStorage.getItem(VOLUME_KEY);
      if (stored === null) return 1;
      const value = Number(stored);
      return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
    } catch { return 1; }
  }

  private persist(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
  }

  private ensureContext() {
    if (this.context) return this.context;
    const AudioContextConstructor = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return null;

    try {
      const context = new AudioContextConstructor();
      const sfxBus = context.createGain();
      const ambienceBus = context.createGain();
      const masterGain = context.createGain();
      const compressor = context.createDynamicsCompressor();
      sfxBus.connect(masterGain);
      ambienceBus.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(context.destination);
      this.context = context;
      if (audioDiagnostics.enabled) this.attachDiagnostics(context);
      this.sfxBus = sfxBus;
      this.ambienceBus = ambienceBus;
      this.masterGain = masterGain;
      this.noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 2), context.sampleRate);
      const channel = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
      this.applySettings();
      this.installVisibilityListener();
      return context;
    } catch { return null; }
  }

  private applySettings() {
    if (this.masterGain) this.masterGain.gain.value = this.muted ? 0 : this.volume;
  }

  private installVisibilityListener() {
    if (this.visibilityListenerInstalled) return;
    this.visibilityListenerInstalled = true;
    document.addEventListener('visibilitychange', () => {
      const context = this.context;
      if (!context) return;
      if (document.hidden) void context.suspend().catch(() => undefined);
      else if (!this.manuallyPaused && context.state === 'suspended') void context.resume().catch(() => undefined);
    });
  }

  pause(): void {
    this.manuallyPaused = true;
    if (this.context?.state === 'running') void this.context.suspend().catch(() => undefined);
  }

  async resume(): Promise<void> {
    this.manuallyPaused = false;
    if (this.context && this.context.state !== 'running') {
      try { await this.context.resume(); } catch { /* O navegador pode exigir uma interação do usuário. */ }
    }
  }

  async unlock(): Promise<boolean> {
    if (this.manuallyPaused) return false;
    const context = this.ensureContext();
    if (!context) return false;
    if (context.state !== 'running') {
      try { await context.resume(); } catch { /* Browser may require another gesture. */ }
    }
    return context.state === 'running';
  }

  register<T extends SoundType>(type: T, fn: SoundHandler<T>) {
    this.handlers.set(type, fn as unknown as SoundHandler<SoundType>);
  }

  private eventBudget(event: SoundEvent): { channel: AudioChannel; cost: number } {
    if (event.type === 'attack') {
      const cost = event.classId === 'guerreiro' ? 4 : event.classId === 'druida' ? 2 : 3;
      return { channel: 'combate', cost };
    }
    if (event.type === 'explosion') return { channel: 'combate', cost: 3 };
    if (event.type === 'gather') return {
      channel: 'coleta',
      cost: event.kind === 'wood' ? (event.done ? 4 : 3)
        : event.kind === 'stone' ? (event.done ? 6 : 3)
          : (event.done ? 2 : 1),
    };
    if (event.type === 'step') return { channel: 'passos', cost: 1 };
    if (event.type === 'orbHeal') return { channel: 'itens', cost: 2 };
    if (event.type === 'orbXp') return { channel: 'itens', cost: 1 };
    if (event.type === 'dayNight') return { channel: 'ambiente', cost: event.phase === 'day' ? 4 : 0 };
    return { channel: 'outros', cost: 2 };
  }

  play(event: SoundEvent) {
    const handler = this.handlers.get(event.type);
    const { channel, cost } = this.eventBudget(event);
    if (audioDiagnostics.enabled) {
      audioDiagnostics.record('play', event.type + '; canal=' + channel + '; vozes=' + Object.entries(this.voices).map(([name, count]) => name + ':' + count).join(','));
    }
    if (!handler) return;
    if (this.voices[channel] + cost > VOICE_LIMITS[channel]) {
      this.stats[channel].discarded++;
      return;
    }
    const context = this.ensureContext();
    if (!context || context.state !== 'running') return;
    this.stats[channel].played++;
    const previousChannel = this.currentChannel;
    this.currentChannel = channel;
    try {
      handler(event as never, context, {
        sfxBus: this.sfxBus!,
        ambienceBus: this.ambienceBus!,
        noiseBuffer: this.noiseBuffer!,
      });
    } finally {
      this.currentChannel = previousChannel;
    }
  }

  canPlay(channel: AudioChannel, cost: number) {
    if (this.voices[channel] + cost > VOICE_LIMITS[channel]) {
      this.stats[channel].discarded++;
      return false;
    }
    return true;
  }

  recordPlayed(channel: AudioChannel) {
    this.stats[channel].played++;
  }

  createVoice(source: AudioScheduledSourceNode, bus: BusName = 'sfx', channel: AudioChannel = this.currentChannel) {
    if (this.voices[channel] >= VOICE_LIMITS[channel]) {
      try { source.disconnect(); } catch { /* Already disconnected. */ }
      return false;
    }
    const destination = bus === 'sfx' ? this.sfxBus : this.ambienceBus;
    if (!destination || !this.context) return false;
    this.voices[channel]++;
    this.stats[channel].peak = Math.max(this.stats[channel].peak, this.voices[channel]);
    source.connect(destination);
    source.addEventListener('ended', () => {
      this.voices[channel] = Math.max(0, this.voices[channel] - 1);
      try { source.disconnect(); } catch { /* Already disconnected. */ }
    }, { once: true });
    return true;
  }

  private attachDiagnostics(context: AudioContext) {
    audioDiagnostics.recordContext(context);
    context.onstatechange = () => audioDiagnostics.record('audio-context-state', context.state);
  }

  setDiagnosticsEnabled(enabled: boolean) {
    if (enabled && this.context) this.attachDiagnostics(this.context);
    else if (this.context) this.context.onstatechange = null;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applySettings();
    this.persist(MUTED_KEY, muted ? '1' : '0');
  }

  isMuted() { return this.muted; }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applySettings();
    this.persist(VOLUME_KEY, String(this.volume));
  }

  getVolume() { return this.volume; }
  getActiveVoices(channel?: AudioChannel): number {
    return channel ? this.voices[channel] : Object.values(this.voices).reduce((sum, count) => sum + count, 0);
  }
  getVoiceLimit(channel: AudioChannel): number { return VOICE_LIMITS[channel]; }
  getVoiceStats(): VoiceStats {
    return Object.fromEntries(Object.entries(this.stats).map(([channel, stats]) => [
      channel, { ...stats, peak: stats.peak },
    ])) as VoiceStats;
  }

  rand(min: number, max: number) { return min + Math.random() * (max - min); }

  pick<T>(array: readonly T[]) {
    if (array.length === 0) throw new RangeError('pick() requires a non-empty array');
    return array[Math.floor(Math.random() * array.length)];
  }
}

export const audioManager = new AudioManager();
export type { AudioManager };
