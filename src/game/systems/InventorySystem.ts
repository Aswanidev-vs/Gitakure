import type { InventoryItem } from '@/types';

// Item catalogue shared by the world (pickups) and the UI (inventory modal).
// Counts live here rather than in a Vue ref so they survive model swaps and
// can be persisted with the rest of the game state.

export interface ItemDef {
  id: string;
  name: string;
  category: InventoryItem['category'];
  icon: InventoryItem['icon'];
  description: string;
  effect?: string;
}

export const ITEM_DEFS: Record<string, ItemDef> = {
  wood: { id: 'wood', name: 'Wood Log', category: 'materials', icon: 'wood', description: 'Sturdy timber from the countryside trees.' },
  stone: { id: 'stone', name: 'River Stone', category: 'materials', icon: 'stone', description: 'Smooth pebbles from the riverbanks.' },
  flower: { id: 'flower', name: 'Chamomile Flower', category: 'materials', icon: 'flower', description: 'Fragile blossoms from the meadows.' },
  orange: { id: 'orange', name: 'Citrus Fruit', category: 'food', icon: 'orange', description: 'Sweet fruit from the village orchards.', effect: 'The citrus fills you with quiet warmth.' },
  book: { id: 'book', name: 'Traveler Diary', category: 'tools', icon: 'book', description: 'A journal of memories and sketches.' },
  mushroom: { id: 'mushroom', name: 'Forest Mushroom', category: 'food', icon: 'mushroom', description: 'Earthy mushrooms from mossy clearings.', effect: 'You sample a mushroom. It is delicious.' },
  tea: { id: 'tea', name: 'Green Tea Leaves', category: 'food', icon: 'tea', description: 'Tender leaves from the hillside terraces.', effect: 'You brew a cup of green tea and sip slowly.' },
  bamboo: { id: 'bamboo', name: 'Bamboo', category: 'materials', icon: 'bamboo', description: 'Lightweight stalks from the grove.' },
  scroll: { id: 'scroll', name: 'Ancient Scroll', category: 'tools', icon: 'scroll', description: 'Old folk melodies and village tales.' },
  pot: { id: 'pot', name: 'Clay Pot', category: 'materials', icon: 'pot', description: 'A handcrafted ceramic pot.' },
  seed: { id: 'seed', name: 'Sakura Seeds', category: 'tools', icon: 'flower', description: 'A packet of sakura seeds from the village market. Keep them for a sunny patch of soil.' },
  fish: { id: 'fish', name: 'River Fish', category: 'food', icon: 'fish', description: 'A silvery fish from the village stream. The cat would certainly approve.' },
  ore: { id: 'ore', name: 'Iron Ore', category: 'materials', icon: 'stone', description: 'A glittering lump of ore from the village quarry.' },
  'dish-floral-tea': { id: 'dish-floral-tea', name: 'Floral Tea', category: 'food', icon: 'tea', description: 'A calming cup of chamomile and green tea.', effect: 'You sip the floral tea. Warmth spreads through you.' },
  'dish-mushroom-skewer': { id: 'dish-mushroom-skewer', name: 'Mushroom Skewer', category: 'food', icon: 'mushroom', description: 'Roasted mushrooms on a stick.', effect: 'The skewer is hearty and delicious.' },
  'dish-fish-soup': { id: 'dish-fish-soup', name: 'River Fish Soup', category: 'food', icon: 'dish', description: 'A warming bowl of fish and tea.', effect: 'You finish the soup, feeling restored.' },
  'dish-citrus-salad': { id: 'dish-citrus-salad', name: 'Citrus Blossom Salad', category: 'food', icon: 'orange', description: 'Bright orchard fruit and petals.', effect: 'The salad tastes like a sunny afternoon.' },

  // --- Tools the life-sim systems hand the player -------------------------
  fishing_rod: { id: 'fishing_rod', name: 'Bamboo Fishing Rod', category: 'tools', icon: 'rod', description: 'A springy rod with a cork float. Cast it where the water runs deep.' },
  hoe: { id: 'hoe', name: 'Garden Hoe', category: 'tools', icon: 'knife', description: 'Breaks the turf into a seed bed.' },
  watering_can: { id: 'watering_can', name: 'Watering Can', category: 'tools', icon: 'pot', description: 'A dented tin can that holds a morning of rain.' },
  knife: { id: 'knife', name: 'Field Knife', category: 'tools', icon: 'knife', description: 'For cleaning a catch or dressing a hunt.' },

  // --- Seeds ---------------------------------------------------------------
  seed_rice: { id: 'seed_rice', name: 'Paddy Seed', category: 'tools', icon: 'seed', description: 'A paper twist of rice seed from the terraces.' },
  seed_banana: { id: 'seed_banana', name: 'Banana Sucker', category: 'tools', icon: 'seed', description: 'A young banana shoot, ready for damp soil.' },
  seed_chili: { id: 'seed_chili', name: 'Chilli Seed', category: 'tools', icon: 'seed', description: 'Sharp little seeds. They like the sun.' },

  // --- Harvests ------------------------------------------------------------
  rice: { id: 'rice', name: 'Rice Paddy', category: 'food', icon: 'seed', description: 'Golden grain cut from the terrace.', effect: 'You chew a few grains. Warm and sweet.' },
  banana: { id: 'banana', name: 'Banana Bunch', category: 'food', icon: 'orange', description: 'A heavy green bunch from the home garden.', effect: 'The banana is soft and honey-sweet.' },
  chili: { id: 'chili', name: 'Green Chilli', category: 'food', icon: 'flower', description: 'A thin green pod with a bright bite.' },
  vegetable: { id: 'vegetable', name: 'Garden Greens', category: 'food', icon: 'flower', description: 'Leafy greens, still cool from the shade.' },

  // --- Farm animals & hunting ---------------------------------------------
  egg: { id: 'egg', name: 'Hen Egg', category: 'food', icon: 'egg', description: 'Warm from the nesting box.' },
  milk: { id: 'milk', name: 'Fresh Milk', category: 'food', icon: 'milk', description: 'A pail of milk from the morning milking.', effect: 'You drink the milk. It tastes of grass and rain.' },
  wool: { id: 'wool', name: 'Soft Wool', category: 'materials', icon: 'wool', description: 'A tuft combed from a patient goat.' },
  meat: { id: 'meat', name: 'Game Meat', category: 'food', icon: 'meat', description: 'Clean cuts from a hunt. It wants a fire.' },
  feather: { id: 'feather', name: 'Pheasant Feather', category: 'materials', icon: 'wool', description: 'A long barred feather, good for fletching.' },

  // --- Cooking -------------------------------------------------------------
  'dish-grilled-fish': { id: 'dish-grilled-fish', name: 'Banana-Leaf Grilled Fish', category: 'food', icon: 'dish', description: 'River fish steamed in a banana leaf with chilli.', effect: 'The fish is flaking and fragrant. You feel strong again.' },
  'dish-rice-bowl': { id: 'dish-rice-bowl', name: 'Paddy Rice Bowl', category: 'food', icon: 'dish', description: 'New rice, plain and perfect.', effect: 'The rice settles you like a held breath.' },
  'dish-veggie-stew': { id: 'dish-veggie-stew', name: 'Garden Stew', category: 'food', icon: 'dish', description: 'Greens and chilli simmered slowly.', effect: 'The stew warms you through.' },
  'dish-omelette': { id: 'dish-omelette', name: 'Country Omelette', category: 'food', icon: 'dish', description: 'Eggs beaten with wild herbs.', effect: 'A soft, golden omelette. You feel looked after.' },
  'dish-milk-tea': { id: 'dish-milk-tea', name: 'Masala Milk Tea', category: 'food', icon: 'tea', description: 'Tea, milk and a pinch of spice.', effect: 'The tea is sweet and steaming. The day softens.' },
  'dish-meat-skewer': { id: 'dish-meat-skewer', name: 'Hearth Meat Skewer', category: 'food', icon: 'meat', description: 'Game meat roasted over embers with a pinch of salt.', effect: 'The skewer is smoky and deeply satisfying.' },

  // --- Family --------------------------------------------------------------
  ring: { id: 'ring', name: 'Simple Silver Ring', category: 'tools', icon: 'ring', description: 'A plain band. It means something when you offer it.' },
  keepsake: { id: 'keepsake', name: 'Family Keepsake', category: 'materials', icon: 'scroll', description: 'A small thing worth handing down.' },
};

// Each life-sim module owns the items it introduces and registers them once at
// init, so a new crop, catch or dish never means editing this catalogue.
export function registerItems(defs: Record<string, ItemDef>): void {
  Object.assign(ITEM_DEFS, defs);
}

// A traveller's small kit, not a warehouse: gathering something should still
// feel like adding to the pack. The tools are handed over at the start so every
// life-sim verb is playable within a minute of beginning.
const STARTING_COUNTS: Record<string, number> = {
  wood: 2, stone: 1, flower: 2, orange: 1, book: 1,
  mushroom: 1, tea: 2, bamboo: 1, scroll: 1, pot: 1,
  fishing_rod: 1, hoe: 1, watering_can: 1, knife: 1,
  seed_rice: 3, seed_banana: 1, seed_chili: 2,
};

/** Game-side inventory: item counts, collection and consumption. */
export class InventorySystem {  private counts = new Map<string, number>(Object.entries(STARTING_COUNTS));

  add(id: string, amount = 1): boolean {
    if (!ITEM_DEFS[id] || amount <= 0) return false;
    this.counts.set(id, (this.counts.get(id) ?? 0) + amount);
    return true;
  }

  remove(id: string, amount = 1): boolean {
    const have = this.counts.get(id) ?? 0;
    if (have < amount) return false;
    if (have === amount) this.counts.delete(id);
    else this.counts.set(id, have - amount);
    return true;
  }

  has(id: string): boolean {
    return (this.counts.get(id) ?? 0) > 0;
  }

  count(id: string): number {
    return this.counts.get(id) ?? 0;
  }

  /** Snapshot for the UI (only items the player actually carries). */
  list(): InventoryItem[] {
    return Object.values(ITEM_DEFS)
      .filter((def) => this.has(def.id))
      .map((def) => ({ ...def, count: this.count(def.id) }));
  }

  /** Consume one item and return its flavour text, if it is usable. */
  use(id: string): string | null {
    const def = ITEM_DEFS[id];
    if (!def?.effect || !this.has(id)) return null;
    this.remove(id);
    return def.effect;
  }

  serialize(): Record<string, number> {
    return Object.fromEntries(this.counts);
  }

  load(saved: Record<string, number> | undefined): void {
    if (!saved) return;
    this.counts = new Map(
      Object.entries(saved).filter(([id, count]) => ITEM_DEFS[id] && Number.isFinite(count) && count > 0),
    );
  }

  /** Back to the traveller's starting kit (New Journey on a built world). */
  reset(): void {
    this.counts = new Map(Object.entries(STARTING_COUNTS));
  }
}
