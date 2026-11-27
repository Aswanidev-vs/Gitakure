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
  energy?: number;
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
  seed: { id: 'seed', name: 'Sakura Seeds', category: 'tools', icon: 'flower', description: 'A packet of seeds from the village market. Plant them in the farm plot.', effect: 'You plant the seeds in the tilled earth.' },
  fish: { id: 'fish', name: 'River Fish', category: 'food', icon: 'fish', description: 'A silvery fish from the village stream.', effect: 'You cook the fish over the campfire. Delicious.' },
  ore: { id: 'ore', name: 'Iron Ore', category: 'materials', icon: 'stone', description: 'A glittering lump of ore from the village quarry.' },
  'dish-floral-tea': { id: 'dish-floral-tea', name: 'Floral Tea', category: 'food', icon: 'tea', description: 'A calming cup of chamomile and green tea.', effect: 'You sip the floral tea. Warmth spreads through you.', energy: 20 },
  'dish-mushroom-skewer': { id: 'dish-mushroom-skewer', name: 'Mushroom Skewer', category: 'food', icon: 'mushroom', description: 'Roasted mushrooms on a stick.', effect: 'The skewer is hearty and delicious.', energy: 30 },
  'dish-fish-soup': { id: 'dish-fish-soup', name: 'River Fish Soup', category: 'food', icon: 'fish', description: 'A warming bowl of fish and tea.', effect: 'You finish the soup, feeling restored.', energy: 40 },
  'dish-citrus-salad': { id: 'dish-citrus-salad', name: 'Citrus Blossom Salad', category: 'food', icon: 'orange', description: 'Bright orchard fruit and petals.', effect: 'The salad tastes like a sunny afternoon.', energy: 25 },
};

export const ENERGY_BY_ITEM: Record<string, number> = Object.fromEntries(
  Object.values(ITEM_DEFS).filter((d) => d.energy).map((d) => [d.id, d.energy!]),
);

const STARTING_COUNTS: Record<string, number> = {
  wood: 12, stone: 8, flower: 25, orange: 6, book: 1,
  mushroom: 8, tea: 14, bamboo: 3, scroll: 2, pot: 1,
};

/** Game-side inventory: item counts, collection and consumption. */
export class InventorySystem {
  private counts = new Map<string, number>(Object.entries(STARTING_COUNTS));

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
}
