import { registerItems, type ItemDef } from '@/game/systems/InventorySystem';

// Crops and seed packets the terrace beds introduce.
//
// The three older crops (rice, banana, chilli) already have ids in the shared
// catalogue and are untouched; these four carry the rest of the calendar — two
// from the Kerala side and two from the Japanese side — and are registered once
// at init so the inventory can hold them.

const FARM_ITEMS: Record<string, ItemDef> = {
  seed_tapioca: {
    id: 'seed_tapioca',
    name: 'Tapioca Cuttings',
    category: 'tools',
    icon: 'bamboo',
    description: 'Two knuckles of tapioca stem. They root in ordinary soil.',
  },
  seed_daikon: {
    id: 'seed_daikon',
    name: 'Daikon Seed',
    category: 'tools',
    icon: 'seed',
    description: 'Small brown seed for a cold radish. It likes the turn of the year.',
  },
  seed_soybean: {
    id: 'seed_soybean',
    name: 'Soybean Seed',
    category: 'tools',
    icon: 'seed',
    description: 'Round cream seed from a dry pod. Slow, and worth the wait.',
  },
  seed_persimmon: {
    id: 'seed_persimmon',
    name: 'Persimmon Seed',
    category: 'tools',
    icon: 'seed',
    description: 'A hard dark pip. In time it becomes a small tree.',
  },
  tapioca: {
    id: 'tapioca',
    name: 'Tapioca Root',
    category: 'food',
    icon: 'pot',
    description: 'A brown-skinned root pulled from the bed.',
    effect: 'You peel the tapioca and eat it warm. It settles you like a heavy blanket.',
  },
  daikon: {
    id: 'daikon',
    name: 'Daikon Radish',
    category: 'food',
    icon: 'flower',
    description: 'A long white radish, cold and crisp.',
    effect: 'You grate the daikon and eat it with a little salt. Clean and sharp.',
  },
  soybean: {
    id: 'soybean',
    name: 'Soybean Pods',
    category: 'food',
    icon: 'seed',
    description: 'A handful of dry pods, rattling with beans.',
    effect: 'You shell a few pods. The beans taste of the field.',
  },
  persimmon: {
    id: 'persimmon',
    name: 'Persimmon',
    category: 'food',
    icon: 'orange',
    description: 'A squat orange fruit, sweetest after the first cold night.',
    effect: 'The persimmon slides down soft and honeyed.',
  },
};

export function registerFarmItems(): void {
  registerItems(FARM_ITEMS);
}
