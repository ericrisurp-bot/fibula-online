import type { CSSProperties } from 'react';
import { getBaseItemId, getItemRarity } from './inventory';
import { parseCoreItemId } from './cores';
import type { CookingMeal } from './cooking';

const MATERIAL_SPRITE_FILES: Record<string, string> = { wood: 'wood.png', stone: 'stone.png', tin: 'Estanho.png', wolf_hide: 'wolf-hide.png', cotton: 'cotton.png', bronze: 'bronze.png', linen: 'linen.png', refined_leather: 'refined-leather.png' };
const INGREDIENT_SPRITE_FILES: Record<string, string> = { wolf_meat: 'wolf-meat.png', chicken_meat: 'chicken-meat.png', tomato: 'tomato.png', cabbage: 'cabbage.png', herbs: 'herbs.png', sugarcane: 'sugarcane.png', jabuticaba: 'jabuticaba.png', potato: 'potato.png', carrot: 'carrot.png', feather: 'feather.png' };
const ITEM_SPRITE_FILES: Record<string, string> = { ...MATERIAL_SPRITE_FILES, ...INGREDIENT_SPRITE_FILES };
const CORE_SPRITE_FILES = { closed: 'nucleo-fechado.png', weapon: 'nucleo-armas.png', armor: 'nucleo-armaduras.png', accessory: 'nucleo-acessorios.png' } as const;

export const itemHasOwnArtwork = (itemId: string): boolean => {
  const base = getBaseItemId(itemId);
  const parsedCore = parseCoreItemId(itemId);
  if (parsedCore) return true;
  if (ITEM_SPRITE_FILES[base]) return true;
  return ['tilapia', 'tambaqui', 'pintado_surubim', 'lambari', 'tucunare'].includes(base);
};

export const inventoryItemIcon = (itemId: string) => {
  const base = getBaseItemId(itemId);
  const parsedCore = parseCoreItemId(itemId);
  if (base === 'moeda') return <span role="img" aria-label="Moeda" style={{ fontSize: 25, lineHeight: 1 }}>🪙</span>;
  if (parsedCore) {
    const coreFile = parsedCore.kind === 'closed' ? CORE_SPRITE_FILES.closed : CORE_SPRITE_FILES[parsedCore.core.category];
    return <img src={`/assets/cores/${coreFile}`} width="30" height="30" alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />;
  }
  const fishFile: Record<string, string> = {
    tilapia: 'fish-tilapia.png', tambaqui: 'fish-tambaqui.png',
    pintado_surubim: 'fish-pintado-surubim.png', lambari: 'fish-lambari.png',
    tucunare: 'fish-tucunare.png',
  };
  if (ITEM_SPRITE_FILES[base]) return <img src={`/assets/items/${ITEM_SPRITE_FILES[base]}`} width="30" height="30" alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />;
  if (fishFile[base]) return <img src={`/assets/items/${fishFile[base]}`} width="30" height="30" alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain', imageRendering: 'auto' }} />;
  const palette: Record<string, { fill: string; shade: string; line: string }> = {
    wood: { fill: '#bd8950', shade: '#80552f', line: '#4b3324' },
    stone: { fill: '#aab3b8', shade: '#68737a', line: '#3e474d' },
    charcoal: { fill: '#343331', shade: '#171615', line: '#080808' },
    bronze: { fill: '#d39a4e', shade: '#88552b', line: '#51351f' },
    cotton: { fill: '#fff8e9', shade: '#d8d0c1', line: '#938b7e' },
    tomato: { fill: '#e65c4f', shade: '#a93230', line: '#6d2825' },
    cabbage: { fill: '#83b96b', shade: '#477d4a', line: '#31533a' },
    herbs: { fill: '#8dbb62', shade: '#477b43', line: '#31533a' },
    linen: { fill: '#e3d4ad', shade: '#aa9870', line: '#695d45' },
    wolf_meat: { fill: '#bd6b5d', shade: '#80433e', line: '#542d2b' },
    wolf_hide: { fill: '#a98768', shade: '#69503d', line: '#47372c' },
    refined_leather: { fill: '#986b49', shade: '#65442f', line: '#3f2b20' },
    presente_natal: { fill: '#c83232', shade: '#852323', line: '#4b171b' },
    chicken_meat: { fill: '#d89a62', shade: '#9b5c3b', line: '#663b2c' },
    feather: { fill: '#e8e2d1', shade: '#a9a18f', line: '#696354' },
    jabuticaba: { fill: '#75508f', shade: '#422c62', line: '#30213f' },
  };
  const colors = palette[base] ?? { fill: '#9da49b', shade: '#626a62', line: '#3b403b' };
  return <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" focusable="false">
    {base === 'presente_natal' ? <>
      <path d="m4 10 12-6 12 6-12 6Z" fill="#e34b45" stroke="#5b2020" strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="m4 10 12 6v12L4 22Z" fill="#bd292d" stroke="#5b2020" strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="m16 16 12-6v12l-12 6Z" fill="#982126" stroke="#5b2020" strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="M13 7 9 5 7 8l5 4m7-5 4-2 2 3-5 4" fill="none" stroke="#f5c542" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M16 8c-5-7-10-2-4 4m4-4c5-7 10-2 4 4" fill="none" stroke="#f5c542" strokeWidth="2.2" strokeLinecap="round"/>
      <path d="M15 11h2v17h-2Z" fill="#f5c542" stroke="#9a6b19" strokeWidth=".7"/>
    </> : base === 'wood' ? <>
      <path d="M5 10 22 4 27 8 10 14Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2"/>
      <path d="M5 10 10 14 10 27 5 23Z" fill={colors.shade} stroke={colors.line} strokeWidth="1.2"/>
      <path d="M10 14 27 8 27 21 10 27Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2"/>
      <path d="m13 17 11-4m-11 8 11-4" stroke="#f0c58d" strokeWidth="1.1" opacity=".8"/>
    </> : base === 'stone' ? <>
      <path d="m3 21 2-10 8-7 9 2 7 9-4 11-13 2Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="m5 11 8-7 3 9-7 6-6 2Z" fill="#d0d6d8"/>
      <path d="m13 4 9 2 7 9-13-2Z" fill="#c1c9cd"/>
      <path d="m9 19 7-6 13 2-4 11-13 2Z" fill={colors.shade}/>
    </> : base === 'charcoal' ? <>
      <path d="m5 21 2-9 7-7 9 2 5 8-4 9-12 2Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="m7 12 7-7 3 9-7 6-6 1Z" fill="#5b5852"/>
      <path d="m17 14 6-5 5 6-4 9-9 2Z" fill={colors.shade}/>
      <path d="m10 19 5-3m4 4 3-2" stroke="#777168" strokeWidth="1.1" strokeLinecap="round"/>
    </> : base === 'bronze' ? <>
      <path d="M7 8h18v16H7z" rx="2" fill={colors.fill} stroke={colors.line} strokeWidth="1.4"/>
      <path d="M7 12h18M7 20h18" stroke={colors.shade} strokeWidth="2"/>
      <path d="M11 8v16m10-16v16" stroke="#f0c17b" strokeWidth="1" opacity=".8"/>
    </> : base === 'cotton' ? <>
      <g fill={colors.fill} stroke={colors.line} strokeWidth="1"><circle cx="10" cy="17" r="6"/><circle cx="16" cy="11" r="7"/><circle cx="22" cy="18" r="6"/></g>
      <path d="M9 23 16 27 23 23" fill="none" stroke="#73905d" strokeWidth="2"/>
    </> : base === 'tomato' ? <>
      <path d="M16 8c-8-1-12 5-10 13 2 8 18 8 20 0 2-8-2-14-10-13Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.3"/>
      <path d="m16 9 1-5m-1 5-6-3m6 3 6-4m-6 4 7 1" stroke="#6c9b48" strokeWidth="2" strokeLinecap="round"/>
      <path d="M9 16c1-3 3-4 5-4" fill="none" stroke="#ffb0a1" strokeWidth="1.5" strokeLinecap="round"/>
    </> : base === 'cabbage' ? <>
      <path d="M16 5c-4-4-11 1-9 7-6 3-3 13 4 13 3 5 12 4 13-2 7-4 3-13-3-13 1-5-2-7-5-5Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2"/>
      <path d="M16 6c-5 5-7 12-5 18m5-18c4 5 5 11 4 17M7 12c5 0 8 4 9 12m9-2c-4-4-7-6-9-6" fill="none" stroke={colors.shade} strokeWidth="1.4"/>
    </> : base === 'herbs' ? <>
      <path d="M16 27V8m0 12C8 22 5 16 6 11c6 0 10 3 10 9Zm0-5c0-7 5-11 11-10 0 6-4 11-11 12Zm0 8c-5 1-9-1-10-5 5-1 8 1 10 5Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2" strokeLinejoin="round"/>
    </> : base === 'linen' ? <>
      <path d="m7 5 18 2 2 20-18-2Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2"/>
      <path d="m10 8 1 15m4-14 1 15m4-14 1 15M8 13l18 2M9 19l18 2" stroke={colors.shade} strokeWidth="1"/>
    </> : base === 'wolf_meat' || base === 'chicken_meat' ? <>
      <path d="M6 17c0-6 6-10 13-8 5 1 8 6 6 11-2 6-11 8-16 4-2-2-3-4-3-7Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.4"/>
      <path d="M8 16c4-4 10-5 15-1M10 21c4 2 8 1 11-2" fill="none" stroke="#f3c2a0" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="m22 9 4-3 2 3-3 4" fill={colors.shade} stroke={colors.line} strokeWidth="1"/>
    </> : base === 'wolf_hide' || base === 'refined_leather' ? <>
      <path d="M7 5 13 8 19 5 25 9 23 15 26 23 18 27 12 24 5 26 7 18 4 12Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="m10 10 5 4 6-4m-10 9 8 3" fill="none" stroke={colors.shade} strokeWidth="1.5"/>
      {base === 'refined_leather' && <path d="m9 8 14 15" stroke="#c49a70" strokeWidth="1.2" opacity=".8"/>}
    </> : base === 'feather' ? <>
      <path d="M7 26C4 13 12 4 26 4c0 12-6 21-19 22Z" fill={colors.fill} stroke={colors.line} strokeWidth="1.2"/>
      <path d="M7 26 24 7M11 21l-1-7m5 2-1-7m2 12 7-1m-3-5 6-1" stroke={colors.shade} strokeWidth="1.1" strokeLinecap="round"/>
    </> : base === 'jabuticaba' ? <>
      <g fill={colors.fill} stroke={colors.line} strokeWidth="1"><circle cx="11" cy="17" r="7"/><circle cx="20" cy="13" r="7"/><circle cx="21" cy="22" r="6"/></g>
      <path d="m16 7 1-3m0 3 4-2" stroke="#71934d" strokeWidth="2" strokeLinecap="round"/>
      <circle cx="9" cy="15" r="1.5" fill="#c5a5dc"/>
    </> : <>
      <path d="M5 8h22v17H5z" fill={colors.fill} stroke={colors.line} strokeWidth="1.3"/>
      <path d="M5 13h22" stroke={colors.shade} strokeWidth="2"/>
    </>}
  </svg>;
};
export const cookingMealArtwork = (meal: CookingMeal) => {
  const ingredients = meal.ingredients.map(item => getBaseItemId(item.itemId));
  const hasVegetable = ingredients.some(item => item === 'tomato' || item === 'cabbage');
  const protein = ingredients.find(item => item === 'wolf_meat' || item === 'chicken_meat'
    || ['tilapia', 'tambaqui', 'pintado_surubim', 'lambari', 'tucunare'].includes(item));
  const image = protein === 'wolf_meat'
    ? (hasVegetable ? 'guisado-carne.png' : 'carne-grelhada.png')
    : protein === 'chicken_meat'
      ? (hasVegetable ? 'guisado-frango.png' : 'frango-grelhado.png')
      : protein
        ? (hasVegetable ? 'guisado-peixe.png' : 'peixe-grelhado.png')
        : 'sopa-legumes.png';
  return <img className="cooking-meal-artwork" src={`/assets/meals/${image}`} width="32" height="32"
    alt="" aria-hidden="true" draggable={false}
    style={{ display: 'block', width: 32, height: 32, objectFit: 'contain', imageRendering: 'pixelated' }} />;
};
export const itemLabel = (itemId: string) => {
  if (itemId.startsWith('jewelry-closed:')) return 'Núcleo fechado';
  const base = getBaseItemId(itemId);
  const parsedCore = parseCoreItemId(itemId);
  if (parsedCore?.kind === 'closed') return 'Núcleo fechado';
  if (parsedCore?.kind === 'revealed') {
    const core = parsedCore.core;
    if (core.category === 'weapon') {
      const modelLabel = core.weaponModel === 'arco' ? 'arco' : core.weaponModel === 'cajado'
        ? core.affinity === 'natureza' ? 'cajado da natureza' : 'cajado' : 'espada';
      return `Núcleo de ${modelLabel}`;
    }
    const equipmentLabels: Record<string, string> = {
      capacete: 'capacete', peitoral: 'peitoral', leggings: 'calça', bota: 'bota', luva: 'luva',
      colar: 'colar', pulseira: 'pulseira', cinto: 'cinto',
    };
    return `Núcleo de ${equipmentLabels[core.equipmentType ?? ''] ?? (core.category === 'armor' ? 'armadura' : 'acessório')}`;
  }
  const label = base === 'moeda' ? 'Moeda' : base === 'presente_natal' ? 'Presente de Natal' : base === 'wood' ? 'Madeira' : base === 'stone' ? 'Pedra' : base === 'charcoal' ? 'Carvão' : base === 'tin' ? 'Estanho' : base === 'bronze' ? 'Bronze' : base === 'cotton' ? 'Algodão' : base === 'tomato' ? 'Tomate' : base === 'cabbage' ? 'Repolho' : base === 'herbs' ? 'Ervas' : base === 'linen' ? 'Linho' : base === 'refined_leather' ? 'Couro refinado' : base === 'wolf_meat' ? 'Carne de lobo' : base === 'wolf_hide' ? 'Couro de lobo' : base === 'chicken_meat' ? 'Frango' : base === 'feather' ? 'Pena' : base === 'jabuticaba' ? 'Jabuticaba' : base === 'tilapia' ? 'Tilápia' : base === 'tambaqui' ? 'Tambaqui' : base === 'pintado_surubim' ? 'Pintado / Surubim' : base === 'lambari' ? 'Lambari' : base === 'tucunare' ? 'Tucunaré' : base === 'sugarcane' ? 'Cana-de-açúcar' : base === 'potato' ? 'Batata' : base === 'carrot' ? 'Cenoura' : base.replace(/_/g, ' ');
  return label;
};

export const rarityGlowStyle = (rarity: string | null | undefined): CSSProperties => {
  const color = rarity === 'common' ? '#36d66f' : rarity === 'uncommon' ? '#348cff' : rarity === 'rare' ? '#a34be8' : rarity === 'legendary' ? '#ff8a24' : null;
  return color ? { filter: `drop-shadow(0 0 5px ${color})` } : {};
};
export const cleanItemName = (name: string) => name.replace(/\s*[·•]\s*(?:Normal|Comum|Incomum|Raro|Rara|Lendário|Lendária)$/i, '').trim();
export const itemRarityGlow = (itemId: string): CSSProperties => {
  const parsedCore = parseCoreItemId(itemId);
  const rarity = parsedCore ? (parsedCore.kind === 'closed' ? parsedCore.rarity : parsedCore.core.rarity) : getItemRarity(itemId);
  return rarityGlowStyle(rarity);
};
export const itemRarityKey = (itemId: string): 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' => {
  const parsedCore = parseCoreItemId(itemId);
  const rarity = parsedCore ? (parsedCore.kind === 'closed' ? parsedCore.rarity : parsedCore.core.rarity) : getItemRarity(itemId);
  return rarity === 'common' || rarity === 'uncommon' || rarity === 'rare' || rarity === 'legendary' ? rarity : 'normal';
};
