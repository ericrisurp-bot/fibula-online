import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import DayNightDial, { type DayNightDialHandle, type DayNightDialUpdate } from '../../src/ui/DayNightDial';
import HudMealBuffs from '../../src/ui/HudMealBuffs';
import '../../src/style.css';

const cases: Record<string, DayNightDialUpdate> = {
  'day-start': { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 1, dayNumber: 1 },
  'day-middle': { body: 'sun', progress: 0.5, warmth: 1, holding: false, opacity: 1, dayNumber: 4 },
  'day-end': { body: 'sun', progress: 1, warmth: 1, holding: false, opacity: 1, dayNumber: 8 },
  'night-start': { body: 'moon', progress: 0, warmth: 0, holding: false, opacity: 1, dayNumber: 8 },
  'night-holding': { body: 'moon', progress: 0.5, warmth: 0, holding: true, opacity: 1, dayNumber: 8 },
  'dawn-moon-leaving': { body: 'moon', progress: 0.875, warmth: 0, holding: false, opacity: 0.25, dayNumber: 8 },
  'dawn-sun-entering': { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 0.5, dayNumber: 8 },
};

function Fixture() {
  const dialRef = useRef<DayNightDialHandle>(null);
  const params = new URLSearchParams(window.location.search);
  const caseName = params.get('case') ?? 'day-start';
  const value = cases[caseName] ?? cases['day-start'];
  const count = Math.max(0, Math.min(20, Number.parseInt(params.get('buffs') ?? '2', 10) || 0));
  const buffs = Array.from({ length: count }, (_, index) => (
    <div className="cooking-active-meal" key={index} aria-label={'Refeição ativa ' + (index + 1)}>
      <span>🍖</span><small>01:24</small>
    </div>
  ));
  useEffect(() => { dialRef.current?.update(value); }, [value]);
  return (
    <main className="game-shell" data-test-case={caseName} style={{ '--interface-scale': 1 } as React.CSSProperties}>
      <section className="game-stage">
        <div className="hud-top" aria-label="Status da partida">
          <div className="hud-layout-row">
            <div className="hud-left-stack">
              <div className="hud-vitals-panel">
                <div className="hud-level">NÍVEL <strong>12</strong></div>
                <div className="hud-meter health-meter"><span>HP</span><div className="bar"><i style={{ width: '75%' }} /></div><b>75/100</b></div>
                <div className="hud-meter xp-meter"><span>XP</span><div className="bar xp-bar"><i style={{ width: '40%' }} /></div><b>40/100</b></div>
              </div>
            </div>
            <div className="hud-center-group">
              <div className="hud-center-stack"><DayNightDial ref={dialRef} /></div>
              <HudMealBuffs items={buffs} />
            </div>
          </div>
        </div>
        <div className="mobile-controls" aria-label="Controles de teste">
          <button type="button" className="mobile-menu-trigger" aria-label="Menu">☰</button>
          <div className="mobile-quick-buttons" aria-label="Botões do canto direito"><button type="button" aria-label="Atalho de mochila">B</button></div>
        </div>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
