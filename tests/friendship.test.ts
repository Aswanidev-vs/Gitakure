import { describe, it, expect } from 'vitest';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';

describe('FriendshipSystem', () => {
  it('accepts giftable items only', () => {
    expect(FriendshipSystem.isGift('flower')).toBe(true);
    expect(FriendshipSystem.isGift('book')).toBe(false);
  });

  it('levels up friendships as gifts are given', () => {
    const f = new FriendshipSystem();
    expect(f.level('Aoi')).toBe('stranger');
    f.gift('Aoi', 'flower');
    expect(f.level('Aoi')).toBe('acquaintance');
    for (let i = 0; i < 3; i++) f.gift('Aoi', 'tea');
    expect(f.level('Aoi')).toBe('friend');
    expect(f.pointsWith('Aoi')).toBe(4);
    expect(f.gift('Aoi', 'book')).toBe(false);
  });

  it('round-trips through serialization', () => {
    const f = new FriendshipSystem();
    f.gift('Haru', 'orange');
    const restored = new FriendshipSystem();
    restored.load(f.serialize());
    expect(restored.pointsWith('Haru')).toBe(1);
  });
});
