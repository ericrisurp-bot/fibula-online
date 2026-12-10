import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import AuthGate from './auth/AuthGate';
import ProfileBootGate from './auth/ProfileBootGate';
import InstallPrompt from './ui/InstallPrompt';
import { AndroidReleaseProvider } from './ui/AndroidRelease';
import UpdateGate from './ui/UpdateGate';
import PublicDownloadPage from './ui/PublicDownloadPage';
import WorldBackdropPreview from './ui/WorldBackdropPreview';
import './style.css';
import { isChristmasSplashActive } from './game/christmasSplash';
import { preloadChristmasBackdrop } from './ui/ChristmasBackdrop';

if (isChristmasSplashActive(new Date())) preloadChristmasBackdrop();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch((error: unknown) => {
        console.error('Não foi possível atualizar o service worker do Fíbula Online.', error);
      });
  });
}

const hostname = window.location.hostname;
const isPreviewHost = hostname.endsWith('.fibula.iericris.com.br')
  || hostname.endsWith('.fibula-online.pages.dev');
const isWorldPreview = isPreviewHost && window.location.pathname === '/preview-cenario';
const isPublicDownload = window.location.pathname === '/download';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isWorldPreview ? (
      <WorldBackdropPreview />
    ) : (
      <AndroidReleaseProvider>
        {isPublicDownload ? (
          <PublicDownloadPage />
        ) : (
          <UpdateGate>
          <>
            <AuthGate>
              <ProfileBootGate>
                <App />
              </ProfileBootGate>
            </AuthGate>
            <InstallPrompt />
          </>
          </UpdateGate>
        )}
      </AndroidReleaseProvider>
    )}
  </React.StrictMode>,
);
