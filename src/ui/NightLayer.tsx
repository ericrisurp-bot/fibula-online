import { forwardRef, useImperativeHandle, useRef } from 'react';
import { getNightLayerGeometry } from './nightLayerStyles';
import type { NightFogPresetId } from '../game/nightFog';
export type NightLayerUpdate = { playerScreenX: number; playerScreenY: number; width: number; height: number; scale: number; fogPresetId: NightFogPresetId; darkness: number };
export type NightLayerHandle = { update: (input: NightLayerUpdate) => void };
const NightLayer = forwardRef<NightLayerHandle>(function NightLayer(_props, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const geometryKeyRef = useRef<string | null>(null);
  const opacityRef = useRef<number | null>(null);
  useImperativeHandle(forwardedRef, () => ({
    update(input) {
      const root = rootRef.current;
      const overlay = overlayRef.current;
      if (!root || !overlay) return;
      const visible = input.darkness > 0.01;
      const nextDisplay = visible ? 'block' : 'none';
      if (root.style.display !== nextDisplay) root.style.display = nextDisplay;
      if (!visible) return;
      const nextGeometryKey = [input.width, input.height, input.scale, input.fogPresetId,
        Math.round(input.playerScreenX), Math.round(input.playerScreenY)].join(':');
      if (geometryKeyRef.current !== nextGeometryKey) {
        const geometry = getNightLayerGeometry(input);
        const width = `${geometry.width}px`;
        const height = `${geometry.height}px`;
        if (overlay.style.width !== width) overlay.style.width = width;
        if (overlay.style.height !== height) overlay.style.height = height;
        if (overlay.style.background !== geometry.background) overlay.style.background = geometry.background;
        geometryKeyRef.current = nextGeometryKey;
      }
      if (opacityRef.current !== input.darkness) {
        const opacity = String(input.darkness);
        if (overlay.style.opacity !== opacity) overlay.style.opacity = opacity;
        opacityRef.current = input.darkness;
      }
    },
  }), []);
  return <div ref={rootRef} className="night-layer" aria-hidden="true"><div ref={overlayRef} className="night-layer__overlay" /></div>;
});
export default NightLayer;
