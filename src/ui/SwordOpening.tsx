import { useEffect, useRef, useState } from 'react';

type SwordOpeningProps = {
  mode: 'entry' | 'transition';
  onComplete: () => void;
};

const DURATION_MS = 3000;
const SOUND_CUE_MS = Math.round(DURATION_MS * 0.52);

export default function SwordOpening({ mode, onComplete }: SwordOpeningProps) {
  const [started, setStarted] = useState(mode === 'transition');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      @keyframes fibulaOpeningSword {
        0% { transform: translate(-50%, -50%) translateX(-110px) rotate(-48deg); opacity: 0; }
        12% { opacity: 0; }
        22% { opacity: 1; }
        62% { transform: translate(-50%, -50%) translateX(0) rotate(-20deg); opacity: 1; }
        80% { transform: translate(-50%, -50%) translateX(86px) rotate(8deg); opacity: 1; }
        90% { opacity: .55; }
        100% { transform: translate(-50%, -50%) translateX(145px) rotate(18deg); opacity: 0; }
      }
      @keyframes fibulaOpeningFlash {
        0%, 55% { opacity: 0; transform: translate(-50%, -50%) scaleX(0); }
        67% { opacity: .95; transform: translate(-50%, -50%) scaleX(1); }
        82% { opacity: .5; transform: translate(-50%, -50%) scaleX(1.12); }
        100% { opacity: 0; transform: translate(-50%, -50%) scaleX(1.35); }
      }
      @keyframes fibulaOpeningPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.045); }
      }
      .fibula-opening-sword { animation: fibulaOpeningSword ${DURATION_MS}ms cubic-bezier(.2,.75,.25,1) forwards; transform-origin: 72% 55%; }
      .fibula-opening-flash { animation: fibulaOpeningFlash ${DURATION_MS}ms ease-out forwards; transform-origin: center; }
      .fibula-opening-pulse { animation: fibulaOpeningPulse 1.8s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) {
        .fibula-opening-pulse { animation: none; }
      }
    `;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  useEffect(() => {
    if (!started) return;
    const soundTimer = window.setTimeout(() => {
      if (mode !== 'entry') return;
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = 0;
      audio.volume = 0.21;
      audio.muted = false;
      void audio.play().catch(() => {
        // O navegador pode bloquear áudio; a transição visual continua normalmente.
      });
    }, SOUND_CUE_MS);
    const completeTimer = window.setTimeout(() => onCompleteRef.current(), DURATION_MS);
    return () => {
      window.clearTimeout(soundTimer);
      window.clearTimeout(completeTimer);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    };
  }, [started, mode]);

  const handleEntry = () => {
    if (started || mode !== 'entry') return;
    const audio = new Audio('/cofres/sons/sword.mp3');
    audio.preload = 'auto';
    audio.volume = 0.001;
    audioRef.current = audio;
    // A tentativa inicial ocorre diretamente no gesto do usuário para liberar o áudio.
    void audio.play().then(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 0.21;
    }).catch(() => {
      // Se o áudio não estiver disponível, não impede a abertura.
    });
    setStarted(true);
  };

  return (
    <div
      className="fixed inset-0"
      role="dialog"
      aria-label={mode === 'entry' ? 'Abertura do Fíbula Online' : 'Transição de volta ao lobby'}
      aria-modal="true"
      style={{
        position: 'fixed', inset: 0, zIndex: 10000, overflow: 'hidden',
        display: 'grid', placeItems: 'center', background: '#111311',
        color: '#f4f1e8', fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      }}
    >
      <div aria-hidden="true" style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at 50% 42%, rgba(88,92,77,.28), transparent 55%), linear-gradient(180deg,#171a17,#0d0f0e)',
      }} />
      <div style={{ position: 'absolute', top: 'calc(50% - 150px)', textAlign: 'center', letterSpacing: '.28em', fontSize: 11, fontWeight: 900, color: '#c9c9bd' }}>
        FÍBULA ONLINE
      </div>

      {started && (
        <div aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: 190, height: 100, transform: 'translate(-50%,-50%)' }}>
          <div className="fibula-opening-flash" style={{
            position: 'absolute', left: '50%', top: 8, width: 150, height: 3,
            borderRadius: 99, background: '#f4d77b', boxShadow: '0 0 18px 4px rgba(244,215,123,.65)',
          }} />
          <div className="fibula-opening-sword" style={{
            position: 'absolute', left: '50%', top: '50%', width: 28, height: 88,
          }}>
            <div style={{
              position: 'absolute', left: 7, top: 0, width: 14, height: 58,
              background: 'linear-gradient(90deg,#89908d,#fff 42%,#d9ded9 72%,#858d88)',
              clipPath: 'polygon(50% 0,100% 14%,100% 100%,0 100%,0 14%)',
              filter: 'drop-shadow(0 0 8px rgba(225,231,220,.42))',
            }} />
            <div style={{ position: 'absolute', left: -10, top: 55, width: 48, height: 7, borderRadius: 6, background: 'linear-gradient(90deg,#9b7431,#f1d27b,#9b7431)', boxShadow: '0 0 8px rgba(241,210,123,.4)' }} />
            <div style={{ position: 'absolute', left: 11, top: 61, width: 7, height: 22, borderRadius: 3, background: 'linear-gradient(90deg,#3e3024,#8d6741,#30271f)' }} />
            <div style={{ position: 'absolute', left: 7, top: 80, width: 15, height: 7, borderRadius: 8, background: '#d8b65e' }} />
          </div>
        </div>
      )}

      {mode === 'entry' && !started && (
        <button
          type="button"
          onClick={handleEntry}
          className="fibula-opening-pulse"
          style={{
            position: 'absolute', top: 'calc(50% + 112px)', minWidth: 220,
            minHeight: 50, padding: '0 26px', borderRadius: 12,
            border: '1px solid rgba(238,213,143,.55)',
            background: 'linear-gradient(180deg,#d9bd70,#a9873d)',
            color: '#211f19', fontSize: 12, fontWeight: 950,
            letterSpacing: '.16em', boxShadow: '0 8px 30px rgba(0,0,0,.35)',
            cursor: 'pointer',
          }}
        >
          TOQUE PARA ENTRAR
        </button>
      )}
    </div>
  );
}
