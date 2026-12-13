// Farming rules, kept deliberately free of Three.js, the DOM and the clock.
//
// Everything the terrace bed can do — till, sow, water, grow, harvest — is a
// plain function over a plain object here, so tests can exercise the whole
// state machine without a renderer. FarmingSystem only wires this logic to
// meshes, interactables and the world clock.

import type { Season } from '@/types';

export type PlotState = 'wild' | 'tilled' | 'planted' | 'ripe' | 'harvested';

export const PLOT_STATES: readonly PlotState[] = ['wild', 'tilled', 'planted', 'ripe', 'harvested'];

export interface Plot {
  index: number;
  state: PlotState;
  /** Harvest item id ('rice' | 'banana' | 'chili'), or null before sowing. */
  cropId: string | null;
  /** Growth step: 0 sprout .. 3 ripe. */
  stage: number;
  /** Soil moisture, 0..1. */
  water: number;
  /** Watered hours banked toward the next growth step. */
  hoursGrown: number;
}

export interface PlotView {
  index: number;
  state: PlotState;
  cropId: string | null;
  stage: number;
  water: number;
  hoursGrown: number;
  label: string;
}

export interface FarmingUiState {
  open: boolean;
  selected: number;
  plots: PlotView[];
  seeds: Record<string, number>;
  hasHoe: boolean;
  hasCan: boolean;
  hint: string;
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

// --- Layout ---------------------------------------------------------------

export const PLOT_COLUMNS = 3;
export const PLOT_ROWS = 2;
export const PLOT_COUNT = PLOT_COLUMNS * PLOT_ROWS;
/** Centre of the 3x2 terrace field. */
export const PLOT_ORIGIN_X = -24;
export const PLOT_ORIGIN_Z = 6;
export const PLOT_SPACING_X = 2.4;
export const PLOT_SPACING_Z = 2.2;

// --- Growth ---------------------------------------------------------------

/** Hours of watered growth per visible step. */
export const HOURS_PER_STAGE = 5;
export const MAX_STAGE = 3;
/** Below this moisture a bed stops growing but never dies. */
export const MIN_WATER = 0.2;
/** Soil loses this much moisture per in-game hour. */
export const WATER_DRAIN_PER_HOUR = 1 / 36;

/**
 * How fast each crop grows in each season. Rice thirsts for the monsoon,
 * chilli for summer sun; winter slows every bed but never stops it.
 * Unlisted combinations grow at a gentle off-season pace.
 */
const SEASON_GROWTH: Readonly<Record<string, Partial<Record<Season, number>>>> = {
  rice: { monsoon: 1.6, spring: 1.15 },
  banana: { summer: 1.3, monsoon: 1.3, spring: 1.1 },
  chili: { summer: 1.45, autumn: 1.2 },
};

export function seasonGrowthFactor(cropId: string | null, season: Season | undefined): number {
  if (!season) return 1;
  if (season === 'winter') return 0.55;
  return SEASON_GROWTH[cropId ?? '']?.[season] ?? 0.8;
}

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

export const SEED_CROPS: Readonly<Record<string, string>> = {
  seed_rice: 'rice',
  seed_banana: 'banana',
  seed_chili: 'chili',
};

export const CROP_SEEDS: Readonly<Record<string, string>> = {
  rice: 'seed_rice',
  banana: 'seed_banana',
  chili: 'seed_chili',
};

const CROP_NAMES: Readonly<Record<string, string>> = {
  rice: 'Rice',
  banana: 'Banana',
  chili: 'Green chilli',
};

const HARVEST_NOUNS: Readonly<Record<string, string>> = {
  rice: 'the rice',
  banana: 'the bananas',
  chili: 'the chilli',
};

export function seedForCrop(cropId: string | null): string {
  return (cropId && CROP_SEEDS[cropId]) || 'seed_rice';
}

export function cropName(cropId: string | null): string {
  return (cropId && CROP_NAMES[cropId]) || 'Bed';
}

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

export function createPlot(index: number): Plot {
  return { index, state: 'wild', cropId: null, stage: 0, water: 0, hoursGrown: 0 };
}

export function createPlots(): Plot[] {
  return Array.from({ length: PLOT_COUNT }, (_, i) => createPlot(i));
}

export function stageForHours(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  // The epsilon keeps a stage boundary from slipping when hours accumulate as
  // fractions of a tick (150 additions of 0.1 land just under 15).
  return Math.min(MAX_STAGE, Math.floor(hours / HOURS_PER_STAGE + 1e-9));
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
  return true;
}

export function canPlant(plot: Plot): boolean {
  return plot.state === 'tilled' && plot.cropId === null;
}

/** Sow one seed. The caller owns the inventory debit. */
export function plantPlot(plot: Plot, seedId: string): boolean {
  const cropId = SEED_CROPS[seedId];
  if (!cropId || !canPlant(plot)) return false;
  plot.state = 'planted';
  plot.cropId = cropId;
  plot.stage = 0;
  plot.hoursGrown = 0;
  return true;
}

export function canWater(plot: Plot): boolean {
  return plot.state === 'tilled' || plot.state === 'planted' || plot.state === 'ripe';
}

export function waterPlot(plot: Plot): boolean {
  if (!canWater(plot)) return false;
  plot.water = 1;
  return true;
}

export function canHarvest(plot: Plot): boolean {
  return plot.state === 'ripe' && plot.cropId !== null;
}

/**
 * Cut a ripe crop. `next` is the module's rng sampler (0..1) so the extra seed
 * roll stays testable. One extra seed packet is recovered, sometimes two.
 */
export function harvestPlot(plot: Plot, next: () => number): HarvestResult | null {
  if (!canHarvest(plot) || !plot.cropId) return null;
  const result: HarvestResult = {
    cropId: plot.cropId,
    cropCount: 1,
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
 * dry bed stall rather than fail.
 */
export function advancePlot(plot: Plot, hours: number, season?: Season): AdvanceResult {
  const result: AdvanceResult = { grew: false, staged: false, ripened: false, dried: false };
  if (!(hours > 0)) return result;

  if (plot.state === 'planted' && plot.water > MIN_WATER) {
    const stageBefore = plot.stage;
    const grown = hours * seasonGrowthFactor(plot.cropId, season);
    plot.hoursGrown = Math.min(plot.hoursGrown + grown, HOURS_PER_STAGE * MAX_STAGE);
    plot.stage = stageForHours(plot.hoursGrown);
    result.grew = true;
    result.staged = plot.stage !== stageBefore;
    if (plot.stage >= MAX_STAGE) {
      plot.state = 'ripe';
      result.ripened = true;
    }
  }

  if (canWater(plot)) {
    const wetter = Math.max(0, plot.water - hours * WATER_DRAIN_PER_HOUR * seasonDrainFactor(season));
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
      return `Harvest ${(plot.cropId && HARVEST_NOUNS[plot.cropId]) || 'the crop'}`;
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
export function plotHint(plot: Plot, hasHoe: boolean, hasCan: boolean): string {
  switch (plot.state) {
    case 'wild':
      return hasHoe ? 'Break the turf, then choose a seed.' : 'A garden hoe would break this turf.';
    case 'harvested':
      return hasHoe ? 'Turn the soil for another sowing.' : 'A garden hoe would turn this soil.';
    case 'tilled':
      return 'Sow a seed from your pack. The bed takes water once it is planted.';
    case 'planted':
      if (plot.water <= MIN_WATER) {
        return hasCan ? 'The bed has gone dry. Water it to keep the growth going.' : 'The bed has gone dry, and the watering can is not in your pack.';
      }
      return `${cropName(plot.cropId)} is ${Math.round((plot.hoursGrown / (HOURS_PER_STAGE * MAX_STAGE)) * 100)} percent grown. Keep the soil damp.`;
    case 'ripe':
      return `${cropName(plot.cropId)} is ready. Cut it and you may recover seed.`;
  }
}

export function plotView(plot: Plot): PlotView {
  return {
    index: plot.index,
    state: plot.state,
    cropId: plot.cropId,
    stage: plot.stage,
    water: Math.round(plot.water * 100) / 100,
    hoursGrown: Math.round(plot.hoursGrown * 10) / 10,
    label: plotLabel(plot),
  };
}

// --- Persistence ----------------------------------------------------------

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
  if (stage !== null) plot.stage = Math.max(0, Math.min(MAX_STAGE, Math.floor(stage)));
  const water = asNumber(r.water);
  if (water !== null) plot.water = Math.max(0, Math.min(1, water));
  const hours = asNumber(r.hoursGrown);
  if (hours !== null) plot.hoursGrown = Math.max(0, Math.min(HOURS_PER_STAGE * MAX_STAGE, hours));

  // A sown or ripe bed with no crop, or a ripe bed short of full growth, would
  // leave the panel offering a harvest that cannot happen. Fall back instead.
  if (plot.cropId === null && (plot.state === 'planted' || plot.state === 'ripe')) plot.state = 'tilled';
  if (plot.state === 'ripe') {
    plot.stage = MAX_STAGE;
    plot.hoursGrown = HOURS_PER_STAGE * MAX_STAGE;
  } else if (plot.state === 'planted') {
    plot.stage = Math.min(MAX_STAGE - 1, stageForHours(plot.hoursGrown));
  } else {
    // No crop is on the bed, so any growth step or crop id in the save is noise
    // that would block the next sowing.
    plot.cropId = null;
    plot.stage = 0;
    plot.hoursGrown = 0;
  }
  return plot;
}

/** Accept a plot array, a `{ plots }` wrapper, or nothing at all. */
export function parsePlots(saved: unknown): Plot[] {
  const bare = Array.isArray(saved) ? saved : null;
  const wrapped =
    saved && typeof saved === 'object' && Array.isArray((saved as { plots?: unknown }).plots)
      ? ((saved as { plots: unknown[] }).plots)
      : null;
  const source = bare ?? wrapped;
  const plots = createPlots();
  if (!source) return plots;
  for (let i = 0; i < PLOT_COUNT; i++) plots[i] = coercePlot(source[i], i);
  return plots;
}
