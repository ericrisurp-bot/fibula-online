import { forwardRef, useImperativeHandle, useRef } from 'react';
import { getNightLayerGeometry } from './nightLayerStyles';
import type { NightFogPresetId } from '../game/nightFog';
export type NightLayerUpdate = { playerScreenX: number; playerScreenY: number; width: number; height: number; scale: number; fogPresetId: NightFogPresetId; darkness: number };
export type NightLayerHandle = { update: (input: NightLayerUpdate) => void };
const NightLayer = forwardRef<NightLayerHandle>(function NightLayer(_props, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const geometryKeyRef = useRef<string | null>(null);
  const opacityRef = useRef<number | null>(null);
  useImperativeHandle(forwardedRef, () => ({
    update(input) {
      const root = rootRef.current, fog = fogRef.current, vignette = vignetteRef.current;
      if (!root || !fog || !vignette) return;
      const visible = input.darkness > 0.01;
      const nextDisplay = visible ? 'block' : 'none';
      if (root.style.display !== nextDisplay) root.style.display = nextDisplay;
      if (!visible) return;
      const nextGeometryKey = [input.width, input.height, input.scale, input.fogPresetId,
        Math.round(input.playerScreenX), Math.round(input.playerScreenY)].join(':');
      if (geometryKeyRef.current !== nextGeometryKey) {
        const geometry = getNightLayerGeometry(input);
        const width = `${geometry.width}px`, height = `${geometry.height}px`;
        for (const layer of [fog, vignette]) {
          if (layer.style.width !== width) layer.style.width = width;
          if (layer.style.height !== height) layer.style.height = height;
        }
        if (fog.style.background !== geometry.fogBackground) fog.style.background = geometry.fogBackground;
        if (vignette.style.background !== geometry.vignetteBackground) vignette.style.background = geometry.vignetteBackground;
        geometryKeyRef.current = nextGeometryKey;
      }
      if (opacityRef.current !== input.darkness) {
        const opacity = String(input.darkness);
        if (fog.style.opacity !== opacity) fog.style.opacity = opacity;
        if (vignette.style.opacity !== opacity) vignette.style.opacity = opacity;
        opacityRef.current = input.darkness;
      }
    },
  }), []);
  return <div ref={rootRef} className="night-layer" aria-hidden="true"><div ref={fogRef} className="night-layer__fog" /><div ref={vignetteRef} className="night-layer__vignette" /></div>;
});
export default NightLayer;
