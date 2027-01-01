import { itemRarityKey, rarityGlowStyle } from './itemPresentation';
import type { MarketClaim, MarketKind, MarketListing } from './market';

export type MarketRarityKey = 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary';

export function normalizeRarityKey(value: unknown): MarketRarityKey {
  return value === 'common' || value === 'uncommon' || value === 'rare' || value === 'legendary' ? value : 'normal';
}

export function isEquipmentKind(kind: MarketKind | null): boolean {
  return kind === 'weapon' || kind === 'armor' || kind === 'accessory';
}

export function listingRarityKey(listing: MarketListing): MarketRarityKey {
  if (listing.meal) return normalizeRarityKey(listing.meal.rarity);
  if (isEquipmentKind(listing.kind)) return normalizeRarityKey(listing.rarity ?? listing.equipment?.rarity);
  if (listing.itemId) return itemRarityKey(listing.itemId);
  return normalizeRarityKey(listing.rarity);
}

export function claimRarityKey(claim: MarketClaim): MarketRarityKey {
  if (claim.meal) return normalizeRarityKey(claim.meal.rarity);
  if (isEquipmentKind(claim.kind)) return normalizeRarityKey(claim.equipment?.rarity);
  if (claim.itemId) return itemRarityKey(claim.itemId);
  return 'normal';
}

export function listingGlowStyle(listing: MarketListing) {
  return rarityGlowStyle(listingRarityKey(listing));
}
