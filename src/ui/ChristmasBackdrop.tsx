import { useLayoutEffect, useState } from 'react';
import './ChristmasBackdrop.css';

const CHRISTMAS_IMAGE = '/icons/natal.jpg';

let preloaded = false;
function preloadChristmasImage(): void {
  if (preloaded || typeof document === 'undefined') return;
  preloaded = true;
  if (!document.querySelector('link[rel="preload"][href="/icons/natal.jpg"]')) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = CHRISTMAS_IMAGE;
    document.head.appendChild(link);
  }
  const image = new Image();
  image.decoding = 'async';
  image.src = CHRISTMAS_IMAGE;
}

export default function ChristmasBackdrop({ className = '' }: { className?: string }) {
  const [imageReady, setImageReady] = useState(false);
  useLayoutEffect(() => { preloadChristmasImage(); }, []);
  return <div className={`christmas-backdrop${imageReady ? ' is-image-ready' : ''} ${className}`.trim()} aria-hidden="true">
    <img className="christmas-backdrop-blur" src={CHRISTMAS_IMAGE} alt="" onLoad={() => setImageReady(true)} />
    <img className="christmas-backdrop-image" src={CHRISTMAS_IMAGE} alt="" fetchPriority="high" onLoad={() => setImageReady(true)} />
  </div>;
}
