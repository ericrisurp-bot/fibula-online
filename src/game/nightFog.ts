import { CONFIG } from './config.ts';

export type NightFogPresetId = keyof typeof CONFIG.dayNight.nightSight.presets;
export type NightFogPoint = readonly [distanceRatio: number, alpha: number];

export function resolveNightFogPreset(search: string): NightFogPresetId {
  const requested = new URLSearchParams(search).get('fog');
  return requested === 'a' || requested === 'b'
    ? requested
    : CONFIG.dayNight.nightSight.defaultPreset;
}

export function getNightFogProfile(presetId: NightFogPresetId): readonly NightFogPoint[] {
  return CONFIG.dayNight.nightSight.presets[presetId] as readonly NightFogPoint[];
}

export function nightFogAlphaAt(distance: number, presetId: NightFogPresetId): number {
  const profile = getNightFogProfile(presetId);
  const ratio = Math.max(0, distance) / CONFIG.dayNight.nightSight.radius;
  if (ratio >= profile[profile.length - 1][0]) return profile[profile.length - 1][1];
  for (let index = 1; index < profile.length; index += 1) {
    const [rightDistance, rightAlpha] = profile[index];
    const [leftDistance, leftAlpha] = profile[index - 1];
    if (ratio <= rightDistance) {
      const progress = (ratio - leftDistance) / (rightDistance - leftDistance);
      return leftAlpha + (rightAlpha - leftAlpha) * progress;
    }
  }
  return profile[profile.length - 1][1];
}
