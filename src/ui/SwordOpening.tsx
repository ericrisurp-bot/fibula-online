import { useEffect, useRef, useState } from 'react';
import ChristmasBackdrop from './ChristmasBackdrop';
import { isChristmasSplashActive } from '../game/christmasSplash';

const SLASH_POINT = 0.52;

type SwordOpeningProps = {
  mode: 'entry' | 'transition';
  onComplete: () => void;
  duration?: number;
  volume?: number;
};

export default function SwordOpening({ mode, onComplete, duration = 3000, volume = 0.21 }: SwordOpeningProps) {
  const [started, setStarted] = useState(mode === 'transition');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  const christmasActive = mode === 'entry' && isChristmasSplashActive(new Date());
  const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      @keyframes arenaTouchPulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.06)} }
      @keyframes arenaOpeningSwordIdle {
        0%,100%{transform:translate(-50%,-50%) rotate(-20deg);opacity:1}
        50%{transform:translate(-50%,-50%) rotate(-17deg);opacity:1}
      }
      @keyframes arenaOpeningSwordSlash {
        0%{transform:translate(-50%,-50%) translateX(-92px) rotate(-48deg);opacity:0}
        10%{opacity:0} 20%{opacity:1}
        62%{transform:translate(-50%,-50%) translateX(0) rotate(-20deg);opacity:1}
        80%{transform:translate(-50%,-50%) translateX(74px) rotate(8deg);opacity:1}
        88%{opacity:.72} 94%{opacity:.28}
        100%{transform:translate(-50%,-50%) translateX(128px) rotate(18deg);opacity:0}
      }
      @keyframes arenaOpeningSlashFlash {
        0%,55%{opacity:0;transform:translate(-50%,-50%) scaleX(0)}
        67%{opacity:.9;transform:translate(-50%,-50%) scaleX(1)}
        82%{opacity:.55;transform:translate(-50%,-50%) scaleX(1.12)}
        92%,100%{opacity:0;transform:translate(-50%,-50%) scaleX(1.3)}
      }
      @keyframes arenaOpeningSoundCue { from{opacity:0} to{opacity:0} }
      .arena-touch-pulse{animation:arenaTouchPulse 1.8s ease-in-out infinite}
      .arena-opening-sword-idle{animation:arenaOpeningSwordIdle 2.4s ease-in-out infinite;transform-origin:72% 55%}
      .arena-opening-sword-slash{animation:arenaOpeningSwordSlash ${duration}ms cubic-bezier(.2,.75,.25,1) forwards;transform-origin:72% 55%}
      .arena-opening-slash-flash{animation:arenaOpeningSlashFlash ${duration}ms ease-out forwards;transform-origin:center}
      .arena-opening-sound-cue{animation:arenaOpeningSoundCue 1ms linear forwards;animation-delay:${duration * SLASH_POINT}ms}
    `;
    document.head.appendChild(style);
    return () => style.remove();
  }, [duration]);

  useEffect(() => {
    if (mode !== 'transition') return;
    const audio = new Audio('/cofres/sons/sword.mp3');
    audio.preload = 'auto';
    audio.volume = volume;
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.currentTime = 0;
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [mode, volume]);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.currentTime = 0;
  }, []);

  useEffect(() => {
    if (!started) return;
    timerRef.current = window.setTimeout(() => {
      audioRef.current?.pause();
      if (audioRef.current) audioRef.current.currentTime = 0;
      onCompleteRef.current();
    }, duration);
    return () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); };
  }, [started, duration]);

  const playSwordSound = () => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = 0;
    audioRef.current.volume = volume;
    audioRef.current.muted = false;
    void audioRef.current.play().catch(() => {});
  };

  const handleTouch = () => {
    if (started || mode !== 'entry') return;
    const audio = new Audio('/cofres/sons/sword.mp3');
    audio.preload = 'auto';
    audio.volume = 0.001;
    audioRef.current = audio;
    void audio.play().then(() => {
      audio.pause(); audio.currentTime = 0; audio.volume = volume;
    }).catch(() => {
      audio.pause(); audio.currentTime = 0; audio.volume = volume;
    });
    setStarted(true);
  };

  const overlay: React.CSSProperties = {
    position: 'fixed', inset: 0, zIndex: 10000, overflow: 'hidden',
    background: christmasActive ? '#3b3b73' : 'linear-gradient(180deg,#14233f 0%,#344d77 100%)', isolation: 'isolate',
  };

  return <div className={[christmasActive ? 'sword-opening-christmas' : '', started ? 'sword-opening-started' : ''].filter(Boolean).join(' ')} style={overlay}>
    <style>{`
      @keyframes arena-entry-letter { from { opacity:0; transform:translateY(14px) scale(.9) } to { opacity:1; transform:translateY(0) scale(1) } }
      @keyframes arena-entry-glow { 0%,100% { filter:drop-shadow(0 0 5px rgba(245,184,46,.25)) } 50% { filter:drop-shadow(0 0 9px rgba(245,184,46,.42)) } }
      @keyframes arena-entry-push-in { from { opacity:0 } to { opacity:1 } }
      .arena-entry-title { position:absolute; z-index:2; top:clamp(96px,18dvh,150px); left:50%; transform:translateX(-50%); width:94%; margin:0; display:flex; flex-direction:column; align-items:center; color:#ffc83d; font-family:'Lilita One','Fredoka',system-ui,sans-serif; font-weight:400; font-size:clamp(56px,17vw,96px); line-height:1; letter-spacing:.03em; text-align:center; paint-order:stroke fill; -webkit-text-stroke:7px #14233f; text-shadow:0 4px 0 #14233f,0 0 18px rgba(255,200,61,.55); animation:arena-entry-glow 3s ease-in-out 2.6s infinite; pointer-events:none; }
      .arena-entry-title-line { display:flex; justify-content:center; white-space:nowrap; }
      .arena-entry-title-line > span { display:inline-block; animation:arena-entry-letter 600ms ease-out both; }
      .arena-entry-title-online { font-size:.62em; letter-spacing:.14em; margin-top:.04em; }
      .arena-entry-push-wrap { z-index:4; }
      .arena-entry-cover { object-fit:contain; object-position:center; }
      @media (max-aspect-ratio:5/8) { .arena-entry-cover { object-fit:cover; object-position:50% 70%; } }
      .sword-opening-started .arena-entry-title { opacity:0; transition:opacity 200ms ease; }
      @media (max-height:520px) { .arena-entry-title { top:3dvh; font-size:clamp(34px,9vw,54px); } .arena-entry-push-wrap { top:auto!important; bottom:max(16px,env(safe-area-inset-bottom))!important; transform:translateX(-50%)!important; } }
      @media (min-aspect-ratio: 5/3) { .arena-entry-cover { object-fit:contain!important; object-position:center!important; } }
      @media (prefers-reduced-motion:reduce) { .arena-entry-title,.arena-entry-title span,.arena-touch-pulse { animation:none!important; transition:none!important; } .arena-entry-title-line > span { opacity:1!important; transform:none!important; } }
    `}</style>
    {mode === 'entry' && !christmasActive && <img
      className="arena-entry-cover" src="/icons/capa.webp" alt="" decoding="async" fetchPriority="high"
      style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',objectPosition:'50% 70%',zIndex:0}}
    />}
    {christmasActive && <ChristmasBackdrop />}
    {mode === 'entry' && !christmasActive && <h1 aria-label="Fíbula Online" className="arena-entry-title">
      <span className="arena-entry-title-line" aria-hidden="true">{Array.from('FÍBULA').map((letter,index)=><span key={index} style={{animationDelay: index*180 + 'ms'}}>{letter}</span>)}</span><span className="arena-entry-title-line arena-entry-title-online" aria-hidden="true">{Array.from('ONLINE').map((letter,index)=><span key={index} style={{animationDelay: 1000 + index*180 + 'ms'}}>{letter}</span>)}</span>
    </h1>}
    {started && <div className={christmasActive ? 'arena-opening-content' : 'sword-opening-started'} aria-hidden="true" style={christmasActive ? {position:'absolute',inset:0,zIndex:2,pointerEvents:'none'} : undefined}>
      <div style={{
        position:'absolute',left:'50%',top:'50%',width:160,height:96,
        transform:'translate(-50%,-50%)',pointerEvents:'none',
      }}>
        <div className="arena-opening-sound-cue" onAnimationStart={playSwordSound}
          style={{position:'absolute',inset:0,pointerEvents:'none'}} />
        <div className="arena-opening-slash-flash" style={{
          position:'absolute',left:'50%',top:10,width:128,height:2,borderRadius:99,
          background:'#2563eb',boxShadow:'0 0 12px rgba(37,99,235,.55)',zIndex:2,
        }} />
        <div className="arena-opening-sword-slash" style={{
          position:'absolute',left:'50%',top:'50%',width:24,height:80,
        }}>
          <div style={{
            position:'absolute',left:'50%',top:0,width:14,height:48,transform:'translateX(-50%)',
            background:'linear-gradient(to bottom, #ffffff 0%, #f8fbff 28%, #dbeafe 58%, #93c5fd 82%, #60a5fa 100%)',
            boxShadow:'0 0 7px rgba(96,165,250,.38)',
            clipPath:'polygon(50% 0,100% 16%,100% 100%,0 100%,0 16%)',
          }} />
          <div style={{position:'absolute',left:'50%',top:44,width:40,height:6,transform:'translateX(-50%)',borderRadius:99,background:'#2563eb'}} />
          <div style={{position:'absolute',left:'50%',top:46,width:10,height:20,transform:'translateX(-50%)',borderRadius:3,background:'#334155'}} />
          <div style={{position:'absolute',left:'50%',bottom:0,width:16,height:8,transform:'translateX(-50%)',borderRadius:99,background:'#2563eb'}} />
        </div>
      </div>
    </div>}
    {mode === 'entry' && !started && <div className={christmasActive ? 'christmas-opening-button-wrap' : 'arena-entry-push-wrap'} style={{
      position:'absolute',left:'50%',top:'86%',transform:'translate(-50%,-50%)',...(christmasActive ? {zIndex:2} : {zIndex:4,animation:'arena-entry-push-in 400ms ease 600ms both'}),
    }}>
      <button type="button" onClick={handleTouch} aria-label="Push para iniciar a abertura"
        className="arena-touch-pulse arena-entry-push" style={{
          ...(christmasActive ? {position:'relative',zIndex:2} : {}),minWidth:144,minHeight:50,padding:'14px 36px',border:'1px solid rgba(147,197,253,.55)',
          borderRadius:12,background:'#2563eb',color:'#fff',fontFamily:'inherit',
          fontSize:14,fontWeight:900,letterSpacing:'.22em',
          boxShadow:'0 8px 28px rgba(30,136,229,.35)',cursor:'pointer',
        }}>PUSH</button>
    </div>}
    {christmasActive && started && <div className="christmas-opening-fade" aria-hidden="true" style={{animationDelay:`${Math.max(0,duration-(prefersReducedMotion ? 1 : 700))}ms`}} />}
  </div>;
}
