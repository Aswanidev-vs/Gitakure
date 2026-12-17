import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FarmingSystem } from '@/game/gameplay/farming/FarmingSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import type { Season } from '@/types';
import { Rng } from '@/utils/rng';
import {
  CROP_LIST,
  MAX_STAGE,
  STAGE_WORDS,
  calendarLine,
  cropDef,
  cropName,
  cropNoun,
  daysToGrow,
  hoursToRipe,
  likedSeasons,
  seasonGrowthFactor,
  seasonNote,
  seedForCrop,
  sowingLine,
  stageHours,
  stageWord,
  waterNeedWord,
  yieldRange,
} from '@/game/gameplay/farming/crops';
import { OFF_SEASON_PACE, STAGE_COUNT, cropDefForSeed, cropDrainFactor, DEFAULT_HOURS_TO_RIPE } from '@/game/gameplay/farming/crops';
import { registerFarmItems } from '@/game/gameplay/farming/items';
import {
  HOURS_PER_STAGE,
  MIN_WATER,
  PLOT_COUNT,
  PLOT_ORIGIN_X,
  PLOT_ORIGIN_Z,
  PLOT_SPACING_X,
  PLOT_SPACING_Z,
  SEASONS,
  SEED_BASKET_ID,
  SEED_CROPS,
  WATER_DRAIN_PER_HOUR,
  advancePlot,
  applyRain,
  basketLabel,
  basketCenter,
  canHarvest,
  canPlant,
  canTill,
  canWater,
  createPlot,
  createPlots,
  fieldStatusWord,
  harvestPlot,
  isDry,
  parseFarm,
  parsePlots,
  plantPlot,
  plotCenter,
  plotDetail,
  plotHint,
  plotId,
  plotLabel,
  plotStateLabel,
  plotView,
  rainsOnDay,
  seasonDrainFactor,
  seedForSeason,
  serializePlots,
  stageForHours,
  tillPlot,
  waterPlot,
} from '@/game/gameplay/farming/plotLogic';

/** Sown, watered bed ready to grow. */
function sownBed(seedId = 'seed_rice') {
  const plot = createPlot(0);
  tillPlot(plot);
  plantPlot(plot, seedId);
  waterPlot(plot);
  return plot;
}

/** An rng sampler that hands back the given rolls in order. */
function rolls(...values: number[]): () => number {
  let at = 0;
  return () => values[Math.min(at++, values.length - 1)]!;
}

/** Grow a bed to ripe on its own calendar, watering it back as it dries. */
function ripen(plot: ReturnType<typeof sownBed>): void {
  for (let step = 0; step < 200 && !canHarvest(plot); step++) {
    if (plot.water <= MIN_WATER) waterPlot(plot);
    advancePlot(plot, 1);
  }
}

describe('farming plot layout', () => {
  it('places six beds in a 3x2 grid on the terrace', () => {
    const plots = createPlots();
    expect(plots).toHaveLength(PLOT_COUNT);
    expect(PLOT_COUNT).toBe(6);

    const first = plotCenter(0);
    const second = plotCenter(1);
    const below = plotCenter(3);
    expect(second.x - first.x).toBeCloseTo(PLOT_SPACING_X, 6);
    expect(second.z).toBeCloseTo(first.z, 6);
    expect(below.z - first.z).toBeCloseTo(PLOT_SPACING_Z, 6);
    expect(below.x).toBeCloseTo(first.x, 6);

    // The field is centred on its origin and stays inside the terrace bounds.
    const xs = plots.map((plot) => plotCenter(plot.index).x);
    const zs = plots.map((plot) => plotCenter(plot.index).z);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(PLOT_ORIGIN_X, 6);
    expect((Math.min(...zs) + Math.max(...zs)) / 2).toBeCloseTo(PLOT_ORIGIN_Z, 6);
    for (const x of xs) expect(x).toBeGreaterThan(-54), expect(x).toBeLessThan(-10);
    for (const z of zs) expect(z).toBeGreaterThan(-15), expect(z).toBeLessThan(45);
  });

  it('starts every bed as unbroken turf with no crop', () => {
    for (const plot of createPlots()) {
      expect(plot.state).toBe('wild');
      expect(plot.cropId).toBeNull();
      expect(plot.stage).toBe(0);
      expect(plot.water).toBe(0);
      expect(plot.hoursGrown).toBe(0);
      expect(plot.wateredDay).toBe(0);
      expect(plotId(plot.index)).toBe(`farm-plot-${plot.index}`);
    }
  });

  it('puts the seed basket in front of the beds, off the soil', () => {
    const basket = basketCenter();
    expect(basket.x).toBe(PLOT_ORIGIN_X);
    expect(basket.z).toBeGreaterThan(PLOT_ORIGIN_Z);
    for (const plot of createPlots()) {
      const center = plotCenter(plot.index);
      expect(Math.abs(center.z - basket.z)).toBeGreaterThan(PLOT_SPACING_Z / 2);
    }
  });
});

describe('farming crop calendars', () => {
  it('publishes seven crops with unique ids and seeds', () => {
    expect(CROP_LIST).toHaveLength(7);
    const ids = CROP_LIST.map((def) => def.id);
    const seeds = CROP_LIST.map((def) => def.seedId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(seeds).size).toBe(seeds.length);
    expect(Object.keys(SEED_CROPS).sort()).toEqual([...seeds].sort());
    for (const def of CROP_LIST) {
      expect(SEED_CROPS[def.seedId]).toBe(def.id);
      expect(seedForCrop(def.id)).toBe(def.seedId);
      expect(cropDefForSeed(def.seedId)?.id).toBe(def.id);
      expect(cropDef(def.id)?.name).toBe(def.name);
      expect(['Kerala', 'Japan']).toContain(def.origin);
    }
    expect(cropDef(null)).toBeNull();
    expect(cropDefForSeed('seed_wheat')).toBeNull();
    expect(cropName(null)).toBe('Bed');
    expect(cropNoun(null)).toBe('the crop');
  });

  it('gives every crop a full season table of positive paces', () => {
    for (const def of CROP_LIST) {
      for (const season of SEASONS) {
        const pace = seasonGrowthFactor(def.id, season);
        expect(pace).toBe(def.seasons[season]);
        expect(pace).toBeGreaterThan(0);
        expect(pace).toBeLessThanOrEqual(2);
      }
      // Every crop likes at least one season; the table is never all off-season.
      expect(likedSeasons(def.id).length).toBeGreaterThan(0);
      expect(yieldRange(def.id)[0]).toBeGreaterThanOrEqual(1);
      expect(yieldRange(def.id)[1]).toBeGreaterThanOrEqual(yieldRange(def.id)[0]);
    }
  });

  it('reads the season a crop takes to, and what it does off-season', () => {
    expect(seasonGrowthFactor('rice', 'monsoon')).toBe(1.6);
    expect(seasonGrowthFactor('rice', 'winter')).toBe(0.55);
    expect(seasonGrowthFactor('chili', 'summer')).toBe(1.45);
    expect(seasonGrowthFactor('daikon', 'winter')).toBe(1.25);
    expect(seasonGrowthFactor('persimmon', 'autumn')).toBe(1.35);

    // No season, or a crop nobody wrote a calendar for: slower, never stopped.
    expect(seasonGrowthFactor('rice', undefined)).toBe(1);
    expect(seasonGrowthFactor(null, 'spring')).toBe(OFF_SEASON_PACE);
    expect(seasonGrowthFactor('mango', 'spring')).toBe(OFF_SEASON_PACE);

    expect(likedSeasons('rice')).toEqual(['monsoon', 'spring']);
    expect(likedSeasons('chili')).toEqual(['summer', 'autumn']);
    expect(likedSeasons('persimmon')).toEqual(['autumn', 'summer']);
    expect(likedSeasons(null)).toEqual([]);
  });

  it('measures each crop in its own hours and days', () => {
    expect(hoursToRipe('rice')).toBe(15);
    expect(hoursToRipe('tapioca')).toBe(36);
    expect(hoursToRipe('soybean')).toBe(60);
    expect(hoursToRipe('persimmon')).toBe(120);
    expect(hoursToRipe(null)).toBe(DEFAULT_HOURS_TO_RIPE);
    expect(hoursToRipe('mango')).toBe(DEFAULT_HOURS_TO_RIPE);

    expect(stageHours('rice')).toBe(HOURS_PER_STAGE);
    expect(stageHours('persimmon')).toBe(40);

    expect(daysToGrow('rice')).toBe(1);
    expect(daysToGrow('tapioca')).toBe(2);
    expect(daysToGrow('soybean')).toBe(3);
    expect(daysToGrow('persimmon')).toBe(5);
    expect(daysToGrow(null)).toBe(1);
  });

  it('states the water need in words and in how fast the bed dries', () => {
    expect(waterNeedWord('daikon')).toBe('drinks deep');
    expect(waterNeedWord('rice')).toBe('drinks deep');
    expect(waterNeedWord('banana')).toBe('steady drinker');
    expect(waterNeedWord('soybean')).toBe('steady drinker');
    expect(waterNeedWord('tapioca')).toBe('holds the damp');
    expect(waterNeedWord('persimmon')).toBe('holds the damp');
    expect(waterNeedWord(null)).toBe('drinks deep');

    // A thirsty crop drinks its bed down quicker; rice sits at the neutral rate.
    expect(cropDrainFactor('rice')).toBeCloseTo(1, 10);
    expect(cropDrainFactor(null)).toBeCloseTo(1, 10);
    expect(cropDrainFactor('daikon')).toBeCloseTo(1.04, 10);
    expect(cropDrainFactor('tapioca')).toBeCloseTo(0.8, 10);
    expect(cropDrainFactor('daikon')).toBeGreaterThan(cropDrainFactor('tapioca'));
  });

  it('writes one line of calendar per seed', () => {
    expect(calendarLine('rice')).toBe('Kerala · 1 day · likes the monsoon and the spring');
    expect(calendarLine('persimmon')).toBe('Japan · 5 days · likes the autumn and the summer');
    expect(calendarLine(null)).toBe('');

    expect(seasonNote('rice', 'monsoon')).toBe('Rice takes to the monsoon.');
    expect(seasonNote('rice', 'spring')).toBe('Rice does well enough in the spring.');
    expect(seasonNote('rice', 'winter')).toBe('Rice is out of season, so it only creeps along in the winter.');
    expect(seasonNote(null, 'spring')).toBe('');

    expect(sowingLine('rice', 'monsoon')).toBe('Rice sown. It takes to the monsoon.');
    expect(sowingLine('rice', 'spring')).toBe('Rice sown. It will grow steadily enough.');
    expect(sowingLine('rice', 'summer')).toBe('Rice sown. Out of season it only creeps along.');
    expect(sowingLine(null, 'spring')).toBe('Seed sown.');
  });
});

describe('farming growth stages', () => {
  it('names four visible steps, seedling through ripe', () => {
    expect(STAGE_COUNT).toBe(4);
    expect(STAGE_WORDS).toEqual(['seedling', 'young', 'grown', 'ripe']);
    expect(stageWord(0)).toBe('seedling');
    expect(stageWord(1)).toBe('young');
    expect(stageWord(2)).toBe('grown');
    expect(stageWord(3)).toBe('ripe');
    // Stage steps are read off a real number, so fractional values still word up.
    expect(stageWord(0.5)).toBe('seedling');
    expect(stageWord(1.6)).toBe('young');
    expect(stageWord(Number.NaN)).toBe('seedling');
  });

  it('walks a rice bed seedling, young, grown, ripe, five hours at a time', () => {
    const plot = sownBed();
    expect(stageWord(plot.stage)).toBe('seedling');

    advancePlot(plot, 4.9);
    expect(plot.stage).toBe(0);
    expect(plot.state).toBe('planted');

    const young = advancePlot(plot, 0.1);
    expect(young).toMatchObject({ grew: true, staged: true, ripened: false });
    expect(plot.stage).toBe(1);
    expect(plotView(plot).stageWord).toBe('young');

    const grown = advancePlot(plot, 5);
    expect(grown).toMatchObject({ staged: true, ripened: false });
    expect(plot.stage).toBe(2);
    expect(plotView(plot).stageWord).toBe('grown');
    expect(canHarvest(plot)).toBe(false);

    const ripe = advancePlot(plot, 5);
    expect(ripe).toMatchObject({ staged: true, ripened: true });
    expect(plot.stage).toBe(MAX_STAGE);
    expect(plot.state).toBe('ripe');
    expect(plotView(plot).stageWord).toBe('ripe');
    expect(canHarvest(plot)).toBe(true);
  });

  it('gives a slow crop a longer calendar for the same three steps', () => {
    const plot = sownBed('seed_persimmon');
    // Forty hours per step, watered back between steps so the bed does not stall.
    advancePlot(plot, 40);
    expect(plot.stage).toBe(1);
    waterPlot(plot);
    advancePlot(plot, 40);
    expect(plot.stage).toBe(2);
    waterPlot(plot);
    advancePlot(plot, 40);
    expect(plot.stage).toBe(MAX_STAGE);
    expect(plot.state).toBe('ripe');
    expect(plot.hoursGrown).toBe(120);
  });

  it('stages growth on the crop calendar, not a fixed five hours', () => {
    expect(stageForHours(0)).toBe(0);
    expect(stageForHours(HOURS_PER_STAGE - 0.01)).toBe(0);
    expect(stageForHours(HOURS_PER_STAGE)).toBe(1);
    expect(stageForHours(14.99, 'rice')).toBe(2);
    expect(stageForHours(15, 'rice')).toBe(MAX_STAGE);
    expect(stageForHours(40, 'persimmon')).toBe(1);
    expect(stageForHours(9999, 'persimmon')).toBe(MAX_STAGE);
    expect(stageForHours(-4)).toBe(0);
    expect(stageForHours(Number.NaN)).toBe(0);
  });

  it('caps banked hours at the crop calendar and never re-ripens a ripe bed', () => {
    const plot = sownBed('seed_rice');
    advancePlot(plot, 30);
    expect(plot.hoursGrown).toBe(15);
    expect(plot.stage).toBe(MAX_STAGE);

    const again = advancePlot(plot, 6);
    expect(again.ripened).toBe(false);
    expect(again.staged).toBe(false);
    expect(plot.state).toBe('ripe');
    expect(plot.hoursGrown).toBe(15);
    // A ripe bed still dries out, which is what the panel's hint warns about.
    expect(again.dried).toBe(true);
    expect(plot.water).toBeLessThan(1);
  });

  it('grows fast in season and only creeps along out of it', () => {
    const monsoon = sownBed();
    advancePlot(monsoon, 4, 'monsoon');
    expect(monsoon.hoursGrown).toBeCloseTo(6.4);
    expect(monsoon.stage).toBe(1);

    const winter = sownBed();
    advancePlot(winter, 4, 'winter');
    expect(winter.hoursGrown).toBeCloseTo(2.2);
    expect(winter.stage).toBe(0);
    expect(winter.hoursGrown).toBeLessThan(monsoon.hoursGrown);

    const summer = sownBed();
    advancePlot(summer, 4, 'summer');
    expect(summer.hoursGrown).toBeCloseTo(3.2);
  });

  it('stalls a dry bed without killing it, and resumes where it stopped', () => {
    const plot = createPlot(0);
    tillPlot(plot);
    plantPlot(plot, 'seed_chili');
    expect(plot.water).toBe(0);
    expect(isDry(plot)).toBe(true);

    const dry = advancePlot(plot, 10);
    expect(dry.grew).toBe(false);
    expect(plot.hoursGrown).toBe(0);
    expect(plot.state).toBe('planted');
    expect(plot.cropId).toBe('chili');

    waterPlot(plot, 3);
    expect(plot.water).toBe(1);
    expect(plot.wateredDay).toBe(3);
    advancePlot(plot, 10);
    expect(plot.stage).toBe(2);
    expect(plot.state).toBe('planted');
    expect(plot.cropId).toBe('chili');
  });

  it('judges growth on the water the bed held when the interval began', () => {
    const plot = sownBed();
    plot.water = 0.25;
    const result = advancePlot(plot, 3);
    expect(result.grew).toBe(true);
    expect(plot.hoursGrown).toBe(3);
    expect(plot.water).toBeLessThan(MIN_WATER);

    const stalled = advancePlot(plot, 3);
    expect(stalled.grew).toBe(false);
    expect(plot.hoursGrown).toBe(3);
  });

  it('ignores zero and backwards time', () => {
    const plot = sownBed();
    expect(advancePlot(plot, 0)).toEqual({ grew: false, staged: false, ripened: false, dried: false });
    expect(advancePlot(plot, -5)).toEqual({ grew: false, staged: false, ripened: false, dried: false });
    expect(plot.hoursGrown).toBe(0);
    expect(plot.water).toBe(1);
  });
});

describe('farming soil moisture', () => {
  it('drains a neutral bed by one thirty-sixth per hour', () => {
    const plot = sownBed();
    const drained = advancePlot(plot, 1);
    expect(drained.dried).toBe(true);
    expect(plot.water).toBeCloseTo(1 - WATER_DRAIN_PER_HOUR, 6);

    advancePlot(plot, 36);
    expect(plot.water).toBe(0);
    expect(plot.water).toBeLessThanOrEqual(MIN_WATER);
    expect(isDry(plot)).toBe(true);
  });

  it('drains by season: monsoon keeps beds damp, summer drinks them dry', () => {
    expect(seasonDrainFactor('monsoon')).toBe(0.45);
    expect(seasonDrainFactor('summer')).toBe(1.4);
    expect(seasonDrainFactor(undefined)).toBe(1);

    const monsoon = sownBed();
    advancePlot(monsoon, 10, 'monsoon');
    const summer = sownBed();
    advancePlot(summer, 10, 'summer');
    expect(monsoon.water).toBeCloseTo(1 - 10 * WATER_DRAIN_PER_HOUR * 0.45, 6);
    expect(summer.water).toBeCloseTo(1 - 10 * WATER_DRAIN_PER_HOUR * 1.4, 6);
    expect(monsoon.water).toBeGreaterThan(summer.water);

    const winter = sownBed();
    advancePlot(winter, 10, 'winter');
    expect(winter.water).toBeCloseTo(1 - 10 * WATER_DRAIN_PER_HOUR * 0.7, 6);
  });

  it('drains by crop: a thirsty daikon bed dries faster than a tapioca bed', () => {
    const daikon = sownBed('seed_daikon');
    advancePlot(daikon, 10, 'autumn');
    const tapioca = sownBed('seed_tapioca');
    advancePlot(tapioca, 10, 'autumn');

    expect(daikon.water).toBeCloseTo(1 - 10 * WATER_DRAIN_PER_HOUR * 1.1 * 1.04, 6);
    expect(tapioca.water).toBeCloseTo(1 - 10 * WATER_DRAIN_PER_HOUR * 1.1 * 0.8, 6);
    expect(daikon.water).toBeLessThan(tapioca.water);
  });

  it('never drains below zero', () => {
    const plot = sownBed();
    for (let i = 0; i < 20; i++) advancePlot(plot, 12, 'summer');
    expect(plot.water).toBe(0);
    expect(plot.water).toBeGreaterThanOrEqual(0);
  });

  it('waters a bed in use back to full, and refuses a bed not in use', () => {
    const wild = createPlot(0);
    expect(canWater(wild)).toBe(false);
    expect(waterPlot(wild, 2)).toBe(false);
    expect(wild.water).toBe(0);
    expect(wild.wateredDay).toBe(0);

    const harvested = createPlot(1);
    harvested.state = 'harvested';
    expect(canWater(harvested)).toBe(false);
    expect(waterPlot(harvested)).toBe(false);

    const plot = createPlot(0);
    tillPlot(plot);
    advancePlot(plot, 12);
    expect(plot.water).toBeLessThan(0.8);
    expect(waterPlot(plot, 4)).toBe(true);
    expect(plot).toMatchObject({ water: 1, wateredDay: 4 });

    const ripe = sownBed();
    ripen(ripe);
    expect(ripe.state).toBe('ripe');
    ripe.water = 0;
    expect(waterPlot(ripe, 9)).toBe(true);
    expect(ripe.water).toBe(1);
  });

  it('only reports a bed as dry while a crop is on it', () => {
    const tilled = createPlot(0);
    tillPlot(tilled);
    expect(isDry(tilled)).toBe(false);

    const planted = sownBed('seed_rice');
    expect(isDry(planted)).toBe(false);
    planted.water = MIN_WATER;
    expect(isDry(planted)).toBe(true);
    planted.water = MIN_WATER + 0.01;
    expect(isDry(planted)).toBe(false);
  });
});

describe('farming rain and the seed basket', () => {
  const springDays = Array.from({ length: 400 }, (_, i) => i + 1);

  it('hashes its weather so the same day reloads the same way', () => {
    const wet = springDays.find((day) => rainsOnDay(day, 'spring'))!;
    expect(rainsOnDay(wet, 'spring')).toBe(true);
    expect(rainsOnDay(wet, 'spring')).toBe(true);
    // Monsoon is the wet season and summer the dry one, over the same days.
    const count = (season: Season) => springDays.slice(0, 200).filter((day) => rainsOnDay(day, season)).length;
    expect(count('monsoon')).toBeGreaterThan(count('summer'));
  });

  it('wets broken and sown beds, and leaves wild turf alone', () => {
    const wet = springDays.find((day) => rainsOnDay(day, 'spring'))!;
    const plots = createPlots();
    tillPlot(plots[0]!);
    tillPlot(plots[1]!);
    plantPlot(plots[1]!, 'seed_rice');
    plots[1]!.water = 0.5;

    const result = applyRain(plots, 'spring', wet);
    expect(result).toEqual({ rained: true, wetted: 2 });
    expect(plots[0]!.water).toBeCloseTo(0.25, 6);
    expect(plots[1]!.water).toBeCloseTo(0.75, 6);
    expect(plots[2]!.water).toBe(0);

    // Never overfills, and never rains on a dry day.
    plots[1]!.water = 0.95;
    applyRain(plots, 'spring', wet);
    expect(plots[1]!.water).toBe(1);

    const dry = springDays.find((day) => !rainsOnDay(day, 'spring'))!;
    expect(applyRain(plots, 'spring', dry)).toEqual({ rained: false, wetted: 0 });
  });

  it('offers a seed in season, one packet a morning', () => {
    for (const season of SEASONS) {
      for (let day = 1; day < 40; day++) {
        const seed = seedForSeason(season, day);
        const def = cropDefForSeed(seed);
        expect(def).not.toBeNull();
        // Once a season has crops that like it, the basket never offers an off-season one.
        const fitting = CROP_LIST.filter((crop) => crop.seasons[season] >= 1.05);
        if (fitting.length > 0) expect(fitting.map((crop) => crop.seedId)).toContain(seed);
        expect(seedForSeason(season, day)).toBe(seed);
      }
    }
    expect(basketLabel(true)).toBe('Take a seed packet');
    expect(basketLabel(false)).toBe('The basket is bare until morning');
  });
});

describe('farming bed lifecycle', () => {
  it('tills turf into a seed bed and clears any old crop', () => {
    const plot = sownBed();
    advancePlot(plot, 6);
    expect(plot.state).toBe('planted');
    expect(canTill(plot)).toBe(false);
    expect(tillPlot(plot)).toBe(false);

    const harvested = createPlot(2);
    harvested.state = 'harvested';
    harvested.cropId = 'rice';
    harvested.stage = MAX_STAGE;
    expect(canTill(harvested)).toBe(true);
    expect(tillPlot(harvested)).toBe(true);
    expect(harvested).toMatchObject({
      state: 'tilled',
      cropId: null,
      stage: 0,
      water: 0,
      hoursGrown: 0,
      wateredDay: 0,
    });
  });

  it('sows only on a broken bed and only with a real seed', () => {
    const wild = createPlot(1);
    expect(canPlant(wild)).toBe(false);
    expect(plantPlot(wild, 'seed_rice')).toBe(false);

    const plot = createPlot(1);
    tillPlot(plot);
    expect(canPlant(plot)).toBe(true);
    expect(plantPlot(plot, 'seed_wheat')).toBe(false);
    expect(plantPlot(plot, 'seed_banana')).toBe(true);
    expect(plot).toMatchObject({ state: 'planted', cropId: 'banana', stage: 0, hoursGrown: 0 });
    expect(canPlant(plot)).toBe(false);
    // A bed cannot be resown over a standing crop.
    expect(plantPlot(plot, 'seed_rice')).toBe(false);
    expect(plot.cropId).toBe('banana');
  });
});

describe('farming harvest', () => {
  it('rolls the yield inside the crop calendar and keeps seed back', () => {
    const low = sownBed('seed_rice');
    ripen(low);
    expect(canHarvest(low)).toBe(true);
    expect(harvestPlot(low, rolls(0.1, 0.2))).toEqual({
      cropId: 'rice',
      cropCount: 1,
      seedId: 'seed_rice',
      seedCount: 1,
    });
    expect(low.state).toBe('harvested');
    expect(low).toMatchObject({ stage: 0, hoursGrown: 0 });
    expect(canHarvest(low)).toBe(false);
    expect(harvestPlot(low, () => 0.1)).toBeNull();

    const high = sownBed('seed_rice');
    ripen(high);
    expect(harvestPlot(high, rolls(0.9, 0.9))).toMatchObject({ cropCount: 2, seedCount: 2 });
  });

  it('gives a heavier crop a heavier yield range', () => {
    expect(yieldRange('rice')).toEqual([1, 2]);
    expect(yieldRange('banana')).toEqual([2, 3]);
    expect(yieldRange('persimmon')).toEqual([3, 6]);
    expect(yieldRange('mango')).toEqual([1, 1]);

    const banana = sownBed('seed_banana');
    ripen(banana);
    expect(harvestPlot(banana, rolls(0, 0))).toEqual({
      cropId: 'banana',
      cropCount: 2,
      seedId: 'seed_banana',
      seedCount: 1,
    });

    const persimmon = sownBed('seed_persimmon');
    ripen(persimmon);
    expect(harvestPlot(persimmon, rolls(0.5, 0.5))).toMatchObject({ cropCount: 5, seedCount: 2 });
  });

  it('keeps a yield inside its range and always hands seed back', () => {
    // A sampler that returns the top of its range is clamped to the crop's high.
    const plot = sownBed('seed_rice');
    ripen(plot);
    const over = harvestPlot(plot, rolls(1, 1));
    expect(over?.cropCount).toBe(2);

    for (const def of CROP_LIST) {
      // Every crop returns at least one packet of its own seed, so a bed can
      // never be sown out, whatever the roll.
      for (const roll of [0, 0.25, 0.5, 0.75, 0.99]) {
        const bed = sownBed(def.seedId);
        ripen(bed);
        expect(canHarvest(bed)).toBe(true);
        const result = harvestPlot(bed, rolls(roll, roll))!;
        const [low, high] = yieldRange(def.id);
        expect(result.cropId).toBe(def.id);
        expect(result.seedId).toBe(def.seedId);
        expect(result.cropCount).toBeGreaterThanOrEqual(low);
        expect(result.cropCount).toBeLessThanOrEqual(high);
        expect(result.seedCount).toBeGreaterThanOrEqual(1);
        expect(result.seedCount).toBeLessThanOrEqual(2);
      }
    }
  });

  it('refuses to harvest an unripe bed', () => {
    const plot = sownBed();
    advancePlot(plot, 4);
    expect(canHarvest(plot)).toBe(false);
    expect(harvestPlot(plot, () => 0)).toBeNull();
    expect(plot.state).toBe('planted');

    const tilled = createPlot(0);
    tillPlot(tilled);
    expect(canHarvest(tilled)).toBe(false);
    expect(harvestPlot(tilled, () => 0)).toBeNull();
  });
});

describe('farming items', () => {
  it('registers every crop and every seed packet in the shared catalogue', () => {
    registerFarmItems();
    for (const def of CROP_LIST) {
      expect(ITEM_DEFS[def.id]).toBeDefined();
      expect(ITEM_DEFS[def.seedId]).toBeDefined();
      // The inventory will only hold ids the catalogue knows, so a harvest or a
      // seed packet that is missing here would silently vanish from the pack.
      expect(ITEM_DEFS[def.id]!.name.length).toBeGreaterThan(0);
      expect(ITEM_DEFS[def.seedId]!.category).toBe('tools');
    }
    expect(ITEM_DEFS.seed_tapioca!.name).toBe('Tapioca Cuttings');
    expect(ITEM_DEFS.tapioca!.category).toBe('food');
    expect(ITEM_DEFS.persimmon!.icon).toBe('orange');
    // Registration is idempotent: init runs again after a reload.
    registerFarmItems();
    expect(ITEM_DEFS.rice!.name).toBe('Rice Paddy');
  });
});

describe('farming copy', () => {
  const states = ['wild', 'tilled', 'planted', 'ripe', 'harvested'] as const;

  it('labels the interactable by bed state', () => {
    const labels = states.map((state) => {
      const plot = createPlot(0);
      plot.state = state;
      plot.cropId = 'rice';
      return plotLabel(plot);
    });
    expect(labels).toEqual([
      'Till the soil',
      'Sow a seed',
      'Water the bed',
      'Harvest the rice',
      'Turn the soil',
    ]);
  });

  it('names the crop being harvested and the state of the bed', () => {
    const plot = createPlot(0);
    plot.state = 'ripe';
    plot.cropId = 'banana';
    expect(plotLabel(plot)).toBe('Harvest the bananas');
    expect(plotStateLabel(plot)).toBe('Ready to cut');
    expect(cropName('chili')).toBe('Green chilli');

    expect(states.map((state) => plotStateLabel({ state }))).toEqual([
      'Unbroken turf',
      'Open bed',
      'Growing',
      'Ready to cut',
      'Cleared',
    ]);
  });

  it('writes plain copy without exclamation marks', () => {
    const lines: string[] = [];
    for (const state of states) {
      for (const cropId of [null, ...CROP_LIST.map((def) => def.id)]) {
        const plot = createPlot(0);
        plot.state = state;
        plot.cropId = cropId;
        lines.push(plotLabel(plot), plotStateLabel(plot), plotDetail(plot));
        lines.push(plotHint(plot, true, true), plotHint(plot, false, false));
      }
    }
    for (const season of SEASONS) {
      for (const def of CROP_LIST) {
        lines.push(calendarLine(def.id), seasonNote(def.id, season), sowingLine(def.id, season));
        lines.push(plotHint(sownBed(def.seedId), true, true, season));
      }
    }
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toContain('!');
      expect(line).not.toContain('!!');
      expect(line.trim()).toBe(line);
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it('points at the missing tool and at the season', () => {
    const wild = createPlot(0);
    expect(plotHint(wild, true, true)).toMatch(/break the turf/i);
    expect(plotHint(wild, false, true)).toMatch(/hoe/i);

    const dry = sownBed();
    dry.water = 0;
    expect(plotHint(dry, true, true)).toMatch(/water/i);
    expect(plotHint(dry, true, false)).toMatch(/watering can/i);

    const growing = sownBed();
    advancePlot(growing, 5);
    expect(plotHint(growing, true, true, 'monsoon')).toMatch(/taking to the monsoon/i);
    expect(plotHint(growing, true, true, 'spring')).toMatch(/steady pace/i);
    expect(plotHint(growing, true, true, 'winter')).toMatch(/creeps along/i);
    expect(plotHint(growing, true, true)).toMatch(/33 percent grown/i);
  });

  it('says in one word how the field stands', () => {
    const plots = createPlots();
    expect(fieldStatusWord(plots)).toBe('Fallow');

    tillPlot(plots[0]!);
    expect(fieldStatusWord(plots)).toBe('Tended');

    plantPlot(plots[0]!, 'seed_rice');
    waterPlot(plots[0]!, 1);
    expect(fieldStatusWord(plots)).toBe('Growing');

    plots[0]!.water = 0;
    expect(fieldStatusWord(plots)).toBe('Dry');

    waterPlot(plots[0]!, 2);
    ripen(plots[0]!);
    expect(fieldStatusWord(plots)).toBe('Ripe');

    // A ripe bed outranks anything else on the field.
    plots[2]!.state = 'planted';
    plots[2]!.cropId = 'chili';
    expect(fieldStatusWord(plots)).toBe('Ripe');
  });

  it('gives every bed row a second line', () => {
    const wild = createPlot(0);
    expect(plotDetail(wild)).toBe('never broken');

    const tilled = createPlot(0);
    tillPlot(tilled);
    expect(plotDetail(tilled)).toBe('open bed, waiting for a seed');
    tilled.water = 0.6;
    expect(plotDetail(tilled)).toBe('open bed, damp');

    const planted = sownBed();
    expect(plotDetail(planted)).toBe('seedling and damp');
    advancePlot(planted, 5);
    expect(plotDetail(planted)).toBe('young and damp');
    planted.water = 0;
    expect(plotDetail(planted)).toBe('young, dry — needs water');

    const ripe = sownBed();
    ripen(ripe);
    ripe.water = 0;
    expect(plotDetail(ripe)).toBe('ripe, dry — water it or cut it');
    ripe.water = 1;
    expect(plotDetail(ripe)).toBe('ripe and damp');

    const cleared = createPlot(0);
    cleared.state = 'harvested';
    expect(plotDetail(cleared)).toBe('cleared, ready to turn');
  });
});

describe('farming persistence', () => {
  it('round-trips every bed field', () => {
    const plots = createPlots();
    tillPlot(plots[0]!);
    plantPlot(plots[0]!, 'seed_rice');
    waterPlot(plots[0]!, 2);
    advancePlot(plots[0]!, 7);
    tillPlot(plots[3]!);
    plots[3]!.water = 0.5;

    const saved = serializePlots(plots);
    // Serialising hands back copies, so a save cannot be edited by the live beds.
    expect(saved[0]).not.toBe(plots[0]);
    expect(saved[0]).toEqual(plots[0]);

    const restored = parsePlots({ plots: saved });
    expect(restored).toHaveLength(PLOT_COUNT);
    expect(restored[0]).toMatchObject({
      state: 'planted',
      cropId: 'rice',
      stage: 1,
      hoursGrown: 7,
      wateredDay: 2,
    });
    expect(restored[0]!.water).toBeCloseTo(plots[0]!.water, 6);
    expect(restored[3]).toMatchObject({ state: 'tilled', water: 0.5 });
    expect(restored[1]).toMatchObject({ state: 'wild', cropId: null });
  });

  it('accepts a bare array as well as the wrapper', () => {
    const restored = parsePlots([{ state: 'ripe', cropId: 'chili', stage: 3, water: 0.4, hoursGrown: 15 }]);
    expect(restored[0]).toMatchObject({ state: 'ripe', cropId: 'chili', stage: MAX_STAGE });
  });

  it('reads the basket day alongside the beds', () => {
    const farm = parseFarm({ plots: serializePlots(createPlots()), basketDay: 4 });
    expect(farm.plots).toHaveLength(PLOT_COUNT);
    expect(farm.basketDay).toBe(4);

    // A bare array, a dam and a shoal of junk all leave the basket empty at day 0.
    expect(parseFarm(serializePlots(createPlots())).basketDay).toBe(0);
    expect(parseFarm(undefined).basketDay).toBe(0);
    expect(parseFarm({ plots: [], basketDay: -3 }).basketDay).toBe(0);
    expect(parseFarm({ plots: [], basketDay: 'many' }).basketDay).toBe(0);
    expect(parseFarm({ plots: [], basketDay: 2.9 }).basketDay).toBe(2);
    expect(parseFarm({ plots: [], basketDay: Number.NaN }).basketDay).toBe(0);
  });

  it('falls back to wild beds on garbage', () => {
    for (const garbage of [undefined, null, 42, 'nope', {}, { plots: 'nope' }, [], { plots: [] }]) {
      const restored = parsePlots(garbage);
      expect(restored).toHaveLength(PLOT_COUNT);
      for (const plot of restored) {
        expect(plot.state).toBe('wild');
        expect(plot.cropId).toBeNull();
        expect(plot.stage).toBe(0);
      }
    }

    const messy = parsePlots([
      { state: 'bogus', cropId: 'gold', stage: 99, water: -3, hoursGrown: 'x' },
      { state: 'planted' },
      42,
    ]);
    expect(messy[0]).toMatchObject({ state: 'wild', cropId: null, stage: 0, water: 0, hoursGrown: 0 });
    // A sown bed with no crop is repaired to a bed you can sow again, so the
    // panel never offers a harvest that cannot happen.
    expect(messy[1]).toMatchObject({ state: 'tilled', cropId: null, stage: 0, hoursGrown: 0 });
    expect(messy[2]).toMatchObject({ state: 'wild', cropId: null });
  });

  it('drops a crop id nobody grows', () => {
    const restored = parsePlots([
      { state: 'planted', cropId: 'mango', hoursGrown: 5, water: 0.5 },
      { state: 'ripe', cropId: 'wheat', stage: 3, water: 0.5 },
      { state: 'tilled', cropId: 'rice', stage: 2, hoursGrown: 9 },
    ]);
    expect(restored[0]).toMatchObject({ state: 'tilled', cropId: null, stage: 0, hoursGrown: 0 });
    expect(restored[1]).toMatchObject({ state: 'tilled', cropId: null });
    // No crop on the bed means any growth step in the save is noise.
    expect(restored[2]).toMatchObject({ state: 'tilled', cropId: null, stage: 0, hoursGrown: 0 });
    // The moisture it carried is still trustworthy and is kept.
    expect(restored[0]!.water).toBeCloseTo(0.5, 6);
  });

  it('clamps out-of-range numbers and keeps a ripe bed harvestable', () => {
    const restored = parsePlots([
      { state: 'planted', cropId: 'rice', stage: 9, water: 4.5, hoursGrown: 400, wateredDay: 3.7 },
      { state: 'ripe', cropId: 'persimmon', stage: 0, water: -2, hoursGrown: 1 },
    ]);
    expect(restored[0]!.water).toBe(1);
    expect(restored[0]!.hoursGrown).toBe(hoursToRipe('rice'));
    // A planted bed is never saved already at the ripe step.
    expect(restored[0]!.stage).toBe(MAX_STAGE - 1);
    expect(restored[0]!.wateredDay).toBe(3);
    expect(canHarvest(restored[0]!)).toBe(false);

    // A ripe bed is repaired to full growth, so it can be cut.
    expect(restored[1]).toMatchObject({ state: 'ripe', cropId: 'persimmon', stage: MAX_STAGE, water: 0 });
    expect(restored[1]!.hoursGrown).toBe(hoursToRipe('persimmon'));
    expect(canHarvest(restored[1]!)).toBe(true);
    expect(harvestPlot(restored[1]!, rolls(0.3, 0.6))).toMatchObject({ cropId: 'persimmon' });
  });

  it('reads an older save that carried a growth step instead of hours', () => {
    const restored = parsePlots([
      { state: 'planted', cropId: 'persimmon', stage: 2, water: 1 },
      { state: 'planted', cropId: 'tapioca', stage: 1, water: 1 },
    ]);
    // 2 steps of a 120-hour crop is 80 hours, which is still step 2.
    expect(restored[0]!.hoursGrown).toBe(80);
    expect(restored[0]!.stage).toBe(2);
    // 1 step of a 36-hour crop is 12 hours, which is step 1.
    expect(restored[1]!.hoursGrown).toBe(12);
    expect(restored[1]!.stage).toBe(1);
  });

  it('ignores beds in the save beyond the sixth and fills the gaps', () => {
    const restored = parsePlots([
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
      { state: 'tilled' },
    ]);
    expect(restored).toHaveLength(PLOT_COUNT);
    expect(restored.every((plot) => plot.state === 'tilled' && plot.index < PLOT_COUNT)).toBe(true);
    expect(restored.map((plot) => plot.index)).toEqual([0, 1, 2, 3, 4, 5]);

    const partial = parsePlots([{ state: 'tilled' }]);
    expect(partial[0]!.state).toBe('tilled');
    expect(partial[5]).toMatchObject({ state: 'wild', index: 5 });
  });
});

describe('farming ui view', () => {
  it('publishes rounded bed numbers and the current label', () => {
    const plot = sownBed();
    advancePlot(plot, 5);
    expect(plot.stage).toBe(1);
    plot.water = 0.66666;
    plot.hoursGrown = 7.77;
    const view = plotView(plot);
    expect(view).toMatchObject({
      index: 0,
      state: 'planted',
      cropId: 'rice',
      name: 'Rice',
      stage: 1,
      stageWord: 'young',
      water: 0.67,
      waterPercent: 67,
      damp: true,
      dry: false,
      hoursGrown: 7.8,
      label: 'Water the bed',
      detail: 'young and damp',
    });
  });

  it('names an unsown bed after its state, not its crop', () => {
    const wild = createPlot(0);
    expect(plotView(wild)).toMatchObject({
      name: 'Unbroken turf',
      cropId: null,
      label: 'Till the soil',
      waterPercent: 0,
      damp: false,
      dry: false,
    });
    const tilled = createPlot(0);
    tillPlot(tilled);
    expect(plotView(tilled).name).toBe('Open bed');
    tilled.water = MIN_WATER;
    expect(plotView(tilled).damp).toBe(false);
    expect(plotView(tilled).detail).toBe('open bed, waiting for a seed');
  });
});

// The system class is the only part that touches Three.js. This block runs it
// against a stub context to prove the rules reach the beds, the interactables
// and the published UI slice, and that teardown releases what it built.
describe('farming system wiring', () => {
  function harness(options: { day?: number; season?: Season } = {}) {
    const counts: Record<string, number> = { hoe: 1, watering_can: 1, seed_rice: 3, seed_banana: 0, seed_chili: 2 };
    const labels = new Map<string, string>();
    const interactables: Interactable[] = [];
    const toasts: string[] = [];
    const anims: string[] = [];
    let refreshes = 0;
    const clock: { day: number; timeOfDay: number; season: Season } = {
      day: options.day ?? 1,
      timeOfDay: 0.5,
      season: options.season ?? 'spring',
    };
    const scene = new THREE.Scene();
    const ctx = {
      scene,
      inventory: {
        has: (id: string) => (counts[id] ?? 0) > 0,
        count: (id: string) => counts[id] ?? 0,
        add: (id: string, amount = 1) => {
          counts[id] = (counts[id] ?? 0) + amount;
          return true;
        },
        remove: (id: string, amount = 1) => {
          if ((counts[id] ?? 0) < amount) return false;
          counts[id] = (counts[id] ?? 0) - amount;
          return true;
        },
      },
      interactions: { setLabel: (id: string, label: string) => labels.set(id, label) },
      rng: new Rng(7),
      heightAt: () => 2,
      addInteractable: (item: Interactable) => interactables.push(item),
      removeInteractable: (id: string) => {
        const at = interactables.findIndex((item) => item.id === id);
        if (at >= 0) interactables.splice(at, 1);
      },
      setAnim: (state: string) => anims.push(state),
      toast: (text: string) => toasts.push(text),
      refreshUi: () => {
        refreshes += 1;
      },
      clock: () => clock,
    } as unknown as GameplayContext;
    const farm = new FarmingSystem();
    farm.init(ctx);
    return { farm, ctx, scene, counts, labels, interactables, toasts, anims, clock, refreshes: () => refreshes };
  }

  it('registers six beds and the seed basket, and releases them all on dispose', () => {
    const h = harness();
    // Seven interactables, but only six beds: the seventh is the seed basket at
    // the head of the row (SEED_BASKET_ID), which is part of the field. The old
    // assertion listed the six plot ids alone and read the basket as a seventh
    // bed; PLOT_COUNT is still 6 and plotCenter/persist/UI all agree.
    const plotIds = Array.from({ length: PLOT_COUNT }, (_, i) => plotId(i));
    expect(plotIds).toEqual([
      'farm-plot-0',
      'farm-plot-1',
      'farm-plot-2',
      'farm-plot-3',
      'farm-plot-4',
      'farm-plot-5',
    ]);
    expect(h.interactables.map((item) => item.id)).toEqual([...plotIds, SEED_BASKET_ID]);

    expect(h.interactables[0]!.radius).toBe(1.8);
    // Beds sit on the sampled ground height, barely sunk so no edge floats.
    expect(h.interactables[0]!.position.y).toBeCloseTo(1.94, 6);
    expect(h.interactables[0]!.label).toBe('Till the soil');

    const basket = h.interactables.find((item) => item.id === SEED_BASKET_ID)!;
    expect(basket.radius).toBe(1.6);
    expect(basket.label).toBe('Take a seed packet');
    expect(basket.position.x).toBe(PLOT_ORIGIN_X);
    // One root group on the scene holds the beds and the basket.
    expect(h.scene.children).toHaveLength(1);

    h.farm.dispose();
    expect(h.scene.children).toHaveLength(0);
    expect(h.interactables).toHaveLength(0);
  });

  it('publishes every field the leaf reads', () => {
    const h = harness();
    const slice = h.farm.ui();
    expect(Object.keys(slice).sort()).toEqual([
      'basketReady',
      'day',
      'hasCan',
      'hasHoe',
      'hint',
      'open',
      'plots',
      'ripeCount',
      'season',
      'seeds',
      'selected',
      'statusWord',
    ]);
    expect(slice.plots).toHaveLength(PLOT_COUNT);
    expect(Object.keys(slice.plots[0]!).sort()).toEqual([
      'cropId',
      'damp',
      'detail',
      'dry',
      'hoursGrown',
      'index',
      'label',
      'name',
      'stage',
      'stageWord',
      'state',
      'water',
      'waterPercent',
      'wateredDay',
    ]);
    expect(slice).toMatchObject({
      open: false,
      selected: 0,
      hasHoe: true,
      hasCan: true,
      statusWord: 'Fallow',
      day: 1,
      season: 'spring',
      ripeCount: 0,
      basketReady: true,
    });
    expect(slice.seeds.seed_rice).toBe(3);
    expect(slice.seeds.seed_banana).toBe(0);
    expect(slice.hint).toMatch(/break the turf/i);
    h.farm.dispose();
  });

  it('runs till, sow, water, grow and harvest through the runtime context', () => {
    const h = harness();
    expect(h.farm.action('till', undefined, h.ctx)).toBe(true);
    expect(h.farm.ui().plots[0]!.state).toBe('tilled');
    expect(h.labels.get('farm-plot-0')).toBe('Sow a seed');
    expect(h.anims).toContain('farm_till');

    expect(h.farm.action('plant', 'seed_rice', h.ctx)).toBe(true);
    expect(h.counts.seed_rice).toBe(2);
    expect(h.labels.get('farm-plot-0')).toBe('Water the bed');

    expect(h.farm.action('water', undefined, h.ctx)).toBe(true);
    expect(h.anims).toContain('farm_water');
    expect(h.farm.ui().plots[0]!.water).toBe(1);

    // Sixteen in-game hours in tenths; rice ripens at fifteen.
    for (let step = 0; step < 160; step++) {
      h.clock.timeOfDay += 1 / 240;
      h.farm.update(1 / 60, h.ctx);
    }
    expect(h.farm.ui().plots[0]).toMatchObject({ state: 'ripe', stage: MAX_STAGE });
    expect(h.labels.get('farm-plot-0')).toBe('Harvest the rice');
    expect(h.farm.ui().ripeCount).toBe(1);
    expect(h.toasts.join(' ')).toMatch(/ready to cut/i);

    expect(h.farm.action('harvest', undefined, h.ctx)).toBe(true);
    expect(h.counts.rice).toBe(1);
    expect(h.counts.seed_rice).toBeGreaterThanOrEqual(3);
    expect(h.farm.ui().plots[0]!.state).toBe('harvested');
    expect(h.labels.get('farm-plot-0')).toBe('Turn the soil');
    expect(h.toasts.join(' ')).toMatch(/Cut 1 rice\. \d seed packet/);
    expect(h.refreshes()).toBeGreaterThan(4);
    h.farm.dispose();
  });

  it('caps one tick at four hours so a clock jump cannot ripen a bed at once', () => {
    const h = harness();
    h.farm.action('till', undefined, h.ctx);
    h.farm.action('plant', 'seed_rice', h.ctx);
    h.farm.action('water', undefined, h.ctx);

    // Half a day passes between two frames. Growth is limited to four hours,
    // and spring rice grows at 1.15, so 4.6 hours are banked and no more.
    h.clock.timeOfDay += 0.5;
    h.farm.update(1 / 60, h.ctx);
    expect(h.farm.ui().plots[0]!.hoursGrown).toBeCloseTo(4.6, 1);
    expect(h.farm.ui().plots[0]!.state).toBe('planted');

    // A clock moving backwards grows nothing.
    h.clock.timeOfDay -= 0.4;
    h.farm.update(1 / 60, h.ctx);
    expect(h.farm.ui().plots[0]!.hoursGrown).toBeCloseTo(4.6, 1);
    h.farm.dispose();
  });

  it('lets the basket give one seed packet a morning and nothing after', () => {
    const h = harness();
    const wanted = seedForSeason('spring', 1);
    const before = h.counts[wanted] ?? 0;

    expect(h.farm.action('take-seed', undefined, h.ctx)).toBe(true);
    expect(h.counts[wanted]).toBe(before + 1);
    expect(h.farm.ui().basketReady).toBe(false);
    expect(h.toasts.join(' ')).toMatch(/from the basket/);
    // The basket's interactable label goes bare once its one packet is taken.
    expect(h.labels.get(SEED_BASKET_ID)).toBe('The basket is bare until morning');

    expect(h.farm.action('take-seed', undefined, h.ctx)).toBe(true);
    expect(h.counts[wanted]).toBe(before + 1);
    expect(h.toasts.join(' ')).toMatch(/bare until morning/i);

    // The next morning it fills again.
    h.clock.day = 2;
    h.farm.update(1 / 60, h.ctx);
    expect(h.farm.ui().basketReady).toBe(true);
    h.farm.action('take-seed', undefined, h.ctx);
    expect(h.counts[seedForSeason('spring', 2)] ?? 0).toBeGreaterThanOrEqual(1);
    h.farm.dispose();
  });

  it('lets the rain wet the broken beds on a wet day and not on a dry one', () => {
    const wetDay = Array.from({ length: 400 }, (_, i) => i + 2).find((day) => rainsOnDay(day, 'spring'))!;
    const h = harness({ day: wetDay - 1 });
    h.farm.action('till', undefined, h.ctx);
    expect(h.farm.ui().plots[0]!.water).toBe(0);

    h.clock.day = wetDay;
    h.farm.update(1 / 60, h.ctx);
    expect(h.toasts.join(' ')).toMatch(/Rain over the terrace beds/);
    expect(h.farm.ui().plots[0]!.water).toBeGreaterThan(0);
    // Wild turf ignores the rain.
    expect(h.farm.ui().plots[1]!.water).toBe(0);
    h.farm.dispose();

    const dryDay = Array.from({ length: 400 }, (_, i) => i + 2).find((day) => !rainsOnDay(day, 'spring'))!;
    const d = harness({ day: dryDay - 1 });
    d.farm.action('till', undefined, d.ctx);
    d.clock.day = dryDay;
    d.farm.update(1 / 60, d.ctx);
    expect(d.toasts.join(' ')).not.toMatch(/Rain/);
    expect(d.farm.ui().plots[0]!.water).toBe(0);
    d.farm.dispose();
  });

  it('refuses the work when the tool or the seed is missing', () => {
    const h = harness();
    h.counts.hoe = 0;
    h.farm.action('till', undefined, h.ctx);
    expect(h.farm.ui().plots[0]!.state).toBe('wild');
    expect(h.toasts.join(' ')).toMatch(/hoe/i);

    h.counts.hoe = 1;
    h.farm.action('till', undefined, h.ctx);
    h.counts.seed_chili = 0;
    h.farm.action('plant', 'seed_chili', h.ctx);
    expect(h.farm.ui().plots[0]!.state).toBe('tilled');
    expect(h.toasts.join(' ')).toMatch(/seed/i);
    expect(h.farm.ui().hint).toMatch(/sow a seed/i);

    h.counts.seed_chili = 1;
    h.farm.action('plant', 'seed_chili', h.ctx);
    h.counts.watering_can = 0;
    h.farm.action('water', undefined, h.ctx);
    expect(h.farm.ui().plots[0]!.water).toBe(0);
    expect(h.toasts.join(' ')).toMatch(/watering can/i);
    expect(h.farm.ui().hint).toMatch(/watering can/i);

    expect(h.farm.action('select-plot', 2, h.ctx)).toBe(true);
    expect(h.farm.ui().selected).toBe(2);
    expect(h.farm.action('close', undefined, h.ctx)).toBe(true);
    expect(h.farm.ui().open).toBe(false);
    // Unknown commands and out-of-range beds are refused, not thrown on.
    expect(h.farm.action('plough', undefined, h.ctx)).toBe(false);
    expect(h.farm.action('select-plot', 99, h.ctx)).toBe(false);
    expect(h.farm.ui().selected).toBe(2);
    h.farm.dispose();
  });

  it('restores a saved farm and tolerates a damaged save', () => {
    const h = harness();
    h.farm.load({ nope: true });
    expect(h.farm.ui().plots.every((plot) => plot.state === 'wild')).toBe(true);

    h.farm.action('till', undefined, h.ctx);
    h.farm.action('plant', 'seed_chili', h.ctx);
    h.farm.action('water', undefined, h.ctx);
    const saved = h.farm.serialize();
    expect(saved.plots).toHaveLength(PLOT_COUNT);

    const other = harness();
    other.farm.load(saved);
    expect(other.farm.ui().plots[0]).toMatchObject({ state: 'planted', cropId: 'chili', water: 1 });

    // A save naming a crop nobody grows comes back as a bed you can sow, and
    // the basket's day comes back with it.
    other.farm.load({ plots: [{ state: 'planted', cropId: 'mango', hoursGrown: 8 }], basketDay: 1 });
    expect(other.farm.ui().plots[0]).toMatchObject({ state: 'tilled', cropId: null });
    expect(other.farm.serialize().basketDay).toBe(1);
    expect(other.farm.ui().basketReady).toBe(false);
    h.farm.dispose();
    other.farm.dispose();
  });
});
