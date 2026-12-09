import { CONFIG } from '../game/config.ts';
import { getNightFogProfile, type NightFogPresetId } from '../game/nightFog.ts';

export type NightLayerGeometry = {
  key: string;
  fog: { size: number; background: string; boxShadow: string };
  vignette: { size: number; background: string; boxShadow: string };
};

export type NightLayerGeometryInput = {
  width: number;
  height: number;
  scale: number;
  fogPresetId: NightFogPresetId;
};

export function getNightLayerGeometry(input: NightLayerGeometryInput): NightLayerGeometry {
  const { width, height, scale, fogPresetId } = input;
  const fogRadius = CONFIG.dayNight.nightSight.radius * 1.5 * scale;
  const fogProfile = getNightFogProfile(fogPresetId);
  const fogStops = fogProfile.map(([distanceRatio, alpha]) =>
    `rgba(5, 8, 18, ${alpha}) ${(distanceRatio / 1.5) * 100}%`,
  ).join(', ');
  const vignetteInnerRadius = Math.min(width, height) * 0.08;
  const vignetteOuterRadius = Math.hypot(width / 2, height / 2);
  const vignetteStop = (position: number) =>
    vignetteInnerRadius + (vignetteOuterRadius - vignetteInnerRadius) * position;
  const key = [width, height, scale, fogPresetId, fogRadius, vignetteInnerRadius, vignetteOuterRadius].join(':');

  return {
    key,
    fog: {
      size: fogRadius * 2 + Math.hypot(width, height) * 2,
      background: `radial-gradient(circle ${fogRadius}px at center, ${fogStops})`,
      boxShadow: 'none',
    },
    vignette: {
      size: vignetteOuterRadius * 2,
      background: `radial-gradient(circle ${vignetteOuterRadius}px at center, rgba(3, 5, 13, 0.02) ${vignetteInnerRadius}px, rgba(3, 5, 13, 0.05) ${vignetteStop(0.35)}px, rgba(3, 5, 13, 0.18) ${vignetteStop(0.6)}px, rgba(3, 5, 13, 0.38) ${vignetteStop(0.82)}px, rgba(3, 5, 13, 0.55) ${vignetteOuterRadius}px)`,
      boxShadow: '0 0 0 200vmax rgba(3, 5, 13, 0.55)',
    },
  };
}

export type NightLayerTransforms = { fog: string; vignette: string };

export function getNightLayerTransforms(
  playerScreenX: number,
  playerScreenY: number,
  width: number,
  height: number,
): NightLayerTransforms {
  const overlayScale = 0.0625;
  const overlayWidth = Math.ceil(width * overlayScale);
  const overlayHeight = Math.ceil(height * overlayScale);
  const vignetteX = playerScreenX + overlayWidth / (2 * overlayScale) - width / 2;
  const vignetteY = playerScreenY + overlayHeight / (2 * overlayScale) - height / 2;
  const transform = (x: number, y: number) =>
    `translate3d(calc(-50% + ${x - width / 2}px), calc(-50% + ${y - height / 2}px), 0)`;
  return {
    fog: transform(playerScreenX, playerScreenY),
    vignette: transform(vignetteX, vignetteY),
  };
}
