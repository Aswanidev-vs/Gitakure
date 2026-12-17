// Crop calendars for the terrace beds.
//
// Every crop carries the seasons it takes to, the moisture it drinks, how many
// growth hours it needs from sowing to cutting, and how much it gives back.
// Nothing in here can fail: a crop out of season only grows slower, and a dry
// bed only pauses where it stood.

import type { Season } from '@/types';

export const SEASONS: readonly Season[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];

/** Visible growth steps: seedling, young, grown, ripe. */
export const STAGE_COUNT = 4;
export const MAX_STAGE = STAGE_COUNT - 1;
export const STAGE_WORDS: readonly [string, string, string, string] = ['seedling', 'young', 'grown', 'ripe'];

/** Growth hours from sowing to cutting for a crop with no calendar entry. */
export const DEFAULT_HOURS_TO_RIPE = 15;
/** Pace for a crop-season pair nobody wrote down: slower, never stopped. */
export const OFF_SEASON_PACE = 0.8;
/** A season this good for a crop counts as the one it "likes". */
const FAVOURED_PACE = 1.05;

export interface CropDef {
  /** Harvest item id. */
  id: string;
  seedId: string;
  /** Crop name as it reads in a list row. */
  name: string;
  seedName: string;
  /** Harvest noun for the interaction label: 'the rice'. */
  noun: string;
  origin: 'Kerala' | 'Japan';
  hoursToRipe: number;
  seasons: Readonly<Record<Season, number>>;
  /** Moisture the crop drinks best, 0..1: it sets how fast its bed dries. */
  waterNeed: number;
  /** Harvest count, inclusive low and high. */
  yield: readonly [number, number];
}

const RICE: CropDef = {
  id: 'rice',
  seedId: 'seed_rice',
  name: 'Rice',
  seedName: 'Paddy seed',
  noun: 'the rice',
  origin: 'Kerala',
  hoursToRipe: 15,
  seasons: { spring: 1.15, summer: 0.8, monsoon: 1.6, autumn: 0.8, winter: 0.55 },
  waterNeed: 0.5,
  yield: [1, 2],
};

const BANANA: CropDef = {
  id: 'banana',
  seedId: 'seed_banana',
  name: 'Banana',
  seedName: 'Banana sucker',
  noun: 'the bananas',
  origin: 'Kerala',
  hoursToRipe: 15,
  seasons: { spring: 1.1, summer: 1.3, monsoon: 1.3, autumn: 0.8, winter: 0.55 },
  waterNeed: 0.45,
  yield: [2, 3],
};

const CHILI: CropDef = {
  id: 'chili',
  seedId: 'seed_chili',
  name: 'Green chilli',
  seedName: 'Chilli seed',
  noun: 'the chilli',
  origin: 'Kerala',
  hoursToRipe: 15,
  seasons: { spring: 0.8, summer: 1.45, monsoon: 0.8, autumn: 1.2, winter: 0.55 },
  waterNeed: 0.35,
  yield: [2, 4],
};

const TAPIOCA: CropDef = {
  id: 'tapioca',
  seedId: 'seed_tapioca',
  name: 'Tapioca',
  seedName: 'Tapioca cuttings',
  noun: 'the tapioca',
  origin: 'Kerala',
  hoursToRipe: 36,
  seasons: { spring: 1, summer: 1.2, monsoon: 0.85, autumn: 1.3, winter: 0.7 },
  waterNeed: 0.25,
  yield: [2, 4],
};

const DAIKON: CropDef = {
  id: 'daikon',
  seedId: 'seed_daikon',
  name: 'Daikon',
  seedName: 'Daikon seed',
  noun: 'the daikon',
  origin: 'Japan',
  hoursToRipe: 36,
  seasons: { spring: 1.05, summer: 0.7, monsoon: 0.8, autumn: 1.4, winter: 1.25 },
  waterNeed: 0.55,
  yield: [1, 2],
};

const SOYBEAN: CropDef = {
  id: 'soybean',
  seedId: 'seed_soybean',
  name: 'Soybean',
  seedName: 'Soybean seed',
  noun: 'the soybeans',
  origin: 'Japan',
  hoursToRipe: 60,
  seasons: { spring: 0.95, summer: 1.1, monsoon: 0.85, autumn: 1.4, winter: 0.6 },
  waterNeed: 0.4,
  yield: [3, 5],
};

const PERSIMMON: CropDef = {
  id: 'persimmon',
  seedId: 'seed_persimmon',
  name: 'Persimmon',
  seedName: 'Persimmon seed',
  noun: 'the persimmons',
  origin: 'Japan',
  hoursToRipe: 120,
  seasons: { spring: 0.9, summer: 1.1, monsoon: 0.9, autumn: 1.35, winter: 1 },
  waterNeed: 0.3,
  yield: [3, 6],
};

/** The whole calendar, in the order the seed rows read. */
export const CROP_LIST: readonly [CropDef, ...CropDef[]] = [
  RICE,
  BANANA,
  CHILI,
  TAPIOCA,
  DAIKON,
  SOYBEAN,
  PERSIMMON,
];

const BY_ID = new Map<string, CropDef>(CROP_LIST.map((def) => [def.id, def]));
const BY_SEED = new Map<string, CropDef>(CROP_LIST.map((def) => [def.seedId, def]));

export function cropDef(cropId: string | null): CropDef | null {
  return cropId ? BY_ID.get(cropId) ?? null : null;
}

export function cropDefForSeed(seedId: string): CropDef | null {
  return BY_SEED.get(seedId) ?? null;
}

export function cropName(cropId: string | null): string {
  return cropDef(cropId)?.name ?? 'Bed';
}

export function cropNoun(cropId: string | null): string {
  return cropDef(cropId)?.noun ?? 'the crop';
}

export function seedForCrop(cropId: string | null): string {
  return cropDef(cropId)?.seedId ?? RICE.seedId;
}

// --- Growth ---------------------------------------------------------------

export function hoursToRipe(cropId: string | null): number {
  return cropDef(cropId)?.hoursToRipe ?? DEFAULT_HOURS_TO_RIPE;
}

/** Growth hours one visible step takes for this crop. */
export function stageHours(cropId: string | null): number {
  return hoursToRipe(cropId) / MAX_STAGE;
}

/** Whole days a crop needs, for the calendar line in the panel. */
export function daysToGrow(cropId: string | null): number {
  return Math.max(1, Math.round(hoursToRipe(cropId) / 24));
}

export function stageWord(stage: number): string {
  if (!Number.isFinite(stage) || stage < 1) return STAGE_WORDS[0];
  if (stage < 2) return STAGE_WORDS[1];
  if (stage < 3) return STAGE_WORDS[2];
  return STAGE_WORDS[3];
}

/** How fast this crop grows in this season. 1 is the neutral pace. */
export function seasonGrowthFactor(cropId: string | null, season: Season | undefined): number {
  if (!season) return 1;
  return cropDef(cropId)?.seasons[season] ?? OFF_SEASON_PACE;
}

/**
 * How fast the soil in a bed of this crop dries. A thirsty crop drinks its bed
 * down quicker; a hardy one holds the damp. Rice sits at the neutral rate.
 */
export function cropDrainFactor(cropId: string | null): number {
  const need = cropDef(cropId)?.waterNeed ?? 0.5;
  return 0.6 + need * 0.8;
}

export function yieldRange(cropId: string | null): readonly [number, number] {
  return cropDef(cropId)?.yield ?? [1, 1];
}

// --- Copy -----------------------------------------------------------------

const SEASON_PHRASE: Readonly<Record<Season, string>> = {
  spring: 'the spring',
  summer: 'the summer',
  monsoon: 'the monsoon',
  autumn: 'the autumn',
  winter: 'the winter',
};

/** Season as it sits inside a sentence: 'the monsoon'. */
export function seasonPhrase(season: Season): string {
  return SEASON_PHRASE[season] ?? 'this season';
}

export function seasonLabel(season: Season): string {
  const phrase = SEASON_PHRASE[season];
  return phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : 'Season';
}

/** The seasons a crop likes, best first. Empty when it likes none of them. */
export function likedSeasons(cropId: string | null): Season[] {
  const def = cropDef(cropId);
  if (!def) return [];
  return [...SEASONS]
    .filter((season) => def.seasons[season] >= FAVOURED_PACE)
    .sort((a, b) => def.seasons[b] - def.seasons[a]);
}

/** One line of calendar for a seed row: 'Kerala · 1 day · likes the monsoon'. */
export function calendarLine(cropId: string | null): string {
  const def = cropDef(cropId);
  if (!def) return '';
  const days = daysToGrow(def.id);
  const liked = likedSeasons(def.id).slice(0, 2).map(seasonPhrase);
  const tail = liked.length > 0 ? `likes ${liked.join(' and ')}` : 'grows at its own pace';
  return `${def.origin} · ${days} ${days === 1 ? 'day' : 'days'} · ${tail}`;
}

/** Water need in one word, for a row detail. */
export function waterNeedWord(cropId: string | null): string {
  const need = cropDef(cropId)?.waterNeed ?? 0.5;
  if (need >= 0.5) return 'drinks deep';
  if (need >= 0.38) return 'steady drinker';
  return 'holds the damp';
}

/** What the season is doing to a crop, in words and never as a warning. */
export function seasonNote(cropId: string | null, season: Season | undefined): string {
  const def = cropDef(cropId);
  if (!def || !season) return '';
  const pace = def.seasons[season];
  const phrase = seasonPhrase(season);
  if (pace >= 1.25) return `${def.name} takes to ${phrase}.`;
  if (pace >= 0.95) return `${def.name} does well enough in ${phrase}.`;
  return `${def.name} is out of season, so it only creeps along in ${phrase}.`;
}

/** The line that comes with sowing a seed: the calendar, said plainly. */
export function sowingLine(cropId: string | null, season: Season | undefined): string {
  const def = cropDef(cropId);
  const name = def?.name ?? 'Seed';
  if (!def || !season) return `${name} sown.`;
  const pace = def.seasons[season];
  if (pace >= 1.25) return `${name} sown. It takes to ${seasonPhrase(season)}.`;
  if (pace >= 0.95) return `${name} sown. It will grow steadily enough.`;
  return `${name} sown. Out of season it only creeps along.`;
}
