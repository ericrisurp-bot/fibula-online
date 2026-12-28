import type { CookingMeal } from './cooking';

export function isStoredCookingMeal(meal: unknown): meal is CookingMeal {
  if (!meal || typeof meal !== 'object' || Array.isArray(meal)) return false;
  const value = meal as Record<string, unknown>;
  return (value.slot === 'quick' || value.slot === 'pan')
    && typeof value.id === 'string' && value.id.length > 0
    && typeof value.name === 'string' && typeof value.icon === 'string'
    && (typeof value.rarity === 'string')
    && Array.isArray(value.ingredients)
    && value.ingredients.every(item => !!item && typeof item === 'object'
      && typeof (item as Record<string, unknown>).itemId === 'string'
      && Number.isSafeInteger((item as Record<string, unknown>).quantity)
      && ((item as Record<string, unknown>).quantity as number) > 0)
    && !!value.effects && typeof value.effects === 'object' && !Array.isArray(value.effects);
}

export function parseCookingMealSnapshot(value: unknown): CookingMeal {
  if (!isStoredCookingMeal(value)) {
    throw new Error('O servidor retornou dados inválidos para a cozinha: a refeição está ausente ou inválida.');
  }
  return value;
}
