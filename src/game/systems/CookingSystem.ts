// Recipes turn foraged ingredients into meals that restore energy when eaten.
// Pure logic: the UI asks to cook, the game supplies inventory accessors.

export interface Recipe {
  id: string;
  name: string;
  description: string;
  ingredients: Record<string, number>;
  result: string;
}

export const RECIPES: Recipe[] = [
  { id: 'floral-tea', name: 'Floral Tea', description: 'Steep chamomile and green tea.', ingredients: { flower: 2, tea: 1 }, result: 'dish-floral-tea' },
  { id: 'mushroom-skewer', name: 'Mushroom Skewer', description: 'Roast mushrooms over the campfire.', ingredients: { mushroom: 2, wood: 1 }, result: 'dish-mushroom-skewer' },
  { id: 'fish-soup', name: 'River Fish Soup', description: 'A warming bowl after a long morning.', ingredients: { fish: 1, tea: 1 }, result: 'dish-fish-soup' },
  { id: 'citrus-salad', name: 'Citrus Blossom Salad', description: 'Bright fruit and petals from the orchard.', ingredients: { orange: 1, flower: 2 }, result: 'dish-citrus-salad' },
];

export class CookingSystem {
  canCook(id: string, count: (item: string) => number): boolean {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return false;
    return Object.entries(recipe.ingredients).every(([item, n]) => count(item) >= n);
  }

  cook(id: string, take: (item: string, n: number) => boolean, give: (item: string) => void): boolean {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe || !this.canCook(id, (item) => recipe.ingredients[item]!)) return false;
    for (const [item, n] of Object.entries(recipe.ingredients)) {
      if (!take(item, n)) return false;
    }
    give(recipe.result);
    return true;
  }
}
