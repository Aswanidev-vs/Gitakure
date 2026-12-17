// The hearth panel's data contract, kept in its own file so the Vue layer can
// import the shape without pulling in the recipes or the scene.

/** How a dish came off the fire. Never worse than plain: a missed beat is a plain dish. */
export type Quality = 'plain' | 'good' | 'perfect';

export interface Ingredient {
  id: string;
  /** How many the dish costs. */
  need: number;
}

export interface Recipe {
  /** Dish id; the cooked item itself is registered into ITEM_DEFS from ./dishes. */
  id: string;
  name: string;
  /** What the dish is, in one plain sentence. Withheld until it has been cooked once. */
  description: string;
  /** The line the player reads when one is eaten. */
  effect: string;
  ingredients: readonly Ingredient[];
  stamina: number;
  health: number;
  icon: 'dish' | 'tea' | 'meat' | 'fish';
}

/** One ingredient line as the panel shows it. */
export interface IngredientRow {
  id: string;
  name: string;
  have: number;
  need: number;
}

/** What the player's own hearth remembers about one dish. */
export interface CookedRecord {
  times: number;
  best: Quality;
}

export interface RecipeRow {
  id: string;
  name: string;
  ingredients: IngredientRow[];
  /** Stamina one of these gives at the best quality it has come off the fire. */
  stamina: number;
  canCook: boolean;
  /** The row's second line: what is missing, or how well the dish is known. */
  note: string;
  /** Finished dishes of this kind in the pack (0 = nothing to eat or share). */
  ready: number;
  /** Times this dish has come off your fire. */
  cooked: number;
  /** The best it has ever come off the fire, or null while it is untried. */
  best: Quality | null;
}

/** The readout plate: the panel's one big figure and the sentence naming it. */
export interface Plate {
  figure: number;
  label: string;
}

export interface FooterAction {
  command: 'cook' | 'mind' | 'eat' | 'share' | 'cancel';
  label: string;
  enabled: boolean;
}

export interface Footer {
  primary: FooterAction;
  quiet: FooterAction | null;
  /** One sentence where a quiet action would sit, when the footer has none to offer. */
  note: string;
}

/** The slice CookingSystem publishes under `modules.cooking`. */
export interface CookingUiSlice {
  open: boolean;
  /** One word for where the hearth is at: Cold, Warm or Cooking. */
  state: string;
  hint: string;
  plate: Plate;
  recipes: RecipeRow[];
  selected: string | null;
  cooking: boolean;
  /** 0..1 while a dish is on the fire, 0 otherwise. */
  progress: number;
  /** Firewood in the pack. */
  fuel: number;
  footer: Footer;
}
