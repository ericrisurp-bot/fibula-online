export const SOUND_LEVELS = {
  warrior: { targetDb: -10.9, baselineDb: -4.9 },
  archer: { targetDb: -6.8, baselineDb: -0.8 },
  druid: { targetDb: -3.3, baselineDb: 2.7 },
  mage: { targetDb: -6.8, baselineDb: 4.9 },
  mageExplosive: { targetDb: -5.5, baselineDb: 6.7 },
  mageExplosion: { targetDb: -4.0, baselineDb: 8.5 },
  orbHeal: { targetDb: 1.0, baselineDb: -8 },
  orbXp: { targetDb: -2.0, baselineDb: -15 },
} as const;

export type SoundLevelKey = keyof typeof SOUND_LEVELS;

/** Aplica o ganho de amplitude necessário para atingir a energia-alvo medida em dB. */
export function applySoundLevel(peak: number, sound: SoundLevelKey): number {
  const { targetDb, baselineDb } = SOUND_LEVELS[sound];
  const gain = 10 ** ((targetDb - baselineDb) / 20);
  return peak * gain;
}
