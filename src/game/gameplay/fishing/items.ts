import { registerItems, type ItemDef } from '@/game/systems/InventorySystem';

// The catches worth carrying whole rather than as one more "River Fish".
//
// Every landing already yields the pantry `fish`, so cooking is never gated on
// a species. These are the three the countryside would name: a pearl spot, a
// snakehead and a trout. They come only out of the water — no stall sells them
// — and they can be eaten straight from the pack like any other food.

export const FISHING_ITEM_DEFS: Record<string, ItemDef> = {
  fish_karimeen: {
    id: 'fish_karimeen',
    name: 'Pearl Spot',
    category: 'food',
    icon: 'fish',
    description: 'A backwater karimeen, dark-banded and firm. The best eating in the village.',
    effect: 'You eat the pearl spot. It is sweet and clean, and the bones are few.',
  },
  fish_varal: {
    id: 'fish_varal',
    name: 'Snakehead',
    category: 'food',
    icon: 'fish',
    description: 'A varal out of the weedy creek. It fought the whole way in.',
    effect: 'The snakehead is firm and mild. It would have been better in a curry.',
  },
  fish_trout: {
    id: 'fish_trout',
    name: 'River Trout',
    category: 'food',
    icon: 'fish',
    description: 'Cold, quick water only. A speckled back and a pink flank.',
    effect: 'You eat the trout. It tastes of the cold water it came from.',
  },
};

/** Called once per init, so a rebuilt world still knows every catch. */
export function registerFishingItems(): void {
  registerItems(FISHING_ITEM_DEFS);
}
