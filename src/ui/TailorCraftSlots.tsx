import LoadingSpinner from './LoadingSpinner';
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
  expectedBaseItemIds: string[];
  expectedLiningItemIds: string[];
  busy: boolean;
  disabled: boolean;
  disabledReason: string;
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

const RARITY_LABELS: Record<string, string> = {
  normal: 'Normal',
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Rara',
  legendary: 'Lendária',
};

export default function TailorCraftSlots({
  type, stationName, coreItemId, baseItemId, baseQuantity, baseRequired,
  liningItemId, liningQuantity, liningRequired, expectedBaseItemIds, expectedLiningItemIds,
  busy, disabled, disabledReason, feedback, renderIcon, glowStyle, label, rarityKey,
  onClearCore, onClearBase, onClearLining, onCraft,
  showCoreDetail = false, coreDetailOpen = false, onShowCoreDetail,
}: ArmorCraftSlotsProps) {
  const rarityName = (itemId: string) => RARITY_LABELS[rarityKey?.(itemId) ?? 'normal'] ?? 'Normal';
  const describeItems = (itemIds: string[]) => itemIds.map(itemId => label(itemId) + ' ' + rarityName(itemId)).join(' ou ');
  const renderExpected = (itemIds: string[]) => itemIds.length > 1
    ? <span className="recipe-expected-icons" aria-hidden="true">
        {itemIds.slice(0, 3).map(itemId => <span key={itemId} style={{ ...glowStyle(itemId), opacity: 0.55 }}>{renderIcon(itemId)}</span>)}
      </span>
    : itemIds[0]
      ? <span className="recipe-expected-single" style={{ ...glowStyle(itemIds[0]), opacity: 0.55 }} aria-hidden="true">{renderIcon(itemIds[0])}</span>
      : <span aria-hidden="true">—</span>;
  const coreDescription = coreItemId ? 'Núcleo ' + label(coreItemId) + ' ' + rarityName(coreItemId) + ', 1 de 1' : 'Núcleo, 0 de 1';
  const baseDescription = baseItemId
    ? label(baseItemId) + ' ' + rarityName(baseItemId) + ', ' + baseQuantity + ' de ' + baseRequired
    : (type === 'couro' ? 'Couro de lobo: ' : 'Barra de bronze: ') + describeItems(expectedBaseItemIds) + ', 0 de ' + baseRequired;
  const liningDescription = liningItemId
    ? label(liningItemId) + ' ' + rarityName(liningItemId) + ', ' + liningQuantity + ' de ' + liningRequired
    : 'Forro: ' + describeItems(expectedLiningItemIds) + ', 0 de ' + liningRequired;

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
        aria-label={coreDescription} title={coreDescription}>
        <span style={coreItemId ? glowStyle(coreItemId) : undefined}>{coreItemId ? renderIcon(coreItemId) : '＋'}</span>
        {!coreItemId && <strong>Núcleo</strong>}
        <small>{coreItemId ? '1/1' : '0/1'}</small>
      </button>
      {coreItemId && <>
        <button type="button" className={baseItemId ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
          data-rarity={baseItemId ? (rarityKey ? rarityKey(baseItemId) : 'normal') : (expectedBaseItemIds[0] && rarityKey ? rarityKey(expectedBaseItemIds[0]) : 'normal')}
          style={{ order: 1 }} onClick={onClearBase} disabled={busy}
          aria-label={baseDescription} title={baseDescription}>
          {baseItemId
            ? <span style={glowStyle(baseItemId)}>{renderIcon(baseItemId)}</span>
            : renderExpected(expectedBaseItemIds)}
          <small>{baseQuantity}/{baseRequired}</small>
        </button>
        <button type="button" className={liningItemId ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
          data-rarity={liningItemId ? (rarityKey ? rarityKey(liningItemId) : 'normal') : (expectedLiningItemIds[0] && rarityKey ? rarityKey(expectedLiningItemIds[0]) : 'normal')}
          style={{ order: 2 }} onClick={onClearLining} disabled={busy}
          aria-label={liningDescription} title={liningDescription}>
          {liningItemId
            ? <span style={glowStyle(liningItemId)}>{renderIcon(liningItemId)}</span>
            : renderExpected(expectedLiningItemIds)}
          <small>{liningQuantity}/{liningRequired}</small>
        </button>
      </>}
    </div>
    <div className="forge-action-area forge-selection-action">
      <button type="button" className="forge-craft-button" onClick={onCraft} disabled={disabled || busy}
        aria-describedby={disabled || busy ? 'station-craft-disabled-reason' : undefined}
        title={disabled || busy ? disabledReason : undefined}>
        {busy ? <LoadingSpinner size={18} label="Fabricando" /> : 'Fabricar'}
      </button>
      {(disabled || busy) && <span id="station-craft-disabled-reason" className="sr-only">{disabledReason}</span>}
      {feedback && <p className={'forge-feedback' + (feedback.startsWith('Faltam') ? ' sr-only' : '')} role="alert">{feedback}</p>}
    </div>
  </section>;
}
