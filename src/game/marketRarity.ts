import type { MarketClaim, MarketKind, MarketListing } from './market.ts';

export type MarketRarityKey = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';

export function normalizeRarityKey(value: unknown): MarketRarityKey {
  return value === 'common' || value === 'uncommon' || value === 'rare' || value === 'legendary' ? value : 'normal';
}

export function isEquipmentKind(kind: MarketKind | null): boolean {
  return kind === 'weapon' || kind === 'armor' || kind === 'accessory';
}

export function listingRarityKey(listing: MarketListing, itemRarity: (itemId: string) => MarketRarityKey): MarketRarityKey {
  if (listing.meal) return normalizeRarityKey(listing.meal.rarity);
  if (isEquipmentKind(listing.kind)) return normalizeRarityKey(listing.rarity ?? listing.equipment?.rarity);
  if (listing.itemId) return itemRarity(listing.itemId);
  return normalizeRarityKey(listing.rarity);
}

export function claimRarityKey(claim: MarketClaim, itemRarity: (itemId: string) => MarketRarityKey): MarketRarityKey {
  if (claim.meal) return normalizeRarityKey(claim.meal.rarity);
  if (isEquipmentKind(claim.kind)) return normalizeRarityKey(claim.equipment?.rarity);
  if (claim.itemId) return itemRarity(claim.itemId);
  return 'normal';
}
