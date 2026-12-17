import { registerItems, type ItemDef } from '@/game/systems/InventorySystem';
import { RECIPES } from './recipes';

// The dishes this module puts on the table, registered into the shared
// catalogue once at init so the pack, the inventory modal and the panel all
// call them by the same name.
//
// The recipe table is the one place the copy is written: a dish the catalogue
// already knows is refreshed from it rather than described twice, and a dish
// that only exists here is added whole.

export function registerDishes(): void {
  const defs: Record<string, ItemDef> = {};
  for (const recipe of RECIPES) {
    defs[recipe.id] = {
      id: recipe.id,
      name: recipe.name,
      category: 'food',
      icon: recipe.icon,
      description: recipe.description,
      effect: recipe.effect,
    };
  }
  registerItems(defs);
}
