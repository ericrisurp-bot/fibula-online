import { preloadChristmasTreeImage } from './christmasTreeCanvas.ts';

export const MATERIAL_SPRITE_FILES: Record<string, string> = {
  wood: 'wood.png', stone: 'stone.png', tin: 'Estanho.png', wolf_hide: 'wolf-hide.png',
  cotton: 'cotton.png', bronze: 'bronze.png', linen: 'linen.png', refined_leather: 'refined-leather.png',
};
export const INGREDIENT_SPRITE_FILES: Record<string, string> = {
  wolf_meat: 'wolf-meat.png', chicken_meat: 'chicken-meat.png', tomato: 'tomato.png', cabbage: 'cabbage.png',
  herbs: 'herbs.png', sugarcane: 'sugarcane.png', jabuticaba: 'jabuticaba.png', potato: 'potato.png',
  carrot: 'carrot.png', feather: 'feather.png',
};
export const ITEM_SPRITE_FILES: Record<string, string> = { ...MATERIAL_SPRITE_FILES, ...INGREDIENT_SPRITE_FILES };
export const CORE_SPRITE_FILES = {
  closed: 'nucleo-fechado.png', weapon: 'nucleo-armas.png', armor: 'nucleo-armaduras.png', accessory: 'nucleo-acessorios.png',
} as const;
export const itemSpriteImages: Record<string, HTMLImageElement> = {};
export const coreSpriteImages: Record<string, HTMLImageElement> = {};
export const CAMP_SPRITE_URLS = {
  campfire: '/assets/bau/Fogueira.png?v=20261126-1',
  chest: '/assets/bau/Bau.png?v=20261126',
  refinery: '/assets/bau/Refinaria.png?v=20261126-2',
  tecelaria: '/assets/bau/Tecelaria.png?v=20261126-1',
} as const;
export const campSpriteImages: Record<string, HTMLImageElement | null> = {
  campfire: null, chest: null, refinery: null, tecelaria: null,
};
export const ESSENTIAL_ASSET_TIMEOUT_MS = 3_000;

type AssetTarget = {
  cache: Record<string, HTMLImageElement | null | undefined>;
  key: string;
  src: string;
};

export function getEssentialAssetTargets(): AssetTarget[] {
  return [
    ...Object.entries(ITEM_SPRITE_FILES).map(([key, file]) => ({
      cache: itemSpriteImages, key, src: '/assets/items/' + file,
    })),
    ...Object.entries(CORE_SPRITE_FILES).map(([, file]) => ({
      cache: coreSpriteImages, key: file, src: '/assets/cores/' + file,
    })),
    ...Object.entries(CAMP_SPRITE_URLS).map(([key, src]) => ({
      cache: campSpriteImages, key, src,
    })),
  ];
}

function waitForImage(image: HTMLImageElement): Promise<boolean> {
  if (image.complete) return Promise.resolve(image.naturalWidth > 0);
  return new Promise(resolve => {
    let settled = false;
    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      resolve(loaded && image.naturalWidth > 0);
    };
    image.addEventListener('load', () => finish(true), { once: true });
    image.addEventListener('error', () => finish(false), { once: true });
    if (typeof image.decode === 'function') {
      void image.decode().then(
        () => finish(true),
        () => { if (image.complete) finish(image.naturalWidth > 0); },
      );
    }
  });
}

let preloadPromise: Promise<void> | null = null;

/** Loads the small match sprites into the exact caches used by App.tsx. */
export function preloadEssentialAssets(onProgress?: (loaded: number, total: number) => void): Promise<void> {
  if (preloadPromise) return preloadPromise;
  if (typeof Image === 'undefined') return Promise.resolve();

  const targets = getEssentialAssetTargets();
  let settledCount = 0;
  const allAssets = Promise.all([Promise.all(targets.map(async target => {
    try {
      let image = target.cache[target.key] ?? null;
      if (!image) {
        image = new Image();
        target.cache[target.key] = image;
      }
      if (!image.src) image.src = target.src;
      await waitForImage(image);
    } catch {
      // Missing or invalid sprites never block the match.
    } finally {
      settledCount += 1;
      try { onProgress?.(settledCount, targets.length); } catch { /* Ignore progress callback failures. */ }
    }
  })), preloadChristmasTreeImage()]).then(() => undefined);

  preloadPromise = new Promise(resolve => {
    const timeout = setTimeout(resolve, ESSENTIAL_ASSET_TIMEOUT_MS);
    void allAssets.then(() => { clearTimeout(timeout); resolve(); });
  });
  return preloadPromise;
}
