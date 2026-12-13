import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FarmingSystem } from '@/game/gameplay/farming/FarmingSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { Rng } from '@/utils/rng';
import {
  HOURS_PER_STAGE,
  MAX_STAGE,
  MIN_WATER,
  PLOT_COUNT,
  PLOT_ORIGIN_X,
  PLOT_ORIGIN_Z,
  PLOT_SPACING_X,
  PLOT_SPACING_Z,
  WATER_DRAIN_PER_HOUR,
  advancePlot,
  canHarvest,
  canPlant,
  canTill,
  canWater,
  createPlot,
  createPlots,
  cropName,
  harvestPlot,
  parsePlots,
  plantPlot,
  plotCenter,
  plotHint,
  plotId,
  plotLabel,
  plotStateLabel,
  plotView,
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
      expect(plotId(plot.index)).toBe(`farm-plot-${plot.index}`);
    }
  });
});

describe('seasonal growth', () => {
  function wetRice(): ReturnType<typeof sownBed> {
    const plot = sownBed();
    plot.water = 1;
    return plot;
  }

  it('rice grows fastest in the monsoon and slowest in winter', () => {
    const monsoon = wetRice();
    advancePlot(monsoon, 4, 'monsoon');
    expect(monsoon.hoursGrown).toBeCloseTo(6.4);
    expect(monsoon.stage).toBe(1);

    const winter = wetRice();
    advancePlot(winter, 4, 'winter');
    expect(winter.hoursGrown).toBeCloseTo(2.2);
    expect(winter.stage).toBe(0);
  });

  it('chilli loves summer sun; off-season crops still grow, gently', () => {
    const plot = createPlot(0);
    tillPlot(plot);
    plantPlot(plot, 'seed_chili');
    plot.water = 1;
    advancePlot(plot, 4, 'summer');
    expect(plot.hoursGrown).toBeCloseTo(5.8);

    const offSeason = wetRice();
    advancePlot(offSeason, 4, 'summer'); // rice in summer: unlisted pace
    expect(offSeason.hoursGrown).toBeCloseTo(3.2);
    expect(offSeason.hoursGrown).toBeGreaterThan(0);
  });

  it('monsoon soil stays damp while summer soil dries fast', () => {
    const monsoon = wetRice();
    advancePlot(monsoon, 10, 'monsoon');
    const summer = wetRice();
    advancePlot(summer, 10, 'summer');
    expect(monsoon.water).toBeGreaterThan(summer.water);
  });

  it('no season argument keeps the neutral pace (older saves/tests)', () => {
    const plot = wetRice();
    advancePlot(plot, 4);
    expect(plot.hoursGrown).toBeCloseTo(4);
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
    expect(harvested).toMatchObject({ state: 'tilled', cropId: null, stage: 0, water: 0, hoursGrown: 0 });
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
  });

  it('waters beds in use and fills the soil to one', () => {
    const plot = createPlot(0);
    expect(canWater(plot)).toBe(false);
    expect(waterPlot(plot)).toBe(false);

    tillPlot(plot);
    advancePlot(plot, 12);
    expect(plot.water).toBeLessThan(0.1);
    expect(waterPlot(plot)).toBe(true);
    expect(plot.water).toBe(1);
  });
});

describe('farming growth', () => {
  it('needs five watered hours per stage', () => {
    expect(stageForHours(0)).toBe(0);
    expect(stageForHours(HOURS_PER_STAGE - 0.01)).toBe(0);
    expect(stageForHours(HOURS_PER_STAGE)).toBe(1);

    const plot = sownBed();
    expect(plot.stage).toBe(0);
    advancePlot(plot, 4);
    expect(plot.stage).toBe(0);
    advancePlot(plot, 1);
    expect(plot.stage).toBe(1);
    advancePlot(plot, HOURS_PER_STAGE);
    expect(plot.stage).toBe(2);
    advancePlot(plot, HOURS_PER_STAGE);
    expect(plot.stage).toBe(MAX_STAGE);
    expect(plot.state).toBe('ripe');
    expect(canHarvest(plot)).toBe(true);
  });

  it('stalls a dry bed without killing it', () => {
    const plot = createPlot(0);
    tillPlot(plot);
    plantPlot(plot, 'seed_chili');
    expect(plot.water).toBe(0);

    const dry = advancePlot(plot, 10);
    expect(dry.grew).toBe(false);
    expect(plot.hoursGrown).toBe(0);
    expect(plot.state).toBe('planted');
    expect(plot.cropId).toBe('chili');

    // One watering resumes the same crop from where it stopped.
    waterPlot(plot);
    advancePlot(plot, 10);
    expect(plot.stage).toBe(2);
    expect(plot.state).toBe('planted');
  });

  it('drains one thirty-sixth of the moisture per hour', () => {
    const plot = sownBed();
    advancePlot(plot, 1);
    expect(plot.water).toBeCloseTo(1 - WATER_DRAIN_PER_HOUR, 6);
    advancePlot(plot, 36);
    expect(plot.water).toBe(0);
    expect(plot.water).toBeLessThanOrEqual(MIN_WATER);
  });

  it('grows with the water the bed held at the start of the interval', () => {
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
    advancePlot(plot, 0);
    advancePlot(plot, -5);
    expect(plot.hoursGrown).toBe(0);
    expect(plot.water).toBe(1);
  });
});

describe('farming harvest', () => {
  it('cuts a ripe crop and returns one or two seeds', () => {
    const plot = sownBed('seed_rice');
    advancePlot(plot, HOURS_PER_STAGE * MAX_STAGE);
    expect(canHarvest(plot)).toBe(true);

    const low = harvestPlot(plot, () => 0.1);
    expect(low).toEqual({ cropId: 'rice', cropCount: 1, seedId: 'seed_rice', seedCount: 1 });
    expect(plot.state).toBe('harvested');
    expect(canHarvest(plot)).toBe(false);
    expect(harvestPlot(plot, () => 0.1)).toBeNull();
  });

  it('rolls the second seed packet on the upper half', () => {
    const plot = sownBed('seed_banana');
    advancePlot(plot, HOURS_PER_STAGE * MAX_STAGE);
    const high = harvestPlot(plot, () => 0.9);
    expect(high).toMatchObject({ cropId: 'banana', seedId: 'seed_banana', seedCount: 2 });
  });

  it('refuses to harvest an unripe bed', () => {
    const plot = sownBed();
    advancePlot(plot, 4);
    expect(canHarvest(plot)).toBe(false);
    expect(harvestPlot(plot, () => 0)).toBeNull();
    expect(plot.state).toBe('planted');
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

  it('names the crop being harvested', () => {
    const plot = createPlot(0);
    plot.state = 'ripe';
    plot.cropId = 'banana';
    expect(plotLabel(plot)).toBe('Harvest the bananas');
    expect(plotStateLabel(plot)).toBe('Ready to cut');
    expect(cropName('chili')).toBe('Green chilli');
  });

  it('writes plain copy without exclamation marks', () => {
    const lines: string[] = [];
    for (const state of states) {
      for (const cropId of [null, 'rice', 'banana', 'chili']) {
        const plot = createPlot(0);
        plot.state = state;
        plot.cropId = cropId;
        lines.push(plotLabel(plot), plotStateLabel(plot));
        lines.push(plotHint(plot, true, true), plotHint(plot, false, false));
      }
    }
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).not.toContain('!'), expect(line.trim()).toBe(line);
  });

  it('points at the missing tool', () => {
    const wild = createPlot(0);
    expect(plotHint(wild, true, true)).toMatch(/break the turf/i);
    expect(plotHint(wild, false, true)).toMatch(/hoe/i);

    const dry = sownBed();
    dry.water = 0;
    expect(plotHint(dry, true, true)).toMatch(/water/i);
    expect(plotHint(dry, true, false)).toMatch(/watering can/i);
  });
});

describe('farming persistence', () => {
  it('round-trips every bed field', () => {
    const plots = createPlots();
    tillPlot(plots[0]!);
    plantPlot(plots[0]!, 'seed_rice');
    waterPlot(plots[0]!);
    advancePlot(plots[0]!, 7);
    tillPlot(plots[3]!);
    plots[3]!.water = 0.5;

    const saved = serializePlots(plots);
    const restored = parsePlots({ plots: saved });
    expect(restored).toHaveLength(PLOT_COUNT);
    expect(restored[0]).toMatchObject({ state: 'planted', cropId: 'rice', stage: 1, hoursGrown: 7 });
    expect(restored[0]!.water).toBeCloseTo(plots[0]!.water, 6);
    expect(restored[3]).toMatchObject({ state: 'tilled', water: 0.5 });
    expect(restored[1]).toMatchObject({ state: 'wild', cropId: null });
  });

  it('accepts a bare array as well as the wrapper', () => {
    const restored = parsePlots([{ state: 'ripe', cropId: 'chili', stage: 3, water: 0.4, hoursGrown: 15 }]);
    expect(restored[0]).toMatchObject({ state: 'ripe', cropId: 'chili', stage: MAX_STAGE });
  });

  it('falls back to wild beds on garbage', () => {
    for (const garbage of [undefined, null, 42, 'nope', {}, { plots: 'nope' }, []]) {
      const restored = parsePlots(garbage);
      expect(restored).toHaveLength(PLOT_COUNT);
      for (const plot of restored) expect(plot.state).toBe('wild');
    }

    const messy = parsePlots([
      { state: 'bogus', cropId: 'gold', stage: 99, water: -3, hoursGrown: 'x' },
      { state: 'planted' },
    ]);
    expect(messy[0]).toMatchObject({ state: 'wild', cropId: null, stage: 0, water: 0, hoursGrown: 0 });
    // A sown bed with no crop is repaired to a bed you can sow again.
    expect(messy[1]).toMatchObject({ state: 'tilled', cropId: null });
  });

  it('clamps out-of-range numbers', () => {
    const restored = parsePlots([{ state: 'planted', cropId: 'rice', stage: 9, water: 4.5, hoursGrown: 400 }]);
    expect(restored[0]!.water).toBe(1);
    expect(restored[0]!.hoursGrown).toBe(HOURS_PER_STAGE * MAX_STAGE);
    expect(restored[0]!.stage).toBeLessThan(MAX_STAGE);
  });
});

describe('farming ui view', () => {
  it('publishes rounded bed numbers and the current label', () => {
    const plot = sownBed();
    plot.water = 0.66666;
    plot.hoursGrown = 7.77;
    const view = plotView(plot);
    expect(view).toMatchObject({
      index: 0,
      state: 'planted',
      cropId: 'rice',
      water: 0.67,
      hoursGrown: 7.8,
      label: 'Water the bed',
    });
  });
});

// The system class is the only part that touches Three.js. This block runs it
// against a stub context to prove the rules reach the beds, the interactables
// and the published UI slice, and that teardown releases what it built.
describe('farming system wiring', () => {
  function harness() {
    const counts: Record<string, number> = { hoe: 1, watering_can: 1, seed_rice: 3, seed_banana: 0, seed_chili: 2 };
    const labels = new Map<string, string>();
    const interactables: Interactable[] = [];
    const toasts: string[] = [];
    const anims: string[] = [];
    let refreshes = 0;
    const clock = { day: 1, timeOfDay: 0.5, season: 'spring' as const };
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

  it('registers six beds on the scene and releases them on dispose', () => {
    const h = harness();
    expect(h.interactables.map((item) => item.id)).toEqual([
      'farm-plot-0',
      'farm-plot-1',
      'farm-plot-2',
      'farm-plot-3',
      'farm-plot-4',
      'farm-plot-5',
    ]);
    expect(h.interactables[0]!.radius).toBe(1.8);
    // Beds sit on the sampled ground height, barely sunk so no edge floats.
    expect(h.interactables[0]!.position.y).toBeCloseTo(1.94, 6);
    expect(h.interactables[0]!.label).toBe('Till the soil');
    expect(h.scene.children).toHaveLength(1);

    h.farm.dispose();
    expect(h.scene.children).toHaveLength(0);
    expect(h.interactables).toHaveLength(0);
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

    // Fifteen in-game hours in tenths: three stages of five hours.
    for (let step = 0; step < 160; step++) {
      h.clock.timeOfDay += 1 / 240;
      h.farm.update(1 / 60, h.ctx);
    }
    expect(h.farm.ui().plots[0]).toMatchObject({ state: 'ripe', stage: MAX_STAGE });
    expect(h.labels.get('farm-plot-0')).toBe('Harvest the rice');

    expect(h.farm.action('harvest', undefined, h.ctx)).toBe(true);
    expect(h.counts.rice).toBe(1);
    expect(h.counts.seed_rice).toBeGreaterThanOrEqual(3);
    expect(h.farm.ui().plots[0]!.state).toBe('harvested');
    expect(h.labels.get('farm-plot-0')).toBe('Turn the soil');
    expect(h.refreshes()).toBeGreaterThan(4);
    h.farm.dispose();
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

    expect(h.farm.action('select-plot', 2, h.ctx)).toBe(true);
    expect(h.farm.ui().selected).toBe(2);
    expect(h.farm.action('close', undefined, h.ctx)).toBe(true);
    expect(h.farm.ui().open).toBe(false);
    h.farm.dispose();
  });

  it('restores a saved farm and tolerates a damaged save', () => {
    const h = harness();
    h.farm.load({ nope: true });
    expect(h.farm.ui().plots.every((plot) => plot.state === 'wild')).toBe(true);

    h.farm.action('till', undefined, h.ctx);
    h.farm.action('plant', 'seed_chili', h.ctx);
    const saved = h.farm.serialize();

    const other = harness();
    other.farm.load(saved);
    expect(other.farm.ui().plots[0]).toMatchObject({ state: 'planted', cropId: 'chili' });
    h.farm.dispose();
    other.farm.dispose();
  });
});
