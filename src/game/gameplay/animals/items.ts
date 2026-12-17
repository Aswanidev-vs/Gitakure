import { registerItems, type ItemDef } from '@/game/systems/InventorySystem';

// Items this module introduces. The produce (egg, milk, wool) and the hunt's
// meat and feather already live in the shared catalogue; the hide is the one
// this module owns, and it comes off a clean catch.

export const ANIMALS_ITEMS: Record<string, ItemDef> = {
  hide: {
    id: 'hide',
    name: 'Wild Hide',
    category: 'materials',
    icon: 'wool',
    description: 'A hide scraped and pegged out to dry. It wants a long afternoon in the sun.',
  },
};

export function registerAnimalItems(): void {
  registerItems(ANIMALS_ITEMS);
}
