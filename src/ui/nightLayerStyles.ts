import { CONFIG } from '../game/config.ts';
import { getNightFogProfile, type NightFogPresetId } from '../game/nightFog.ts';
export type NightLayerGeometry = { key: string; width: number; height: number; fogBackground: string; vignetteBackground: string };
export type NightLayerGeometryInput = { playerScreenX: number; playerScreenY: number; width: number; height: number; scale: number; fogPresetId: NightFogPresetId };
export function getNightLayerGeometry(input: NightLayerGeometryInput): NightLayerGeometry {
  const { width, height, scale, fogPresetId } = input;
  const playerScreenX = Math.round(input.playerScreenX), playerScreenY = Math.round(input.playerScreenY);
  const fogRadius = CONFIG.dayNight.nightSight.radius * 1.5 * scale;
  const fogStops = getNightFogProfile(fogPresetId).map(([distanceRatio, alpha]) =>
    `rgba(5, 8, 18, ${alpha}) ${(distanceRatio / 1.5) * 100}%`).join(', ');
  const vignetteInnerRadius = Math.min(width, height) * 0.08;
  const vignetteOuterRadius = Math.hypot(width / 2, height / 2);
  const vignetteStop = (position: number) => vignetteInnerRadius + (vignetteOuterRadius - vignetteInnerRadius) * position;
  const vignetteStops = [
    `rgba(3, 5, 13, 0.02) ${vignetteInnerRadius}px`,
    `rgba(3, 5, 13, 0.05) ${vignetteStop(0.35)}px`,
    `rgba(3, 5, 13, 0.18) ${vignetteStop(0.6)}px`,
    `rgba(3, 5, 13, 0.38) ${vignetteStop(0.82)}px`,
    `rgba(3, 5, 13, 0.55) ${vignetteOuterRadius}px`,
  ].join(', ');
  return {
    key: [width, height, scale, fogPresetId, playerScreenX, playerScreenY].join(':'),
    width, height,
    fogBackground: `radial-gradient(circle ${fogRadius}px at ${playerScreenX}px ${playerScreenY}px, ${fogStops})`,
    vignetteBackground: `radial-gradient(circle ${vignetteOuterRadius}px at ${playerScreenX}px ${playerScreenY}px, ${vignetteStops})`,
  };
}
