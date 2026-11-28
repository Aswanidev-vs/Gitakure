import { describe, it, expect } from 'vitest';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import {
  VILLAGER_NAMES,
  reactionFor,
  friendshipPoints,
  type GiftReaction,
} from '@/game/systems/VillagerPreferences';

// The closed set the gift handler can actually offer (FriendshipSystem.GIFT_ITEMS).
const GIFTABLE = ['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone'] as const;

function reactionsFor(villager: string): GiftReaction[] {
  return GIFTABLE.map((item) => reactionFor(villager, item));
}

describe('VillagerPreferences', () => {
  it('lists the five villagers', () => {
    expect([...VILLAGER_NAMES].sort()).toEqual(['Aoi', 'Devan', 'Haru', 'Hiroshi', 'Yuki']);
  });

  it('gives every villager at least one loved and one disliked giftable item', () => {
    for (const item of GIFTABLE) expect(FriendshipSystem.isGift(item)).toBe(true);
    for (const name of VILLAGER_NAMES) {
      const reactions = reactionsFor(name);
      expect(reactions, `${name} needs a loved item`).toContain('loved');
      expect(reactions, `${name} needs a disliked item`).toContain('disliked');
    }
  });

  it('strictly orders loved > liked > neutral > disliked for every villager', () => {
    for (const name of VILLAGER_NAMES) {
      const points = (reaction: GiftReaction): number => {
        const item = GIFTABLE.find((id) => reactionFor(name, id) === reaction);
        expect(item, `${name} needs a ${reaction} item`).toBeDefined();
        return friendshipPoints(name, item!);
      };
      const loved = points('loved');
      const liked = points('liked');
      const neutral = points('neutral');
      const disliked = points('disliked');
      expect(loved).toBeGreaterThan(liked);
      expect(liked).toBeGreaterThan(neutral);
      expect(neutral).toBeGreaterThan(disliked);
      // A gift the villager merely tolerates must still move the meter.
      expect(neutral).toBe(1);
    }
  });

  it('matches names case-insensitively without treating them as unknown', () => {
    for (const name of VILLAGER_NAMES) {
      for (const item of GIFTABLE) {
        expect(reactionFor(name.toLowerCase(), item)).toBe(reactionFor(name, item));
        expect(reactionFor(name.toUpperCase(), item)).toBe(reactionFor(name, item));
      }
      expect(reactionFor(name.toLowerCase(), 'flower')).not.toBe('neutral');
    }
    // Haru dislikes tea, so a lower-case name still yields a real verdict.
    expect(reactionFor('haru', 'tea')).toBe('disliked');
  });

  it('returns neutral for unknown villagers, unknown items and empty strings', () => {
    const unknownVillager = 'Nobody';
    expect(reactionFor(unknownVillager, 'flower')).toBe('neutral');
    expect(friendshipPoints(unknownVillager, 'flower')).toBe(1);
    expect(reactionFor('Hiroshi', 'book')).toBe('neutral');
    expect(friendshipPoints('Hiroshi', 'book')).toBe(1);
    expect(reactionFor('', '')).toBe('neutral');
    expect(reactionFor('', 'tea')).toBe('neutral');
    expect(reactionFor('Hiroshi', '')).toBe('neutral');
    expect(friendshipPoints('', '')).toBe(1);
    expect(() => reactionFor('constructor', 'tea')).not.toThrow();
    expect(reactionFor('constructor', 'tea')).toBe('neutral');
  });

  it('never gives two villagers the same preference table', () => {
    const profiles = VILLAGER_NAMES.map((name) => JSON.stringify(reactionsFor(name)));
    expect(new Set(profiles).size).toBe(VILLAGER_NAMES.length);
    // Overlap is fine, but each villager must love something of their own.
    const loved = VILLAGER_NAMES.map((name) => GIFTABLE.find((id) => reactionFor(name, id) === 'loved'));
    expect(new Set(loved).size).toBe(VILLAGER_NAMES.length);
  });
});
