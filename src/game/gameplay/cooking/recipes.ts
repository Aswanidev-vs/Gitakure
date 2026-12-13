import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import type { Ingredient, IngredientRow, Recipe, RecipeRow } from './ui';

// The hearth's rules, with no renderer attached.
//
// Everything here is plain data and arithmetic: which dishes exist, what they
// cost, whether the basket can pay, and what a session that has already paid is
// owed back when it is cancelled. CookingSystem adds the tripod, the pot and the
// timer on top; tests/cooking.test.ts exercises this file headless.

export type { CookingUiSlice, Ingredient, IngredientRow, Recipe, RecipeRow } from './ui';

/** Firewood is the fuel for every dish. */
export const FUEL_ITEM = 'wood';
export const FUEL_NEED = 1;

export const COOK_SECONDS = 4.5;
/** A hair longer than the cook, so the pose releases after the pot comes off. */
export const COOK_ANIM_SECONDS = 4.6;

export const FUEL_LABEL = 'Firewood';

export const RECIPES: readonly Recipe[] = [
  {
    id: 'dish-rice-bowl',
    description: 'New rice from the terrace, cooked plain in the pot.',
    ingredients: [{ id: 'rice', need: 1 }],
    stamina: 30,
    health: 5,
  },
  {
    id: 'dish-grilled-fish',
    description: 'River fish folded in a banana leaf with a green chilli.',
    ingredients: [
      { id: 'fish', need: 1 },
      { id: 'chili', need: 1 },
    ],
    stamina: 45,
    health: 10,
  },
  {
    id: 'dish-veggie-stew',
    description: 'Garden greens and chilli, left to simmer until soft.',
    ingredients: [
      { id: 'vegetable', need: 2 },
      { id: 'chili', need: 1 },
    ],
    stamina: 35,
    health: 15,
  },
  {
    id: 'dish-omelette',
    description: 'Two eggs beaten with whatever herbs the garden offered.',
    ingredients: [{ id: 'egg', need: 2 }],
    stamina: 40,
    health: 10,
  },
  {
    id: 'dish-milk-tea',
    description: 'Tea leaves and morning milk, heated until it steams.',
    ingredients: [
      { id: 'tea', need: 1 },
      { id: 'milk', need: 1 },
    ],
    stamina: 20,
    health: 5,
  },
  {
    id: 'dish-meat-skewer',
    description: 'Game meat roasted over embers — what the hunt was for.',
    ingredients: [{ id: 'meat', need: 1 }],
    stamina: 40,
    health: 12,
  },
];

/** Anything the hearth can read and pay from; InventorySystem fits as is. */
export interface Pantry {
  count(id: string): number;
  add(id: string, amount?: number): boolean;
  remove(id: string, amount?: number): boolean;
}

export function recipeById(id: string): Recipe | null {
  return RECIPES.find((recipe) => recipe.id === id) ?? null;
}

export function itemName(id: string): string {
  return ITEM_DEFS[id]?.name ?? id;
}

export function recipeName(recipe: Recipe): string {
  return itemName(recipe.id);
}

/** The item's own flavour line, or something plain when it has none. */
export function dishFlavour(recipe: Recipe): string {
  return ITEM_DEFS[recipe.id]?.effect ?? `You eat the ${itemName(recipe.id).toLowerCase()}.`;
}

export function hasIngredients(recipe: Recipe, pantry: Pantry): boolean {
  return recipe.ingredients.every((ingredient) => pantry.count(ingredient.id) >= ingredient.need);
}

export function hasFuel(pantry: Pantry): boolean {
  return pantry.count(FUEL_ITEM) >= FUEL_NEED;
}

/** Ingredients and fuel both, which is what the pot actually needs. */
export function canCook(recipe: Recipe, pantry: Pantry): boolean {
  return hasFuel(pantry) && hasIngredients(recipe, pantry);
}

/**
 * Ingredient checklist for the panel. `have` stops at `need`: the row answers
 * "have I got enough of this", not "what is in my basket".
 */
export function ingredientRows(recipe: Recipe, pantry: Pantry): IngredientRow[] {
  return recipe.ingredients.map((ingredient) => ({
    id: ingredient.id,
    name: itemName(ingredient.id),
    have: Math.min(pantry.count(ingredient.id), ingredient.need),
    need: ingredient.need,
  }));
}

export function recipeRows(pantry: Pantry): RecipeRow[] {
  return RECIPES.map((recipe) => ({
    id: recipe.id,
    name: recipeName(recipe),
    description: recipe.description,
    ingredients: ingredientRows(recipe, pantry),
    canCook: canCook(recipe, pantry),
    ready: pantry.count(recipe.id),
  }));
}

/** One pot on one fire: pays up front, runs a clock, refunds when dropped. */
export class CookingSession {
  private current: Recipe | null = null;
  private elapsed = 0;

  constructor(private readonly pantry: Pantry) {}

  get active(): Recipe | null {
    return this.current;
  }

  get busy(): boolean {
    return this.current !== null;
  }

  get remaining(): number {
    return this.current ? Math.max(0, COOK_SECONDS - this.elapsed) : 0;
  }

  /** 0..1 for the panel's progress rule. */
  get progress(): number {
    if (!this.current) return 0;
    return Math.min(1, this.elapsed / COOK_SECONDS);
  }

  /** Pay the ingredients and the fuel. False means nothing was taken. */
  begin(recipe: Recipe): boolean {
    if (this.current) return false;
    if (!this.pay(recipe)) return false;
    this.current = recipe;
    this.elapsed = 0;
    return true;
  }

  /** Advance the pot; returns the dish once, on the tick it is ready. */
  tick(dt: number): Recipe | null {
    if (!this.current) return null;
    this.elapsed += Math.max(0, dt);
    if (this.elapsed < COOK_SECONDS) return null;
    const finished = this.current;
    this.current = null;
    this.elapsed = 0;
    return finished;
  }

  /** Take the pot off the fire and give everything back. */
  cancel(): Recipe | null {
    const recipe = this.current;
    if (!recipe) return null;
    this.current = null;
    this.elapsed = 0;
    this.refund(recipe);
    return recipe;
  }

  private pay(recipe: Recipe): boolean {
    if (!this.pantry.remove(FUEL_ITEM, FUEL_NEED)) return false;
    const taken: Ingredient[] = [];
    for (const ingredient of recipe.ingredients) {
      if (!this.pantry.remove(ingredient.id, ingredient.need)) {
        // Restore what this attempt already took, so a failed start costs nothing.
        for (const item of taken) this.pantry.add(item.id, item.need);
        this.pantry.add(FUEL_ITEM, FUEL_NEED);
        return false;
      }
      taken.push(ingredient);
    }
    return true;
  }

  private refund(recipe: Recipe): void {
    for (const ingredient of recipe.ingredients) this.pantry.add(ingredient.id, ingredient.need);
    this.pantry.add(FUEL_ITEM, FUEL_NEED);
  }
}
