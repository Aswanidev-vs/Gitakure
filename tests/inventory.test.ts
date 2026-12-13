import { describe, it, expect } from 'vitest';
import { InventorySystem, ITEM_DEFS } from '@/game/systems/InventorySystem';

describe('InventorySystem', () => {
  it('adds, counts and removes items', () => {
    const inv = new InventorySystem();
    inv.load({});
    const before = inv.count('stone');
    expect(inv.add('stone', 3)).toBe(true);
    expect(inv.count('stone')).toBe(before + 3);
    expect(inv.remove('stone', 2)).toBe(true);
    expect(inv.count('stone')).toBe(before + 1);
    expect(inv.remove('stone', 999)).toBe(false);
  });

  it('reset restores the traveller\'s starting kit', () => {
    const inv = new InventorySystem();
    inv.load({ flower: 99 });
    inv.reset();
    expect(inv.count('flower')).toBe(2);
    expect(inv.count('seed_rice')).toBe(3);
    expect(inv.has('fishing_rod')).toBe(true);
  });

  it('lists only carried items with their definitions', () => {
    const inv = new InventorySystem();
    inv.load({ flower: 4, unknown: 9 });
    const list = inv.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'flower', name: ITEM_DEFS.flower!.name, count: 4, icon: 'flower' });
  });

  it('consumes usable items and returns flavour text', () => {
    const inv = new InventorySystem();
    inv.load({ orange: 1 });
    const text = inv.use('orange');
    expect(text).toBe(ITEM_DEFS.orange!.effect);
    expect(inv.has('orange')).toBe(false);
    expect(inv.use('wood')).toBeNull();
  });

  it('round-trips through serialization', () => {
    const inv = new InventorySystem();
    inv.load({});
    inv.add('wood', 2);
    const restored = new InventorySystem();
    restored.load(inv.serialize());
    expect(restored.count('wood')).toBe(2);
  });
});
