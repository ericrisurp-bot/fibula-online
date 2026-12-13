import { useState } from 'react';
import type { ClassId } from '../game/config';
import { isProfileSwitcherEnabled } from '../game/profiles';
import ProfileClassAvatar from './ProfileClassAvatar';

type Props = {
  open: boolean; onClose: () => void; onOpenProfile: () => void; onOpenProfileSwitcher: () => void; classId: ClassId;
  audioVolume: number; onAudioVolumeChange: (volume: number) => void;
  audioDiagnosticsEnabled: boolean; onAudioDiagnosticsToggle: () => void;
  adventurerGuideEnabled: boolean; onGuideToggle: () => void;
  zoom: number; onZoomChange: (zoom: number) => void;
  interfaceScale: 70 | 100 | 130; onInterfaceScaleChange: (scale: 70 | 100 | 130) => void;
  landscapeMode: boolean; onToggleLandscape: () => void;
  onOpenPatchNotes: () => void;
};
export default function LobbyMenu({ open, onClose, onOpenProfile, onOpenProfileSwitcher, classId, audioVolume, onAudioVolumeChange, audioDiagnosticsEnabled, onAudioDiagnosticsToggle, adventurerGuideEnabled, onGuideToggle, zoom, onZoomChange, interfaceScale, onInterfaceScaleChange, landscapeMode, onToggleLandscape, onOpenPatchNotes }: Props) {
  const [zoomDraft, setZoomDraft] = useState(zoom);
  if (!open) return null;
  return <div className="lobby-menu-backdrop" role="presentation" onClick={onClose}>
    <section className="lobby-menu-dialog" role="dialog" aria-modal="true" aria-label="Menu do jogador" onClick={event => event.stopPropagation()}>
      <header className="lobby-menu-header"><div><span>FÍBULA ONLINE</span><h2>Menu do jogador</h2></div><button type="button" aria-label="Fechar menu" onClick={onClose}>×</button></header>
      <button type="button" className="lobby-menu-profile" onClick={onOpenProfile}><span className="player-profile-avatar lobby-menu-profile-avatar"><ProfileClassAvatar classId={classId} /></span><span><strong>Meu perfil</strong><small>Nome, personagem e proficiências</small></span><b aria-hidden="true">›</b></button>
      {isProfileSwitcherEnabled() && <button type="button" className="lobby-menu-toggle lobby-menu-profile-switch" onClick={onOpenProfileSwitcher}><span>Trocar perfil</span><b aria-hidden="true">›</b></button>}
      <div className="lobby-menu-section"><h3>Áudio</h3><label htmlFor="lobby-master-volume">Volume geral <strong>{Math.round(audioVolume * 100)}%</strong></label><input id="lobby-master-volume" type="range" min="0" max="1" step="0.01" value={audioVolume} onChange={event => onAudioVolumeChange(Number(event.currentTarget.value))} /></div>
      <div className="lobby-menu-section"><h3>Jogo</h3>
        <button type="button" className="lobby-menu-toggle" aria-pressed={audioDiagnosticsEnabled} onClick={onAudioDiagnosticsToggle}><span>Diagnóstico de áudio</span><b>{audioDiagnosticsEnabled ? "ATIVO" : "OFF"}</b></button>
        <button type="button" className="lobby-menu-toggle" aria-pressed={adventurerGuideEnabled} onClick={onGuideToggle}><span>Guia do Aventureiro</span><b>{adventurerGuideEnabled ? 'ATIVO' : 'OFF'}</b></button>
        <button type="button" className="lobby-menu-toggle lobby-menu-patch-notes" onClick={onOpenPatchNotes}><span>Novidades</span><b aria-hidden="true">›</b></button>
        <label htmlFor="lobby-game-zoom">Zoom do jogo <strong>{Math.round(zoomDraft * 100)}%</strong></label><input id="lobby-game-zoom" type="range" min="0.8" max="1.75" step="0.05" value={zoomDraft} onChange={event => { const next = Number(event.currentTarget.value); setZoomDraft(next); onZoomChange(next); }} />
        <button type="button" className="lobby-menu-toggle" aria-pressed={landscapeMode} onClick={onToggleLandscape}><span>Jogar com celular deitado</span><b>{landscapeMode ? 'DESATIVAR' : 'ATIVAR'}</b></button>
        <div className="lobby-menu-scale"><span>Escala dos controles</span><div>{([70, 100, 130] as const).map(scale => <button key={scale} type="button" className={interfaceScale === scale ? 'selected' : ''} aria-pressed={interfaceScale === scale} onClick={() => onInterfaceScaleChange(scale)}>{scale}%</button>)}</div></div>
      </div>
    </section>
  </div>;
}
