import { describe, it, expect } from 'vitest';
import {
  FEED_ITEMS,
  FOLLOW_RADIUS,
  FOLLOW_SECONDS,
  FLEE_RADIUS,
  HUNT_HOLD_SECONDS,
  HUNT_RANGE,
  HUNT_YIELDS,
  MAX_AFFECTION,
  PRODUCT_AFFECTION,
  PRODUCT_ITEM,
  PRODUCT_SECONDS,
  WILD_CALM_SECONDS,
  WILD_DASH_SECONDS,
  WILD_FLEE_RADIUS,
  WILD_FLIGHT_RADIUS,
  WILD_RESPAWN_SECONDS,
  affectionAfterFeed,
  affectionAfterPet,
  affectionHearts,
  animalLabel,
  canHunt,
  clampAffection,
  compassWord,
  describeYield,
  huntYield,
  impliedAction,
  moodFor,
  nextAnimalState,
  nextWildState,
  productReady,
  stepToward,
} from '@/game/gameplay/animals/rules';

// Everything below is pure: no renderer, no scene, no clock. The two systems
// wire these rules to meshes; this file pins the rules themselves.

describe('affection', () => {
  it('feeds one point at a time and petting half a point', () => {
    expect(affectionAfterFeed(0)).toBe(1);
    expect(affectionAfterFeed(1)).toBe(2);
    expect(affectionAfterPet(0)).toBe(0.5);
    expect(affectionAfterPet(1.5)).toBe(2);
  });

  it('never leaves the 0..MAX range, even with junk input', () => {
    expect(affectionAfterFeed(MAX_AFFECTION)).toBe(MAX_AFFECTION);
    expect(affectionAfterPet(MAX_AFFECTION - 0.25)).toBe(MAX_AFFECTION);
    expect(clampAffection(-3)).toBe(0);
    expect(clampAffection(Number.NaN)).toBe(0);
    // Non-finite counts as junk rather than "very loved".
    expect(clampAffection(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('draws five heart slots with half steps', () => {
    expect(affectionHearts(0)).toEqual(['none', 'none', 'none', 'none', 'none']);
    expect(affectionHearts(0.5)).toEqual(['half', 'none', 'none', 'none', 'none']);
    expect(affectionHearts(2)).toEqual(['full', 'full', 'none', 'none', 'none']);
    expect(affectionHearts(2.5)).toEqual(['full', 'full', 'half', 'none', 'none']);
    expect(affectionHearts(MAX_AFFECTION)).toHaveLength(MAX_AFFECTION);
    expect(affectionHearts(MAX_AFFECTION).every((slot) => slot === 'full')).toBe(true);
  });
});

describe('nextAnimalState', () => {
  const calm = { distance: 8, sprinting: false, followLeft: 0 };

  it('keeps the ambient wander/graze cycle when nothing is happening', () => {
    expect(nextAnimalState('wander', calm)).toBe('wander');
    expect(nextAnimalState('graze', calm)).toBe('graze');
  });

  it('flees from a sprinting player inside the flee radius', () => {
    expect(nextAnimalState('wander', { ...calm, distance: FLEE_RADIUS, sprinting: true })).toBe('flee');
    expect(nextAnimalState('graze', { ...calm, distance: 1, sprinting: true })).toBe('flee');
    // Sprinting far away is not a threat.
    expect(nextAnimalState('wander', { ...calm, distance: FLEE_RADIUS + 0.1, sprinting: true })).toBe('wander');
  });

  it('calms down to wandering once the player stops running', () => {
    expect(nextAnimalState('flee', { ...calm, distance: 1, sprinting: false })).toBe('wander');
    expect(nextAnimalState('flee', { ...calm, distance: 9, sprinting: false })).toBe('wander');
  });

  it('follows only during the feed window and only inside reach', () => {
    const fed = { distance: 1.4, sprinting: false, followLeft: FOLLOW_SECONDS };
    expect(nextAnimalState('wander', fed)).toBe('follow');
    expect(nextAnimalState('graze', fed)).toBe('follow');
    expect(nextAnimalState('wander', { ...fed, distance: FOLLOW_RADIUS + 0.5 })).toBe('wander');
    // The petting clock ran out.
    expect(nextAnimalState('follow', { ...fed, followLeft: 0 })).toBe('wander');
  });

  it('lets a sprinting player override an active follow window', () => {
    const senses = { distance: 2, sprinting: true, followLeft: 12 };
    expect(nextAnimalState('follow', senses)).toBe('flee');
  });
});

describe('produce timers', () => {
  it('gates every product behind affection', () => {
    for (const [, seconds] of Object.entries(PRODUCT_SECONDS)) {
      expect(productReady('chicken', PRODUCT_AFFECTION - 0.5, seconds + 50)).toBe(false);
      expect(productReady('chicken', PRODUCT_AFFECTION, seconds + 50)).toBe(true);
    }
  });

  it('uses the per-animal intervals', () => {
    expect(PRODUCT_SECONDS.chicken).toBe(90);
    expect(PRODUCT_SECONDS.goat).toBe(120);
    expect(PRODUCT_SECONDS.cow).toBe(150);
    expect(productReady('chicken', 2, 89)).toBe(false);
    expect(productReady('chicken', 2, 90)).toBe(true);
    expect(productReady('goat', 2, 119)).toBe(false);
    expect(productReady('goat', 2, 120)).toBe(true);
    expect(productReady('cow', 2, 149)).toBe(false);
    expect(productReady('cow', 2, 150)).toBe(true);
  });

  it('maps each animal to its product', () => {
    expect(PRODUCT_ITEM).toEqual({ chicken: 'egg', goat: 'wool', cow: 'milk' });
    expect(productReady('chicken', 5, Number.NaN)).toBe(false);
  });
});

describe('prompts and mood', () => {
  it('changes the interaction label with readiness', () => {
    expect(animalLabel('chicken', false)).toBe('Feed the hen');
    expect(animalLabel('chicken', true)).toBe('Collect an egg');
    expect(animalLabel('goat', false)).toBe('Pet the goat');
    expect(animalLabel('cow', true)).toBe('Milk the cow');
  });

  it('picks the verb behind that label', () => {
    expect(impliedAction('chicken', true, false)).toBe('collect');
    expect(impliedAction('chicken', false, true)).toBe('feed');
    expect(impliedAction('chicken', false, false)).toBe('pet');
    expect(impliedAction('goat', false, true)).toBe('pet');
  });

  it('reads a mood off affection and state', () => {
    expect(moodFor(0, 'wander')).toBe('settled');
    expect(moodFor(0.5, 'wander')).toBe('curious');
    expect(moodFor(2, 'wander')).toBe('content');
    expect(moodFor(4.5, 'wander')).toBe('fond');
    expect(moodFor(5, 'flee')).toBe('wary');
  });

  it('keeps the feed list to the two quiet items', () => {
    expect([...FEED_ITEMS]).toEqual(['vegetable', 'seed_rice']);
  });
});

describe('hunting', () => {
  it('yields the documented cuts', () => {
    expect(huntYield('deer')).toEqual({ meat: 2, feather: 1 });
    expect(huntYield('boar')).toEqual({ meat: 3 });
    expect(huntYield('pheasant')).toEqual({ feather: 2, meat: 1 });
  });

  it('hands back a copy, so callers cannot poison the table', () => {
    const yields = huntYield('boar');
    yields.meat = 99;
    expect(HUNT_YIELDS.boar.meat).toBe(3);
    expect(huntYield('deer')).not.toBe(HUNT_YIELDS.deer);
  });

  it('needs a knife and a short reach', () => {
    expect(canHunt(true, HUNT_RANGE)).toBe(true);
    expect(canHunt(true, HUNT_RANGE + 0.1)).toBe(false);
    expect(canHunt(false, 0.5)).toBe(false);
    expect(canHunt(true, Number.NaN)).toBe(false);
  });

  it('keeps the hold and respawn windows as specified', () => {
    expect(HUNT_HOLD_SECONDS).toBe(2.6);
    expect(WILD_RESPAWN_SECONDS).toBe(120);
  });

  it('describes the yield in plain words', () => {
    expect(describeYield({ meat: 2, feather: 1 })).toBe('2 game meat and 1 feather');
    expect(describeYield({ meat: 3 })).toBe('3 game meat');
    expect(describeYield({})).toBe('nothing');
  });

  it('points at the sign', () => {
    expect(compassWord(0, 5)).toBe('north');
    expect(compassWord(5, 0)).toBe('east');
    expect(compassWord(0, -5)).toBe('south');
    expect(compassWord(-5, 0)).toBe('west');
    expect(compassWord(0, 0)).toBe('here');
  });
});

describe('nextWildState', () => {
  const fresh = { distance: 30, spent: false };

  it('bolts inside the flee radius and settles outside it', () => {
    expect(nextWildState('wander', { distance: WILD_FLEE_RADIUS, spent: false })).toBe('flee');
    expect(nextWildState('rest', { distance: 1, spent: false })).toBe('flee');
    expect(nextWildState('flee', fresh)).toBe('wander');
    expect(nextWildState('wander', fresh)).toBe('wander');
  });

  it('keeps running past the radius that startled it, but not forever', () => {
    const chasing = { distance: WILD_FLEE_RADIUS + 2, spent: false };
    expect(nextWildState('flee', chasing)).toBe('flee');
    expect(nextWildState('wander', chasing)).toBe('wander');
    expect(nextWildState('flee', { distance: WILD_FLIGHT_RADIUS, spent: false })).toBe('flee');
    expect(nextWildState('flee', { distance: WILD_FLIGHT_RADIUS + 0.1, spent: false })).toBe('wander');
  });

  it('stands still while it is out of breath, so the hold can happen', () => {
    expect(nextWildState('flee', { distance: 3, spent: true })).toBe('rest');
    expect(nextWildState('wander', { distance: 1, spent: true })).toBe('wander');
    expect(WILD_DASH_SECONDS).toBe(6);
    expect(WILD_CALM_SECONDS).toBe(8);
    expect(WILD_CALM_SECONDS).toBeGreaterThanOrEqual(HUNT_HOLD_SECONDS);
  });
});

describe('steering', () => {
  it('takes a clamped step toward the target', () => {
    expect(stepToward({ x: 0, z: 0 }, { x: 10, z: 0 }, 2, 1)).toEqual({ x: 2, z: 0 });
    expect(stepToward({ x: 0, z: 0 }, { x: 0, z: 10 }, 4, 0.5)).toEqual({ x: 0, z: 2 });
  });

  it('never overshoots the target', () => {
    expect(stepToward({ x: 0, z: 0 }, { x: 1, z: 0 }, 100, 1)).toEqual({ x: 1, z: 0 });
  });

  it('holds still at the arrival radius, at zero speed, or on the spot', () => {
    expect(stepToward({ x: 0, z: 0 }, { x: 0.2, z: 0 }, 3, 1, 0.5)).toEqual({ x: 0, z: 0 });
    expect(stepToward({ x: 1, z: 1 }, { x: 5, z: 5 }, 0, 1)).toEqual({ x: 1, z: 1 });
    expect(stepToward({ x: 2, z: 2 }, { x: 2, z: 2 }, 3, 1)).toEqual({ x: 2, z: 2 });
  });
});
