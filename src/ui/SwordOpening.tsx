import { useEffect, useRef, useState } from 'react';

const SLASH_POINT = 0.52;

type SwordOpeningProps = {
  mode: 'entry' | 'transition';
  onComplete: () => void;
  duration?: number;
  volume?: number;
};

export default function SwordOpening({
  mode,
  onComplete,
  duration = 3000,
  volume = 0.21,
}: SwordOpeningProps) {
  const [started, setStarted] = useState(mode === 'transition');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const completeTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      @keyframes arenaTouchPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.06); }
      }
      @keyframes arenaOpeningSwordIdle {
        0%, 100% { transform: translate(-50%, -50%) rotate(-20deg); opacity: 1; }
        50% { transform: translate(-50%, -50%) rotate(-17deg); opacity: 1; }
      }
      @keyframes arenaOpeningSwordSlash {
        0% { transform: translate(-50%, -50%) translateX(-92px) rotate(-48deg); opacity: 0; }
        10% { opacity: 0; }
        20% { opacity: 1; }
        62% { transform: translate(-50%, -50%) translateX(0) rotate(-20deg); opacity: 1; }
        80% { transform: translate(-50%, -50%) translateX(74px) rotate(8deg); opacity: 1; }
        88% { opacity: .72; }
        94% { opacity: .28; }
        100% { transform: translate(-50%, -50%) translateX(128px) rotate(18deg); opacity: 0; }
      }
      @keyframes arenaOpeningSlashFlash {
        0%, 55% { opacity: 0; transform: translate(-50%, -50%) scaleX(0); }
        67% { opacity: .9; transform: translate(-50%, -50%) scaleX(1); }
        82% { opacity: .55; transform: translate(-50%, -50%) scaleX(1.12); }
        92%, 100% { opacity: 0; transform: translate(-50%, -50%) scaleX(1.3); }
      }
      @keyframes arenaOpeningSoundCue {
        from { opacity: 0; }
        to { opacity: 0; }
      }
      .arena-touch-pulse { animation: arenaTouchPulse 1.8s ease-in-out infinite; }
      .arena-opening-sword-idle { animation: arenaOpeningSwordIdle 2.4s ease-in-out infinite; transform-origin: 72% 55%; }
      .arena-opening-sword-slash { animation: arenaOpeningSwordSlash ${duration}ms cubic-bezier(.2,.75,.25,1) forwards; transform-origin: 72% 55%; }
      .arena-opening-slash-flash { animation: arenaOpeningSlashFlash ${duration}ms ease-out forwards; transform-origin: center; }
      .arena-opening-sound-cue { animation: arenaOpeningSoundCue 1ms linear forwards; animation-delay: ${duration * SLASH_POINT}ms; }
    `;
    document.head.appendChild(style);
    return () => style.remove();
  }, [duration]);

  useEffect(() => () => {
    if (completeTimerRef.current !== null) window.clearTimeout(completeTimerRef.current);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, []);

  useEffect(() => {
    if (!started) return;
    completeTimerRef.current = window.setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      onCompleteRef.current();
    }, duration);
    return () => {
      if (completeTimerRef.current !== null) window.clearTimeout(completeTimerRef.current);
    };
  }, [started, duration]);

  const playSwordSound = () => {
    if (mode !== 'entry') return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    audio.volume = volume;
    audio.muted = false;
    void audio.play().catch(() => {
      // Se o navegador bloquear o áudio, a animação visual continua.
    });
  };

  const handleTouch = () => {
    if (started || mode !== 'entry') return;
    const audio = new Audio('/cofres/sons/sword.mp3');
    audio.preload = 'auto';
    audio.volume = 0.001;
    audioRef.current = audio;
    // Desbloqueia o áudio no gesto do botão; o som audível só toca no corte.
    void audio.play().then(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = volume;
    }).catch(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = volume;
    });
    setStarted(true);
  };

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden bg-background">
      {started && (
        <div className="absolute left-1/2 top-1/2 h-24 w-40 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
          <div
            className="arena-opening-sound-cue pointer-events-none absolute inset-0"
            onAnimationStart={playSwordSound}
          />
          <div className="arena-opening-slash-flash absolute left-1/2 top-[10px] z-10 h-[2px] w-32 -translate-x-1/2 rounded-full bg-gold shadow-[0_0_12px_rgba(255,215,80,0.8)]" />

          <div className="arena-opening-sword-slash absolute left-1/2 top-1/2 h-20 w-6">
            <div className="absolute left-1/2 top-0 h-12 w-3.5 -translate-x-1/2 bg-gradient-to-b from-white via-blue-300 to-blue-600 shadow-[0_0_8px_rgba(59,130,246,0.55)] [clip-path:polygon(50%_0,100%_16%,100%_100%,0_100%,0_16%)]" />
            <div className="absolute left-1/2 top-11 h-1.5 w-10 -translate-x-1/2 rounded-full bg-gold" />
            <div className="absolute left-1/2 top-[46px] h-5 w-2.5 -translate-x-1/2 rounded-sm bg-slate-700" />
            <div className="absolute left-1/2 bottom-0 h-2 w-4 -translate-x-1/2 rounded-full bg-gold" />
          </div>
        </div>
      )}

      {mode === 'entry' && !started && (
        <div className="absolute left-1/2 top-[calc(50%+88px)] -translate-x-1/2">
          <button
            type="button"
            onClick={handleTouch}
            aria-label="Push para iniciar a abertura"
            className="arena-touch-pulse min-w-36 rounded-xl border border-blue-300/40 px-9 py-3.5 text-sm font-extrabold tracking-[0.22em] text-white shadow-[0_8px_28px_rgba(30,136,229,0.28)] transition hover:brightness-110 active:scale-95"\n            style={{ backgroundColor: "#2563eb" }}
          >
            PUSH
          </button>
        </div>
      )}
    </div>
  );
}
