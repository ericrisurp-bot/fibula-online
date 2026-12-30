export const WEAPON_SPRITE_FILES: Record<'espada' | 'arco' | 'cajado' | 'bastao', string> = {
  espada: 'sword-stone.png',
  arco: 'arch-stone.png',
  cajado: 'staff-stone.png',
  bastao: 'rod-nature.png',
};

export const ARMOR_PIECE_SPRITE_NAMES: Record<'capacete' | 'peitoral' | 'calca' | 'bota' | 'luva', string> = {
  capacete: 'helmet',
  peitoral: 'chest',
  calca: 'leggs',
  bota: 'boots',
  luva: 'gloves',
};

export function weaponSpriteUrl(model: keyof typeof WEAPON_SPRITE_FILES): string {
  return `/assets/weapons/${WEAPON_SPRITE_FILES[model]}`;
}

export function armorSpriteUrl(type: 'couro' | 'bronze', piece: keyof typeof ARMOR_PIECE_SPRITE_NAMES): string {
  return `/assets/armors/${type === 'couro' ? 'zeryn' : 'vark'}-${ARMOR_PIECE_SPRITE_NAMES[piece]}.png`;
}
