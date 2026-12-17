import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import type {
  CookedRecord,
  Footer,
  FooterAction,
  Ingredient,
  IngredientRow,
  Plate,
  Quality,
  Recipe,
  RecipeRow,
} from './ui';

// The hearth's rules, with no renderer attached.
//
// Everything here is plain data and arithmetic: which dishes exist, what they
// cost, when the fire asks to be minded, what a dish is worth at each quality,
// and how the panel words a row. CookingSystem adds the tripod, the pot and the
// clock on top; tests/cooking.test.ts exercises this file headless.

export type {
  CookedRecord,
  CookingUiSlice,
  Footer,
  FooterAction,
  Ingredient,
  IngredientRow,
  Plate,
  Quality,
  Recipe,
  RecipeRow,
} from './ui';

/** Firewood is the fuel for every dish. */
export const FUEL_ITEM = 'wood';
export const FUEL_NEED = 1;
export const FUEL_LABEL = 'Firewood';

export const COOK_SECONDS = 4.5;
/** A hair longer than the cook, so the pose releases after the pot comes off. */
export const COOK_ANIM_SECONDS = 4.6;

// The fire asks to be minded once per dish. Minding it anywhere in the window
// gives a `good` dish; minding it at the centre of the window, on a dish that
// has already come off your fire twice, gives a `perfect` one. Forget it and
// the dish still comes off — plain, never ruined, nothing wasted.
export const BEAT_OPENS = 1.6;
export const BEAT_CORE_OPENS = 2.0;
export const BEAT_CORE_CLOSES = 2.8;
export const BEAT_CLOSES = 3.1;
export const MASTERY_FOR_PERFECT = 2;

/** What a better dish is worth over a plain one. Plain is exactly the base. */
export const QUALITY_BONUS: Readonly<Record<Quality, number>> = { plain: 1, good: 1.3, perfect: 1.6 };

export const QUALITY_WORDS: Readonly<Record<Quality, string>> = {
  plain: 'plain',
  good: 'good',
  perfect: 'perfect',
};

/** A meal keeps giving for a while after it is eaten; a top-up, never a gate. */
export const BUFF_SECONDS = 20;
const BUFF_SHARE = 0.25;

/** How close a villager has to stand to be offered a dish. */
export const SHARE_RADIUS = 6;
/** The warmth one offered dish is worth. */
export const SHARE_POINTS = 3;

// The dishes the world can actually put in the basket: fish, rice, banana,
// chilli, garden greens, egg, milk, meat, mushroom, tea, chamomile.
export const RECIPES: readonly Recipe[] = [
  {
    id: 'dish-rice-bowl',
    name: 'Paddy Rice Bowl',
    description: 'New rice from the terrace, cooked plain in the pot.',
    effect: 'The rice is hot and plain. It settles you like a held breath.',
    ingredients: [{ id: 'rice', need: 1 }],
    stamina: 30,
    health: 5,
    icon: 'dish',
  },
  {
    id: 'dish-grilled-fish',
    name: 'Banana-Leaf Grilled Fish',
    description: 'River fish folded in a banana leaf with a green chilli.',
    effect: 'The fish flakes away from the leaf. You feel steady again.',
    ingredients: [
      { id: 'fish', need: 1 },
      { id: 'chili', need: 1 },
    ],
    stamina: 45,
    health: 10,
    icon: 'dish',
  },
  {
    id: 'dish-veggie-stew',
    name: 'Garden Stew',
    description: 'Garden greens and chilli, left to simmer until soft.',
    effect: 'The stew is soft and warm and a little hot. It goes down slowly.',
    ingredients: [
      { id: 'vegetable', need: 2 },
      { id: 'chili', need: 1 },
    ],
    stamina: 35,
    health: 15,
    icon: 'dish',
  },
  {
    id: 'dish-omelette',
    name: 'Country Omelette',
    description: 'Two eggs beaten with whatever herbs the garden offered.',
    effect: 'The omelette is soft and golden. You feel looked after.',
    ingredients: [{ id: 'egg', need: 2 }],
    stamina: 40,
    health: 10,
    icon: 'dish',
  },
  {
    id: 'dish-milk-tea',
    name: 'Masala Milk Tea',
    description: 'Tea leaves and morning milk, heated until it steams.',
    effect: 'The tea is sweet and steaming. The day softens at the edges.',
    ingredients: [
      { id: 'tea', need: 1 },
      { id: 'milk', need: 1 },
    ],
    stamina: 20,
    health: 5,
    icon: 'tea',
  },
  {
    id: 'dish-meat-skewer',
    name: 'Hearth Meat Skewer',
    description: 'Game meat roasted over embers until the fat runs clear.',
    effect: 'The skewer is smoky, and the salt is exactly enough.',
    ingredients: [{ id: 'meat', need: 1 }],
    stamina: 40,
    health: 12,
    icon: 'meat',
  },
  {
    id: 'dish-mushroom-rice',
    name: 'Mushroom Rice',
    description: 'Rice cooked with forest mushrooms and their dark liquor.',
    effect: 'The mushrooms taste of moss and rain. The rice takes all of it.',
    ingredients: [
      { id: 'rice', need: 1 },
      { id: 'mushroom', need: 1 },
    ],
    stamina: 38,
    health: 8,
    icon: 'dish',
  },
  {
    id: 'dish-banana-fritters',
    name: 'Banana Fritters',
    description: 'Banana in an egg batter, fried until the edges curl.',
    effect: 'The fritters are crisp at the edge and honeyed inside.',
    ingredients: [
      { id: 'banana', need: 1 },
      { id: 'egg', need: 1 },
    ],
    stamina: 24,
    health: 6,
    icon: 'dish',
  },
  {
    id: 'dish-banana-payasam',
    name: 'Banana Payasam',
    description: 'Banana, milk and rice, simmered down to something sweet.',
    effect: 'The payasam is cool at the spoon and sweet at the end.',
    ingredients: [
      { id: 'banana', need: 1 },
      { id: 'milk', need: 1 },
      { id: 'rice', need: 1 },
    ],
    stamina: 26,
    health: 10,
    icon: 'dish',
  },
  {
    id: 'dish-floral-tea',
    name: 'Floral Tea',
    description: 'Chamomile and green tea, steeped until the water turns gold.',
    effect: 'The steam smells of the meadow. Your shoulders come down.',
    ingredients: [
      { id: 'tea', need: 1 },
      { id: 'flower', need: 2 },
    ],
    stamina: 18,
    health: 8,
    icon: 'tea',
  },
  {
    id: 'dish-fish-moilee',
    name: 'Fish Moilee',
    description: 'Fish in a thin milk curry with green chilli and nothing else.',
    effect: 'The curry is mild and pale, and you finish it slowly.',
    ingredients: [
      { id: 'fish', need: 1 },
      { id: 'milk', need: 1 },
      { id: 'chili', need: 1 },
    ],
    stamina: 52,
    health: 14,
    icon: 'fish',
  },
  {
    id: 'dish-game-pot',
    name: 'Game Rice Pot',
    description: 'Game meat, rice and greens, all cooked together in one pot.',
    effect: 'One pot, three things, and a deep quiet after it.',
    ingredients: [
      { id: 'meat', need: 1 },
      { id: 'rice', need: 1 },
      { id: 'vegetable', need: 1 },
    ],
    stamina: 55,
    health: 16,
    icon: 'dish',
  },
];

/** Anything the hearth can read and pay from; InventorySystem fits as is. */
export interface Pantry {
  count(id: string): number;
  add(id: string, amount?: number): boolean;
  remove(id: string, amount?: number): boolean;
}

/** Short pantry words, for a 400px row that has no room for catalogue names. */
const PANTRY_WORDS: Readonly<Record<string, readonly [string, string]>> = {
  wood: ['firewood', 'firewood'],
  rice: ['rice', 'rice'],
  fish: ['fish', 'fish'],
  banana: ['banana', 'bananas'],
  chili: ['chilli', 'chillies'],
  vegetable: ['greens', 'greens'],
  egg: ['egg', 'eggs'],
  milk: ['milk', 'milk'],
  meat: ['meat', 'meat'],
  mushroom: ['mushroom', 'mushrooms'],
  tea: ['tea leaves', 'tea leaves'],
  flower: ['chamomile flower', 'chamomile flowers'],
};

const NUMBER_WORDS: readonly string[] = ['no', 'one', 'two', 'three', 'four'];

export function recipeById(id: string): Recipe | null {
  return RECIPES.find((recipe) => recipe.id === id) ?? null;
}

export function itemName(id: string): string {
  return ITEM_DEFS[id]?.name ?? id;
}

export function recipeName(recipe: Recipe): string {
  return recipe.name;
}

/** The dish's own line for the moment it is eaten. */
export function dishFlavour(recipe: Recipe): string {
  return recipe.effect;
}

/** A pantry word for one ingredient: `chilli`, or `eggs` when more than one is wanted. */
export function pantryWord(id: string, need = 1): string {
  const words = PANTRY_WORDS[id];
  if (!words) return itemName(id).toLowerCase();
  return need > 1 ? words[1] : words[0];
}

/** "fish, milk and chilli" — the short list a hint reads out. */
export function ingredientList(recipe: Recipe): string {
  const parts = recipe.ingredients.map((ingredient) => {
    if (ingredient.need <= 1) return pantryWord(ingredient.id);
    const count = NUMBER_WORDS[ingredient.need] ?? String(ingredient.need);
    return `${count} ${pantryWord(ingredient.id, ingredient.need)}`;
  });
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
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

/** The first honest reason the pot will not take this dish: `needs chilli`, `needs firewood`. */
export function missingFor(recipe: Recipe, pantry: Pantry): string | null {
  if (!hasFuel(pantry)) return `needs ${pantryWord(FUEL_ITEM)}`;
  for (const ingredient of recipe.ingredients) {
    if (pantry.count(ingredient.id) < ingredient.need) {
      return `needs ${pantryWord(ingredient.id, ingredient.need)}`;
    }
  }
  return null;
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

/** Stamina and health one dish is worth at a given quality. */
export function restoreFor(recipe: Recipe, quality: Quality): { stamina: number; health: number } {
  const bonus = QUALITY_BONUS[quality];
  return {
    stamina: Math.round(recipe.stamina * bonus),
    health: Math.round(recipe.health * bonus),
  };
}

/** Words for how often a dish has come off your own fire. */
export function cookedWord(times: number): string {
  if (times <= 0) return 'untried';
  if (times === 1) return 'cooked once';
  if (times === 2) return 'cooked twice';
  if (times <= 4) return 'cooked a few times';
  return 'cooked often';
}

/** The row's second line, in words: what is missing, or how well the dish is known. */
export function rowNote(recipe: Recipe, pantry: Pantry, record: CookedRecord | undefined): string {
  const missing = missingFor(recipe, pantry);
  if (missing) return missing;
  if (!record || record.times <= 0) return 'untried';
  return `${cookedWord(record.times)}, best ${QUALITY_WORDS[record.best]}`;
}

/** One row per dish. `ledger` is what your own hearth remembers; empty means nothing tried yet. */
export function recipeRows(pantry: Pantry, ledger: ReadonlyMap<string, CookedRecord> = new Map()): RecipeRow[] {
  return RECIPES.map((recipe) => {
    const record = ledger.get(recipe.id);
    const quality: Quality = record?.best ?? 'plain';
    return {
      id: recipe.id,
      name: recipeName(recipe),
      ingredients: ingredientRows(recipe, pantry),
      stamina: restoreFor(recipe, quality).stamina,
      canCook: canCook(recipe, pantry),
      note: rowNote(recipe, pantry, record),
      ready: pantry.count(recipe.id),
      cooked: record?.times ?? 0,
      best: record ? record.best : null,
    };
  });
}

/** Count one dish off the fire, remembering the best it has ever come off at. */
export function recordCook(ledger: Map<string, CookedRecord>, dishId: string, quality: Quality): void {
  const before = ledger.get(dishId);
  const best = before && QUALITY_BONUS[before.best] >= QUALITY_BONUS[quality] ? before.best : quality;
  ledger.set(dishId, { times: (before?.times ?? 0) + 1, best });
}

/** Saved ledger to the map the module reads. Anything unrecognised is dropped. */
export function ledgerFrom(saved: unknown): Map<string, CookedRecord> {
  const out = new Map<string, CookedRecord>();
  if (!saved || typeof saved !== 'object') return out;
  const cooked = (saved as { cooked?: unknown }).cooked;
  if (!cooked || typeof cooked !== 'object') return out;
  for (const [id, value] of Object.entries(cooked as Record<string, unknown>)) {
    if (!recipeById(id)) continue;
    if (!value || typeof value !== 'object') continue;
    const record = value as { times?: unknown; best?: unknown };
    const times = record.times;
    if (typeof times !== 'number' || !Number.isFinite(times) || times <= 0) continue;
    const best: Quality = record.best === 'good' || record.best === 'perfect' ? record.best : 'plain';
    out.set(id, { times: Math.floor(times), best });
  }
  return out;
}

export function ledgerToSaved(ledger: ReadonlyMap<string, CookedRecord>): {
  cooked: Record<string, CookedRecord>;
} {
  const cooked: Record<string, CookedRecord> = {};
  for (const [id, record] of ledger) cooked[id] = { times: record.times, best: record.best };
  return { cooked };
}

/** One word for where the hearth is at. */
export function hearthState(cooking: boolean, fuel: boolean): string {
  if (cooking) return 'Cooking';
  return fuel ? 'Warm' : 'Cold';
}

export interface HintInput {
  cooking: boolean;
  active: Recipe | null;
  beatOpen: boolean;
  beatMissed: boolean;
  /** The quality the pot is heading for once a hand has answered the fire. */
  mindedAs: Quality | null;
  fuel: boolean;
  /** The dish the panel is pointing at. */
  selected: Recipe | null;
  /** True once that dish has come off your fire at least once. */
  known: boolean;
}

/** The one sentence beside the state word. */
export function hintFor(input: HintInput): string {
  if (input.cooking && input.active) {
    const name = input.active.name.toLowerCase();
    if (input.beatOpen) return `The ${name} is on the fire, and the fire asks now.`;
    if (input.beatMissed) return `The ${name} is on the fire. That moment has passed; it comes off plain.`;
    if (input.mindedAs) {
      return `The ${name} is on the fire, minded and coming off ${QUALITY_WORDS[input.mindedAs]}.`;
    }
    return `The ${name} is on the fire. Mind it when the fire asks.`;
  }
  if (!input.fuel) return 'The fire wants wood before anything goes in the pot.';
  if (!input.selected) return 'Choose a dish from the list.';
  if (!input.known) return `Untried. It wants ${ingredientList(input.selected)}.`;
  return input.selected.description;
}

/**
 * The readout plate: the stamina one of the chosen dish is worth. While a dish
 * is on the fire the plate follows the pot and the quality it is heading for.
 */
export function plateFor(
  selected: Recipe | null,
  active: Recipe | null,
  quality: Quality,
  known: boolean,
): Plate {
  const recipe = active ?? selected;
  if (!recipe) return { figure: 0, label: 'nothing in the pot' };
  const name = recipe.name.toLowerCase();
  const figure = restoreFor(recipe, quality).stamina;
  if (active) {
    return { figure, label: `stamina from one ${name}, coming off ${QUALITY_WORDS[quality]}` };
  }
  if (known) return { figure, label: `stamina from one ${name}, best ${QUALITY_WORDS[quality]}` };
  return { figure, label: `stamina from one ${name}, plain for now` };
}

export interface FooterInput {
  cooking: boolean;
  beatOpen: boolean;
  selected: boolean;
  canCook: boolean;
  /** Why the pot will not take it, or null when nothing is missing. */
  missing: string | null;
  /** Finished dishes of the selected kind in the pack. */
  ready: number;
  /** Name of a villager close enough to be offered one, or null. */
  villager: string | null;
}

/**
 * The footer: at most one primary and one quiet action. The pot's verb is the
 * primary; a dish already in the pack takes the quiet slot — as an offer when
 * someone is standing near enough to share it with, otherwise as eating it.
 */
export function footerFor(input: FooterInput): Footer {
  if (input.cooking) {
    return {
      primary: { command: 'mind', label: 'Mind the fire', enabled: input.beatOpen },
      quiet: { command: 'cancel', label: 'Lift the pot', enabled: true },
      note: '',
    };
  }

  const share: FooterAction | null =
    input.ready > 0 && input.villager
      ? { command: 'share', label: `Offer to ${input.villager}`, enabled: true }
      : null;

  if (input.canCook) {
    const quiet: FooterAction | null =
      share ?? (input.ready > 0 ? { command: 'eat', label: 'Eat one', enabled: true } : null);
    return {
      primary: { command: 'cook', label: 'Cook', enabled: true },
      quiet,
      note: input.selected ? '' : 'Choose a dish from the list.',
    };
  }

  if (input.ready > 0) {
    return {
      primary: { command: 'eat', label: 'Eat one', enabled: true },
      quiet: share,
      note: '',
    };
  }

  return {
    primary: { command: 'cook', label: 'Cook', enabled: false },
    quiet: null,
    note: input.missing ? `The basket ${input.missing}.` : 'Nothing here can go in the pot yet.',
  };
}

export interface CookResult {
  recipe: Recipe;
  quality: Quality;
}

/** One pot on one fire: pays up front, runs a clock, refunds when dropped. */
export class CookingSession {
  private current: Recipe | null = null;
  private elapsed = 0;
  private minded: Quality | null = null;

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

  /** 0..1 for the panel's progress readout. */
  get progress(): number {
    if (!this.current) return 0;
    return Math.min(1, this.elapsed / COOK_SECONDS);
  }

  /** True while the fire is asking to be minded and no hand has answered yet. */
  get beatOpen(): boolean {
    if (!this.current || this.minded) return false;
    return this.elapsed >= BEAT_OPENS && this.elapsed <= BEAT_CLOSES;
  }

  /** True once the moment has gone by without a hand on the pot. */
  get beatMissed(): boolean {
    return this.current !== null && this.minded === null && this.elapsed > BEAT_CLOSES;
  }

  /** The quality banked for a minded fire, or null while the fire is unanswered. */
  get mindedAs(): Quality | null {
    return this.minded;
  }

  /** What the dish is worth if it came off the fire right now. */
  get quality(): Quality {
    return this.minded ?? 'plain';
  }

  /** Pay the ingredients and the fuel. False means nothing was taken. */
  begin(recipe: Recipe): boolean {
    if (this.current) return false;
    if (!this.pay(recipe)) return false;
    this.current = recipe;
    this.elapsed = 0;
    this.minded = null;
    return true;
  }

  /**
   * Answer the fire. `mastery` is how many times this dish has come off your
   * own fire before: the middle of the window is only a perfect dish to a cook
   * who has made it a few times. Returns the quality banked, or null when the
   * fire was not asking (too early, too late, already minded).
   */
  mind(mastery: number): Quality | null {
    if (!this.current || this.minded) return null;
    if (this.elapsed < BEAT_OPENS || this.elapsed > BEAT_CLOSES) return null;
    const centred = this.elapsed >= BEAT_CORE_OPENS && this.elapsed <= BEAT_CORE_CLOSES;
    this.minded = centred && mastery >= MASTERY_FOR_PERFECT ? 'perfect' : 'good';
    return this.minded;
  }

  /** Advance the pot; returns the dish and its quality once, on the tick it is ready. */
  tick(dt: number): CookResult | null {
    if (!this.current) return null;
    this.elapsed += Math.max(0, dt);
    if (this.elapsed < COOK_SECONDS) return null;
    const result: CookResult = { recipe: this.current, quality: this.quality };
    this.current = null;
    this.elapsed = 0;
    this.minded = null;
    return result;
  }

  /** Take the pot off the fire and give everything back. */
  cancel(): Recipe | null {
    const recipe = this.current;
    if (!recipe) return null;
    this.current = null;
    this.elapsed = 0;
    this.minded = null;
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

interface StatsSink {
  restore(amount: number): void;
  heal(amount: number): void;
}

/**
 * The quiet tail of a meal: a quarter of what the dish was worth, spread over
 * twenty seconds. Eaten late or eaten early it gives the same; it only makes
 * walking around afterwards friendlier.
 */
export class DishBuff {
  private readonly stamina: number;
  private readonly health: number;
  private left = BUFF_SECONDS;

  constructor(recipe: Recipe, quality: Quality) {
    const gain = restoreFor(recipe, quality);
    this.stamina = gain.stamina * BUFF_SHARE;
    this.health = gain.health * BUFF_SHARE;
  }

  get active(): boolean {
    return this.left > 0;
  }

  /** Feed this tick's share into the player. False once the meal has settled. */
  tick(dt: number, stats: StatsSink): boolean {
    if (this.left <= 0) return false;
    const step = Math.min(Math.max(0, dt), this.left);
    stats.restore((this.stamina / BUFF_SECONDS) * step);
    stats.heal((this.health / BUFF_SECONDS) * step);
    this.left -= step;
    return this.left > 0;
  }
}

/** Anyone standing close enough to be handed a dish. */
export interface NearVillager {
  name: string;
}

/**
 * The nearest villager within reach of the pot, measured flat like the rest of
 * the world's distances. Ties keep roster order, so the same villager is picked
 * twice in a row without a reshuffle.
 */
export function nearestVillager(
  villagers: ReadonlyArray<{ name: string; position: { x: number; z: number } }>,
  at: { x: number; z: number },
  within: number,
): NearVillager | null {
  let best: { name: string; distance: number } | null = null;
  for (const villager of villagers) {
    const dx = villager.position.x - at.x;
    const dz = villager.position.z - at.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (distance > within) continue;
    if (!best || distance < best.distance) best = { name: villager.name, distance };
  }
  return best ? { name: best.name } : null;
}
