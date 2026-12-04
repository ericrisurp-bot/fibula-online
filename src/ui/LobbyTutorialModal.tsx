import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOBBY_TUTORIAL_BUTTONS, LOBBY_TUTORIAL_STEPS } from './lobbyTutorialContent';
import type { LobbyTutorialRole } from '../game/lobbyTutorialState';

type Props = {
  role: LobbyTutorialRole;
  warning?: boolean;
  onConfirm: (doNotShowAgain: boolean) => void;
  onCloseWarning: () => void;
  onPreferenceChange: (doNotShowAgain: boolean) => void;
};

const MARKERS = [
  { id: 1, x: 82, y: 194, focus: 'movement' },
  { id: 2, x: 554, y: 194, focus: 'actions' },
  { id: 3, x: 102, y: 47, focus: 'vitals' },
  { id: 4, x: 542, y: 47, focus: 'missions' },
  { id: 5, x: 322, y: 151, focus: 'campfire' },
  { id: 6, x: 385, y: 207, focus: 'storage' },
];

export default function LobbyTutorialModal({ role, warning = false, onConfirm, onCloseWarning, onPreferenceChange }: Props) {
  const [step, setStep] = useState(0);
  const [doNotShowAgain, setDoNotShowAgain] = useState(false);
  useEffect(() => { setStep(0); setDoNotShowAgain(false); }, [role]);
  if (typeof document === 'undefined') return null;
  const current = LOBBY_TUTORIAL_STEPS[step];
  const finish = () => onConfirm(doNotShowAgain);

  return createPortal(
    <div className="lobby-tutorial-backdrop" role="presentation">
      <section className="lobby-tutorial-dialog" role="dialog" aria-modal="true" aria-label="Tutorial da partida">
        <header className="lobby-tutorial-header">
          <div><span className="lobby-tutorial-eyebrow">GUIA DE AVENTURA</span><h2>{warning ? 'Atenção' : 'Antes de começar'}</h2></div>
          <button type="button" className="lobby-tutorial-close" aria-label={LOBBY_TUTORIAL_BUTTONS.close} onClick={warning ? onCloseWarning : finish}>×</button>
        </header>
        {warning ? <>
          <p className="lobby-tutorial-warning">Seu parceiro não está mais pronto.</p>
          <button type="button" className="lobby-tutorial-primary" onClick={onCloseWarning}>{LOBBY_TUTORIAL_BUTTONS.warningClose}</button>
        </> : <>
          <div className="lobby-tutorial-progress"><span>{LOBBY_TUTORIAL_BUTTONS.step(step + 1, LOBBY_TUTORIAL_STEPS.length)}</span><div><i style={{ width: ((step + 1) / LOBBY_TUTORIAL_STEPS.length * 100) + '%' }} /></div></div>
          <svg className="lobby-tutorial-hud" viewBox="0 0 640 260" role="img" aria-label="Ilustração horizontal dos controles e do painel da partida">
            <rect x="4" y="4" width="632" height="252" rx="18" fill="#182b43" stroke="#9ab4d6" strokeWidth="4" />
            <rect x="18" y="18" width="174" height="64" rx="9" fill="#e8f1fc" stroke="#7190b8" strokeWidth="3" />
            <text x="31" y="39" fill="#18304d" fontSize="13" fontWeight="800">NÍVEL 1</text>
            <text x="31" y="58" fill="#18304d" fontSize="12" fontWeight="700">HP</text><rect x="59" y="49" width="110" height="10" rx="5" fill="#9aa8b8"/><rect x="59" y="49" width="84" height="10" rx="5" fill="#b83b43"/>
            <text x="31" y="74" fill="#18304d" fontSize="12" fontWeight="700">XP</text><rect x="59" y="65" width="110" height="8" rx="4" fill="#9aa8b8"/><rect x="59" y="65" width="50" height="8" rx="4" fill="#4c8bc9"/>
            <rect x="448" y="18" width="174" height="76" rx="9" fill="#e8f1fc" stroke="#7190b8" strokeWidth="3"/>
            <text x="462" y="39" fill="#18304d" fontSize="13" fontWeight="800">GUIA · MISSÃO 1</text>
            <rect x="462" y="49" width="142" height="8" rx="4" fill="#8a9db4"/><rect x="462" y="64" width="116" height="8" rx="4" fill="#8a9db4"/><rect x="462" y="79" width="132" height="8" rx="4" fill="#8a9db4"/>
            <circle cx="320" cy="130" r="28" fill="#6f8b55" stroke="#c4d5a5" strokeWidth="4"/><path d="M310 139 L320 112 L330 139 Z" fill="#f4c76a"/>
            <circle cx="320" cy="205" r="20" fill="#d7dce3" stroke="#7188a4" strokeWidth="3"/><circle cx="320" cy="205" r="8" fill="#667d99"/><path d="M225 196 L270 196 L284 210 L238 210 Z" fill="#b77c36" stroke="#704a25" strokeWidth="3"/><circle cx="242" cy="216" r="8" fill="#27394d"/><circle cx="270" cy="216" r="8" fill="#27394d"/><rect x="365" y="185" width="40" height="30" rx="5" fill="#b77c36" stroke="#704a25" strokeWidth="3"/><path d="M365 194 H405 M385 195 V209" stroke="#f2d18c" strokeWidth="3"/>
            <circle cx="80" cy="195" r="43" fill="#314c69" stroke="#a8c0de" strokeWidth="5"/><circle cx="80" cy="195" r="17" fill="#d5e2f1"/>
            <circle cx="554" cy="194" r="16" fill="#d8e4f3" stroke="#7188a4" strokeWidth="2"/><circle cx="584" cy="164" r="16" fill="#d8e4f3" stroke="#7188a4" strokeWidth="2"/><circle cx="524" cy="164" r="16" fill="#d8e4f3" stroke="#7188a4" strokeWidth="2"/><circle cx="554" cy="134" r="16" fill="#d8e4f3" stroke="#7188a4" strokeWidth="2"/>
            <text x="554" y="199" textAnchor="middle" fill="#18304d" fontSize="14" fontWeight="900">A</text><text x="584" y="169" textAnchor="middle" fill="#18304d" fontSize="14" fontWeight="900">Y</text><text x="524" y="169" textAnchor="middle" fill="#18304d" fontSize="14" fontWeight="900">X</text><text x="554" y="139" textAnchor="middle" fill="#18304d" fontSize="14" fontWeight="900">B</text>
            {MARKERS.map(marker => <g key={marker.id}>
              {current.focus === marker.focus && <circle cx={marker.x} cy={marker.y} r="30" fill="none" stroke="#f5c75e" strokeWidth="7" />}
              <circle cx={marker.x} cy={marker.y} r="13" fill="#f5c75e" stroke="#172a42" strokeWidth="3"/>
              <text x={marker.x} y={marker.y + 5} textAnchor="middle" fill="#172a42" fontSize="14" fontWeight="900">{marker.id}</text>
            </g>)}
          </svg>
          <div className="lobby-tutorial-copy"><h3>{current.title}</h3><p>{current.description}</p></div>
          <label className="lobby-tutorial-checkbox"><input type="checkbox" checked={doNotShowAgain} onChange={event => { const checked = event.currentTarget.checked; setDoNotShowAgain(checked); onPreferenceChange(checked); }}/><span>{LOBBY_TUTORIAL_BUTTONS.doNotShowAgain}</span></label>
          <footer className="lobby-tutorial-actions">
            {step > 0 && <button type="button" className="lobby-tutorial-secondary" onClick={() => setStep(value => Math.max(0, value - 1))}>{LOBBY_TUTORIAL_BUTTONS.previous}</button>}
            {step < LOBBY_TUTORIAL_STEPS.length - 1
              ? <button type="button" className="lobby-tutorial-primary" onClick={() => setStep(value => Math.min(LOBBY_TUTORIAL_STEPS.length - 1, value + 1))}>{LOBBY_TUTORIAL_BUTTONS.next}</button>
              : <button type="button" className="lobby-tutorial-primary" onClick={finish}>{LOBBY_TUTORIAL_BUTTONS.done}</button>}
          </footer>
        </>}
      </section>
    </div>,
    document.body,
  );
}
