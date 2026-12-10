import React from 'react';
import { createRoot } from 'react-dom/client';
import ChristmasBackdrop from '../../src/ui/ChristmasBackdrop';
import SwordOpening from '../../src/ui/SwordOpening';
import { isChristmasSplashActive } from '../../src/game/christmasSplash';
import '../../src/style.css';

const params = new URLSearchParams(location.search);
const screen = params.get('screen') ?? 'gate';
const active = isChristmasSplashActive(new Date());
const baseline = params.get('baseline') === 'true';
function MainBaseline() {
  if (screen === 'sword') return <div style={{position:'fixed',inset:0,zIndex:10000,overflow:'hidden',background:'#222322',isolation:'isolate'}}><div style={{position:'absolute',left:'50%',top:'calc(50% + 88px)',transform:'translateX(-50%)'}}><button type="button" aria-label="Push para iniciar a abertura" className="arena-touch-pulse" style={{minWidth:144,minHeight:50,padding:'14px 36px',border:'1px solid rgba(147,197,253,.55)',borderRadius:12,background:'#2563eb',color:'#fff',fontFamily:'inherit',fontSize:14,fontWeight:900,letterSpacing:'.22em',boxShadow:'0 8px 28px rgba(30,136,229,.35)',cursor:'pointer'}}>PUSH</button></div></div>;
  return <div className="update-gate-checking" role="status"><div className="update-gate-checking-inner"><span className="update-gate-spinner" aria-hidden="true" />Verificando atualização…</div></div>;
}
function Preview() {
  if (baseline) return <MainBaseline />;
  if (screen === 'sword') return <SwordOpening mode="entry" duration={3000} onComplete={() => document.body.dataset.completed = 'true'} />;
  return <div className={active ? 'update-gate-checking is-christmas-checking' : 'update-gate-checking'} role="status">
    {active && <ChristmasBackdrop />}
    <div className="update-gate-checking-inner"><span className="update-gate-spinner" aria-hidden="true" />{active ? 'Buscando atualização…' : 'Verificando atualização…'}</div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
