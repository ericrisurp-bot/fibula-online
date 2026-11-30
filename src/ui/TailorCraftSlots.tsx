import type { CSSProperties, ReactNode } from 'react';

type ArmorCraftSlotsProps = {
  type: 'couro' | 'bronze';
  stationName: string;
  coreItemId: string | null;
  baseItemId: string | null;
  baseQuantity: number;
  baseRequired: number;
  liningItemId: string | null;
  liningQuantity: number;
  liningRequired: number;
  busy: boolean;
  disabled: boolean;
  feedback: string;
  renderIcon: (itemId: string) => ReactNode;
  glowStyle: (itemId: string) => CSSProperties;
  label: (itemId: string) => string;
  rarityKey?: (itemId: string) => 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';
  onClearCore: () => void;
  onClearBase: () => void;
  onClearLining: () => void;
  onCraft: () => void;
  showCoreDetail?: boolean;
  coreDetailOpen?: boolean;
  onShowCoreDetail?: () => void;
};

export default function TailorCraftSlots({
  type, stationName, coreItemId, baseItemId, baseQuantity, baseRequired,
  liningItemId, liningQuantity, liningRequired, busy, disabled, feedback,
  renderIcon, glowStyle, label, rarityKey, onClearCore, onClearBase, onClearLining, onCraft,
  showCoreDetail = false, coreDetailOpen = false, onShowCoreDetail,
}: ArmorCraftSlotsProps) {
  const baseLabel = type === 'couro' ? 'Couro de lobo' : 'Barra de bronze';
  return <section className="forge-zone forge-selection-zone tailor-selection-zone" aria-label={'Materiais selecionados · ' + stationName}>
    <div className="forge-panel-heading">
      <strong>MATERIAIS SELECIONADOS</strong>
      <span>Núcleo e componentes da receita</span>
      {showCoreDetail && <button type="button" className="core-detail-open-button" aria-label="Ver detalhes do núcleo" aria-expanded={coreDetailOpen} onClick={onShowCoreDetail}><span aria-hidden="true">i</span></button>}
    </div>
    <div className="forge-recipe-slots" aria-label="Slots da receita">
      <button type="button" className={coreItemId ? 'forge-recipe-slot forge-core-recipe-slot filled' : 'forge-recipe-slot forge-core-recipe-slot'}
        data-rarity={rarityKey ? (coreItemId ? rarityKey(coreItemId) : 'normal') : undefined}
        style={{ order: 0 }} onClick={onClearCore} disabled={busy}
        aria-label={coreItemId ? 'Devolver núcleo ao Baú' : 'Slot vazio do núcleo'}>
        <span style={coreItemId ? glowStyle(coreItemId) : undefined}>{coreItemId ? renderIcon(coreItemId) : '＋'}</span>
        <strong>{coreItemId ? label(coreItemId) : 'Núcleo'}</strong>
        <small>{coreItemId ? '1/1' : '0/1'}</small>
      </button>
      {coreItemId && <>
        <button type="button" className={baseItemId ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
          data-rarity={rarityKey ? (baseItemId ? rarityKey(baseItemId) : 'normal') : undefined}
          style={{ order: 1 }} onClick={onClearBase} disabled={busy}
          aria-label={baseItemId ? 'Devolver material base ao Baú' : 'Slot de ' + baseLabel}>
          <span style={baseItemId ? glowStyle(baseItemId) : undefined}>{baseItemId ? renderIcon(baseItemId) : '＋'}</span>
          <strong>{baseLabel} ×{baseRequired}</strong>
          <small>{baseQuantity}/{baseRequired}</small>
        </button>
        <button type="button" className={liningItemId ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
          data-rarity={rarityKey ? (liningItemId ? rarityKey(liningItemId) : 'normal') : undefined}
          style={{ order: 2 }} onClick={onClearLining} disabled={busy}
          aria-label={liningItemId ? 'Devolver forro ao Baú' : 'Slot de forro'}>
          <span style={liningItemId ? glowStyle(liningItemId) : undefined}>{liningItemId ? renderIcon(liningItemId) : '＋'}</span>
          <strong>{liningItemId ? label(liningItemId) : 'Forro'} ×{liningRequired}</strong>
          <small>{liningQuantity}/{liningRequired}</small>
        </button>
      </>}
    </div>
    <div className="forge-action-area forge-selection-action">
      <button type="button" className="forge-craft-button" onClick={onCraft} disabled={disabled || busy}>
        {busy ? 'Fabricando…' : 'Fabricar'}
      </button>
      {feedback && <p className="forge-feedback" role="alert">{feedback}</p>}
    </div>
  </section>;
}
