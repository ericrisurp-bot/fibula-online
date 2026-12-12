import { audioManager } from './audioManager';
import { applySoundLevel } from './soundLevels';

type OrbBuses = { sfxBus: GainNode; ambienceBus: GainNode; noiseBuffer: AudioBuffer };

function startOrbVoice(source: AudioScheduledSourceNode, chain: AudioNode[], buses: OrbBuses, start: number, duration: number) {
  if (!audioManager.createVoice(source)) {
    for (const node of chain) { try { node.disconnect(); } catch { /* Already disconnected. */ } }
    return false;
  }
  try {
    source.disconnect();
    source.connect(chain[0]!);
    for (let index = 0; index < chain.length - 1; index++) chain[index]!.connect(chain[index + 1]!);
    chain[chain.length - 1]!.connect(buses.sfxBus);
    source.addEventListener('ended', () => {
      for (const node of chain) { try { node.disconnect(); } catch { /* Already disconnected. */ } }
    }, { once: true });
    source.start(start);
    source.stop(start + duration);
    return true;
  } catch {
    try { source.stop(); } catch { /* Source may not have started. */ }
    try { source.disconnect(); } catch { /* Already disconnected. */ }
    for (const node of chain) { try { node.disconnect(); } catch { /* Already disconnected. */ } }
    return false;
  }
}

/** Suspiro de cura: ruído filtrado descendente e uma fundamental grave quase imperceptível. */
export function playOrbHeal(context: AudioContext, buses: OrbBuses) {
  const start = context.currentTime;
  const duration = 0.5;
  const pitch = audioManager.rand(0.97, 1.03);

  const noise = context.createBufferSource();
  noise.buffer = buses.noiseBuffer;
  const bandpass = context.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.Q.setValueAtTime(2.4, start);
  bandpass.frequency.setValueAtTime(1100 * pitch, start);
  bandpass.frequency.linearRampToValueAtTime(550 * pitch, start + duration);
  const noiseGain = context.createGain();
  noiseGain.gain.setValueAtTime(0.0001, start);
  noiseGain.gain.linearRampToValueAtTime(applySoundLevel(0.088, 'orbHeal'), start + 0.06);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  startOrbVoice(noise, [bandpass, noiseGain], buses, start, duration);

  const tone = context.createOscillator();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(220 * pitch, start);
  tone.frequency.exponentialRampToValueAtTime(196 * pitch, start + duration);
  const toneGain = context.createGain();
  toneGain.gain.setValueAtTime(0.0001, start);
  toneGain.gain.linearRampToValueAtTime(applySoundLevel(0.003, 'orbHeal'), start + 0.06);
  toneGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  startOrbVoice(tone, [toneGain], buses, start, duration);
}

let xpLastAbsorption = Number.NEGATIVE_INFINITY;
let xpLastPlayed = Number.NEGATIVE_INFINITY;
let xpStreak = 0;

function nextXpPitchMultiplier(now: number): number | null {
  if (!Number.isFinite(xpLastAbsorption) || now - xpLastAbsorption >= 0.6) xpStreak = 0;
  else xpStreak = Math.min(8, xpStreak + 1);
  xpLastAbsorption = now;
  if (now - xpLastPlayed < 0.06) return null;
  xpLastPlayed = now;
  return 2 ** (xpStreak / 12);
}

/** Tique de XP: uma única voz, com subida por absorções próximas e retorno após 600 ms. */
export function playOrbXp(context: AudioContext, buses: OrbBuses) {
  const start = context.currentTime;
  const multiplier = nextXpPitchMultiplier(start);
  if (multiplier === null) return;

  const duration = 0.06;
  const tone = context.createOscillator();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(880 * multiplier, start);
  tone.frequency.exponentialRampToValueAtTime(1320 * multiplier, start + duration);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(applySoundLevel(0.0135, 'orbXp'), start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  startOrbVoice(tone, [gain], buses, start, duration);
}

/** Reinicia o estado temporal para medições isoladas de áudio. */
export function resetOrbXpSoundState() {
  xpLastAbsorption = Number.NEGATIVE_INFINITY;
  xpLastPlayed = Number.NEGATIVE_INFINITY;
  xpStreak = 0;
}

export function registerOrbSounds() {
  audioManager.register('orbHeal', (_event, context, buses) => playOrbHeal(context, buses));
  audioManager.register('orbXp', (_event, context, buses) => playOrbXp(context, buses));
}
