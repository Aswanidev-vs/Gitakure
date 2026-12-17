// Farming rules, kept deliberately free of Three.js, the DOM and the clock.
//
// Everything a terrace bed can do — till, sow, water, grow, harvest — is a
// plain function over a plain object here, so tests can exercise the whole
// state machine without a renderer. FarmingSystem only wires this logic to
// meshes, interactables and the world clock.

import type { Season } from '@/types';
import {
  CROP_LIST,
  DEFAULT_HOURS_TO_RIPE,
  MAX_STAGE,
  SEASONS,
  STAGE_WORDS,
  calendarLine,
  cropDef,
  cropDefForSeed,
  cropDrainFactor,
  cropName,
  cropNoun,
  daysToGrow,
  hoursToRipe,
  likedSeasons,
  seasonGrowthFactor,
  seasonLabel,
  seasonNote,
  seasonPhrase,
  seedForCrop,
  stageHours,
  stageWord,
  waterNeedWord,
  yieldRange,
  type CropDef,
} from './crops';

export {
  CROP_LIST,
  MAX_STAGE,
  SEASONS,
  STAGE_WORDS,
  calendarLine,
  cropDef,
  cropName,
  cropNoun,
  daysToGrow,
  hoursToRipe,
  likedSeasons,
  seasonGrowthFactor,
  seasonLabel,
  seasonNote,
  seasonPhrase,
  seedForCrop,
  stageHours,
  stageWord,
  waterNeedWord,
  yieldRange,
};
export type { CropDef };

export type PlotState = 'wild' | 'tilled' | 'planted' | 'ripe' | 'harvested';

export const PLOT_STATES: readonly PlotState[] = ['wild', 'tilled', 'planted', 'ripe', 'harvested'];

export interface Plot {
  index: number;
  state: PlotState;
  /** Harvest item id ('rice' | 'daikon' | …), or null before sowing. */
  cropId: string | null;
  /** Growth step: 0 seedling .. 3 ripe. */
  stage: number;
  /** Soil moisture, 0..1. */
  water: number;
  /** Growth hours banked so far. */
  hoursGrown: number;
  /** Day the bed was last given water; 0 for never. */
  wateredDay: number;
}

export interface PlotView {
  index: number;
  state: PlotState;
  cropId: string | null;
  /** Crop name, or the bed's own name when nothing is sown. */
  name: string;
  stage: number;
  stageWord: string;
  water: number;
  waterPercent: number;
  damp: boolean;
  dry: boolean;
  hoursGrown: number;
  wateredDay: number;
  label: string;
  /** Second line of a bed row: state plus what the soil is doing. */
  detail: string;
}

export interface FarmingUiState {
  open: boolean;
  selected: number;
  plots: PlotView[];
  seeds: Record<string, number>;
  hasHoe: boolean;
  hasCan: boolean;
  hint: string;
  /** One word for the season's effect on the selected bed. */
  statusWord: string;
  day: number;
  season: Season;
  ripeCount: number;
  basketReady: boolean;
}

export interface AdvanceResult {
  /** Hours were banked toward the next growth step. */
  grew: boolean;
  /** The visible growth step changed. */
  staged: boolean;
  /** Full growth reached: the plot can be harvested. */
  ripened: boolean;
  /** Soil moisture fell this tick. */
  dried: boolean;
}

export interface HarvestResult {
  cropId: string;
  cropCount: number;
  seedId: string;
  seedCount: number;
}

export interface RainResult {
  rained: boolean;
  /** Beds that took water from it. */
  wetted: number;
}

// --- Layout ---------------------------------------------------------------

export const PLOT_COLUMNS = 3;
export const PLOT_ROWS = 2;
export const PLOT_COUNT = PLOT_COLUMNS * PLOT_ROWS;
/** Centre of the 3x2 terrace field. */
export const PLOT_ORIGIN_X = -24;
export const PLOT_ORIGIN_Z = 6;
export const PLOT_SPACING_X = 2.4;
export const PLOT_SPACING_Z = 2.2;
/** Seed basket standing at the head of the beds. */
export const SEED_BASKET_ID = 'farm-seed-basket';

// --- Growth ---------------------------------------------------------------

/** Hours of watered growth per visible step for a crop with no calendar. */
export const HOURS_PER_STAGE = DEFAULT_HOURS_TO_RIPE / MAX_STAGE;
/** Below this moisture a bed pauses but never dies. */
export const MIN_WATER = 0.2;
/** Soil loses this much moisture per in-game hour. */
export const WATER_DRAIN_PER_HOUR = 1 / 36;

/** Moisture drain multiplier per season: monsoon rain keeps beds damp,
 * summer heat drinks them dry. */
const SEASON_DRAIN: Readonly<Record<Season, number>> = {
  spring: 1,
  summer: 1.4,
  monsoon: 0.45,
  autumn: 1.1,
  winter: 0.7,
};

export function seasonDrainFactor(season: Season | undefined): number {
  return season ? SEASON_DRAIN[season] : 1;
}

export const SEED_CROPS: Readonly<Record<string, string>> = Object.fromEntries(
  CROP_LIST.map((def) => [def.seedId, def.id]),
);

export const CROP_SEEDS: Readonly<Record<string, string>> = Object.fromEntries(
  CROP_LIST.map((def) => [def.id, def.seedId]),
);

/** World XZ of a plot centre, centred on the field origin. */
export function plotCenter(index: number): { x: number; z: number } {
  const col = ((index % PLOT_COLUMNS) + PLOT_COLUMNS) % PLOT_COLUMNS;
  const row = Math.floor(index / PLOT_COLUMNS) % PLOT_ROWS;
  return {
    x: PLOT_ORIGIN_X + (col - (PLOT_COLUMNS - 1) / 2) * PLOT_SPACING_X,
    z: PLOT_ORIGIN_Z + (row - (PLOT_ROWS - 1) / 2) * PLOT_SPACING_Z,
  };
}

export function plotId(index: number): string {
  return `farm-plot-${index}`;
}

/** Where the seed basket stands: in front of the beds, off the soil. */
export function basketCenter(): { x: number; z: number } {
  return { x: PLOT_ORIGIN_X, z: PLOT_ORIGIN_Z + 2.7 };
}

export function createPlot(index: number): Plot {
  return { index, state: 'wild', cropId: null, stage: 0, water: 0, hoursGrown: 0, wateredDay: 0 };
}

export function createPlots(): Plot[] {
  return Array.from({ length: PLOT_COUNT }, (_, i) => createPlot(i));
}

/** Growth step for a number of growth hours, on that crop's own calendar. */
export function stageForHours(hours: number, cropId: string | null = null): number {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  // The epsilon keeps a stage boundary from slipping when hours accumulate as
  // fractions of a tick (150 additions of 0.1 land just under 15).
  return Math.min(MAX_STAGE, Math.floor(hours / stageHours(cropId) + 1e-9));
}

// --- Rain -----------------------------------------------------------------

/** Chance of a wet day per season, and what a wet day puts on the beds. */
const RAIN_CHANCE: Readonly<Record<Season, number>> = {
  spring: 0.3,
  summer: 0.1,
  monsoon: 0.75,
  autumn: 0.4,
  winter: 0.2,
};

const RAIN_AMOUNT: Readonly<Record<Season, number>> = {
  spring: 0.25,
  summer: 0.15,
  monsoon: 0.5,
  autumn: 0.32,
  winter: 0.2,
};

/**
 * A day's roll, 0..1. It is hashed from the day and a salt rather than drawn
 * from the module rng, so reloading a save on the same day gives the same
 * weather. WorldClock carries no weather of its own yet (see module report).
 */
export function dayRoll(day: number, salt: number): number {
  let h = Math.imul(day + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function rainsOnDay(day: number, season: Season): boolean {
  const salt = SEASONS.indexOf(season) + 1;
  return dayRoll(day, salt) < RAIN_CHANCE[season];
}

/** Rain at the day boundary: broken soil drinks, wild turf ignores it. */
export function applyRain(plots: readonly Plot[], season: Season, day: number): RainResult {
  if (!rainsOnDay(day, season)) return { rained: false, wetted: 0 };
  const amount = RAIN_AMOUNT[season];
  let wetted = 0;
  for (const plot of plots) {
    if (!canWater(plot) || plot.water >= 1) continue;
    plot.water = Math.min(1, plot.water + amount);
    wetted += 1;
  }
  return { rained: true, wetted };
}

/**
 * A seed packet the basket offers on this day: one of the crops that likes the
 * season, or any crop at all when nothing is in season. Hashed on the day so
 * the basket holds the same packet all morning.
 */
export function seedForSeason(season: Season, day: number): string {
  const fitting = CROP_LIST.filter((def) => def.seasons[season] >= 1.05);
  const pool = fitting.length > 0 ? fitting : CROP_LIST;
  const salt = SEASONS.indexOf(season) + 31;
  const def = pool[Math.min(pool.length - 1, Math.floor(dayRoll(day, salt) * pool.length))];
  return (def ?? CROP_LIST[0]).seedId;
}

export function basketLabel(ready: boolean): string {
  return ready ? 'Take a seed packet' : 'The basket is bare until morning';
}

// --- Actions --------------------------------------------------------------

export function canTill(plot: Plot): boolean {
  return plot.state === 'wild' || plot.state === 'harvested';
}

/** Break the turf (or last season's stubble) into a seed bed. */
export function tillPlot(plot: Plot): boolean {
  if (!canTill(plot)) return false;
  plot.state = 'tilled';
  plot.cropId = null;
  plot.stage = 0;
  plot.water = 0;
  plot.hoursGrown = 0;
  plot.wateredDay = 0;
  return true;
}

export function canPlant(plot: Plot): boolean {
  return plot.state === 'tilled' && plot.cropId === null;
}

/** Sow one seed. The caller owns the inventory debit. */
export function plantPlot(plot: Plot, seedId: string): boolean {
  const def = cropDefForSeed(seedId);
  if (!def || !canPlant(plot)) return false;
  plot.state = 'planted';
  plot.cropId = def.id;
  plot.stage = 0;
  plot.hoursGrown = 0;
  return true;
}

export function canWater(plot: Plot): boolean {
  return plot.state === 'tilled' || plot.state === 'planted' || plot.state === 'ripe';
}

export function waterPlot(plot: Plot, day = 0): boolean {
  if (!canWater(plot)) return false;
  plot.water = 1;
  plot.wateredDay = day;
  return true;
}

export function isDry(plot: Plot): boolean {
  return (plot.state === 'planted' || plot.state === 'ripe') && plot.water <= MIN_WATER;
}

export function canHarvest(plot: Plot): boolean {
  return plot.state === 'ripe' && plot.cropId !== null;
}

/**
 * Cut a ripe crop. `next` is the module's rng sampler (0..1) so the yields stay
 * testable. The crop gives its calendar yield and always hands back one or two
 * seed packets, so a bed can never be sown out.
 */
export function harvestPlot(plot: Plot, next: () => number): HarvestResult | null {
  if (!canHarvest(plot) || !plot.cropId) return null;
  const [low, high] = yieldRange(plot.cropId);
  const roll = low + Math.floor(next() * (high - low + 1));
  const result: HarvestResult = {
    cropId: plot.cropId,
    cropCount: Math.max(low, Math.min(high, roll)),
    seedId: seedForCrop(plot.cropId),
    seedCount: next() < 0.5 ? 1 : 2,
  };
  plot.state = 'harvested';
  plot.stage = 0;
  plot.hoursGrown = 0;
  return result;
}

/**
 * Advance one bed by `hours` of world time.
 *
 * Growth is judged on the moisture the bed held when the interval began, then
 * the soil dries across the interval. That ordering keeps a long frame or a
 * save reload from starving a bed that was damp the whole time, and it makes a
 * dry bed stall rather than fail. The crop's own calendar sets both the pace
 * and how fast its bed dries.
 */
export function advancePlot(plot: Plot, hours: number, season?: Season): AdvanceResult {
  const result: AdvanceResult = { grew: false, staged: false, ripened: false, dried: false };
  if (!(hours > 0)) return result;

  if (plot.state === 'planted' && plot.water > MIN_WATER) {
    const stageBefore = plot.stage;
    const grown = hours * seasonGrowthFactor(plot.cropId, season);
    plot.hoursGrown = Math.min(plot.hoursGrown + grown, hoursToRipe(plot.cropId));
    plot.stage = stageForHours(plot.hoursGrown, plot.cropId);
    result.grew = true;
    result.staged = plot.stage !== stageBefore;
    if (plot.stage >= MAX_STAGE) {
      plot.state = 'ripe';
      result.ripened = true;
    }
  }

  if (canWater(plot)) {
    const drain = hours * WATER_DRAIN_PER_HOUR * seasonDrainFactor(season) * cropDrainFactor(plot.cropId);
    const wetter = Math.max(0, plot.water - drain);
    if (wetter < plot.water) {
      plot.water = wetter;
      result.dried = true;
    }
  }
  return result;
}

// --- Copy -----------------------------------------------------------------

/** Interactable label for a bed; also the panel's action button wording. */
export function plotLabel(plot: Plot): string {
  switch (plot.state) {
    case 'wild':
      return 'Till the soil';
    case 'tilled':
      return 'Sow a seed';
    case 'planted':
      return 'Water the bed';
    case 'ripe':
      return `Harvest ${cropNoun(plot.cropId)}`;
    case 'harvested':
      return 'Turn the soil';
  }
}

export function plotStateLabel(plot: { state: PlotState }): string {
  switch (plot.state) {
    case 'wild':
      return 'Unbroken turf';
    case 'tilled':
      return 'Open bed';
    case 'planted':
      return 'Growing';
    case 'ripe':
      return 'Ready to cut';
    case 'harvested':
      return 'Cleared';
  }
}

/** One line of guidance for the selected bed. */
export function plotHint(plot: Plot, hasHoe: boolean, hasCan: boolean, season?: Season): string {
  switch (plot.state) {
    case 'wild':
      return hasHoe ? 'Break the turf, then choose a seed.' : 'A garden hoe would break this turf.';
    case 'harvested':
      return hasHoe ? 'Turn the soil for another sowing.' : 'A garden hoe would turn this soil.';
    case 'tilled':
      return 'Sow a seed from your pack. The bed takes water once it is planted.';
    case 'planted': {
      if (plot.water <= MIN_WATER) {
        return hasCan
          ? 'The bed has gone dry. Water it and the growth picks up where it stopped.'
          : 'The bed has gone dry, and the watering can is not in your pack.';
      }
      const percent = Math.round((plot.hoursGrown / hoursToRipe(plot.cropId)) * 100);
      const name = cropName(plot.cropId);
      const pace = seasonGrowthFactor(plot.cropId, season);
      if (!season) return `${name} is ${percent} percent grown. Keep the soil damp.`;
      if (pace >= 1.25) return `${name} is ${percent} percent grown and taking to ${seasonPhrase(season)}.`;
      if (pace >= 0.95) return `${name} is ${percent} percent grown, at its own steady pace.`;
      return `${name} is ${percent} percent grown. Out of season it only creeps along.`;
    }
    case 'ripe':
      return `${cropName(plot.cropId)} is ready. Cut it and you may recover seed.`;
  }
}

/** One word for how the field stands, used in the panel's status row. */
export function fieldStatusWord(plots: readonly Plot[]): string {
  if (plots.some(canHarvest)) return 'Ripe';
  const dry = plots.some(isDry);
  if (dry) return 'Dry';
  if (plots.some((plot) => plot.state === 'planted')) return 'Growing';
  if (plots.some((plot) => plot.state === 'tilled' || plot.state === 'harvested')) return 'Tended';
  return 'Fallow';
}

/** Second line of a bed row: where it stands and what the soil is doing. */
export function plotDetail(plot: Plot): string {
  const damp = plot.water > MIN_WATER;
  switch (plot.state) {
    case 'wild':
      return 'never broken';
    case 'harvested':
      return 'cleared, ready to turn';
    case 'tilled':
      return damp ? 'open bed, damp' : 'open bed, waiting for a seed';
    case 'ripe':
      return damp ? 'ripe and damp' : 'ripe, dry — water it or cut it';
    case 'planted':
      return damp ? `${stageWord(plot.stage)} and damp` : `${stageWord(plot.stage)}, dry — needs water`;
  }
}

export function plotView(plot: Plot): PlotView {
  return {
    index: plot.index,
    state: plot.state,
    cropId: plot.cropId,
    name: plot.cropId ? cropName(plot.cropId) : plotStateLabel(plot),
    stage: plot.stage,
    stageWord: stageWord(plot.stage),
    water: Math.round(plot.water * 100) / 100,
    waterPercent: Math.round(plot.water * 100),
    damp: plot.water > MIN_WATER,
    dry: isDry(plot),
    hoursGrown: Math.round(plot.hoursGrown * 10) / 10,
    wateredDay: plot.wateredDay,
    label: plotLabel(plot),
    detail: plotDetail(plot),
  };
}

// --- Persistence ----------------------------------------------------------

export interface SavedFarm {
  plots: Plot[];
  /** Day the seed basket was last emptied; 0 for never. */
  basketDay: number;
}

export function serializePlots(plots: readonly Plot[]): Plot[] {
  return plots.map((plot) => ({ ...plot }));
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function coercePlot(raw: unknown, index: number): Plot {
  const plot = createPlot(index);
  if (!raw || typeof raw !== 'object') return plot;
  const r = raw as Record<string, unknown>;

  if (typeof r.state === 'string' && (PLOT_STATES as readonly string[]).includes(r.state)) {
    plot.state = r.state as PlotState;
  }
  if (typeof r.cropId === 'string' && CROP_SEEDS[r.cropId]) plot.cropId = r.cropId;

  const stage = asNumber(r.stage);
  const water = asNumber(r.water);
  const hours = asNumber(r.hoursGrown);
  const wateredDay = asNumber(r.wateredDay);
  if (water !== null) plot.water = Math.max(0, Math.min(1, water));
  if (wateredDay !== null) plot.wateredDay = Math.max(0, Math.floor(wateredDay));

  // A sown or ripe bed with no crop, or a ripe bed short of full growth, would
  // leave the panel offering a harvest that cannot happen. Fall back instead.
  if (plot.cropId === null && (plot.state === 'planted' || plot.state === 'ripe')) plot.state = 'tilled';
  const full = hoursToRipe(plot.cropId);
  if (plot.state === 'ripe') {
    plot.stage = MAX_STAGE;
    plot.hoursGrown = full;
  } else if (plot.state === 'planted') {
    // Older saves carried a step instead of banked hours; read it back as hours
    // so the crop's own calendar decides where it stands.
    const banked = hours !== null ? hours : stage !== null ? stage * stageHours(plot.cropId) : 0;
    plot.hoursGrown = Math.max(0, Math.min(full, banked));
    plot.stage = Math.min(MAX_STAGE - 1, stageForHours(plot.hoursGrown, plot.cropId));
  } else {
    // No crop is on the bed, so any growth step or crop id in the save is noise
    // that would block the next sowing.
    plot.cropId = null;
    plot.stage = 0;
    plot.hoursGrown = 0;
  }
  return plot;
}

function plotArray(saved: unknown): unknown[] | null {
  if (Array.isArray(saved)) return saved;
  if (saved && typeof saved === 'object') {
    const plots = (saved as { plots?: unknown }).plots;
    if (Array.isArray(plots)) return plots;
  }
  return null;
}

/** Accept a plot array, a `{ plots }` wrapper, or nothing at all. */
export function parsePlots(saved: unknown): Plot[] {
  const source = plotArray(saved);
  const plots = createPlots();
  if (!source) return plots;
  for (let i = 0; i < PLOT_COUNT; i++) plots[i] = coercePlot(source[i], i);
  return plots;
}

/** The whole farming save: the beds and the seed basket's last emptying. */
export function parseFarm(saved: unknown): SavedFarm {
  const plots = parsePlots(saved);
  const raw =
    saved && typeof saved === 'object' && !Array.isArray(saved)
      ? asNumber((saved as { basketDay?: unknown }).basketDay)
      : null;
  return { plots, basketDay: raw === null ? 0 : Math.max(0, Math.floor(raw)) };
}
