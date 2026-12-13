import { describe, it, expect } from 'vitest';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';

describe('FriendshipSystem', () => {
  it('accepts giftable items only', () => {
    expect(FriendshipSystem.isGift('flower')).toBe(true);
    expect(FriendshipSystem.isGift('book')).toBe(false);
  });

  it('levels up on the shared family thresholds (10/25/45/70)', () => {
    const f = new FriendshipSystem();
    expect(f.level('Aoi')).toBe('stranger');
    // One small gift is a beginning, not yet an acquaintance.
    f.gift('Aoi', 'flower', 2);
    expect(f.level('Aoi')).toBe('stranger');
    f.gift('Aoi', 'tea', 8);
    expect(f.level('Aoi')).toBe('acquaintance');
    f.gift('Aoi', 'tea', 15);
    expect(f.level('Aoi')).toBe('friend');
    f.gift('Aoi', 'tea', 20);
    expect(f.level('Aoi')).toBe('close friend');
    f.gift('Aoi', 'tea', 25);
    expect(f.level('Aoi')).toBe('partner');
    expect(f.pointsWith('Aoi')).toBe(70);
    expect(f.gift('Aoi', 'book')).toBe(false);
  });

  it('reset forgets every relationship', () => {
    const f = new FriendshipSystem();
    f.gift('Haru', 'orange', 30);
    f.reset();
    expect(f.pointsWith('Haru')).toBe(0);
    expect(f.level('Haru')).toBe('stranger');
  });

  it('round-trips through serialization', () => {
    const f = new FriendshipSystem();
    f.gift('Haru', 'orange');
    const restored = new FriendshipSystem();
    restored.load(f.serialize());
    expect(restored.pointsWith('Haru')).toBe(1);
  });
});
