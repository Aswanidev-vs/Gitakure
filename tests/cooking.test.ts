import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  BEAT_CLOSES,
  BEAT_CORE_OPENS,
  BEAT_OPENS,
  BUFF_SECONDS,
  COOK_ANIM_SECONDS,
  COOK_SECONDS,
  CookingSession,
  DishBuff,
  FUEL_ITEM,
  FUEL_NEED,
  MASTERY_FOR_PERFECT,
  QUALITY_WORDS,
  RECIPES,
  SHARE_POINTS,
  SHARE_RADIUS,
  canCook,
  cookedWord,
  dishFlavour,
  footerFor,
  hasFuel,
  hearthState,
  hintFor,
  ingredientList,
  ingredientRows,
  ledgerFrom,
  ledgerToSaved,
  missingFor,
  nearestVillager,
  plateFor,
  recipeById,
  recipeName,
  recipeRows,
  recordCook,
  restoreFor,
  rowNote,
  type CookedRecord,
  type Pantry,
  type Quality,
} from '@/game/gameplay/cooking/recipes';
import { registerDishes } from '@/game/gameplay/cooking/dishes';
import { CookingSystem } from '@/game/gameplay/cooking/CookingSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { ITEM_DEFS, InventorySystem } from '@/game/systems/InventorySystem';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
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
  it('holds twelve dishes, with the stated costs and base effects', () => {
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
      { id: 'dish-mushroom-rice', ingredients: ['ricex1', 'mushroomx1'], stamina: 38, health: 8 },
      { id: 'dish-banana-fritters', ingredients: ['bananax1', 'eggx1'], stamina: 24, health: 6 },
      { id: 'dish-banana-payasam', ingredients: ['bananax1', 'milkx1', 'ricex1'], stamina: 26, health: 10 },
      { id: 'dish-floral-tea', ingredients: ['teax1', 'flowerx2'], stamina: 18, health: 8 },
      { id: 'dish-fish-moilee', ingredients: ['fishx1', 'milkx1', 'chilix1'], stamina: 52, health: 14 },
      { id: 'dish-game-pot', ingredients: ['meatx1', 'ricex1', 'vegetablex1'], stamina: 55, health: 16 },
    ]);
  });

  it('registers every dish and only names items that exist in the catalogue', () => {
    registerDishes();
    for (const recipe of RECIPES) {
      expect(ITEM_DEFS[recipe.id], recipe.id).toBeDefined();
      expect(ITEM_DEFS[recipe.id]!.category).toBe('food');
      for (const ingredient of recipe.ingredients) {
        expect(ITEM_DEFS[ingredient.id], ingredient.id).toBeDefined();
      }
    }
    expect(ITEM_DEFS[FUEL_ITEM]).toBeDefined();
    expect(FUEL_NEED).toBe(1);
  });

  it('gives every dish its own description and its own effect line', () => {
    const descriptions = new Set(RECIPES.map((recipe) => recipe.description));
    const effects = new Set(RECIPES.map((recipe) => recipe.effect));
    expect(descriptions.size).toBe(RECIPES.length);
    expect(effects.size).toBe(RECIPES.length);

    for (const recipe of RECIPES) {
      expect(recipe.description.length).toBeGreaterThan(20);
      expect(recipe.effect.length).toBeGreaterThan(20);
      // The house voice: plain sentences, no exclamation marks, no hype words.
      expect(recipe.description).not.toContain('!');
      expect(recipe.effect).not.toContain('!');
      expect(recipe.effect).not.toMatch(/seamless|unlock|elevate|journey|delight/i);
      expect(dishFlavour(recipe)).toBe(recipe.effect);
      // The catalogue carries the same copy, so the pack reads the same as the panel.
      expect(ITEM_DEFS[recipe.id]!.description).toBe(recipe.description);
      expect(ITEM_DEFS[recipe.id]!.effect).toBe(recipe.effect);
    }
  });

  it('covers every ingredient the countryside now produces', () => {
    const used = new Set(RECIPES.flatMap((recipe) => recipe.ingredients.map((ingredient) => ingredient.id)));
    for (const id of ['fish', 'rice', 'banana', 'chili', 'vegetable', 'egg', 'milk', 'meat', 'mushroom', 'tea']) {
      expect(used.has(id), id).toBe(true);
    }
  });

  it('resolves recipes by id and refuses unknown ones', () => {
    expect(recipeById('dish-omelette')?.stamina).toBe(40);
    expect(recipeById('dish-fish-moilee')?.stamina).toBe(52);
    expect(recipeById('dish-not-invented-yet')).toBeNull();
    expect(recipeById('')).toBeNull();
    expect(recipeName(recipeById('dish-milk-tea')!)).toBe('Masala Milk Tea');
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

  it('names what the pot is short of in words', () => {
    const moilee = recipeById('dish-fish-moilee')!;
    expect(missingFor(moilee, new Basket({ wood: 1, fish: 1, milk: 1, chili: 1 }))).toBeNull();
    expect(missingFor(moilee, new Basket({ wood: 1, fish: 1, milk: 1 }))).toBe('needs chilli');
    expect(missingFor(moilee, new Basket({ wood: 1, fish: 1, chili: 1 }))).toBe('needs milk');
    // Without wood the fire comes first, whatever else is missing.
    expect(missingFor(moilee, new Basket({ fish: 1 }))).toBe('needs firewood');
    // Two of a thing read as a plural.
    expect(missingFor(recipeById('dish-omelette')!, new Basket({ wood: 1 }))).toBe('needs eggs');
  });

  it('reads out a short ingredient list for the untried hint', () => {
    expect(ingredientList(recipeById('dish-omelette')!)).toBe('two eggs');
    expect(ingredientList(recipeById('dish-milk-tea')!)).toBe('tea leaves and milk');
    expect(ingredientList(recipeById('dish-game-pot')!)).toBe('meat, rice and greens');
  });
});

describe('cooking quality', () => {
  it('pays more for a better dish and exactly the base for a plain one', () => {
    const fish = recipeById('dish-grilled-fish')!;
    expect(restoreFor(fish, 'plain')).toEqual({ stamina: 45, health: 10 });
    expect(restoreFor(fish, 'good')).toEqual({ stamina: 59, health: 13 });
    expect(restoreFor(fish, 'perfect')).toEqual({ stamina: 72, health: 16 });
    // More quality never costs more food.
    expect(restoreFor(fish, 'perfect').stamina).toBeGreaterThan(restoreFor(fish, 'good').stamina);
  });

  it('opens one short window per dish and never ruins the pot', () => {
    const session = new CookingSession(stocked());
    const fish = recipeById('dish-grilled-fish')!;
    session.begin(fish);

    expect(session.beatOpen).toBe(false);
    expect(session.mind(3)).toBeNull();

    session.tick(BEAT_OPENS);
    expect(session.beatOpen).toBe(true);
    expect(session.beatMissed).toBe(false);
    // The edge of the window is a good dish, not a perfect one, however practised.
    expect(session.mind(MASTERY_FOR_PERFECT + 4)).toBe('good');
    expect(session.beatOpen).toBe(false);
    expect(session.mind(4)).toBeNull();

    const done = session.tick(COOK_SECONDS);
    expect(done).toEqual({ recipe: fish, quality: 'good' });
  });

  it('gives a perfect dish only at the centre of the window and only to a practised cook', () => {
    const fish = recipeById('dish-grilled-fish')!;

    const once = new CookingSession(stocked());
    once.begin(fish);
    once.tick(BEAT_CORE_OPENS);
    expect(once.mind(0)).toBe('good');
    expect(once.tick(COOK_SECONDS)?.quality).toBe('good');

    const practised = new CookingSession(stocked());
    practised.begin(fish);
    practised.tick(BEAT_CORE_OPENS);
    expect(practised.mind(MASTERY_FOR_PERFECT)).toBe('perfect');
    expect(practised.tick(COOK_SECONDS)?.quality).toBe('perfect');
  });

  it('gives a plain dish when the moment is let go by, with nothing lost', () => {
    const basket = stocked();
    const session = new CookingSession(basket);
    const fish = recipeById('dish-grilled-fish')!;
    session.begin(fish);
    session.tick(BEAT_CLOSES + 0.2);

    expect(session.beatOpen).toBe(false);
    expect(session.beatMissed).toBe(true);
    // A late hand cannot save it, and cannot spoil it either.
    expect(session.mind(9)).toBeNull();
    expect(session.quality).toBe('plain');

    const done = session.tick(COOK_SECONDS);
    expect(done).toEqual({ recipe: fish, quality: 'plain' });
    expect(basket.count(FUEL_ITEM)).toBe(1);
  });
});

describe('cooking discovery', () => {
  it('reads an untried dish differently from one you have cooked', () => {
    const rice = recipeById('dish-rice-bowl')!;
    const basket = new Basket({ wood: 1, rice: 1 });
    expect(rowNote(rice, basket, undefined)).toBe('untried');
    expect(rowNote(rice, basket, { times: 1, best: 'plain' })).toBe('cooked once, best plain');
    expect(rowNote(rice, basket, { times: 2, best: 'good' })).toBe('cooked twice, best good');
    expect(rowNote(rice, basket, { times: 3, best: 'perfect' })).toBe('cooked a few times, best perfect');
    expect(rowNote(rice, basket, { times: 9, best: 'good' })).toBe('cooked often, best good');
    expect(cookedWord(0)).toBe('untried');
    // A reason to be short outranks the history: the row explains itself first.
    expect(rowNote(rice, new Basket({ wood: 1 }), { times: 4, best: 'good' })).toBe('needs rice');
  });

  it('keeps the description back until the dish has been in your pot', () => {
    const stew = recipeById('dish-veggie-stew')!;
    const base = {
      cooking: false,
      active: null,
      beatOpen: false,
      beatMissed: false,
      mindedAs: null,
      fuel: true,
      selected: stew,
    };

    const untried = hintFor({ ...base, known: false });
    expect(untried).toBe('Untried. It wants two greens and chilli.');
    expect(untried).not.toContain(stew.description);
    expect(hintFor({ ...base, known: true })).toBe(stew.description);
  });

  it('words the fire and the pot state, never as a countdown', () => {
    const fish = recipeById('dish-grilled-fish')!;
    const base = {
      cooking: true,
      active: fish,
      beatOpen: false,
      beatMissed: false,
      mindedAs: null,
      fuel: true,
      selected: fish,
      known: true,
    };
    expect(hintFor(base)).toContain('Mind it when the fire asks');
    expect(hintFor({ ...base, beatOpen: true })).toContain('the fire asks now');
    expect(hintFor({ ...base, beatMissed: true })).toContain('comes off plain');
    expect(hintFor({ ...base, mindedAs: 'good' })).toContain('minded and coming off good');
    expect(hintFor({ ...base, cooking: false, active: null, fuel: false })).toContain('wants wood');
    expect(hintFor({ ...base, cooking: false, active: null, selected: null })).toContain('Choose a dish');
    expect(hearthState(true, true)).toBe('Cooking');
    expect(hearthState(false, true)).toBe('Warm');
    expect(hearthState(false, false)).toBe('Cold');
  });

  it('puts the one figure on the plate: what the chosen dish restores', () => {
    const rice = recipeById('dish-rice-bowl')!;
    expect(plateFor(rice, null, 'plain', false)).toEqual({
      figure: 30,
      label: 'stamina from one paddy rice bowl, plain for now',
    });
    expect(plateFor(rice, null, 'good', true)).toEqual({
      figure: 39,
      label: 'stamina from one paddy rice bowl, best good',
    });
    // While something is on the fire the plate follows the pot, not the selection.
    expect(plateFor(rice, rice, 'perfect', true)).toEqual({
      figure: 48,
      label: 'stamina from one paddy rice bowl, coming off perfect',
    });
  });

  it('publishes one row per dish with its affordability, history and one figure', () => {
    const ledger = new Map<string, CookedRecord>([['dish-rice-bowl', { times: 2, best: 'good' }]]);
    const rows = recipeRows(new Basket({ wood: 1, rice: 1, 'dish-rice-bowl': 2 }), ledger);

    expect(rows.map((row) => row.id)).toEqual(RECIPES.map((recipe) => recipe.id));

    const rice = rows.find((row) => row.id === 'dish-rice-bowl')!;
    expect(rice.canCook).toBe(true);
    expect(rice.note).toBe('cooked twice, best good');
    expect(rice.stamina).toBe(39);
    expect(rice.ready).toBe(2);
    expect(rice.cooked).toBe(2);
    expect(rice.best).toBe('good');

    const omelette = rows.find((row) => row.id === 'dish-omelette')!;
    expect(omelette.canCook).toBe(false);
    expect(omelette.note).toBe('needs eggs');
    expect(omelette.best).toBeNull();
    expect(omelette.stamina).toBe(40);
    expect(omelette.ready).toBe(0);
  });

  it('never counts discovered dishes for the player', () => {
    const rows = recipeRows(new Basket({ wood: 1 }));
    for (const row of rows) {
      expect(row.note).not.toContain('%');
      expect(row.note).not.toMatch(/\d/);
      expect(row.note).not.toContain('/');
    }
  });
});

describe('cooking footer', () => {
  const base = { cooking: false, beatOpen: false, selected: true, canCook: true, missing: null, ready: 0, villager: null };

  it('offers Cook alone when there is nothing finished to eat or share', () => {
    const footer = footerFor(base);
    expect(footer.primary).toEqual({ command: 'cook', label: 'Cook', enabled: true });
    expect(footer.quiet).toBeNull();
    expect(footer.note).toBe('');
  });

  it('keeps one primary and one quiet while the fire is being minded', () => {
    const closed = footerFor({ ...base, cooking: true, beatOpen: false });
    expect(closed.primary).toEqual({ command: 'mind', label: 'Mind the fire', enabled: false });
    expect(closed.quiet).toEqual({ command: 'cancel', label: 'Lift the pot', enabled: true });

    const open = footerFor({ ...base, cooking: true, beatOpen: true });
    expect(open.primary.enabled).toBe(true);
    expect(open.quiet?.command).toBe('cancel');
  });

  it('offers eating when the basket can cook no more of the chosen dish', () => {
    const footer = footerFor({ ...base, canCook: false, missing: 'needs chilli', ready: 1 });
    expect(footer.primary).toEqual({ command: 'eat', label: 'Eat one', enabled: true });
    expect(footer.quiet).toBeNull();
  });

  it('turns the quiet slot into an offer when someone is standing near', () => {
    const cooking = footerFor({ ...base, ready: 1, villager: 'Yuki' });
    expect(cooking.primary.command).toBe('cook');
    expect(cooking.quiet).toEqual({ command: 'share', label: 'Offer to Yuki', enabled: true });

    const noIngredients = footerFor({ ...base, canCook: false, missing: 'needs rice', ready: 1, villager: 'Yuki' });
    expect(noIngredients.primary.command).toBe('eat');
    expect(noIngredients.quiet?.command).toBe('share');
  });

  it('holds one sentence when there is nothing to do at all', () => {
    const footer = footerFor({ ...base, canCook: false, missing: 'needs firewood', ready: 0 });
    expect(footer.primary.enabled).toBe(false);
    expect(footer.quiet).toBeNull();
    expect(footer.note).toBe('The basket needs firewood.');
  });
});

describe('the cook ledger', () => {
  it('remembers how often a dish came off the fire and the best it has been', () => {
    const ledger = new Map<string, CookedRecord>();
    recordCook(ledger, 'dish-rice-bowl', 'plain');
    expect(ledger.get('dish-rice-bowl')).toEqual({ times: 1, best: 'plain' });
    recordCook(ledger, 'dish-rice-bowl', 'perfect');
    expect(ledger.get('dish-rice-bowl')).toEqual({ times: 2, best: 'perfect' });
    // A worse evening does not erase a good one.
    recordCook(ledger, 'dish-rice-bowl', 'plain');
    expect(ledger.get('dish-rice-bowl')).toEqual({ times: 3, best: 'perfect' });
  });

  it('round-trips through a save and drops anything it does not recognise', () => {
    const ledger = new Map<string, CookedRecord>([['dish-game-pot', { times: 2, best: 'good' }]]);
    expect(ledgerFrom(ledgerToSaved(ledger))).toEqual(ledger);

    const salvaged = ledgerFrom({
      cooked: {
        'dish-rice-bowl': { times: 3.7, best: 'good' },
        'dish-omelette': { times: 2, best: 'splendid' },
        'dish-unknown': { times: 4, best: 'good' },
        'dish-milk-tea': { times: -1, best: 'good' },
        'dish-floral-tea': 'twice',
      },
    });
    expect(salvaged.get('dish-rice-bowl')).toEqual({ times: 3, best: 'good' });
    expect(salvaged.get('dish-omelette')).toEqual({ times: 2, best: 'plain' });
    expect(salvaged.size).toBe(2);

    expect(ledgerFrom(null).size).toBe(0);
    expect(ledgerFrom('nonsense').size).toBe(0);
    expect(ledgerFrom({ cooked: [] }).size).toBe(0);
    expect(ledgerFrom({}).size).toBe(0);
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

    expect(session.tick(COOK_SECONDS / 2)).toEqual({ recipe: tea, quality: 'plain' });
    expect(session.busy).toBe(false);
    expect(session.progress).toBe(0);
    expect(session.tick(COOK_SECONDS)).toBeNull();
    expect(session.beatOpen).toBe(false);
    expect(session.beatMissed).toBe(false);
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
    session.mind(0);

    expect(session.cancel()?.id).toBe('dish-veggie-stew');
    expect(session.busy).toBe(false);
    expect(session.quality).toBe('plain');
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

describe('a meal settling', () => {
  it('gives back a gentle quarter of the dish over twenty seconds', () => {
    const rice = recipeById('dish-rice-bowl')!;
    const stats = new PlayerStats();
    stats.stamina = 10;
    stats.health = 50;
    const buff = new DishBuff(rice, 'plain');

    expect(buff.active).toBe(true);
    expect(buff.tick(BUFF_SECONDS / 2, stats)).toBe(true);
    expect(stats.stamina).toBeCloseTo(10 + 30 * 0.25 * 0.5);
    expect(stats.health).toBeCloseTo(50 + 5 * 0.25 * 0.5);

    expect(buff.tick(BUFF_SECONDS, stats)).toBe(false);
    expect(buff.active).toBe(false);
    expect(stats.stamina).toBeCloseTo(10 + 30 * 0.25);
    // Nothing more after the meal has settled, however long the walk.
    expect(buff.tick(60, stats)).toBe(false);
    expect(stats.stamina).toBeCloseTo(10 + 30 * 0.25);
  });

  it('never pushes a full player past their own ceiling', () => {
    const pot = recipeById('dish-game-pot')!;
    const stats = new PlayerStats();
    stats.stamina = stats.maxStamina;
    stats.health = stats.maxHealth;
    const buff = new DishBuff(pot, 'perfect');
    buff.tick(BUFF_SECONDS, stats);
    expect(stats.stamina).toBe(stats.maxStamina);
    expect(stats.health).toBe(stats.maxHealth);
  });
});

describe('sharing a dish', () => {
  it('picks the nearest villager inside the offering radius only', () => {
    const at = { x: 0, z: 0 };
    const people = [
      { name: 'Haru', position: { x: 40, z: 40 } },
      { name: 'Yuki', position: { x: 2, z: 1 } },
      { name: 'Aoi', position: { x: 9, z: 0 } },
    ];
    expect(nearestVillager(people, at, SHARE_RADIUS)).toEqual({ name: 'Yuki' });
    expect(nearestVillager(people, at, 1)).toBeNull();
    expect(nearestVillager([], at, SHARE_RADIUS)).toBeNull();
    // Ties keep roster order, so the same neighbour answers twice running.
    const tie = [
      { name: 'Yuki', position: { x: 1, z: 0 } },
      { name: 'Haru', position: { x: -1, z: 0 } },
    ];
    expect(nearestVillager(tie, at, SHARE_RADIUS)).toEqual({ name: 'Yuki' });
  });

  it('names the warmth in words the game already understands', () => {
    expect(QUALITY_WORDS).toEqual({ plain: 'plain', good: 'good', perfect: 'perfect' });
    expect(SHARE_POINTS).toBeGreaterThan(0);
  });
});

interface Harness {
  ctx: GameplayContext;
  system: CookingSystem;
  inventory: InventorySystem;
  stats: PlayerStats;
  friendship: FriendshipSystem;
  interactables: Interactable[];
  anims: { state: string; duration?: number }[];
  toasts: { text: string; tone?: string }[];
  scene: THREE.Scene;
  playerAt: THREE.Vector3;
  villagers: { name: string; position: THREE.Vector3 }[];
}

const BASE_STOCK: Record<string, number> = { wood: 3, rice: 1, fish: 1, chili: 1, vegetable: 2 };

/** A context with just enough of the shell to drive the module headless. */
function harness(stock: Record<string, number> = BASE_STOCK): Harness {
  const inventory = new InventorySystem();
  inventory.load({ ...stock });
  const stats = new PlayerStats();
  stats.stamina = 20;
  stats.health = 50;
  const friendship = new FriendshipSystem();
  const interactables: Interactable[] = [];
  const anims: { state: string; duration?: number }[] = [];
  const toasts: { text: string; tone?: string }[] = [];
  const scene = new THREE.Scene();
  const playerAt = new THREE.Vector3(4, 0.2, -6);
  const villagers = [{ name: 'Yuki', position: new THREE.Vector3(30, 0, 30) }];

  const ctx = {
    scene,
    inventory,
    stats,
    friendship,
    player: { group: { position: playerAt } },
    villagers: () => villagers,
    campfirePosition: new THREE.Vector3(4, 0.2, -6),
    benchPosition: new THREE.Vector3(0, 0, 0),
    addInteractable: (item: Interactable) => interactables.push(item),
    removeInteractable: (id: string) => {
      const index = interactables.findIndex((item) => item.id === id);
      if (index >= 0) interactables.splice(index, 1);
    },
    setAnim: (state: string, duration?: number) => anims.push({ state, duration }),
    toast: (text: string, tone?: string) => toasts.push({ text, tone }),
    refreshUi: () => {},
    clock: () => ({ timeOfDay: 0.5, day: 1, season: 'spring' as const }),
  } as unknown as GameplayContext;

  const system = new CookingSystem();
  system.init(ctx);
  return {
    ctx,
    system,
    inventory,
    stats,
    friendship,
    interactables,
    anims,
    toasts,
    scene,
    playerAt,
    villagers,
  };
}

/** Cook one dish from the pot to the basket, minding the fire at `mindAt` if given. */
function cookThrough(system: CookingSystem, ctx: GameplayContext, mindAt?: number): void {
  if (mindAt === undefined) {
    system.update(COOK_SECONDS, ctx);
    return;
  }
  system.update(mindAt, ctx);
  system.action('mind', null, ctx);
  system.update(COOK_SECONDS - mindAt, ctx);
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

  it('opens on interact and publishes the leaf the panel reads', () => {
    const { system, ctx } = harness();
    expect(system.action('close', null, ctx)).toBe(true);

    system.action('open', null, ctx);
    const slice = system.ui();
    expect(slice.open).toBe(true);
    expect(slice.recipes).toHaveLength(RECIPES.length);
    expect(slice.cooking).toBe(false);
    expect(slice.fuel).toBe(3);
    expect(slice.state).toBe('Warm');
    expect(slice.selected).toBe('dish-rice-bowl');
    expect(slice.hint).toContain('Untried');
    expect(slice.plate.figure).toBe(30);
    expect(slice.plate.label).toContain('Paddy Rice Bowl'.toLowerCase());

    system.action('close', null, ctx);
    expect(system.ui().open).toBe(false);
  });

  it('selects a row and reads that dish out, cookable or not', () => {
    const { system, ctx } = harness();
    expect(system.action('select', 'dish-omelette', ctx)).toBe(true);
    expect(system.ui().selected).toBe('dish-omelette');
    expect(system.ui().hint).toBe('Untried. It wants two eggs.');
    expect(system.ui().plate.figure).toBe(40);
    expect(system.action('select', 'not-a-dish', ctx)).toBe(false);
    expect(system.ui().selected).toBe('dish-omelette');
    expect(system.action('select', { recipeId: 'dish-veggie-stew' }, ctx)).toBe(true);
    expect(system.ui().selected).toBe('dish-veggie-stew');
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
    expect(system.ui().state).toBe('Cooking');

    system.update(2.25, ctx);
    expect(system.ui().progress).toBeCloseTo(0.5);
    expect(system.ui().cooking).toBe(true);

    system.update(2.25, ctx);
    expect(inventory.count('dish-grilled-fish')).toBe(1);
    expect(system.ui().cooking).toBe(false);
    expect(toasts.at(-1)!.text).toBe('The banana-leaf grilled fish is ready.');
  });

  it('asks for the fire to be minded, and gives a plain dish when it is not', () => {
    const { system, ctx, toasts } = harness();
    system.action('cook', 'dish-rice-bowl', ctx);

    // Before the window: the primary is disabled and the hint says why.
    system.update(BEAT_OPENS - 0.5, ctx);
    expect(system.ui().footer.primary).toEqual({ command: 'mind', label: 'Mind the fire', enabled: false });
    expect(system.ui().footer.quiet?.command).toBe('cancel');
    expect(system.ui().hint).toContain('Mind it when the fire asks');
    expect(system.action('mind', null, ctx)).toBe(true);
    expect(toasts.at(-1)!.text).toContain('not asking yet');

    // Inside the window.
    system.update(0.6, ctx);
    expect(system.ui().footer.primary.enabled).toBe(true);
    expect(system.ui().hint).toContain('the fire asks now');

    // Let it go by: the window shuts with the pot still on the fire.
    system.update(BEAT_CLOSES - (BEAT_OPENS + 0.1) + 0.2, ctx);
    expect(system.ui().footer.primary.enabled).toBe(false);
    expect(system.ui().hint).toContain('comes off plain');
    expect(system.action('mind', null, ctx)).toBe(true);
    expect(toasts.at(-1)!.text).toContain('That moment has passed');

    system.update(COOK_SECONDS, ctx);
    expect(system.serialize().cooked['dish-rice-bowl']).toEqual({ times: 1, best: 'plain' });
    expect(toasts.at(-1)!.text).toBe('The paddy rice bowl is ready.');
  });

  it('gives a better dish for a minded fire, and the best one only once the recipe is known', () => {
    const { system, ctx, inventory, toasts } = harness({ wood: 8, fish: 6, chili: 6 });

    // First cook: the middle of the window is still only good.
    system.action('cook', 'dish-grilled-fish', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    expect(system.serialize().cooked['dish-grilled-fish']).toEqual({ times: 1, best: 'good' });
    expect(toasts.at(-1)!.text).toBe('The banana-leaf grilled fish comes off the fire just right.');

    // Second cook: still two short of mastery.
    system.action('cook', 'dish-grilled-fish', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    expect(system.serialize().cooked['dish-grilled-fish']).toEqual({ times: 2, best: 'good' });

    // Third cook: now the centre of the window is worth a perfect dish.
    system.action('cook', 'dish-grilled-fish', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    expect(system.serialize().cooked['dish-grilled-fish']).toEqual({ times: 3, best: 'perfect' });
    expect(toasts.at(-1)!.text).toBe('The banana-leaf grilled fish comes off the fire at its best.');

    // The dish in the pack is worth the best it has ever been.
    expect(inventory.count('dish-grilled-fish')).toBe(3);
    system.action('select', 'dish-grilled-fish', ctx);
    expect(system.ui().plate).toEqual({
      figure: 72,
      label: 'stamina from one banana-leaf grilled fish, best perfect',
    });
  });

  it('cooks one pot at a time', () => {
    const { system, ctx, inventory, toasts } = harness();
    expect(system.action('cook', 'dish-veggie-stew', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);

    expect(system.action('cook', 'dish-rice-bowl', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);
    expect(inventory.count('rice')).toBe(1);
    expect(toasts.some((toast) => toast.text.includes('already in the pot'))).toBe(true);
  });

  it('refuses a dish the basket cannot cover, and says why', () => {
    const { system, ctx, inventory, toasts } = harness();
    // Two eggs are wanted and none are in this basket.
    expect(system.action('cook', 'dish-omelette', ctx)).toBe(true);
    expect(system.ui().cooking).toBe(false);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
    expect(toasts.at(-1)!.text).toContain('basket is short');
    expect(system.ui().footer.primary.enabled).toBe(false);
    expect(system.ui().footer.note).toBe('The basket needs eggs.');

    // With the firewood gone the hint names the other reason.
    inventory.remove(FUEL_ITEM, inventory.count(FUEL_ITEM));
    expect(system.action('cook', 'dish-rice-bowl', ctx)).toBe(true);
    expect(toasts.at(-1)!.text).toContain('wants wood');
    expect(system.ui().hint).toContain('wants wood');
    expect(system.ui().footer.note).toBe('The basket needs firewood.');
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
    // Nothing is cooking, so there is no fire to mind.
    expect(system.action('mind', null, ctx)).toBe(false);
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
    expect(toasts.at(-1)!.text).toBe(ITEM_DEFS['dish-omelette']!.effect);
    expect(toasts.at(-1)!.tone).toBe('success');

    // Nothing left to eat, and unknown dishes are not the module's business.
    system.action('eat', 'dish-omelette', ctx);
    expect(toasts.at(-1)!.text).toContain('no country omelette');
    expect(system.action('eat', 'not-a-dish', ctx)).toBe(false);
    expect(system.action('eat', 'wood', ctx)).toBe(false);
  });

  it('eats a dish you have cooked well as a better one, and keeps topping you up', () => {
    const { system, ctx, inventory, stats } = harness({ wood: 4, rice: 3 });
    system.action('cook', 'dish-rice-bowl', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    system.action('cook', 'dish-rice-bowl', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    system.action('cook', 'dish-rice-bowl', ctx);
    cookThrough(system, ctx, BEAT_CORE_OPENS);
    expect(system.serialize().cooked['dish-rice-bowl']).toEqual({ times: 3, best: 'perfect' });

    const before = stats.stamina;
    expect(system.action('eat', 'dish-rice-bowl', ctx)).toBe(true);
    // Perfect: 30 stamina * 1.6 = 48, then a quarter of it again over a while.
    expect(stats.stamina).toBe(before + 48);
    system.update(BUFF_SECONDS, ctx);
    expect(stats.stamina).toBeCloseTo(before + 48 + 12);
    // The buff is spent; walking further changes nothing.
    system.update(BUFF_SECONDS, ctx);
    expect(stats.stamina).toBeCloseTo(before + 48 + 12);
    expect(stats.health).toBeGreaterThan(50);
  });

  it('accepts a payload object as well as a bare id', () => {
    const { system, ctx, inventory } = harness();
    inventory.add('dish-milk-tea', 1);
    expect(system.action('eat', { dishId: 'dish-milk-tea' }, ctx)).toBe(true);
    expect(system.action('cook', { recipeId: 'dish-rice-bowl' }, ctx)).toBe(true);
    expect(system.ui().cooking).toBe(true);
  });

  it('offers a finished dish to a villager standing near, for a warmth bump', () => {
    const { system, ctx, inventory, friendship, toasts, playerAt, villagers } = harness();
    inventory.add('dish-rice-bowl', 2);

    // Nobody within reach yet.
    expect(system.action('share', 'dish-rice-bowl', ctx)).toBe(true);
    expect(toasts.at(-1)!.text).toContain('nobody close enough');
    expect(inventory.count('dish-rice-bowl')).toBe(2);
    expect(friendship.pointsWith('Yuki')).toBe(0);

    villagers[0]!.position.set(playerAt.x + 1.5, 0, playerAt.z);
    system.action('select', 'dish-rice-bowl', ctx);
    const footer = system.ui().footer;
    expect(footer.quiet).toEqual({ command: 'share', label: 'Offer to Yuki', enabled: true });

    expect(system.action('share', null, ctx)).toBe(true);
    expect(inventory.count('dish-rice-bowl')).toBe(1);
    expect(friendship.pointsWith('Yuki')).toBe(SHARE_POINTS);
    // One dish is a warm gesture, not a friendship: the shared scale wants ten.
    expect(friendship.level('Yuki')).toBe('stranger');
    expect(toasts.at(-1)!.text).toContain('Yuki takes the paddy rice bowl');

    // Regard adds up, and ten of it makes a familiar face.
    inventory.add('dish-rice-bowl', 3);
    for (let i = 0; i < 3; i++) system.action('share', null, ctx);
    expect(friendship.pointsWith('Yuki')).toBe(SHARE_POINTS * 4);
    expect(friendship.level('Yuki')).toBe('acquaintance');

    // Offering a dish you do not have says so plainly.
    system.action('share', 'dish-game-pot', ctx);
    expect(toasts.at(-1)!.text).toContain('no game rice pot to offer');
  });

  it('remembers what came off the fire, and tolerates garbage in a save', () => {
    const { system, ctx, inventory } = harness();
    expect(system.serialize()).toEqual({ cooked: {} });

    system.action('cook', 'dish-rice-bowl', ctx);
    system.update(COOK_SECONDS, ctx);
    expect(system.serialize()).toEqual({ cooked: { 'dish-rice-bowl': { times: 1, best: 'plain' } } });

    system.load({ cooked: { 'dish-rice-bowl': { times: 4.8, best: 'good' }, 'dish-nope': { times: 1, best: 'good' } } });
    expect(system.serialize()).toEqual({ cooked: { 'dish-rice-bowl': { times: 4, best: 'good' } } });
    system.action('select', 'dish-rice-bowl', ctx);
    expect(system.ui().hint).toBe(recipeById('dish-rice-bowl')!.description);
    // The basket is empty of rice, so the row names the want before the history.
    expect(system.ui().recipes.find((row) => row.id === 'dish-rice-bowl')?.note).toBe('needs rice');
    inventory.add('rice', 1);
    expect(system.ui().recipes.find((row) => row.id === 'dish-rice-bowl')?.note).toBe('cooked a few times, best good');

    system.load({ cooked: { 'dish-rice-bowl': { times: -3, best: 'good' } } });
    system.load({ cooked: 'many' });
    system.load(null);
    system.load('nonsense');
    expect(system.serialize()).toEqual({ cooked: {} });
    expect(system.ui().hint).toContain('Untried');
  });

  it('tears the station down and unregisters the interactable', () => {
    const { system, ctx, inventory, interactables, scene, stats } = harness();
    inventory.add('dish-rice-bowl', 1);
    system.action('eat', 'dish-rice-bowl', ctx);
    const afterEating = stats.stamina;
    system.action('cook', 'dish-rice-bowl', ctx);
    system.dispose();

    expect(interactables.find((item) => item.id === 'cooking-hearth')).toBeUndefined();
    expect(scene.getObjectByName('cooking-hearth')).toBeUndefined();
    // A teardown mid-cook must not eat the player's ingredients.
    expect(inventory.count('rice')).toBe(1);
    expect(inventory.count(FUEL_ITEM)).toBe(3);
    // Nor carry a running meal past the module that owned it.
    system.update(BUFF_SECONDS, ctx);
    expect(stats.stamina).toBeCloseTo(afterEating);
  });
});
