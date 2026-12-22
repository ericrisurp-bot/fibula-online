import { getBaseItemId } from './inventory';

const MATCH_CHEST_ITEM_IDS = new Set([
  'moeda',
  'wood',
  'stone',
  'charcoal',
  'tin',
  'bronze',
  'cotton',
  'linen',
  'wolf_hide',
  'refined_leather',
  'presente_natal',
]);

/** Materiais que podem ser retirados do Baú durante uma partida. */
export function isMatchChestItem(itemId: string): boolean {
  return MATCH_CHEST_ITEM_IDS.has(getBaseItemId(itemId));
}
