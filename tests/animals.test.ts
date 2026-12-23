import { describe, it, expect } from 'vitest';
import {
  CATCH_MAX,
  CATCH_MIN,
  FEED_ITEMS,
  FLEE_RADIUS,
  FOLLOW_RADIUS,
  FOLLOW_SECONDS,
  FORAGE_FLOOR,
  HUNGRY_BELOW,
  HUNT_HOLD_SECONDS,
  HUNT_RANGE,
  HUNT_THANKS,
  HUNT_YIELDS,
  MAX_TRUST,
  MIN_POPULATION,
  PRODUCE_ITEM,
  SEASON_DENSITY,
  SMELL_RADIUS,
  SOUND_RADIUS,
  SPRINT_SPEED,
  TRUST_FOR_DAILY,
  WILD_CALM_SECONDS,
  WILD_DASH_SECONDS,
  WILD_KINDS,
  WILD_SOFT_CAP,
  animalLabel,
  awarenessRadius,
  canHunt,
  catchChance,
  clampTrust,
  compassWord,
  dayPhase,
  describeYield,
  doingWord,
  farmWord,
  fullnessAfterFeed,
  huntYield,
  impliedAction,
  nestLabel,
  nextAnimalState,
  nextDayCare,
  nextWildState,
  playerNoise,
  produceIntervalDays,
  produceReady,
  productForDay,
  replenishPopulation,
  resolveCatch,
  routineFor,
  seasonalCap,
  seasonalLine,
  signWord,
  stepToward,
  trustAfterFeed,
  trustAfterPet,
  wildDoing,
  windCarry,
  windPhrase,
  windVector,
} from '@/game/gameplay/animals/rules';

// Everything below is pure: no renderer, no scene, no clock. The two systems
// wire these rules to meshes; this file pins the rules themselves.

describe('the day', () => {
  it('names the hour off the day fraction', () => {
    expect(dayPhase(0)).toBe('night');
    expect(dayPhase(0.19)).toBe('night');
    expect(dayPhase(0.2)).toBe('dawn');
    expect(dayPhase(0.29)).toBe('dawn');
    expect(dayPhase(0.3)).toBe('morning');
    expect(dayPhase(0.44)).toBe('morning');
    expect(dayPhase(0.45)).toBe('midday');
    expect(dayPhase(0.57)).toBe('midday');
    expect(dayPhase(0.58)).toBe('afternoon');
    expect(dayPhase(0.71)).toBe('afternoon');
    expect(dayPhase(0.72)).toBe('dusk');
    expect(dayPhase(0.81)).toBe('dusk');
    expect(dayPhase(0.82)).toBe('night');
  });

  it('wraps past midnight and survives junk', () => {
    expect(dayPhase(1)).toBe('night');
    expect(dayPhase(1.25)).toBe('dawn');
    expect(dayPhase(-0.1)).toBe('night');
    expect(dayPhase(Number.NaN)).toBe('morning');
  });

  it('sends the pen out to graze by day, to the trough at noon, in at dusk', () => {
    expect(routineFor('dawn')).toBe('graze');
    expect(routineFor('morning')).toBe('graze');
    expect(routineFor('midday')).toBe('drink');
    expect(routineFor('afternoon')).toBe('graze');
    expect(routineFor('dusk')).toBe('shelter');
    expect(routineFor('night')).toBe('rest');
  });
});

describe('nextAnimalState', () => {
  const calm = { distance: 8, sprinting: false, followLeft: 0, phase: 'morning' as const };

  it('keeps the graze and wander cycle the pen is already in', () => {
    expect(nextAnimalState('graze', calm)).toBe('graze');
    expect(nextAnimalState('wander', calm)).toBe('wander');
  });

  it('pulls the routine back when the hour turns', () => {
    expect(nextAnimalState('graze', { ...calm, phase: 'midday' })).toBe('drink');
    expect(nextAnimalState('graze', { ...calm, phase: 'dusk' })).toBe('shelter');
    expect(nextAnimalState('graze', { ...calm, phase: 'night' })).toBe('rest');
    expect(nextAnimalState('drink', { ...calm, phase: 'afternoon' })).toBe('graze');
    expect(nextAnimalState('rest', { ...calm, phase: 'dawn' })).toBe('graze');
  });

  it('flees from a running player inside the flee radius', () => {
    expect(nextAnimalState('wander', { ...calm, distance: FLEE_RADIUS, sprinting: true })).toBe('flee');
    expect(nextAnimalState('graze', { ...calm, distance: 1, sprinting: true })).toBe('flee');
    // Running far away is not a threat.
    expect(nextAnimalState('wander', { ...calm, distance: FLEE_RADIUS + 0.1, sprinting: true })).toBe('wander');
    expect(SPRINT_SPEED).toBeLessThan(6);
  });

  it('settles back into the hour once the running stops', () => {
    expect(nextAnimalState('flee', { ...calm, distance: 1 })).toBe('graze');
    expect(nextAnimalState('flee', { ...calm, distance: 9, phase: 'night' })).toBe('rest');
  });

  it('follows only during the feed window and only inside reach', () => {
    const fed = { ...calm, distance: 1.4, followLeft: FOLLOW_SECONDS };
    expect(nextAnimalState('wander', fed)).toBe('follow');
    expect(nextAnimalState('graze', fed)).toBe('follow');
    expect(nextAnimalState('wander', { ...fed, distance: FOLLOW_RADIUS + 0.5 })).toBe('wander');
    // The feed window ran out.
    expect(nextAnimalState('follow', { ...fed, followLeft: 0 })).toBe('graze');
  });

  it('lets a running player override an active follow window', () => {
    const senses = { ...calm, distance: 2, sprinting: true, followLeft: 12 };
    expect(nextAnimalState('follow', senses)).toBe('flee');
  });
});

describe('care over the days', () => {
  it('puts grazing back and bills a missed offering', () => {
    const fed = nextDayCare({ fullness: 0.5, trust: 2, fed: true, grazed: true });
    expect(fed.fullness).toBeCloseTo(0.55, 5);
    expect(fed.trust).toBe(2);
    expect(fed.fed).toBe(false);
    expect(fed.grazed).toBe(false);

    const missed = nextDayCare({ fullness: 0.5, trust: 2, fed: false, grazed: true });
    expect(missed.fullness).toBeCloseTo(FORAGE_FLOOR, 5);
    expect(missed.trust).toBeLessThan(2);
  });

  it('floors an animal at the forage floor instead of ever emptying it', () => {
    let care = { fullness: 0.8, trust: 0, fed: false, grazed: true };
    for (let day = 0; day < 30; day++) care = nextDayCare(care);
    expect(care.fullness).toBeCloseTo(FORAGE_FLOOR, 5);
    expect(care.fullness).toBeGreaterThan(0);
    expect(care.trust).toBe(0);
  });

  it('never drifts outside the range, even fed every day', () => {
    let care = { fullness: 1, trust: MAX_TRUST, fed: true, grazed: true };
    for (let day = 0; day < 10; day++) {
      // A kept animal takes an offering and gets out on the grass every day;
      // AnimalSystem re-derives those two flags from its day stamps each night.
      care = { ...nextDayCare(care), fed: true, grazed: true };
    }
    expect(care.fullness).toBeLessThanOrEqual(1);
    expect(care.fullness).toBeGreaterThan(0);
    expect(care.trust).toBe(MAX_TRUST);
  });

  it('feeds fullness by the offering and trust once a day', () => {
    expect(fullnessAfterFeed(0.2, 'vegetable')).toBeCloseTo(0.8, 5);
    expect(fullnessAfterFeed(0.9, 'rice')).toBe(1);
    expect(fullnessAfterFeed(0.2, 'stone')).toBeCloseTo(0.2, 5);
    expect(fullnessAfterFeed(Number.NaN, 'rice')).toBeCloseTo(0.7, 5);

    expect(trustAfterFeed(0, false)).toBe(1);
    expect(trustAfterFeed(3, true)).toBe(3);
    expect(trustAfterFeed(MAX_TRUST, false)).toBe(MAX_TRUST);
    expect(trustAfterPet(0)).toBe(0.25);
    expect(trustAfterPet(MAX_TRUST)).toBe(MAX_TRUST);
  });

  it('never leaves the trust range, even with junk input', () => {
    expect(clampTrust(-3)).toBe(0);
    expect(clampTrust(Number.NaN)).toBe(0);
    // Non-finite counts as junk rather than "very loved".
    expect(clampTrust(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampTrust(99)).toBe(MAX_TRUST);
  });

  it('keeps the feed list to the three quiet items', () => {
    expect([...FEED_ITEMS]).toEqual(['vegetable', 'seed_rice', 'rice']);
  });
});

describe('produce cadence', () => {
  it('runs daily when kept and stretches under neglect, never stopping', () => {
    expect(produceIntervalDays(1, MAX_TRUST)).toBe(1);
    expect(produceIntervalDays(1, TRUST_FOR_DAILY - 1)).toBe(2);
    expect(produceIntervalDays(HUNGRY_BELOW - 0.1, MAX_TRUST)).toBe(2);
    expect(produceIntervalDays(HUNGRY_BELOW - 0.1, 0)).toBe(3);
    // Exactly on the boundaries is still kept.
    expect(produceIntervalDays(HUNGRY_BELOW, TRUST_FOR_DAILY)).toBe(1);
  });

  it('gates the product on the day count for today’s care', () => {
    expect(produceReady(2, 1, 1, MAX_TRUST)).toBe(true);
    expect(produceReady(1, 1, 1, MAX_TRUST)).toBe(false);
    // Hungry and untrusted: three days, but it still comes.
    expect(produceReady(3, 1, 0.2, 0)).toBe(false);
    expect(produceReady(4, 1, 0.2, 0)).toBe(true);
    expect(produceReady(Number.NaN, 1, 1, MAX_TRUST)).toBe(false);
    expect(produceReady(2, Number.NaN, 1, MAX_TRUST)).toBe(false);
  });

  it('gives a hen eggs, a cow milk and a goat both by the day', () => {
    expect(PRODUCE_ITEM).toEqual({ chicken: 'egg', goat: 'milk', cow: 'milk', sheep: 'wool', duck: 'egg' });
    expect(productForDay('chicken', 2)).toBe('egg');
    expect(productForDay('cow', 3)).toBe('milk');
    expect(productForDay('goat', 2)).toBe('wool');
    expect(productForDay('goat', 3)).toBe('milk');
    expect(productForDay('goat', 4)).toBe('wool');
    expect(productForDay('goat', -2)).toBe('wool');
  });

  it('words every animal as Hungry, Content or In milk', () => {
    expect(farmWord('cow', 0.3, false)).toBe('Hungry');
    expect(farmWord('cow', 0.3, true)).toBe('Hungry');
    expect(farmWord('cow', 0.8, true)).toBe('In milk');
    expect(farmWord('goat', 0.5, true)).toBe('In milk');
    expect(farmWord('chicken', 0.8, true)).toBe('Content');
    expect(farmWord('chicken', 0.5, false)).toBe('Content');
    expect(farmWord('cow', Number.NaN, false)).toBe('Hungry');
  });
});

describe('prompts at the pen', () => {
  it('names the verb an animal is ready for', () => {
    expect(animalLabel('chicken', null)).toBe('Feed the hen');
    expect(animalLabel('chicken', 'egg')).toBe('Feed the hen');
    expect(animalLabel('cow', null)).toBe('Feed the cow');
    expect(animalLabel('cow', 'milk')).toBe('Milk the cow');
    expect(animalLabel('goat', 'milk')).toBe('Milk the goat');
    expect(animalLabel('goat', 'wool')).toBe('Comb the goat');
    expect(animalLabel('goat', null)).toBe('Feed the goat');
  });

  it('counts the eggs in the nesting box', () => {
    expect(nestLabel(0)).toBe('Look in the nesting box');
    expect(nestLabel(1)).toBe('Collect one egg');
    expect(nestLabel(2)).toBe('Collect the eggs (2)');
    expect(nestLabel(Number.NaN)).toBe('Look in the nesting box');
  });

  it('picks the verb behind the label when the player just presses interact', () => {
    expect(impliedAction('cow', true, false)).toBe('collect');
    expect(impliedAction('goat', true, true)).toBe('collect');
    // A hen's egg is lifted from the nest, so the hen keeps the feeding verb.
    expect(impliedAction('chicken', true, true)).toBe('feed');
    expect(impliedAction('cow', false, true)).toBe('feed');
    expect(impliedAction('cow', false, false)).toBe('pet');
  });

  it('puts every routine state into words', () => {
    expect(doingWord('graze')).toBe('grazing');
    expect(doingWord('drink')).toBe('at the trough');
    expect(doingWord('rest')).toBe('under the eave');
    expect(doingWord('flee')).toBe('startled');
  });
});

describe('scent, sound and wind', () => {
  it('turns noise up with speed and leaves a standing player silent', () => {
    expect(playerNoise(0)).toBe(0);
    expect(playerNoise(0.2)).toBe(0);
    expect(playerNoise(3.2)).toBeCloseTo(0.533, 2);
    expect(playerNoise(6)).toBe(1);
    expect(playerNoise(12)).toBe(1);
    expect(playerNoise(Number.NaN)).toBe(0);
  });

  it('keeps the day’s wind a unit vector that turns with the hour', () => {
    const a = windVector(1, 0.3);
    expect(Math.hypot(a.x, a.z)).toBeCloseTo(1, 6);
    const b = windVector(1, 0.45);
    expect(Math.hypot(b.x, b.z)).toBeCloseTo(1, 6);
    expect(b.x === a.x && b.z === a.z).toBe(false);
    const junk = windVector(Number.NaN, Number.NaN);
    expect(Math.hypot(junk.x, junk.z)).toBeCloseTo(1, 6);
  });

  it('reads the wind as carrying to the animal, back at you, or across', () => {
    const player = { x: 0, z: 0 };
    const animal = { x: 0, z: 5 };
    expect(windCarry(player, animal, { x: 0, z: 1 })).toBeCloseTo(1, 6);
    expect(windCarry(player, animal, { x: 0, z: -1 })).toBeCloseTo(-1, 6);
    expect(windCarry(player, animal, { x: 1, z: 0 })).toBeCloseTo(0, 6);
    expect(windCarry(player, player, { x: 1, z: 0 })).toBe(0);
    expect(windCarry(player, animal, { x: 0, z: 0 })).toBe(0);
    expect(windPhrase(0.8)).toBe('your scent carries to it');
    expect(windPhrase(-0.8)).toBe('the wind is in your favour');
    expect(windPhrase(0)).toBe('the wind crosses you');
  });

  it('widens the awareness radius with noise and with a following wind', () => {
    expect(awarenessRadius('hare', 0, 0)).toBe(SMELL_RADIUS.hare);
    expect(awarenessRadius('hare', 1, -1)).toBe(SMELL_RADIUS.hare + SOUND_RADIUS.hare);
    expect(awarenessRadius('hare', 0, 1)).toBeCloseTo(SMELL_RADIUS.hare * 1.6, 6);
    expect(awarenessRadius('deer', 0, 0)).toBe(SMELL_RADIUS.deer);
    // A scent blown at you is no wider than still air.
    expect(awarenessRadius('hare', 0, -0.5)).toBe(SMELL_RADIUS.hare);
    expect(awarenessRadius('hare', 0, 9)).toBe(awarenessRadius('hare', 0, 1));
  });
});

describe('nextWildState', () => {
  // A hare with a still player and a crosswind: scent only, seven paces.
  const still = { noise: 0, carry: 0, winded: false };

  it('stays about its business outside its own senses', () => {
    expect(nextWildState('graze', { ...still, distance: 9 }, 'hare')).toBe('graze');
    expect(nextWildState('rest', { ...still, distance: 40 }, 'hare')).toBe('rest');
  });

  it('puts its head up when it first catches you, before it bolts', () => {
    expect(nextWildState('graze', { ...still, distance: 6 }, 'hare')).toBe('alert');
    expect(nextWildState('graze', { ...still, distance: 3.6 }, 'hare')).toBe('alert');
    expect(nextWildState('alert', { ...still, distance: 20 }, 'hare')).toBe('graze');
  });

  it('bolts at half its awareness radius and keeps running under the chase', () => {
    expect(nextWildState('graze', { ...still, distance: 3.5 }, 'hare')).toBe('flee');
    expect(nextWildState('alert', { ...still, distance: 1 }, 'hare')).toBe('flee');
    // Nine paces still keeps it going, twelve lets it settle.
    expect(nextWildState('flee', { ...still, distance: 9 }, 'hare')).toBe('flee');
    expect(nextWildState('flee', { ...still, distance: 12 }, 'hare')).toBe('graze');
  });

  it('notices a louder or smellier player from further off', () => {
    const running = { distance: 11, noise: 1, carry: 0, winded: false };
    expect(nextWildState('graze', running, 'hare')).toBe('alert');
    const upwind = { distance: 10, noise: 0, carry: 1, winded: false };
    expect(nextWildState('graze', upwind, 'hare')).toBe('alert');
    // The same ten paces with a crosswind is beyond a hare's nose.
    expect(nextWildState('graze', { ...upwind, carry: 0 }, 'hare')).toBe('graze');
  });

  it('stands winded, then settles, so the hold can happen', () => {
    expect(nextWildState('flee', { ...still, winded: true, distance: 3 }, 'deer')).toBe('winded');
    expect(nextWildState('graze', { ...still, winded: true, distance: 1 }, 'deer')).toBe('graze');
    expect(nextWildState('winded', { ...still, winded: false, distance: 30 }, 'deer')).toBe('rest');
    expect(WILD_DASH_SECONDS).toBe(6);
    expect(WILD_CALM_SECONDS).toBe(8);
    expect(WILD_CALM_SECONDS).toBeGreaterThanOrEqual(HUNT_HOLD_SECONDS);
  });

  it('leaves the state alone when the distance is junk', () => {
    expect(nextWildState('rest', { ...still, distance: Number.NaN }, 'hare')).toBe('rest');
  });

  it('puts every wild state into words', () => {
    expect(wildDoing('graze')).toBe('grazing');
    expect(wildDoing('alert')).toBe('head up');
    expect(wildDoing('flee')).toBe('moving off');
    expect(wildDoing('winded')).toBe('blown');
  });
});

describe('the clean catch', () => {
  const base = { kind: 'hare' as const, distance: 0, noise: 0, carry: 0, state: 'graze' as const };

  it('is never a certainty and never hopeless inside reach', () => {
    const best = catchChance({ ...base, distance: 0.05, noise: 0, carry: -1, state: 'winded' });
    expect(best).toBeLessThanOrEqual(CATCH_MAX);
    expect(best).toBeGreaterThan(0);
    const worst = catchChance({ ...base, distance: HUNT_RANGE, noise: 1, carry: 1, state: 'flee' });
    expect(worst).toBeGreaterThanOrEqual(CATCH_MIN);
    expect(worst).toBeLessThan(best);
  });

  it('is zero out of reach and junk-safe', () => {
    expect(catchChance({ ...base, distance: HUNT_RANGE + 0.01 })).toBe(0);
    expect(catchChance({ ...base, distance: Number.NaN })).toBe(0);
  });

  it('falls off with distance, noise and a carried scent', () => {
    const close = catchChance({ ...base, distance: 0.2 });
    const far = catchChance({ ...base, distance: 1.8 });
    expect(far).toBeLessThan(close);
    expect(catchChance({ ...base, noise: 1 })).toBeLessThan(catchChance({ ...base, noise: 0 }));
    expect(catchChance({ ...base, carry: 1 })).toBeLessThan(catchChance({ ...base, carry: 0 }));
    // A scent blown back at you is no penalty at all.
    expect(catchChance({ ...base, carry: -1 })).toBe(catchChance({ ...base, carry: 0 }));
  });

  it('is worse against an animal that has noticed you', () => {
    const grazing = catchChance({ ...base, state: 'graze' });
    expect(catchChance({ ...base, state: 'rest' })).toBe(grazing);
    expect(catchChance({ ...base, state: 'alert' })).toBeLessThan(grazing);
    expect(catchChance({ ...base, state: 'flee' })).toBeLessThan(catchChance({ ...base, state: 'alert' }));
    expect(catchChance({ ...base, state: 'winded' })).toBeGreaterThan(grazing);
  });

  it('reads the species: a deer is harder than a hare', () => {
    expect(catchChance(base)).toBeCloseTo(0.55, 2);
    expect(catchChance({ ...base, kind: 'pheasant' })).toBeCloseTo(0.5, 2);
    expect(catchChance({ ...base, kind: 'deer' })).toBeCloseTo(0.3, 2);
    expect(catchChance({ ...base, kind: 'deer' })).toBeLessThan(catchChance(base));
  });

  it('resolves on one roll and refuses junk rolls', () => {
    expect(resolveCatch(0.05, 0.2)).toBe(true);
    expect(resolveCatch(0.19, 0.2)).toBe(true);
    expect(resolveCatch(0.2, 0.2)).toBe(false);
    expect(resolveCatch(0.99, 0.2)).toBe(false);
    expect(resolveCatch(Number.NaN, 0.5)).toBe(false);
    expect(resolveCatch(0.1, Number.NaN)).toBe(false);
  });
});

describe('what a catch gives', () => {
  it('yields meat, feather and hide', () => {
    expect(huntYield('hare')).toEqual({ meat: 1, hide: 1 });
    expect(huntYield('pheasant')).toEqual({ meat: 1, feather: 2 });
    expect(huntYield('deer')).toEqual({ meat: 2, hide: 2 });
  });

  it('hands back a copy, so callers cannot poison the table', () => {
    const yields = huntYield('deer');
    yields.meat = 99;
    expect(HUNT_YIELDS.deer.meat).toBe(2);
    expect(huntYield('deer')).not.toBe(HUNT_YIELDS.deer);
  });

  it('describes the yield in plain words', () => {
    expect(describeYield({ meat: 2, hide: 1 })).toBe('2 game meat and 1 hide');
    expect(describeYield({ meat: 3 })).toBe('3 game meat');
    expect(describeYield({ meat: 1, feather: 2 })).toBe('1 game meat and 2 feather');
    expect(describeYield({})).toBe('nothing');
  });

  it('thanks the animal and never counts anything', () => {
    expect(HUNT_THANKS.hare).toMatch(/thank the hare/);
    expect(HUNT_THANKS.pheasant).toMatch(/thank the pheasant/);
    expect(HUNT_THANKS.deer).toMatch(/thank the deer/);
    expect(HUNT_THANKS.deer).not.toMatch(/kill|trophy|score|rank/i);
  });

  it('needs a knife and a short reach', () => {
    expect(canHunt(true, HUNT_RANGE)).toBe(true);
    expect(canHunt(true, HUNT_RANGE + 0.1)).toBe(false);
    expect(canHunt(false, 0.5)).toBe(false);
    expect(canHunt(true, Number.NaN)).toBe(false);
  });

  it('keeps the hold window as specified', () => {
    expect(HUNT_HOLD_SECONDS).toBe(2.6);
    expect(HUNT_RANGE).toBe(2.2);
  });

  it('points at the sign and tells how fresh it is', () => {
    expect(compassWord(0, 5)).toBe('north');
    expect(compassWord(5, 0)).toBe('east');
    expect(compassWord(0, -5)).toBe('south');
    expect(compassWord(-5, 0)).toBe('west');
    expect(compassWord(0, 0)).toBe('here');
    expect(signWord(12)).toBe('fresh');
    expect(signWord(30)).toBe('fresh');
    expect(signWord(30.1)).toBe('warm');
    expect(signWord(60)).toBe('warm');
    expect(signWord(60.1)).toBe('cold');
  });
});

describe('the soft cap and the season', () => {
  it('keeps three species with a ceiling on each', () => {
    expect([...WILD_KINDS]).toEqual(['hare', 'pheasant', 'deer', 'fox', 'boar']);
    expect(WILD_SOFT_CAP.hare).toBeGreaterThan(WILD_SOFT_CAP.deer);
    expect(Object.values(WILD_SOFT_CAP).every((cap) => cap >= 2)).toBe(true);
  });

  it('puts one animal a day back and never leaves a species empty', () => {
    expect(replenishPopulation(0, 3, 0)).toBe(MIN_POPULATION);
    expect(replenishPopulation(0, 3, 1)).toBe(1);
    expect(replenishPopulation(1, 3, 1)).toBe(2);
    expect(replenishPopulation(1, 3, 5)).toBe(3);
    expect(replenishPopulation(3, 3, 4)).toBe(3);
    // A narrower season pulls the ceiling down with it.
    expect(replenishPopulation(4, 2, 3)).toBe(2);
    expect(replenishPopulation(Number.NaN, Number.NaN, Number.NaN)).toBe(1);
  });

  it('shifts what is around with the season', () => {
    expect(seasonalCap('hare', 'spring')).toBeGreaterThan(seasonalCap('hare', 'monsoon'));
    expect(seasonalCap('pheasant', 'autumn')).toBeGreaterThan(seasonalCap('pheasant', 'monsoon'));
    expect(seasonalCap('deer', 'autumn')).toBeGreaterThan(seasonalCap('deer', 'spring'));
    for (const season of Object.keys(SEASON_DENSITY) as (keyof typeof SEASON_DENSITY)[]) {
      for (const kind of WILD_KINDS) {
        expect(seasonalCap(kind, season)).toBeGreaterThanOrEqual(MIN_POPULATION);
        expect(seasonalCap(kind, season)).toBeLessThanOrEqual(WILD_SOFT_CAP[kind] * 2);
      }
    }
    expect(seasonalLine('monsoon')).toMatch(/cover/);
    expect(seasonalLine('autumn')).toMatch(/deer/);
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
