import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  COOK_ANIM_SECONDS,
  COOK_SECONDS,
  CookingSession,
  FUEL_ITEM,
  FUEL_NEED,
  RECIPES,
  canCook,
  dishFlavour,
  hasFuel,
  ingredientRows,
  recipeById,
  recipeName,
  recipeRows,
  type Pantry,
} from '@/game/gameplay/cooking/recipes';
import { CookingSystem } from '@/game/gameplay/cooking/CookingSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { ITEM_DEFS, InventorySystem } from '@/game/systems/InventorySystem';
import { PlayerStats } from '@/game/gameplay/PlayerStats';

/** A pantry with the same grammar as InventorySystem, small enough to read. */
class Basket implements Pantry {
  private counts = new Map<string, number>();

  constructor(initial: Record<string, number> = {}) {
    for (const [id, count] of Object.entries(initial)) this.counts.set(id, count);
  }

  count(id: string): number {
    return this.counts.get(id) ?? 0;
  }

  add(id: string, amount = 1): boolean {
    if (!ITEM_DEFS[id] || amount <= 0) return false;
    this.counts.set(id, this.count(id) + amount);
    return true;
  }

  remove(id: string, amount = 1): boolean {
    const have = this.count(id);
    if (have < amount) return false;
    this.counts.set(id, have - amount);
    return true;
  }
}

const stocked = () =>
  new Basket({
    wood: 2,
    rice: 1,
    fish: 1,
    chili: 2,
    vegetable: 2,
    egg: 2,
    tea: 1,
    milk: 1,
  });

describe('cooking recipes', () => {
  it('holds exactly the six dishes, with the stated costs and effects', () => {
    const table = RECIPES.map((recipe) => ({
      id: recipe.id,
      ingredients: recipe.ingredients.map((ingredient) => `${ingredient.id}x${ingredient.need}`),
      stamina: recipe.stamina,
      health: recipe.health,
    }));

    expect(table).toEqual([
      { id: 'dish-rice-bowl', ingredients: ['ricex1'], stamina: 30, health: 5 },
      { id: 'dish-grilled-fish', ingredients: ['fishx1', 'chilix1'], stamina: 45, health: 10 },
      { id: 'dish-veggie-stew', ingredients: ['vegetablex2', 'chilix1'], stamina: 35, health: 15 },
      { id: 'dish-omelette', ingredients: ['eggx2'], stamina: 40, health: 10 },
      { id: 'dish-milk-tea', ingredients: ['teax1', 'milkx1'], stamina: 20, health: 5 },
      { id: 'dish-meat-skewer', ingredients: ['meatx1'], stamina: 40, health: 12 },
    ]);
  });

  it('only names items that exist in the inventory catalogue', () => {
    for (const recipe of RECIPES) {
      expect(ITEM_DEFS[recipe.id], recipe.id).toBeDefined();
      for (const ingredient of recipe.ingredients) {
        expect(ITEM_DEFS[ingredient.id], ingredient.id).toBeDefined();
      }
    }
    expect(ITEM_DEFS[FUEL_ITEM]).toBeDefined();
    expect(FUEL_NEED).toBe(1);
  });

  it('resolves recipes by id and refuses unknown ones', () => {
    expect(recipeById('dish-omelette')?.stamina).toBe(40);
    expect(recipeById('dish-floral-tea')).toBeNull();
    expect(recipeById('')).toBeNull();
    expect(recipeName(recipeById('dish-milk-tea')!)).toBe(ITEM_DEFS['dish-milk-tea']!.name);
  });

  it('needs both the ingredients and the firewood', () => {
    const basket = stocked();
    const stew = recipeById('dish-veggie-stew')!;

    expect(hasFuel(basket)).toBe(true);
    expect(canCook(stew, basket)).toBe(true);

    basket.remove(FUEL_ITEM, basket.count(FUEL_ITEM));
    expect(hasFuel(basket)).toBe(false);
    expect(canCook(stew, basket)).toBe(false);

    const short = new Basket({ wood: 1, vegetable: 2 });
    expect(canCook(stew, short)).toBe(false);
    const nearly = new Basket({ wood: 1, vegetable: 2, chili: 1 });
    expect(canCook(stew, nearly)).toBe(true);
  });

  it('caps the have count at the need count in the ingredient rows', () => {
    const rows = ingredientRows(recipeById('dish-grilled-fish')!, new Basket({ fish: 4, chili: 0 }));
    expect(rows).toEqual([
      { id: 'fish', name: ITEM_DEFS.fish!.name, have: 1, need: 1 },
      { id: 'chili', name: ITEM_DEFS.chili!.name, have: 0, need: 1 },
    ]);
  });

  it('publishes one row per recipe with its affordability', () => {
    const rows = recipeRows(new Basket({ wood: 1, rice: 1 }));
    expect(rows.map((row) => row.id)).toEqual(RECIPES.map((recipe) => recipe.id));
    expect(rows.find((row) => row.id === 'dish-rice-bowl')?.canCook).toBe(true);
    expect(rows.find((row) => row.id === 'dish-omelette')?.canCook).toBe(false);
    expect(rows.find((row) => row.id === 'dish-omelette')?.description.length).toBeGreaterThan(0);
  });

  it('counts finished dishes in the pack so the panel can offer Eat', () => {
    const rows = recipeRows(new Basket({ 'dish-rice-bowl': 2 }));
    expect(rows.find((row) => row.id === 'dish-rice-bowl')?.ready).toBe(2);
    expect(rows.find((row) => row.id === 'dish-omelette')?.ready).toBe(0);
  });

  it('falls back to the item effect for the eating toast', () => {
    const rice = recipeById('dish-rice-bowl')!;
    expect(dishFlavour(rice)).toBe(ITEM_DEFS['dish-rice-bowl']!.effect);
  });
});

describe('cooking session', () => {
  it('pays the ingredients and one firewood up front', () => {
    const basket = stocked();
    const session = new CookingSession(basket);
    const fish = recipeById('dish-grilled-fish')!;

    expect(session.begin(fish)).toBe(true);
    expect(session.busy).toBe(true);
    expect(session.active?.id).toBe('dish-grilled-fish');
    expect(basket.count('fish')).toBe(0);
    expect(basket.count('chili')).toBe(1);
    expect(basket.count(FUEL_ITEM)).toBe(1);
  });

  it('runs 4.5 seconds and hands the dish back exactly once', () => {
    const basket = stocked();
    const session = new CookingSession(basket);
    const tea = recipeById('dish-milk-tea')!;
    session.begin(tea);

    expect(session.progress).toBe(0);
    expect(session.tick(COOK_SECONDS / 2)).toBeNull();
    expect(session.progress).toBeCloseTo(0.5);
    expect(session.remaining).toBeCloseTo(COOK_SECONDS / 2);

    expect(session.tick(COOK_SECONDS / 2)).toBe(tea);
    expect(session.busy).toBe(false);
    expect(session.progress).toBe(0);
    expect(session.tick(COOK_SECONDS)).toBeNull();
  });

  it('refuses a second dish while the pot is busy, without charging twice', () => {
    const basket = stocked();
    const session = new CookingSession(basket);
    session.begin(recipeById('dish-omelette')!);
    const woodAfterFirst = basket.count(FUEL_ITEM);

    expect(session.begin(recipeById('dish-rice-bowl')!)).toBe(false);
    expect(session.active?.id).toBe('dish-omelette');
    expect(basket.count(FUEL_ITEM)).toBe(woodAfterFirst);
    expect(basket.count('rice')).toBe(1);
  });

  it('refunds every ingredient and the fuel when cancelled', () => {
    const basket = stocked();
    const before = {
      wood: basket.count(FUEL_ITEM),
      vegetable: basket.count('vegetable'),
      chili: basket.count('chili'),
    };
    const session = new CookingSession(basket);
    session.begin(recipeById('dish-veggie-stew')!);
    session.tick(1);

    expect(session.cancel()?.id).toBe('dish-veggie-stew');
    expect(session.busy).toBe(false);
    expect(basket.count(FUEL_ITEM)).toBe(before.wood);
    expect(basket.count('vegetable')).toBe(before.vegetable);
    expect(basket.count('chili')).toBe(before.chili);
    expect(session.cancel()).toBeNull();
  });

  it('takes nothing when the basket cannot cover the dish', () => {
    const basket = new Basket({ wood: 1, vegetable: 2 });
    const session = new CookingSession(basket);

    expect(session.begin(recipeById('dish-veggie-stew')!)).toBe(false);
    expect(session.busy).toBe(false);
    expect(basket.count(FUEL_ITEM)).toBe(1);
    expect(basket.count('vegetable')).toBe(2);
  });

  it('takes nothing when there is no firewood', () => {
    const basket = new Basket({ rice: 1 });
    const session = new CookingSession(basket);

    expect(session.begin(recipeById('dish-rice-bowl')!)).toBe(false);
    expect(basket.count('rice')).toBe(1);
  });
});

interface Harness {
  ctx: GameplayContext;
  system: CookingSystem;
  inventory: InventorySystem;
  stats: PlayerStats;
  interactables: Interactable[];
  anims: { state: string; duration?: number }[];
  toasts: string[];
  scene: THREE.Scene;
}

/** A context with just enough of the shell to drive the module headless. */
function harness(): Harness {
  const inventory = new InventorySystem();
  inventory.load({ wood: 3, rice: 1, fish: 1, chili: 1, vegetable: 2 });
  const stats = new PlayerStats();
  stats.stamina = 20;
  stats.health = 50;
  const interactables: Interactable[] = [];
  const anims: { state: string; duration?: number }[] = [];
  const toasts: string[] = [];
  const scene = new THREE.Scene();

  const ctx = {
    scene,
    inventory,
    stats,
    campfirePosition: new THREE.Vector3(4, 0.2, -6),
    benchPosition: new THREE.Vector3(0, 0, 0),
    addInteractable: (item: Interactable) => interactables.push(item),
    removeInteractable: (id: string) => {
      const index = interactables.findIndex((item) => item.id === id);
      if (index >= 0) interactables.splice(index, 1);
    },
    setAnim: (state: string, duration?: number) => anims.push({ state, duration }),
    toast: (text: string) => toasts.push(text),
    refreshUi: () => {},
    clock: () => ({ timeOfDay: 0.5, day: 1, season: 'spring' as const }),
  } as unknown as GameplayContext;

  const system = new CookingSystem();
  system.init(ctx);
  return { ctx, system, inventory, stats, interactables, anims, toasts, scene };
}

describe('cooking system', () => {
  it('builds the hearth beside the campfire and registers the interactable', () => {
    const { system, ctx, interactables, scene } = harness();
    expect(system.id).toBe('cooking');

    const hearth = interactables.find((item) => item.id === 'cooking-hearth');
    expect(hearth).toBeDefined();
    expect(hearth!.label).toBe('Cook a meal');
    expect(hearth!.radius).toBe(2.0);
    // Beside the fire, not on top of its rest anchor: both must be reachable.
    expect(hearth!.position.distanceTo(ctx.campfirePosition)).toBeCloseTo(3.5);

    const group = scene.getObjectByName('cooking-hearth');
    expect(group).toBeDefined();
    expect(group!.position.distanceTo(ctx.campfirePosition)).toBeCloseTo(3.5);
    // Tripod legs, cord, pot body, rim, bail, steam puff.
    expect(group!.children.length).toBe(3 + 1 + 1 + 1 + 1 + 1);
  });

  it('opens on interact and publishes the recipe rows', () => {
    const { system, ctx } = harness();
    expect(system.action('close', null, ctx)).toBe(true);

    system.action('open', null, ctx);
    const slice = system.ui();
    expect(slice.open).toBe(true);
    expect(slice.recipes).toHaveLength(RECIPES.length);
    expect(slice.cooking).toBe(false);
    expect(slice.fuel).toBe(3);
    expect(slice.hint.length).toBeGreaterThan(0);

    system.action('close', null, ctx);
    expect(system.ui().open).toBe(false);
  });

  it('cooks a dish over 4.5 seconds and puts it in the pack', () => {
    const { system, ctx, inventory, anims, toasts } = harness();
    expect(system.action('cook', 'dish-grilled-fish', ctx)).toBe(true);

    expect(inventory.count('fish')).toBe(0);
    expect(inventory.count('chili')).toBe(0);
    expect(inventory.count(FUEL_ITEM)).toBe(2);
    expect(anims.at(-1)).toEqual({ state: 'cook', duration: COOK_ANIM_SECONDS });
    expect(COOK_ANIM_SECONDS).toBeGreaterThan(COOK_SECONDS);
    expect(system.ui().cooking).toBe(true);

    system.update(2.25, ctx);
    expect(system.ui().progress).toBeCloseTo(0.5);
    expect(system.ui().cooking).toBe(true);

    system.update(2.25, ctx);
    expect(inventory.count('dish-grilled-fish')).toBe(1);
    expect(system.ui().cooking).toBe(false);
    expect(toasts.some((text) => text.includes(recipeName(recipeById('dish-grilled-fish')!)))).toBe(true);
  });

  it('cooks one pot at a time', () => {
    const { system, ctx, inventory, toasts } = harness();
    expect(system.action('cook', 'dish-veggie-stew', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);

    expect(system.action('cook', 'dish-rice-bowl', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);
    expect(inventory.count('rice')).toBe(1);
    expect(toasts.some((text) => text.includes('already in the pot'))).toBe(true);
  });

  it('refuses a dish the basket cannot cover, and says why', () => {
    const { system, ctx, inventory, toasts } = harness();
    // Two eggs are wanted and none are in this basket.
    expect(system.action('cook', 'dish-omelette', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(false);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
    expect(toasts.at(-1)).toContain('basket is short');

    // With the firewood gone the hint names the other reason.
    inventory.remove(FUEL_ITEM, inventory.count(FUEL_ITEM));
    expect(system.action('cook', 'dish-rice-bowl', ctx)).toBe(true);
    expect(toasts.at(-1)).toContain('wants wood');
    expect(system.ui().hint).toContain('wants wood');
    expect(inventory.count('rice')).toBe(1);
  });

  it('cancels a cook and returns every ingredient and the fuel', () => {
    const { system, ctx, inventory } = harness();
    system.action('cook', 'dish-veggie-stew', ctx);
    system.update(1, ctx);

    expect(system.action('cancel', null, ctx)).toBe(true);
    expect(system.ui().cooking).toBe(false);
    expect(inventory.count('vegetable')).toBe(2);
    expect(inventory.count('chili')).toBe(1);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
    expect(system.action('cancel', null, ctx)).toBe(false);
  });

  it('closing the panel lifts the pot rather than cooking unseen', () => {
    const { system, ctx, inventory } = harness();
    system.action('cook', 'dish-rice-bowl', ctx);
    system.action('close', null, ctx);

    expect(system.ui().open).toBe(false);
    expect(system.ui().cooking).toBe(false);
    expect(inventory.count('rice')).toBe(1);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
  });

  it('eats a cooked dish, spending it and restoring stamina and health', () => {
    const { system, ctx, inventory, stats, toasts } = harness();
    inventory.add('dish-omelette', 1);
    expect(stats.stamina).toBe(20);

    expect(system.action('eat', 'dish-omelette', ctx)).toBe(true);
    expect(inventory.count('dish-omelette')).toBe(0);
    expect(stats.stamina).toBe(20 + 40);
    expect(stats.health).toBe(50 + 10);
    expect(toasts.at(-1)).toBe(ITEM_DEFS['dish-omelette']!.effect);

    // Nothing left to eat, and unknown dishes are not the module's business.
    system.action('eat', 'dish-omelette', ctx);
    expect(toasts.at(-1)).toContain('no country omelette');
    expect(system.action('eat', 'not-a-dish', ctx)).toBe(false);
    expect(system.action('eat', 'wood', ctx)).toBe(false);
  });

  it('accepts a payload object as well as a bare id', () => {
    const { system, ctx, inventory } = harness();
    inventory.add('dish-milk-tea', 1);
    expect(system.action('eat', { dishId: 'dish-milk-tea' }, ctx)).toBe(true);
    expect(system.action('cook', { recipeId: 'dish-rice-bowl' }, ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);
  });

  it('persists only the lifetime meals cooked, and tolerates garbage', () => {
    const { system, ctx } = harness();
    system.serialize();
    expect(system.serialize()).toEqual({ mealsCooked: 0 });

    system.action('cook', 'dish-rice-bowl', ctx);
    system.update(COOK_SECONDS, ctx);
    expect(system.serialize()).toEqual({ mealsCooked: 1 });

    system.load({ mealsCooked: 7.8 });
    expect(system.serialize()).toEqual({ mealsCooked: 7 });
    system.load({ mealsCooked: -3 });
    system.load({ mealsCooked: 'many' });
    system.load(null);
    system.load('nonsense');
    expect(system.serialize()).toEqual({ mealsCooked: 7 });
  });

  it('tears the station down and unregisters the interactable', () => {
    const { system, ctx, inventory, interactables, scene } = harness();
    system.action('cook', 'dish-rice-bowl', ctx);
    system.dispose();

    expect(interactables.find((item) => item.id === 'cooking-hearth')).toBeUndefined();
    expect(scene.getObjectByName('cooking-hearth')).toBeUndefined();
    // A teardown mid-cook must not eat the player's ingredients.
    expect(inventory.count('rice')).toBe(1);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
  });
});
