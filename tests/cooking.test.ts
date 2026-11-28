import { describe, it, expect } from 'vitest';
import { CookingSystem, RECIPES } from '@/game/systems/CookingSystem';
import { ITEM_DEFS, ENERGY_BY_ITEM } from '@/game/systems/InventorySystem';

describe('CookingSystem', () => {
  it('cooks a recipe when ingredients are available', () => {
    const c = new CookingSystem();
    const stock: Record<string, number> = { flower: 2, tea: 1 };
    const given: string[] = [];
    expect(c.canCook('floral-tea', (id) => stock[id] ?? 0)).toBe(true);
    expect(c.cook(
      'floral-tea',
      (id, n) => { stock[id] = (stock[id] ?? 0) - n; return true; },
      (id) => given.push(id),
    )).toBe(true);
    expect(given).toEqual(['dish-floral-tea']);
    expect(stock).toEqual({ flower: 0, tea: 0 });
  });

  it('refuses recipes with missing ingredients or unknown ids', () => {
    const c = new CookingSystem();
    expect(c.canCook('floral-tea', () => 0)).toBe(false);
    expect(c.canCook('nope', () => 99)).toBe(false);
  });

  it('dishes restore energy when used', () => {
    for (const recipe of RECIPES) {
      expect(ITEM_DEFS[recipe.result]).toBeDefined();
      expect(ENERGY_BY_ITEM[recipe.result]).toBeGreaterThan(0);
    }
  });
});
