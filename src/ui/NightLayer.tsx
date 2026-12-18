import { forwardRef, useImperativeHandle, useRef } from 'react';
import { getNightLayerGeometry, getNightLayerTransforms } from './nightLayerStyles';
import type { NightFogPresetId } from '../game/nightFog';

export type NightLayerUpdate = {
  playerScreenX: number;
  playerScreenY: number;
  width: number;
  height: number;
  scale: number;
  fogPresetId: NightFogPresetId;
  darkness: number;
};

export type NightLayerHandle = {
  update: (input: NightLayerUpdate) => void;
};

const NightLayer = forwardRef<NightLayerHandle>(function NightLayer(_props, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const geometryWidthRef = useRef<number | null>(null);
  const geometryHeightRef = useRef<number | null>(null);
  const geometryScaleRef = useRef<number | null>(null);
  const geometryPresetRef = useRef<NightFogPresetId | null>(null);
  const transformPlayerXRef = useRef<number | null>(null);
  const transformPlayerYRef = useRef<number | null>(null);
  const transformWidthRef = useRef<number | null>(null);
  const transformHeightRef = useRef<number | null>(null);
  const opacityRef = useRef<number | null>(null);

  useImperativeHandle(forwardedRef, () => ({
    update(input) {
      const root = rootRef.current;
      const fog = fogRef.current;
      const vignette = vignetteRef.current;
      if (!root || !fog || !vignette) return;

      const visible = input.darkness > 0.01;
      const nextDisplay = visible ? 'block' : 'none';
      if (root.style.display !== nextDisplay) root.style.display = nextDisplay;
      if (!visible) return;

      const geometryChanged = geometryWidthRef.current !== input.width
        || geometryHeightRef.current !== input.height
        || geometryScaleRef.current !== input.scale
        || geometryPresetRef.current !== input.fogPresetId;
      if (geometryChanged) {
        const geometry = getNightLayerGeometry(input);
        const fogSize = `${geometry.fog.size}px`;
        if (fog.style.width !== fogSize) fog.style.width = fogSize;
        if (fog.style.height !== fogSize) fog.style.height = fogSize;
        if (fog.style.background !== geometry.fog.background) fog.style.background = geometry.fog.background;
        if (fog.style.boxShadow !== geometry.fog.boxShadow) fog.style.boxShadow = geometry.fog.boxShadow;

        const vignetteSize = `${geometry.vignette.size}px`;
        if (vignette.style.width !== vignetteSize) vignette.style.width = vignetteSize;
        if (vignette.style.height !== vignetteSize) vignette.style.height = vignetteSize;
        if (vignette.style.background !== geometry.vignette.background) vignette.style.background = geometry.vignette.background;
        if (vignette.style.boxShadow !== geometry.vignette.boxShadow) vignette.style.boxShadow = geometry.vignette.boxShadow;
        geometryWidthRef.current = input.width;
        geometryHeightRef.current = input.height;
        geometryScaleRef.current = input.scale;
        geometryPresetRef.current = input.fogPresetId;
      }

      const transformChanged = transformPlayerXRef.current !== input.playerScreenX
        || transformPlayerYRef.current !== input.playerScreenY
        || transformWidthRef.current !== input.width
        || transformHeightRef.current !== input.height;
      if (transformChanged) {
        const transforms = getNightLayerTransforms(input.playerScreenX, input.playerScreenY, input.width, input.height);
        if (fog.style.transform !== transforms.fog) fog.style.transform = transforms.fog;
        if (vignette.style.transform !== transforms.vignette) vignette.style.transform = transforms.vignette;
        transformPlayerXRef.current = input.playerScreenX;
        transformPlayerYRef.current = input.playerScreenY;
        transformWidthRef.current = input.width;
        transformHeightRef.current = input.height;
      }

      if (opacityRef.current !== input.darkness) {
        const opacity = String(input.darkness);
        if (fog.style.opacity !== opacity) fog.style.opacity = opacity;
        if (vignette.style.opacity !== opacity) vignette.style.opacity = opacity;
        opacityRef.current = input.darkness;
      }
    },
  }), []);

  return (
    <div ref={rootRef} className="night-layer" aria-hidden="true">
      <div ref={fogRef} className="night-layer__fog" />
      <div ref={vignetteRef} className="night-layer__vignette" />
    </div>
  );
});

export default NightLayer;
