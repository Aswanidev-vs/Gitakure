// The hearth panel's data contract, kept in its own file so the Vue layer can
// import the shape without pulling in the recipes or the scene.

export interface Ingredient {
  id: string;
  /** How many the dish costs. */
  need: number;
}

export interface Recipe {
  /** Dish id; the cooked item already exists in ITEM_DEFS. */
  id: string;
  description: string;
  ingredients: readonly Ingredient[];
  stamina: number;
  health: number;
}

/** One ingredient line as the panel shows it. */
export interface IngredientRow {
  id: string;
  name: string;
  have: number;
  need: number;
}

export interface RecipeRow {
  id: string;
  name: string;
  description: string;
  ingredients: IngredientRow[];
  canCook: boolean;
  /** Cooked dishes of this kind already in the pack (0 = nothing to eat). */
  ready: number;
}

/** The slice CookingSystem publishes under `modules.cooking`. */
export interface CookingUiSlice {
  open: boolean;
  recipes: RecipeRow[];
  cooking: boolean;
  /** 0..1 while a dish is on the fire, 0 otherwise. */
  progress: number;
  /** Firewood in the pack. */
  fuel: number;
  hint: string;
}
