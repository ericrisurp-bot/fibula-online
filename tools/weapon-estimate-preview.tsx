import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import WeaponInfoDialog from '../src/ui/WeaponInfoDialog';
import type { ClassId } from '../src/game/config';
import type { CraftedWeapon, WeaponModel } from '../src/game/weapons';

type PreviewData = {
  model: WeaponModel;
  classId: ClassId;
  attribute: string;
};

function makeWeapon(data: PreviewData, id: string, damage: number, attributeValue: number): CraftedWeapon {
  return {
    id,
    model: data.model,
    rarity: 'rare',
    tier: 1,
    damage,
    surp: false,
    coreSurp: false,
    coreAffinity: null,
    attributes: [{ key: data.attribute as CraftedWeapon['attributes'][number]['key'], value: attributeValue }],
    craftedBy: null,
    createdAt: '2026-12-13T00:00:00.000Z',
  };
}

export function mountWeaponEstimatePreview(data: PreviewData): void {
  const host = document.createElement('div');
  document.body.style.margin = '0';
  document.body.style.background = '#111';
  document.body.replaceChildren(host);
  const druidExample = data.model === 'bastao';
  createRoot(host).render(createElement(WeaponInfoDialog, {
    weapon: makeWeapon(data, 'candidate-' + data.model, druidExample ? 7.14 : 8.14, druidExample ? 10.5 / 30 : 0.1),
    comparison: makeWeapon(data, 'equipped-' + data.model, druidExample ? 13.14 : 13.14, druidExample ? 6.1 / 30 : 0.2),
    activeClassId: data.classId,
    playerLevel: 0,
    pointsPerLevel: 1,
    accessoryBonuses: {},
    onClose: () => {},
  }));
}
