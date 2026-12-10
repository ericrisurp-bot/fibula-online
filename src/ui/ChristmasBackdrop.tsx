import { useEffect, useState } from 'react';

const IMAGE_URL = '/icons/natal.jpg';
let preloadStarted = false;

export function preloadChristmasBackdrop() {
  if (preloadStarted || typeof window === 'undefined') return;
  preloadStarted = true;
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.href = IMAGE_URL;
  document.head.appendChild(link);
  const image = new Image();
  image.src = IMAGE_URL;
}

export default function ChristmasBackdrop() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { preloadChristmasBackdrop(); }, []);
  return <div className={`christmas-backdrop${loaded ? ' is-loaded' : ''}`} aria-hidden="true">
    <img className="christmas-backdrop__blur" src={IMAGE_URL} alt="" fetchPriority="high" decoding="sync" />
    <img className="christmas-backdrop__image" src={IMAGE_URL} alt="" fetchPriority="high" decoding="sync" onLoad={() => setLoaded(true)} />
  </div>;
}
