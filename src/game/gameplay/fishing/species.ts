import type { Rng } from '@/utils/rng';
import type { Season } from '@/types';
import type { FightProfile } from './tension';

// Which fish live in this countryside, when they feed, and how they fight.
//
// One table answers two questions: what is likely to bite here (water kind,
// season, hour) and what the fight will feel like. Nothing here touches the
// scene, so the bands can be read and tested on their own.

export type WaterKind = 'river' | 'creek';
export type TimeBand = 'dawn' | 'morning' | 'day' | 'dusk' | 'night';
export type Rarity = 'common' | 'uncommon' | 'rare';

export interface WaterConditions {
  water: WaterKind;
  season: Season;
  band: TimeBand;
}

export interface FishSpecies {
  id: string;
  name: string;
  /** Water it lives in. */
  water: readonly WaterKind[];
  /** Seasons it feeds in. */
  seasons: readonly Season[];
  /** Hours it feeds in. */
  bands: readonly TimeBand[];
  rarity: Rarity;
  /** kg, [smallest, largest]. */
  size: readonly [number, number];
  /** Seconds from the float settling to the real bite. */
  bite: readonly [number, number];
  fight: FightProfile;
  /** One plain line for the landing message. */
  note: string;
  /** A second item the catch also yields, when the fish is worth keeping whole. */
  itemId?: string;
}

/**
 * The river is generous before it is strange: three everyday fish, three that
 * take some patience, and one that only a cold morning hands over.
 */
export const FISH_SPECIES: readonly FishSpecies[] = [
  {
    id: 'rohu',
    name: 'Rohu',
    water: ['river'],
    seasons: ['spring', 'summer', 'monsoon', 'autumn'],
    bands: ['dawn', 'day', 'dusk'],
    rarity: 'common',
    size: [0.6, 3.2],
    bite: [3, 7],
    fight: { pull: 1, runs: 3, burst: 1.4, sulk: 1.1 },
    note: 'It will take a chilli and a banana leaf.',
  },
  {
    id: 'karimeen',
    name: 'Pearl spot',
    water: ['creek'],
    seasons: ['summer', 'monsoon', 'autumn'],
    bands: ['dawn', 'dusk'],
    rarity: 'uncommon',
    size: [0.2, 0.9],
    bite: [3.5, 8],
    fight: { pull: 0.8, runs: 4, burst: 1, sulk: 0.9 },
    note: 'Karimeen. The village would pay well for it.',
    itemId: 'fish_karimeen',
  },
  {
    id: 'catfish',
    name: 'Backwater catfish',
    water: ['river', 'creek'],
    seasons: ['monsoon', 'autumn', 'winter'],
    bands: ['dusk', 'night'],
    rarity: 'common',
    size: [0.5, 2.6],
    bite: [4, 9],
    fight: { pull: 1.15, runs: 2, burst: 1.8, sulk: 1.4 },
    note: 'Dark and whiskered. It will want a curry.',
  },
  {
    id: 'varal',
    name: 'Snakehead',
    water: ['creek'],
    seasons: ['summer', 'monsoon'],
    bands: ['morning', 'day'],
    rarity: 'uncommon',
    size: [0.3, 1.5],
    bite: [3, 7.5],
    fight: { pull: 1, runs: 4, burst: 0.9, sulk: 1.2 },
    note: 'A varal. It fought the whole way in.',
    itemId: 'fish_varal',
  },
  {
    id: 'trout',
    name: 'River trout',
    water: ['river'],
    seasons: ['winter', 'spring'],
    bands: ['dawn', 'morning'],
    rarity: 'rare',
    size: [0.2, 0.8],
    bite: [4.5, 9.5],
    fight: { pull: 1.2, runs: 3, burst: 1.2, sulk: 0.9 },
    note: 'Cold water, quick fish. A rare thing in this river.',
    itemId: 'fish_trout',
  },
  {
    id: 'carp',
    name: 'Common carp',
    water: ['river'],
    seasons: ['spring', 'autumn'],
    bands: ['morning', 'day'],
    rarity: 'common',
    size: [0.8, 4],
    bite: [3.5, 8],
    fight: { pull: 1.15, runs: 3, burst: 1.7, sulk: 1.3 },
    note: 'Heavy and patient. It took its time.',
  },
  {
    id: 'ayu',
    name: 'Sweetfish',
    water: ['river'],
    seasons: ['summer'],
    bands: ['dawn', 'dusk'],
    rarity: 'uncommon',
    size: [0.1, 0.3],
    bite: [2.5, 6],
    fight: { pull: 0.7, runs: 2, burst: 1, sulk: 1 },
    note: 'A small sweet fish. Summer is theirs.',
  },
];

const SPECIES_BY_ID = new Map(FISH_SPECIES.map((species) => [species.id, species]));

export function speciesById(id: string): FishSpecies | undefined {
  return SPECIES_BY_ID.get(id);
}

const RARITY_WEIGHT: Record<Rarity, number> = { common: 8, uncommon: 4, rare: 1 };

/** How likely each kind of fish is, relative to the others in the pool. */
export function rarityWeight(rarity: Rarity): number {
  return RARITY_WEIGHT[rarity];
}

/** The five hours of a fishing day, as a day fraction in [0, 1). */
export function bandOf(timeOfDay: number): TimeBand {
  const wrapped = Number.isFinite(timeOfDay) ? ((timeOfDay % 1) + 1) % 1 : 0;
  const hour = wrapped * 24;
  if (hour < 5 || hour >= 20) return 'night';
  if (hour < 8) return 'dawn';
  if (hour < 11) return 'morning';
  if (hour < 16) return 'day';
  return 'dusk';
}

export interface CandidatePool {
  pool: FishSpecies[];
  /** How well the conditions suit what is in the pool. */
  fit: 'band' | 'season' | 'water';
}

/**
 * What could bite right now. The pool narrows to the hour first, then to the
 * season, and falls back to "whatever lives in this water" only when nothing
 * else is feeding — so the river is never empty and never a lottery.
 */
export function candidatesAt(conditions: WaterConditions): CandidatePool {
  const here = FISH_SPECIES.filter((species) => species.water.includes(conditions.water));
  const inSeason = here.filter((species) => species.seasons.includes(conditions.season));
  const feeding = inSeason.filter((species) => species.bands.includes(conditions.band));
  if (feeding.length > 0) return { pool: feeding, fit: 'band' };
  if (inSeason.length > 0) return { pool: inSeason, fit: 'season' };
  return { pool: here, fit: 'water' };
}

/** Weighted pick from a non-empty pool, for a uniform random value. */
export function pickSpecies(pool: readonly FishSpecies[], rand: number): FishSpecies {
  const first = pool[0];
  if (!first) throw new Error('fishing pool is empty');
  const roll = Number.isFinite(rand) ? Math.max(0, Math.min(0.999999, rand)) : 0;
  const total = pool.reduce((sum, species) => sum + rarityWeight(species.rarity), 0);
  let target = roll * total;
  for (const species of pool) {
    target -= rarityWeight(species.rarity);
    if (target < 0) return species;
  }
  return first;
}

export interface BitePlan {
  species: FishSpecies;
  /** Seconds from the float settling to the first soft dip. */
  nibble: number;
  /** Seconds from the float settling to the real bite. */
  bite: number;
}

/**
 * What will bite, and how long it makes the player wait. A fish that belongs
 * to the hour comes quickly; one that is only in season takes its time; one
 * that lives here but should not be feeding yet takes the longest.
 */
export function planBite(conditions: WaterConditions, rng: Rng): BitePlan {
  const { pool, fit } = candidatesAt(conditions);
  const species = pickSpecies(pool, rng.next());
  const [lo, hi] = species.bite;
  const span = hi - lo;
  const share = fit === 'band' ? rng.range(0, 0.6) : fit === 'season' ? rng.range(0.2, 1) : rng.range(0.6, 1.25);
  const bite = lo + span * share;
  return { species, nibble: bite * rng.range(0.45, 0.72), bite };
}

/** kg, rounded to two places. Most are small: the big ones are the story. */
export function rollSize(species: FishSpecies, rand: number): number {
  const [lo, hi] = species.size;
  const roll = Number.isFinite(rand) ? Math.max(0, Math.min(1, rand)) : 0;
  return Math.round((lo + (hi - lo) * roll ** 1.6) * 100) / 100;
}
