import type { ReactNode } from 'react';
import { CONFIG, type ClassId } from '../game/config';
import type { AttributeBaseBonuses } from '../game/attributes';
import {
  WEAPON_CLASS_BY_MODEL,
  WEAPON_CORE_POINTS_PER_VALUE,
  type CraftedWeapon,
} from '../game/weapons';
import { estimateWeaponDamage, formatWeaponDamagePtBr } from '../game/weaponEstimate';

type Props = {
  weapon: CraftedWeapon;
  comparison: CraftedWeapon | null;
  activeClassId: ClassId | null;
  playerLevel: number;
  pointsPerLevel: number;
  accessoryBonuses: AttributeBaseBonuses;
  onClose: () => void;
};

const attributeLabels: Record<string, string> = {
  forca: 'Força',
  inteligencia: 'Inteligência',
  destreza: 'Destreza',
  velocidadeAtaque: 'Velocidade de ataque',
  vida: 'Vida',
  armadura: 'Armadura',
  resistenciaMagica: 'Resistência mágica',
  velocidadeMovimento: 'Velocidade de movimento',
  esquiva: 'Esquiva',
};

const signed = (value: number) => {
  if (Math.abs(value) < 0.000001) return 'igual';
  return (value > 0 ? '+' : '−') + formatWeaponDamagePtBr(Math.abs(value));
};

export default function WeaponInfoDialog({
  weapon,
  comparison,
  activeClassId,
  playerLevel,
  pointsPerLevel,
  accessoryBonuses,
  onClose,
}: Props) {
  const model = weapon.model;
  const weaponClass = WEAPON_CLASS_BY_MODEL[model];
  const damage = estimateWeaponDamage(model, weapon, playerLevel, pointsPerLevel, accessoryBonuses);
  const comparisonDamage = estimateWeaponDamage(model, comparison, playerLevel, pointsPerLevel, accessoryBonuses);
  const delta = damage - comparisonDamage;
  const percentage = comparisonDamage > 0 ? delta / comparisonDamage * 100 : 0;
  const comparisonClass = delta > 0 ? 'is-better' : delta < 0 ? 'is-worse' : 'is-equal';
  const specialRows: Array<{ label: string; value: number }> = [];
  if (model === 'bastao') {
    specialRows.push({
      label: 'Veneno por segundo (estimado)',
      value: damage * CONFIG.druidPoison.damagePerTickFactor / CONFIG.druidPoison.tickInterval,
    });
  } else if (model === 'cajado') {
    specialRows.push({
      label: 'Explosão (estimada)',
      value: damage * CONFIG.mageExplosion.damageMultiplier,
    });
  } else if (model === 'arco') {
    specialRows.push({ label: 'Dano do primeiro alvo (estimado)', value: damage });
  }

  return <div className="arsenal-weapon-info-backdrop" role="presentation" onClick={onClose}>
    <section className="arsenal-weapon-info-card" role="dialog" aria-modal="true" aria-label={model} data-testid={`weapon-info-${model}`} onClick={event => event.stopPropagation()}>
      <header><strong>{{ espada: 'Espada', arco: 'Arco', cajado: 'Cajado', bastao: 'Bastão da Natureza' }[model]}</strong><button type="button" onClick={onClose}>Fechar</button></header>
      {weapon.craftedBy && <p className="item-signature-line">{weapon.craftedBy}</p>}
      {activeClassId !== weaponClass && <p className="arsenal-weapon-estimate-class-note">Arma de outra classe</p>}
      <div className="arsenal-weapon-info-damage"><span>Dano</span><b>{weapon.damage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</b></div>
      <div className="arsenal-weapon-estimate-block">
        <div className="arsenal-weapon-info-damage arsenal-weapon-estimate-primary">
          <span>Dano por golpe (estimado)</span><b>{formatWeaponDamagePtBr(damage)}</b>
        </div>
        <small className="arsenal-weapon-estimate-note">Sem comida e proficiência; sem bônus de dia/noite.</small>
        {specialRows.map(row => <div className="arsenal-weapon-info-damage" key={row.label}>
          <span>{row.label}</span><b>{formatWeaponDamagePtBr(row.value)}</b>
        </div>)}
      </div>
      <h3>Núcleo de {model === 'bastao' ? 'cajado' : model}</h3>
      <ul>{weapon.attributes.map((attribute, index) => <li key={attribute.key + '-' + index}>
        <span>{attributeLabels[attribute.key] ?? attribute.key}</span>
        <b>+{(attribute.value * WEAPON_CORE_POINTS_PER_VALUE).toFixed(1).replace('.', ',')}</b>
      </li>)}</ul>
      <section className="arsenal-weapon-comparison" data-testid="weapon-damage-comparison">
        <h3>{comparison ? 'Comparado com a equipada' : 'Comparado com a base sem arma'}</h3>
        <div className="arsenal-weapon-comparison-damage">
          <span>Dano estimado</span>
          <b className={comparisonClass} data-testid="weapon-damage-delta">
            {signed(delta)} ({signed(percentage).replace('igual', '0,0')}%) {delta > 0 ? '▲' : delta < 0 ? '▼' : ''}
          </b>
        </div>
        {comparison && <ul>
          {weapon.attributes.map((attribute, index) => {
            const equippedAttribute = comparison.attributes.find(item => item.key === attribute.key);
            const points = attribute.value * WEAPON_CORE_POINTS_PER_VALUE;
            if (!equippedAttribute) return <li key={'new-' + attribute.key + '-' + index}>
              <span>{attributeLabels[attribute.key] ?? attribute.key}</span><b className="is-better">(novo) ▲</b>
            </li>;
            const attributeDelta = points - equippedAttribute.value * WEAPON_CORE_POINTS_PER_VALUE;
            return <li key={'compare-' + attribute.key + '-' + index}>
              <span>{attributeLabels[attribute.key] ?? attribute.key}</span>
              <b className={attributeDelta > 0 ? 'is-better' : attributeDelta < 0 ? 'is-worse' : 'is-equal'}>
                {attributeDelta > 0 ? '+' + attributeDelta.toFixed(1).replace('.', ',') + ' ▲' : attributeDelta < 0 ? '−' + Math.abs(attributeDelta).toFixed(1).replace('.', ',') + ' ▼' : 'igual'}
              </b>
            </li>;
          })}
          {comparison.attributes.filter(attribute => !weapon.attributes.some(viewed => viewed.key === attribute.key)).map((attribute, index) =>
            <li key={'lost-' + attribute.key + '-' + index}>
              <span>{attributeLabels[attribute.key] ?? attribute.key}</span><b className="is-worse">(perde) ▼</b>
            </li>)}
        </ul>}
      </section>
      <div className="arsenal-weapon-info-stars" aria-label="Cinco estrelas vazias"><i>☆</i><i>☆</i><i>☆</i><i>☆</i><i>☆</i></div>
    </section>
  </div>;
}
