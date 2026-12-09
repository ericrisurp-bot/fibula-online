import { forwardRef, useImperativeHandle, useRef } from 'react';
import { getNightLayerGeometry, getNightLayerTransforms } from './nightLayerStyles';

export type NightLayerUpdate = {
  playerScreenX: number;
  playerScreenY: number;
  width: number;
  height: number;
  scale: number;
  visibilityRange: number;
  nightOverlayStrength: number;
  darkness: number;
};

export type NightLayerHandle = {
  update: (input: NightLayerUpdate) => void;
};

const NightLayer = forwardRef<NightLayerHandle>(function NightLayer(_props, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const geometryKeyRef = useRef('');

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

      const geometryKey = [
        input.width, input.height, input.scale, input.visibilityRange, input.nightOverlayStrength,
      ].join(':');
      if (geometryKeyRef.current !== geometryKey) {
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
        geometryKeyRef.current = geometryKey;
      }

      const transforms = getNightLayerTransforms(input.playerScreenX, input.playerScreenY, input.width, input.height);
      const fogTransform = transforms.fog;
      const vignetteTransform = transforms.vignette;
      const opacity = String(input.darkness);
      if (fog.style.transform !== fogTransform) fog.style.transform = fogTransform;
      if (vignette.style.transform !== vignetteTransform) vignette.style.transform = vignetteTransform;
      if (fog.style.opacity !== opacity) fog.style.opacity = opacity;
      if (vignette.style.opacity !== opacity) vignette.style.opacity = opacity;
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
