import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { WEAPON_CORE_POINTS_PER_VALUE, type CraftedWeapon } from '../game/weapons';
import { accessoryEffectiveValue, type CraftedAccessory } from '../game/accessoryCrafting';
import { armorEffectiveValue, armorLiningEffectiveValue, type CraftedArmor } from '../game/armorCrafting';
import { ArmorPieceIcon } from './ArmorArsenal';

type ForgeProductionPreviewProps = (
  | { kind: 'weapon'; weapon: CraftedWeapon; materials: string[] }
  | { kind: 'armor'; armor: CraftedArmor }
  | { kind: 'accessory'; accessory: CraftedAccessory }
) & { onClose: () => void; heading?: string; description?: string; footer?: ReactNode };

const rarityLabels: Record<string, string> = {
  normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Rara', legendary: 'Lendária',
};
const rarityColors: Record<string, string> = { normal: '#a5a5a5', common: '#36d66f', uncommon: '#348cff', rare: '#a34be8', legendary: '#ff8a24' };
const weaponNames: Record<CraftedWeapon['model'], string> = {
  espada: 'Espada', arco: 'Arco', cajado: 'Cajado', bastao: 'Bastão da Natureza',
};
const weaponAttributeLabels: Record<string, string> = {
  forca: 'Força', inteligencia: 'Inteligência', destreza: 'Destreza',
  velocidadeAtaque: 'Velocidade de ataque', vida: 'Vida', armadura: 'Armadura',
  resistenciaMagica: 'Resistência mágica', velocidadeMovimento: 'Velocidade de movimento',
  esquiva: 'Esquiva',
};
const armorNames: Record<CraftedArmor['piece'], string> = {
  capacete: 'Capacete', peitoral: 'Peitoral', calca: 'Calça', bota: 'Bota', luva: 'Luva',
};
const armorAttributeLabels: Record<string, string> = {
  armadura: 'Armadura', vida: 'Vida', mobilidade: 'Mobilidade', esquiva: 'Esquiva',
};
const accessoryNames: Record<CraftedAccessory['type'], string> = { colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto' };
const accessoryAttributeLabels: Record<string, string> = {
  forca: 'Força', inteligencia: 'Inteligência', destreza: 'Destreza', vida: 'Vida',
  armadura: 'Armadura', mobilidade: 'Mobilidade', esquiva: 'Esquiva',
};
export function getContrastTextColor(background: string): '#ffffff' | '#000000' {
  const hex = background.replace('#', '');
  const channels = hex.match(/.{2}/g)?.map(value => parseInt(value, 16) / 255) ?? [];
  if (channels.length !== 3 || channels.some(value => !Number.isFinite(value))) return '#000000';
  const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  const whiteContrast = 1.05 / (luminance + 0.05);
  const blackContrast = (luminance + 0.05) / 0.05;
  return whiteContrast >= blackContrast ? '#ffffff' : '#000000';
}

const liningLabels: Record<CraftedArmor['lining'], string> = {
  algodao: 'Algodão', linho: 'Linho', couro_refinado: 'Couro refinado',
};

export default function ForgeProductionPreview(props: ForgeProductionPreviewProps) {
  const isWeapon = props.kind === 'weapon';
  const isArmor = props.kind === 'armor';
  const accessory = props.kind === 'accessory' ? props.accessory : null;
  const name = isWeapon ? weaponNames[props.weapon.model] : isArmor ? armorNames[props.armor.piece] : accessoryNames[accessory!.type];
  const rarity = isWeapon ? props.weapon.rarity : isArmor ? props.armor.rarity : accessory!.rarity;
  const stars = isWeapon ? null : isArmor ? props.armor.stars : accessory!.stars;
  const surp = isWeapon ? props.weapon.surp : isArmor ? props.armor.surp : accessory!.surp;
  const attributes = isWeapon ? props.weapon.attributes
    : isArmor ? props.armor.attributes.map(attribute => ({ ...attribute, value: armorEffectiveValue(props.armor, attribute.key) }))
      : accessory!.attributes.map(attribute => ({ ...attribute, value: accessoryEffectiveValue(accessory!, attribute.value) }));
  const numberLabel = (value: number, maximumFractionDigits = 2) =>
    value.toLocaleString('pt-BR', { maximumFractionDigits });
  const attributeValueLabel = (key: string, value: number) => {
    if (isWeapon) return `+${(value * WEAPON_CORE_POINTS_PER_VALUE).toFixed(1).replace('.', ',')}`;
    if (key === 'esquiva') return `+${numberLabel(value * 100)}%`;
    if (key === 'armadura') return `+${numberLabel(value)} pontos`;
    if (isArmor && props.armor.lining === 'algodao' && key === 'vida') return `+${numberLabel(value)} HP`;
    return `+${numberLabel(value)}`;
  };
  const liningValue = isArmor ? armorLiningEffectiveValue(props.armor) : null;
  const liningValueLabel = !isArmor ? '' : props.armor.lining === 'couro_refinado'
    ? `+${numberLabel(liningValue! * 100)}% XP`
    : props.armor.lining === 'algodao'
      ? `+${numberLabel(liningValue!)} vida`
      : `+${numberLabel(liningValue!)} mobilidade`;
  const materialName = isWeapon ? (props.materials.length ? props.materials.join(' · ') : `Nível ${props.weapon.tier}`)
    : isArmor ? props.armor.type === 'bronze' ? 'Bronze' : 'Couro'
      : accessory!.metal === 'bronze' ? 'Bronze' : 'Ferro';
  const signature = isWeapon ? props.weapon.craftedBy : isArmor ? props.armor.craftedBy : accessory!.craftedBy;
  const rarityColor = rarityColors[rarity] ?? '#a5a5a5';
  const rarityStyle = { backgroundColor: rarityColor, color: getContrastTextColor(rarityColor) };

  return createPortal(
    <div className="forge-production-backdrop" role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) props.onClose(); }}>
      <section className="forge-production-result" role="dialog" aria-modal="true" aria-label={props.heading ?? "Detalhes do equipamento fabricado"} aria-live="polite"
        onMouseDown={event => event.stopPropagation()}>
        <header className="forge-production-modal-header">
          <h2 className="forge-production-modal-title">{props.heading ?? (isWeapon ? 'Arma fabricada' : isArmor ? 'Armadura fabricada' : 'Acessório fabricado')}</h2>
          <button type="button" className="forge-production-close" aria-label="Fechar detalhes do equipamento" onClick={props.onClose}>×</button>
        </header>
        <div className="forge-production-result-card">
        <div className="forge-production-result-main">
      <div className="forge-production-result-art">
        {isWeapon
          ? <img src={`/assets/weapons/${props.weapon.model === 'bastao' ? 'rod-nature' : props.weapon.model === 'espada' ? 'sword-stone' : props.weapon.model === 'arco' ? 'arch-stone' : 'staff-stone'}.png`} alt="" aria-hidden="true" />
          : isArmor ? <ArmorPieceIcon armor={props.armor} /> : <span className="forge-accessory-preview-art">{accessory!.type === 'colar' ? '📿' : accessory!.type === 'pulseira' ? '💠' : '🪢'}</span>}
      </div>
      <div className="forge-production-result-copy">
        <strong>{name}</strong>
        <span className="forge-production-material">{materialName}</span>
        <span className="forge-production-rarity-pill" style={rarityStyle}>{rarityLabels[rarity]}</span>
        <small className={stars !== null ? 'forge-production-stars' : 'forge-production-surp'}>{stars !== null ? `${'★'.repeat(stars)}` : surp ? 'SURP' : 'Sem SURP'}{surp && stars !== null ? ' · SURP' : ''}</small>
      </div>
    </div>
    {signature && <p className="item-signature-line">{signature}</p>}
    <details className="forge-production-details">
      <summary>Detalhes do equipamento</summary>
      <div className="forge-production-details-content">
        <div><span>Nome</span><strong>{name}</strong></div>
        <div><span>Material</span><strong>{isWeapon
          ? (props.materials.length ? props.materials.join(' · ') : `Nível ${props.weapon.tier}`)
          : isArmor ? props.armor.type === 'bronze' ? 'Bronze' : 'Couro'
            : accessory!.metal === 'bronze' ? 'Bronze' : 'Ferro'}</strong></div>
        <div><span>Raridade</span><strong>{rarityLabels[rarity]}</strong></div>
        {stars !== null && <div><span>Estrelas</span><strong>{'★'.repeat(stars)}</strong></div>}
        {surp && <div><span>SURP</span><strong>Sim</strong></div>}
        {isWeapon && <div><span>Tier</span><strong>{props.weapon.tier}</strong></div>}
        {isWeapon && <div><span>Dano</span><strong>{numberLabel(props.weapon.damage)}</strong></div>}
        {attributes.map(attribute => <div key={attribute.key}>
          <span>{(isWeapon ? weaponAttributeLabels : isArmor ? armorAttributeLabels : accessoryAttributeLabels)[attribute.key] ?? attribute.key}</span>
          <strong>{attributeValueLabel(attribute.key, attribute.value)}</strong>
        </div>)}
        {isArmor && <div><span>Forro</span><strong>{liningLabels[props.armor.lining]} · {liningValueLabel}</strong></div>}
        {accessory && <div><span>Alça</span><strong>{accessory.lining === 'linho' ? 'Linho' : 'Couro refinado'}</strong></div>}
      </div>
    </details>
        <p>{props.description ?? (isArmor ? 'Armadura salva no Arsenal.' : accessory ? 'Acessório salvo no Arsenal.' : 'Arma salva no Arsenal.')}</p>
        {props.footer}
        </div>
      </section>
    </div>,
    document.body,
  );
}
