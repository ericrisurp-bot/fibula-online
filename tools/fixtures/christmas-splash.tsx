import React from 'react';
import { createRoot } from 'react-dom/client';
import ChristmasBackdrop from '../../src/ui/ChristmasBackdrop';
import SwordOpening from '../../src/ui/SwordOpening';
import { isChristmasSplashActive } from '../../src/game/christmasSplash';
import '../../src/style.css';

const params = new URLSearchParams(location.search);
const screen = params.get('screen') ?? 'gate';
const active = isChristmasSplashActive(new Date());
function Preview() {
  if (screen === 'sword') return <SwordOpening mode="entry" duration={3000} onComplete={() => document.body.dataset.completed = 'true'} />;
  return <div className={active ? 'update-gate-checking is-christmas-checking' : 'update-gate-checking'} role="status">
    {active && <ChristmasBackdrop />}
    <div className="update-gate-checking-inner"><span className="update-gate-spinner" aria-hidden="true" />{active ? 'Buscando atualização…' : 'Verificando atualização…'}</div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
