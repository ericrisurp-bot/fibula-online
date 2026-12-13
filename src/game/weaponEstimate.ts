import { CONFIG, type ClassId } from './config';
import { ATTRIBUTE_USAGE, getDamageMultiplier, type AttributeBaseBonuses } from './attributes';
import {
  WEAPON_ACTIVE_ATTRIBUTES,
  WEAPON_CLASS_BY_MODEL,
  WEAPON_CORE_POINTS_PER_VALUE,
  type EquippedWeapon,
  type WeaponModel,
} from './weapons';

export function getWeaponBaseDamage(model: WeaponModel, weapon: EquippedWeapon | null): number {
  return CONFIG.weapons[model].damage + (weapon?.model === model ? weapon.damage : 0);
}

export function getWeaponDamageMultiplier(
  model: WeaponModel,
  weapon: EquippedWeapon | null,
  playerLevel: number,
  pointsPerLevel: number,
  accessoryBonuses: AttributeBaseBonuses = {},
): number {
  const classId: ClassId = WEAPON_CLASS_BY_MODEL[model];
  const bonuses: AttributeBaseBonuses = { ...accessoryBonuses };
  if (weapon?.model === model) {
    const activeAttributes = WEAPON_ACTIVE_ATTRIBUTES[model];
    for (const attribute of weapon.attributes) {
      if (!activeAttributes.includes(attribute.key) || ATTRIBUTE_USAGE[classId][attribute.key] <= 0) continue;
      bonuses[attribute.key] = (bonuses[attribute.key] ?? 0) + attribute.value * WEAPON_CORE_POINTS_PER_VALUE;
    }
  }
  return getDamageMultiplier(classId, playerLevel, pointsPerLevel, bonuses);
}

/** Dano do primeiro golpe/projétil, sem comida, proficiência ou modificador de dia/noite. */
export function estimateWeaponDamage(
  model: WeaponModel,
  weapon: EquippedWeapon | null,
  playerLevel: number,
  pointsPerLevel: number,
  accessoryBonuses: AttributeBaseBonuses = {},
): number {
  return getWeaponBaseDamage(model, weapon)
    * getWeaponDamageMultiplier(model, weapon, playerLevel, pointsPerLevel, accessoryBonuses);
}

export function formatWeaponDamagePtBr(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
