import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { FishingSystem, type FishingUiState } from '@/game/gameplay/fishing/FishingSystem';
import {
  CALM_FIGHT,
  createReel,
  reelOutcome,
  stepReel,
  REEL_RATES,
  SLACK_HOLD_SECONDS,
  SLACK_TENSION,
  SNAP_HOLD_SECONDS,
  SNAP_TENSION,
  type FightProfile,
  type ReelState,
} from '@/game/gameplay/fishing/tension';
import {
  FISH_SPECIES,
  bandOf,
  candidatesAt,
  pickSpecies,
  planBite,
  rarityWeight,
  rollSize,
  speciesById,
  type TimeBand,
  type WaterConditions,
  type WaterKind,
} from '@/game/gameplay/fishing/species';
import { FISHING_ITEM_DEFS } from '@/game/gameplay/fishing/items';
import { CREEK_LEVEL, RIVER_LEVEL } from '@/game/physics/WaterField';
import { InventorySystem } from '@/game/systems/InventorySystem';
import type { FeedbackCue, FeedbackSystem } from '@/game/systems/FeedbackSystem';
import type { Interactable } from '@/game/systems/InteractionSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';
import type { PlayerStats } from '@/game/gameplay/PlayerStats';
import type { GameBridge } from '@/game/core/GameBridge';
import type { WaterField } from '@/game/physics/WaterField';
import type { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import type { GameDirector } from '@/game/gameplay/GameDirector';
import type { AnimState } from '@/game/animations/AnimationStateMachine';
import type { ActionResult, ToastTone } from '@/types/gameplay';
import type { Season } from '@/types';
import { Rng } from '@/utils/rng';

// Pure logic only: fake water samplers stand in for the terrain, and the scene
// is a plain THREE.Scene (no renderer, no canvas, no DOM).

const STEP = 1 / 60;
/** The stretch of river the fake terrain carries, and how deep it runs. */
const CHANNEL_FROM = 12;
const CHANNEL_TO = 16;
const CHANNEL_DEPTH = 0.7;
/** The two water planes, straight from the world the module reads. */
const RIVER_SURFACE = RIVER_LEVEL;
const CREEK_SURFACE = CREEK_LEVEL;
/** The headings the module can aim along, clockwise from north. */
const AIM_STEP_DEGREES = 30;
const CAST_MIN = 2.4;
const CAST_MAX = 9.6;
const IDLE_CHARGE = 0.55;

interface HarnessOptions {
  withRod?: boolean;
  seed?: number;
  water?: WaterKind;
  timeOfDay?: number;
  season?: Season;
}

interface Harness {
  ctx: GameplayContext;
  system: FishingSystem;
  spot: () => Interactable | undefined;
  inventory: InventorySystem;
  scene: THREE.Scene;
  toasts: { text: string; tone: ToastTone }[];
  animations: { state: AnimState; duration?: number }[];
  ripples: { x: number; z: number; strength: number }[];
  cues: FeedbackCue[];
  actions: { action: string; payload?: Record<string, unknown> }[];
  faces: number[][];
  refreshes: () => number;
  tick: (seconds: number) => void;
  interact: () => void;
}

function makeHarness(options: HarnessOptions = {}): Harness {
  const scene = new THREE.Scene();
  const playerGroup = new THREE.Group();
  playerGroup.position.set(12, 0, 16);
  const inventory = new InventorySystem();
  inventory.load(options.withRod === false ? {} : { fishing_rod: 1 });

  const surface = options.water === 'creek' ? CREEK_SURFACE : RIVER_SURFACE;
  const wet = (x: number): boolean => x > CHANNEL_FROM && x < CHANNEL_TO;
  const water = {
    sample: (x: number) => ({
      inChannel: wet(x),
      surfaceY: wet(x) ? surface : 0,
      depth: wet(x) ? CHANNEL_DEPTH : 0,
      deep: false,
    }),
    surfaceY: (x: number) => (wet(x) ? surface : 0),
    depth: (x: number) => (wet(x) ? CHANNEL_DEPTH : 0),
  } as unknown as WaterField;

  const interactables = new Map<string, Interactable>();
  const toasts: { text: string; tone: ToastTone }[] = [];
  const animations: { state: AnimState; duration?: number }[] = [];
  const ripples: { x: number; z: number; strength: number }[] = [];
  const cues: FeedbackCue[] = [];
  const actions: { action: string; payload?: Record<string, unknown> }[] = [];
  const faces: number[][] = [];
  let refreshes = 0;

  const ctx: GameplayContext = {
    scene,
    player: { group: playerGroup } as unknown as Player,
    movement: {
      faceToward: (fromX: number, fromZ: number, toX: number, toZ: number) => {
        faces.push([fromX, fromZ, toX, toZ]);
      },
    } as unknown as MovementSystem,
    inventory,
    interactions: {} as GameplayContext['interactions'],
    water,
    stats: {} as PlayerStats,
    bridge: {} as GameBridge,
    rng: new Rng(options.seed ?? 4242),
    campfirePosition: new THREE.Vector3(),
    benchPosition: new THREE.Vector3(),
    villagers: () => [],
    friendship: {} as FriendshipSystem,
    director: {} as GameDirector,
    feedback: {
      play: (cue: FeedbackCue) => {
        cues.push(cue);
      },
    } as unknown as FeedbackSystem,
    heightAt: () => 0,
    ripple: (x, z, strength = 1) => {
      ripples.push({ x, z, strength });
    },
    addInteractable: (item) => {
      interactables.set(item.id, item);
    },
    removeInteractable: (id) => {
      interactables.delete(id);
    },
    setAnim: (state, duration) => {
      animations.push({ state, duration });
    },
    reportAction: (action, payload) => {
      actions.push({ action, payload });
      return { ok: true } as unknown as ActionResult;
    },
    toast: (text, tone = 'info') => {
      toasts.push({ text, tone });
    },
    refreshUi: () => {
      refreshes += 1;
    },
    clock: () => ({ timeOfDay: options.timeOfDay ?? 0.5, day: 1, season: options.season ?? 'spring' }),
  };

  const system = new FishingSystem();
  system.init(ctx);

  return {
    ctx,
    system,
    spot: () => interactables.get('fishing-spot'),
    inventory,
    scene,
    toasts,
    animations,
    ripples,
    cues,
    actions,
    faces,
    refreshes: () => refreshes,
    tick: (seconds) => {
      const steps = Math.max(1, Math.round(seconds / STEP));
      for (let i = 0; i < steps; i++) system.update(STEP, ctx);
    },
    interact: () => interactables.get('fishing-spot')?.onInteract?.(),
  };
}

/** Advance until the phase we want, returning the seconds it took. */
function runUntil(harness: Harness, phase: FishingUiState['phase'], limit: number): number {
  let elapsed = 0;
  while (harness.system.ui().phase !== phase && elapsed <= limit) {
    harness.system.update(STEP, harness.ctx);
    elapsed += STEP;
  }
  return elapsed;
}

/** Cast and wait for the float to go under. */
function reachBite(harness: Harness): number {
  harness.system.action('begin', undefined, harness.ctx);
  runUntil(harness, 'waiting', 3);
  return runUntil(harness, 'bite', 12);
}

/** The play the panel invites: hold to reel, let go when it runs. */
function playFish(harness: Harness, limit = 90): number {
  let elapsed = 0;
  let holding = false;
  while (harness.system.ui().phase === 'reeling' && elapsed < limit) {
    const slice = harness.system.ui();
    const want = slice.fishState !== 'running' && slice.tension < 0.8;
    if (want !== holding) {
      harness.system.action(want ? 'reel-start' : 'reel-stop', undefined, harness.ctx);
      holding = want;
    }
    harness.system.update(STEP, harness.ctx);
    elapsed += STEP;
  }
  if (holding) harness.system.action('reel-stop', undefined, harness.ctx);
  return elapsed;
}

/** The published cast range, as the module states it. */
function reachFor(charge: number): number {
  return CAST_MIN + Math.max(0, Math.min(1, charge)) * (CAST_MAX - CAST_MIN);
}

// --- which fish live where, and when --------------------------------------

describe('water, season and hour', () => {
  it('reads the five hours of a fishing day', () => {
    const cases: [number, TimeBand][] = [
      [0, 'night'], // midnight
      [0.125, 'night'], // 03:00
      [0.2, 'night'], // 04:48, still before first light
      [0.25, 'dawn'], // 06:00
      [0.3, 'dawn'], // 07:12
      [0.375, 'morning'], // 09:00
      [0.45, 'morning'], // 10:48
      [0.5, 'day'], // noon
      [0.625, 'day'], // 15:00
      [0.7, 'dusk'], // 16:48
      [0.75, 'dusk'], // 18:00
      [0.825, 'dusk'], // 19:48, the last minute of it
      [0.875, 'night'], // 21:00
    ];
    for (const [timeOfDay, band] of cases) expect(bandOf(timeOfDay)).toBe(band);
  });

  it('wraps a day fraction round the clock and takes garbage without throwing', () => {
    expect(bandOf(1.25)).toBe('dawn'); // 06:00 the next day
    expect(bandOf(-0.25)).toBe('dusk'); // 18:00 the day before
    expect(bandOf(Number.NaN)).toBe('night');
    expect(bandOf(Number.POSITIVE_INFINITY)).toBe('night');
  });

  it('narrows the pool to the hour, then the season, then the water', () => {
    const feeding = candidatesAt({ water: 'river', season: 'spring', band: 'dawn' });
    expect(feeding.fit).toBe('band');
    expect(feeding.pool.map((s) => s.id).sort()).toEqual(['rohu', 'trout']);

    const inSeason = candidatesAt({ water: 'river', season: 'spring', band: 'night' });
    expect(inSeason.fit).toBe('season');
    expect(inSeason.pool.map((s) => s.id).sort()).toEqual(['carp', 'rohu', 'trout']);
    expect(inSeason.pool.every((s) => s.water.includes('river') && s.seasons.includes('spring'))).toBe(true);

    const outOfSeason = candidatesAt({ water: 'creek', season: 'spring', band: 'day' });
    expect(outOfSeason.fit).toBe('water');
    expect(outOfSeason.pool.map((s) => s.id).sort()).toEqual(['catfish', 'karimeen', 'varal']);
  });

  it('never leaves the water empty and never offers a fish from another water', () => {
    const seasons: Season[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];
    const bands: TimeBand[] = ['dawn', 'morning', 'day', 'dusk', 'night'];
    for (const water of ['river', 'creek'] as const) {
      for (const season of seasons) {
        for (const band of bands) {
          const { pool } = candidatesAt({ water, season, band });
          expect(pool.length).toBeGreaterThan(0);
          expect(pool.every((s) => s.water.includes(water))).toBe(true);
        }
      }
    }
  });

  it('weights a pick by rarity, and takes a garbage roll', () => {
    const pool = candidatesAt({ water: 'river', season: 'summer', band: 'dawn' }).pool;
    expect(pool.map((s) => s.id)).toEqual(['rohu', 'ayu']); // common, then uncommon
    const total = rarityWeight('common') + rarityWeight('uncommon');
    expect(pickSpecies(pool, 0).id).toBe('rohu');
    expect(pickSpecies(pool, (rarityWeight('common') - 0.001) / total).id).toBe('rohu');
    expect(pickSpecies(pool, rarityWeight('common') / total).id).toBe('ayu');
    expect(pickSpecies(pool, 0.999999).id).toBe('ayu');

    const alone = pool.filter((s) => s.id === 'rohu');
    expect(pickSpecies(alone, Number.NaN).id).toBe('rohu');
    expect(pickSpecies(alone, -5).id).toBe('rohu');
    expect(pickSpecies(alone, 1).id).toBe('rohu');
    expect(() => pickSpecies([], 0.5)).toThrow(/empty/);
  });

  it('keeps the table honest: every fish has a water, a season, an hour and a fight', () => {
    expect(new Set(FISH_SPECIES.map((s) => s.id)).size).toBe(FISH_SPECIES.length);
    for (const species of FISH_SPECIES) {
      expect(species.water.length).toBeGreaterThan(0);
      expect(species.seasons.length).toBeGreaterThan(0);
      expect(species.bands.length).toBeGreaterThan(0);
      expect(species.size[0]).toBeLessThan(species.size[1]);
      expect(species.bite[0]).toBeLessThan(species.bite[1]);
      expect(species.fight.pull).toBeGreaterThan(0);
      expect(species.fight.runs).toBeGreaterThan(0);
      expect(species.note.length).toBeGreaterThan(0);
      expect(speciesById(species.id)).toBe(species);
      // a fish worth keeping whole must arrive as an item the pack knows
      if (species.itemId) expect(FISHING_ITEM_DEFS[species.itemId]).toBeDefined();
    }
    expect(speciesById('kraken')).toBeUndefined();
  });
});

describe('the bite plan', () => {
  it('puts a feeding fish on the hook inside its own window, with a nibble first', () => {
    const conditions: WaterConditions = { water: 'river', season: 'spring', band: 'day' };
    const { pool, fit } = candidatesAt(conditions);
    expect(fit).toBe('band');

    for (let seed = 1; seed <= 200; seed++) {
      const plan = planBite(conditions, new Rng(seed));
      expect(pool.map((s) => s.id)).toContain(plan.species.id);
      const [lo, hi] = plan.species.bite;
      expect(plan.bite).toBeGreaterThanOrEqual(lo);
      expect(plan.bite).toBeLessThanOrEqual(hi);
      expect(plan.nibble).toBeGreaterThan(plan.bite * 0.45 - 1e-9);
      expect(plan.nibble).toBeLessThan(plan.bite);
    }
  });

  it('makes a fish that is only here for the water wait the longest', () => {
    const conditions: WaterConditions = { water: 'creek', season: 'spring', band: 'day' };
    expect(candidatesAt(conditions).fit).toBe('water');

    let longest = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plan = planBite(conditions, new Rng(seed));
      const [lo, hi] = plan.species.bite;
      const span = hi - lo;
      expect(plan.bite).toBeGreaterThanOrEqual(lo);
      expect(plan.bite).toBeLessThanOrEqual(lo + span * 1.25);
      expect(plan.nibble).toBeLessThan(plan.bite);
      // out of season is the long wait, and it can run past the band that fed
      longest = Math.max(longest, plan.bite - hi);
    }
    expect(longest).toBeGreaterThan(0);
  });
});

describe('weighing a catch', () => {
  it('stays inside the fish and skews to the small ones', () => {
    for (const species of FISH_SPECIES) {
      const [lo, hi] = species.size;
      expect(rollSize(species, 0)).toBe(lo);
      expect(rollSize(species, 1)).toBe(hi);
      for (let i = 0; i <= 100; i++) {
        const kg = rollSize(species, i / 100);
        expect(kg).toBeGreaterThanOrEqual(lo);
        expect(kg).toBeLessThanOrEqual(hi);
        expect(kg).toBe(Math.round(kg * 100) / 100);
      }
    }
    const rohu = speciesById('rohu')!;
    expect(rollSize(rohu, 0.5)).toBeLessThan((rohu.size[0] + rohu.size[1]) / 2);
    expect(rollSize(rohu, Number.NaN)).toBe(rohu.size[0]);
    expect(rollSize(rohu, Number.POSITIVE_INFINITY)).toBe(rohu.size[0]);
    expect(rollSize(rohu, -1)).toBe(rohu.size[0]);
  });
});

// --- the tension model ----------------------------------------------------

describe('the line, on its own', () => {
  /** A fish that sulks long enough for the arithmetic to be plain. */
  const LONG_SULK: FightProfile = { pull: 1, runs: 3, burst: 1, sulk: 60 };

  it('winds tension up while the reel is held and pays it out when it is let go', () => {
    const held = stepReel(createReel(LONG_SULK), 1, true, LONG_SULK);
    expect(held.fish).toBe('sulking');
    expect(held.tension).toBeCloseTo(REEL_RATES.tensionRise, 6);
    expect(held.progress).toBeCloseTo(REEL_RATES.progressRise * 0.75, 6);

    const released = stepReel(held, 0.2, false, LONG_SULK);
    expect(released.fish).toBe('sulking');
    expect(released.tension).toBeCloseTo(REEL_RATES.tensionRise - REEL_RATES.tensionFall * 0.2, 6);
    expect(released.progress).toBeCloseTo(
      REEL_RATES.progressRise * 0.75 - REEL_RATES.driftFall * 0.2,
      6,
    );
  });

  it('clamps both meters into 0..1 whatever it is handed, and ignores a dead step', () => {
    const flooded: ReelState = { ...createReel(LONG_SULK), tension: 1, progress: 1 };
    const held = stepReel(flooded, 5, true, LONG_SULK);
    expect(held.tension).toBe(1);
    expect(held.progress).toBe(1);

    const emptied: ReelState = { ...createReel(LONG_SULK), tension: 0, progress: 0 };
    const free = stepReel(emptied, 5, false, LONG_SULK);
    expect(free.tension).toBe(0);
    expect(free.progress).toBe(0);
    for (const value of [held.tension, held.progress, free.tension, free.progress]) {
      expect(Number.isFinite(value)).toBe(true);
    }

    const still = createReel(LONG_SULK);
    expect(stepReel(still, 0, true, LONG_SULK)).toBe(still);
    expect(stepReel(still, -1, true, LONG_SULK)).toBe(still);
    expect(stepReel(still, Number.NaN, true, LONG_SULK)).toBe(still);
  });

  it('runs the fish on its own rhythm until it has nothing left', () => {
    const fight: FightProfile = { pull: 1, runs: 2, burst: 1, sulk: 1 };
    let state = createReel(fight);
    expect(state.fish).toBe('sulking');
    expect(state.phaseLeft).toBe(fight.sulk);
    expect(state.stamina).toBe(1);

    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      state = stepReel(state, 1.05, false, fight);
      seen.push(state.fish);
    }
    expect(seen).toEqual(['running', 'sulking', 'running', 'tiring', 'tiring']);
    expect(state.stamina).toBe(0);
    expect(state.phaseLeft).toBe(0);
    expect(stepReel(state, 1, false, fight).fish).toBe('tiring');
  });

  it('draws the line faster on a running fish and wins no line while clamped on it', () => {
    const fight: FightProfile = { pull: 1, runs: 3, burst: 60, sulk: 0.01 };
    const running = stepReel(createReel(fight), 0.2, true, fight);
    expect(running.fish).toBe('running');
    expect(running.tension).toBeCloseTo(REEL_RATES.runRise * 0.2, 6);
    expect(running.progress).toBe(0); // all pull and no line

    const sulking = stepReel(createReel(LONG_SULK), 0.2, true, LONG_SULK);
    expect(running.tension).toBeGreaterThan(sulking.tension);
  });

  it('does not lose the hook to slack while the fish is pulling the line out', () => {
    const fight: FightProfile = { pull: 1, runs: 3, burst: 60, sulk: 0.01 };
    let state: ReelState = { ...createReel(fight), tension: 0.5, progress: 0.5 };
    for (let i = 0; i < 300; i++) {
      state = stepReel(state, STEP, false, fight);
      expect(state.fish).toBe('running');
      expect(state.slackFor).toBe(0);
      expect(reelOutcome(state)).not.toBe('slipped');
    }
    expect(state.progress).toBeCloseTo(0, 6);
  });

  it('snaps the line once tension has sat above the threshold for the hold window', () => {
    let state = createReel(CALM_FIGHT);
    let snappedAt = -1;
    for (let i = 0; i < 600; i++) {
      state = stepReel(state, STEP, true, CALM_FIGHT);
      expect(state.tension).toBeLessThanOrEqual(1);
      expect(state.progress).toBeLessThanOrEqual(1);
      if (reelOutcome(state) === 'snapped') {
        snappedAt = (i + 1) * STEP;
        break;
      }
    }
    expect(snappedAt).toBeGreaterThan(SNAP_HOLD_SECONDS);
    expect(snappedAt).toBeLessThan(6);
    expect(state.tension).toBe(1);
    expect(state.progress).toBeLessThan(1);
    expect(state.highFor).toBeGreaterThan(SNAP_HOLD_SECONDS);
  });

  it('never parts a line whose tension stays under the threshold', () => {
    let state = createReel(LONG_SULK);
    for (let i = 0; i < 600; i++) {
      state = stepReel(state, STEP, i % 60 < 30, LONG_SULK);
      expect(state.highFor).toBe(0);
      expect(reelOutcome(state)).not.toBe('snapped');
    }
    expect(state.tension).toBeLessThan(SNAP_TENSION);
  });

  it('slips the hook when the line hangs loose while the fish sulks', () => {
    let state = createReel(LONG_SULK);
    let slippedAt = -1;
    for (let i = 0; i < 600; i++) {
      state = stepReel(state, STEP, false, LONG_SULK);
      expect(state.slackFor).toBeGreaterThanOrEqual(0);
      if (reelOutcome(state) === 'slipped') {
        slippedAt = (i + 1) * STEP;
        break;
      }
    }
    expect(slippedAt).toBeGreaterThan(SLACK_HOLD_SECONDS);
    expect(slippedAt).toBeLessThan(SLACK_HOLD_SECONDS + 0.1);
    expect(state.tension).toBeLessThan(SLACK_TENSION);
  });

  it('loses the fish to a snap or a slip even with a full reel in hand', () => {
    const base = createReel(LONG_SULK);
    expect(reelOutcome({ ...base, progress: 1 })).toBe('caught');
    expect(reelOutcome({ ...base, progress: 0.99 })).toBe('fishing');
    expect(reelOutcome({ ...base, progress: 1, highFor: SNAP_HOLD_SECONDS + 0.01 })).toBe('snapped');
    expect(reelOutcome({ ...base, progress: 1, slackFor: SLACK_HOLD_SECONDS + 0.01 })).toBe('slipped');
  });

  it('lets a patient player land a calm fish', () => {
    let state = createReel(CALM_FIGHT);
    let elapsed = 0;
    let peak = 0;
    while (elapsed < 90) {
      const holding = state.fish !== 'running' && state.tension < 0.8;
      state = stepReel(state, STEP, holding, CALM_FIGHT);
      elapsed += STEP;
      peak = Math.max(peak, state.tension);
      expect(reelOutcome(state)).not.toBe('snapped');
      expect(reelOutcome(state)).not.toBe('slipped');
      if (reelOutcome(state) === 'caught') break;
    }
    expect(reelOutcome(state)).toBe('caught');
    expect(elapsed).toBeLessThan(90);
    expect(peak).toBeLessThan(SNAP_TENSION);
  });
});

// --- the slice the panel renders -----------------------------------------

const SLICE_KEYS = [
  'aim',
  'aimDepth',
  'aimWater',
  'caughtCount',
  'charge',
  'fishState',
  'floatDepth',
  'hasRod',
  'hint',
  'log',
  'nibble',
  'open',
  'phase',
  'progress',
  'reach',
  'result',
  'tension',
];

describe('the slice the panel renders', () => {
  it('publishes exactly the documented shape', () => {
    const harness = makeHarness();
    const slice = harness.system.ui();
    expect(Object.keys(slice).sort()).toEqual(SLICE_KEYS);
    expect(slice).toMatchObject({
      open: false,
      phase: 'idle',
      nibble: false,
      tension: 0,
      progress: 0,
      fishState: null,
      charge: IDLE_CHARGE,
      aimWater: 'river',
      aimDepth: CHANNEL_DEPTH,
      aim: AIM_STEP_DEGREES,
      floatDepth: null,
      result: null,
      caughtCount: 0,
      hasRod: true,
      log: [],
    });
    expect(slice.reach).toBeCloseTo(reachFor(IDLE_CHARGE), 3);
    expect(slice.hint.length).toBeGreaterThan(0);
    // the bridge posts it, so it has to survive JSON untouched
    expect(JSON.parse(JSON.stringify(slice))).toEqual(slice);
  });

  it('matches, key for key, the panel that renders it', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../src/components/gameplay/FishingPanel.vue', import.meta.url)),
      'utf8',
    );
    const idle = source.match(/const IDLE: FishingUiState = \{([\s\S]*?)\n\}/);
    expect(idle, 'FishingPanel.vue no longer declares an IDLE slice').not.toBeNull();
    const keys = [...idle![1]!.matchAll(/^\s+(\w+):/gm)].map((match) => match[1]!).sort();
    expect(keys).toEqual(SLICE_KEYS);
  });
});

// --- the cast ------------------------------------------------------------

describe('the cast', () => {
  it('registers one interactable on the near bank', () => {
    const harness = makeHarness();
    const spot = harness.spot();
    expect(spot).toBeDefined();
    expect(spot!.id).toBe('fishing-spot');
    expect(spot!.label).toBe('Cast your line');
    expect(spot!.radius).toBe(3.2);
    expect(spot!.position.x).toBe(12);
    expect(spot!.position.z).toBe(16);
    expect(spot!.position.y).toBe(0);
  });

  it('aims the line at the heading with the most water in front of it', () => {
    const harness = makeHarness();
    const start = harness.system.ui();
    expect(start.aim).toBe(30);
    expect(start.aimWater).toBe('river');
    expect(start.aimDepth).toBeCloseTo(CHANNEL_DEPTH, 2);

    harness.system.action('turn', { dir: 1 }, harness.ctx);
    const east = harness.system.ui();
    expect(east.aim).toBe(60);
    expect(east.aimWater).toBe('land');
    expect(east.aimDepth).toBe(0);

    // three more steps clockwise: 150 degrees looks back across the water
    for (let i = 0; i < 3; i++) harness.system.action('turn', { dir: 1 }, harness.ctx);
    expect(harness.system.ui().aim).toBe(150);
    expect(harness.system.ui().aimWater).toBe('river');

    harness.system.action('turn', { dir: -1 }, harness.ctx);
    expect(harness.system.ui().aim).toBe(120);
    for (let i = 0; i < 4; i++) harness.system.action('turn', { dir: -1 }, harness.ctx);
    expect(harness.system.ui().aim).toBe(0);
    harness.system.action('turn', { dir: -1 }, harness.ctx);
    expect(harness.system.ui().aim).toBe(330);
    // a bare click turns clockwise, and the ring wraps at north
    harness.system.action('turn', undefined, harness.ctx);
    expect(harness.system.ui().aim).toBe(0);

    expect(harness.faces).toHaveLength(11);
    const last = harness.faces.at(-1)!;
    expect(last[0]).toBe(12);
    expect(last[1]).toBe(16);
    expect(last[2]).toBeCloseTo(12, 6);
    expect(last[3]).toBeCloseTo(17, 6);
  });

  it('winds the cast, sends the line and floats the float where it lands', () => {
    const harness = makeHarness();
    harness.system.action('open', undefined, harness.ctx);
    harness.system.action('wind-start', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('winding');
    expect(harness.system.ui().charge).toBeCloseTo(0.25, 3);

    harness.tick(0.55);
    const wound = harness.system.ui();
    expect(wound.phase).toBe('winding');
    expect(wound.charge).toBeCloseTo(0.75, 2);
    expect(wound.reach).toBeCloseTo(reachFor(0.75), 2);
    expect(wound.aimWater).toBe('river');

    harness.system.action('wind-release', undefined, harness.ctx);
    const casting = harness.system.ui();
    expect(casting.phase).toBe('casting');
    expect(casting.floatDepth).toBeNull();
    expect(harness.animations.some((a) => a.state === 'fish_cast')).toBe(true);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeDefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeDefined();

    // a turn mid-flight would move the float, so the aim is locked
    harness.system.action('turn', { dir: 1 }, harness.ctx);
    expect(harness.system.ui().aim).toBe(30);

    const flight = runUntil(harness, 'waiting', 3);
    const reach = reachFor(0.75);
    expect(flight).toBeGreaterThan(0.42 + reach * 0.07 - 2 * STEP);
    expect(flight).toBeLessThan(0.42 + reach * 0.07 + 2 * STEP);
    expect(harness.ripples.length).toBeGreaterThan(0);
    expect(harness.cues).toContain('splash');

    harness.tick(0.4);
    const bobber = harness.scene.getObjectByName('fishing-bobber')!;
    expect(Math.abs(bobber.position.y - RIVER_SURFACE)).toBeLessThan(0.05);
    expect(bobber.position.x).toBeCloseTo(12 + Math.sin(Math.PI / 6) * reach, 2);
    expect(harness.system.ui().floatDepth).toBeCloseTo(CHANNEL_DEPTH, 2);
  });

  it('winds up to a full swing, and a cast that overshoots the water is refused', () => {
    const harness = makeHarness();
    harness.system.action('wind-start', undefined, harness.ctx);
    harness.tick(3);
    const wound = harness.system.ui();
    expect(wound.charge).toBe(1);
    expect(wound.reach).toBeCloseTo(CAST_MAX, 2);
    expect(wound.aimWater).toBe('land'); // the probe and the cast agree

    harness.system.action('wind-release', undefined, harness.ctx);
    const slice = harness.system.ui();
    expect(slice.phase).toBe('idle');
    expect(slice.hint).toMatch(/dry/i);
    expect(harness.toasts.at(-1)?.tone).toBe('info');
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('refuses to cast when the bank is dry and spends nothing', () => {
    const harness = makeHarness();
    harness.ctx.player.group.position.set(0, 0, 0);
    const before = harness.inventory.serialize();

    harness.system.action('begin', undefined, harness.ctx);
    const slice = harness.system.ui();
    expect(slice.phase).toBe('idle');
    expect(slice.aimWater).toBe('land');
    expect(slice.aimDepth).toBe(0);
    expect(slice.floatDepth).toBeNull();
    expect(slice.hint).toMatch(/dry/i);
    expect(harness.toasts.at(-1)?.tone).toBe('info');
    expect(harness.animations).toHaveLength(0);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.inventory.serialize()).toEqual(before);
  });

  it('sends a rodless player away with a toast instead of opening', () => {
    const harness = makeHarness({ withRod: false });
    harness.interact();
    expect(harness.system.ui().open).toBe(false);
    expect(harness.system.ui().hasRod).toBe(false);
    expect(harness.system.ui().hint).toMatch(/rod/i);
    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.text).toMatch(/rod/i);
    expect(harness.toasts[0]!.tone).toBe('warn');
    expect(harness.refreshes()).toBeGreaterThan(0);

    harness.system.action('begin', undefined, harness.ctx);
    harness.system.action('wind-start', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('idle');
    expect(harness.toasts.at(-1)?.text).toMatch(/rod/i);
    expect(harness.toasts.at(-1)?.tone).toBe('warn');
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('opens the panel on interaction when the rod is in the pack', () => {
    const harness = makeHarness();
    harness.interact();
    expect(harness.system.ui().open).toBe(true);
    harness.system.action('close', undefined, harness.ctx);
    expect(harness.system.ui().open).toBe(false);
  });
});

// --- the float -----------------------------------------------------------

describe('the float', () => {
  it('dips before it goes under, inside the window the fish publishes', () => {
    const pool = candidatesAt({ water: 'river', season: 'spring', band: 'day' }).pool;
    const earliest = Math.min(...pool.map((s) => s.bite[0]));
    const latest = Math.max(...pool.map((s) => s.bite[1]));

    for (const seed of [1, 7, 99, 2024]) {
      const harness = makeHarness({ seed });
      harness.system.action('begin', undefined, harness.ctx);
      runUntil(harness, 'waiting', 3);

      let elapsed = 0;
      let nibbleAt = -1;
      let biteAt = -1;
      while (biteAt < 0 && elapsed < 15) {
        harness.system.update(STEP, harness.ctx);
        elapsed += STEP;
        const slice = harness.system.ui();
        if (nibbleAt < 0 && slice.nibble) nibbleAt = elapsed;
        if (slice.phase === 'bite') biteAt = elapsed;
      }

      expect(biteAt).toBeGreaterThan(earliest - STEP);
      expect(biteAt).toBeLessThan(latest + STEP);
      expect(nibbleAt).toBeGreaterThan(0);
      expect(nibbleAt).toBeLessThan(biteAt);

      const hooked = harness.system.ui();
      expect(hooked.phase).toBe('bite');
      expect(hooked.nibble).toBe(false); // it is a bite now, not a nibble
      expect(hooked.floatDepth).toBeCloseTo(CHANNEL_DEPTH, 2);
      expect(hooked.hint).toMatch(/strike/i);
      expect(harness.cues).toContain('bite');
    }
  });

  it('lets a missed strike cost nothing: the float comes back and the line stays out', () => {
    const pool = candidatesAt({ water: 'river', season: 'spring', band: 'day' }).pool;
    const earliest = Math.min(...pool.map((s) => s.bite[0]));
    const latest = Math.max(...pool.map((s) => s.bite[1]));

    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'waiting', 3);
    runUntil(harness, 'bite', 12);

    const window = runUntil(harness, 'waiting', 4);
    expect(window).toBeGreaterThan(1.1);
    expect(window).toBeLessThan(1.4); // the published strike window is 1.25s

    const slice = harness.system.ui();
    expect(slice.phase).toBe('waiting');
    expect(slice.result).toBeNull();
    expect(slice.nibble).toBe(false);
    expect(slice.floatDepth).toBeCloseTo(CHANNEL_DEPTH, 2); // the line is still out
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeDefined();
    expect(harness.system.serialize().lifetimeCatches).toBe(0);

    // something comes back to look at the bait, and it comes back sooner
    const again = runUntil(harness, 'bite', 12);
    expect(again).toBeGreaterThan(earliest * 0.7 - STEP);
    expect(again).toBeLessThan(latest * 0.7 + STEP);
    expect(harness.system.ui().phase).toBe('bite');
  });
});

// --- the fight -----------------------------------------------------------

describe('the fight', () => {
  it('lets the tension off when the reel is released and keeps the fight alive', () => {
    const harness = makeHarness();
    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('reeling');
    expect(harness.system.ui().fishState).toBe('sulking');
    expect(harness.animations.some((a) => a.state === 'fish_reel')).toBe(true);

    harness.system.action('reel-start', undefined, harness.ctx);
    harness.tick(0.5);
    const tight = harness.system.ui().tension;
    expect(tight).toBeGreaterThan(0.15);

    harness.system.action('reel-stop', undefined, harness.ctx);
    harness.tick(0.3);
    expect(harness.system.ui().tension).toBeLessThan(tight);
    expect(harness.system.ui().phase).toBe('reeling');
    expect(harness.system.ui().progress).toBeGreaterThan(0);
  });

  it('snaps the line when the reel is never let go', () => {
    const harness = makeHarness();
    const before = harness.inventory.serialize();
    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);
    harness.system.action('reel-start', undefined, harness.ctx);

    let elapsed = 0;
    let peak = 0;
    while (harness.system.ui().phase === 'reeling' && elapsed < 8) {
      harness.system.update(STEP, harness.ctx);
      elapsed += STEP;
      const slice = harness.system.ui();
      if (slice.phase === 'reeling') peak = Math.max(peak, slice.tension);
      expect(slice.tension).toBeLessThanOrEqual(1);
      expect(slice.progress).toBeLessThanOrEqual(1);
    }

    expect(elapsed).toBeLessThan(8);
    expect(peak).toBeGreaterThan(SNAP_TENSION); // it really did go over the limit
    const slice = harness.system.ui();
    expect(slice.phase).toBe('snapped');
    expect(slice.fishState).toBeNull();
    expect(slice.result).not.toBeNull();
    expect(harness.toasts.at(-1)?.tone).toBe('warn');
    expect(harness.inventory.serialize()).toEqual(before); // nothing was landed
    expect(slice.caughtCount).toBe(0);
    expect(harness.system.serialize().lifetimeCatches).toBe(0);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('loses the fish when the line is left hanging slack', () => {
    const harness = makeHarness();
    const before = harness.inventory.serialize();
    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);

    // never touch the reel: it runs, it sulks, it tires — and the loose line
    // only kills the hook once the fish has stopped pulling it taut
    const escapedIn = runUntil(harness, 'escaped', 25);
    expect(escapedIn).toBeGreaterThan(SLACK_HOLD_SECONDS);
    expect(escapedIn).toBeLessThan(25);

    const slice = harness.system.ui();
    expect(slice.phase).toBe('escaped');
    expect(slice.fishState).toBeNull();
    expect(slice.result).toMatch(/slack|slipped/i);
    expect(harness.toasts.at(-1)?.tone).toBe('info');
    expect(harness.inventory.serialize()).toEqual(before);
    expect(slice.caughtCount).toBe(0);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('lands a fish, tallies it and writes the catch log', () => {
    const harness = makeHarness();
    const fishBefore = harness.inventory.count('fish');
    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);

    const fight = playFish(harness);
    expect(fight).toBeLessThan(90);

    const slice = harness.system.ui();
    expect(slice.phase).toBe('caught');
    expect(slice.fishState).toBeNull();
    expect(slice.result).toMatch(/kg/);
    expect(slice.caughtCount).toBe(1);
    expect(slice.hint.length).toBeGreaterThan(0);

    const landed = speciesById(slice.log[0]!.id);
    expect(landed).toBeDefined();
    expect(slice.result).toContain(landed!.name);
    expect(slice.log).toEqual([
      {
        id: landed!.id,
        name: landed!.name,
        count: 1,
        best: expect.any(Number),
      },
    ]);
    expect(slice.log[0]!.best).toBeGreaterThanOrEqual(landed!.size[0]);
    expect(slice.log[0]!.best).toBeLessThanOrEqual(landed!.size[1]);
    expect(slice.log[0]!.best).toBe(Math.round(slice.log[0]!.best * 100) / 100);

    // every landing feeds the pot; a fish worth keeping whole arrives as itself
    expect(harness.inventory.count('fish')).toBe(fishBefore + 1);
    if (landed!.itemId) expect(harness.inventory.count(landed!.itemId)).toBe(1);
    expect(harness.system.serialize().lifetimeCatches).toBe(1);

    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.text).toBe(slice.result);
    expect(harness.toasts[0]!.tone).toBe('success');
    expect(harness.actions).toContainEqual({
      action: 'catch',
      payload: { item: 'fish', species: landed!.id },
    });
    expect(harness.cues).toContain('catch');

    // the float and the line go away with the fish
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeUndefined();
  });

  it('reads the water it landed in: a summer dawn in the creek gives the karimeen', () => {
    const harness = makeHarness({ water: 'creek', season: 'summer', timeOfDay: 0.3 });
    expect(harness.system.ui().aimWater).toBe('creek');

    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);
    playFish(harness);

    const slice = harness.system.ui();
    expect(slice.phase).toBe('caught');
    expect(slice.log.map((row) => row.id)).toEqual(['karimeen']);
    expect(slice.result).toContain('Pearl spot');
    expect(harness.inventory.count('fish')).toBe(1);
    expect(harness.inventory.count('fish_karimeen')).toBe(1);
  });

  it('gives a winter night on the river to the catfish, which is only ever a pan fish', () => {
    const harness = makeHarness({ season: 'winter', timeOfDay: 0.9 });
    reachBite(harness);
    harness.system.action('strike', undefined, harness.ctx);
    playFish(harness);

    const slice = harness.system.ui();
    expect(slice.phase).toBe('caught');
    expect(slice.log.map((row) => row.id)).toEqual(['catfish']);
    expect(harness.inventory.count('fish')).toBe(1);
    expect(harness.inventory.count('fish_catfish')).toBe(0);
  });
});

// --- the line back in, and the save file ---------------------------------

describe('putting the line away', () => {
  it('reels it in on close and on reset without a verdict', () => {
    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'waiting', 3);
    harness.system.action('close', undefined, harness.ctx);

    let slice = harness.system.ui();
    expect(slice.open).toBe(false);
    expect(slice.phase).toBe('idle');
    expect(slice.result).toBeNull();
    expect(slice.floatDepth).toBeNull();
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeUndefined();

    harness.system.action('open', undefined, harness.ctx);
    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'waiting', 3);
    harness.system.action('reset', undefined, harness.ctx);
    slice = harness.system.ui();
    expect(slice.phase).toBe('idle');
    expect(slice.result).toBeNull();
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.system.serialize().lifetimeCatches).toBe(0);
  });

  it('ignores commands it does not own', () => {
    const harness = makeHarness();
    expect(harness.system.action('harvest', undefined, harness.ctx)).toBe(false);
    expect(harness.system.action('', undefined, harness.ctx)).toBe(false);
    for (const command of [
      'open',
      'close',
      'begin',
      'wind-start',
      'wind-release',
      'turn',
      'strike',
      'reel-start',
      'reel-stop',
      'reset',
    ]) {
      expect(harness.system.action(command, undefined, harness.ctx)).toBe(true);
    }
  });

  it('disposes the float, the line and the interactable', () => {
    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeDefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeDefined();

    harness.system.dispose();
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeUndefined();
    expect(harness.spot()).toBeUndefined();
    expect(harness.system.ui().phase).toBe('idle');
    expect(() => harness.system.dispose()).not.toThrow();
  });
});

describe('the save file', () => {
  it('keeps the tallies and the catch log, and nothing else', () => {
    const harness = makeHarness();
    expect(harness.system.serialize()).toEqual({ caughtCount: 0, lifetimeCatches: 0, log: {} });

    const saved = { caughtCount: 4, lifetimeCatches: 9, log: { rohu: { count: 4, best: 2.15 } } };
    const restored = new FishingSystem();
    restored.load(saved);
    expect(restored.serialize()).toEqual(saved);
    restored.load(restored.serialize());
    expect(restored.serialize()).toEqual(saved);
    expect(restored.ui().caughtCount).toBe(4);
    expect(restored.ui().log).toEqual([{ id: 'rohu', name: 'Rohu', count: 4, best: 2.15 }]);
  });

  it('survives a garbage save and keeps only what could have come out of the water', () => {
    const harness = makeHarness();
    for (const garbage of [undefined, null, 'nonsense', 42, [], { caughtCount: -3 }, { log: [] }]) {
      harness.system.load(garbage);
      expect(harness.system.serialize()).toEqual({ caughtCount: 0, lifetimeCatches: 0, log: {} });
    }

    harness.system.load({ caughtCount: 3.7, lifetimeCatches: 'x' });
    expect(harness.system.serialize()).toEqual({ caughtCount: 3, lifetimeCatches: 3, log: {} });

    harness.system.load({ caughtCount: 5, lifetimeCatches: 8, log: { rohu: { count: 5, best: 1.5 } } });
    expect(harness.system.serialize()).toEqual({
      caughtCount: 5,
      lifetimeCatches: 8,
      log: { rohu: { count: 5, best: 1.5 } },
    });
    expect(harness.system.ui().caughtCount).toBe(5);

    // a save that is missing altogether must not wipe what is in hand
    harness.system.load(undefined);
    expect(harness.system.serialize().lifetimeCatches).toBe(8);

    harness.system.load({
      caughtCount: 2,
      lifetimeCatches: 2,
      log: {
        rohu: { count: 2, best: 1.5 },
        kraken: { count: 9, best: 400 }, // not a fish in this river
        carp: { count: 0, best: 2 }, // a row with no landings
        trout: { count: 3, best: -1 }, // a row with no weight
        ayu: 'not a row',
        catfish: { count: 1e12, best: 99 }, // a hand-edited count, a 99 kg catfish
        varal: { count: Number.NaN, best: Number.NaN },
      },
    });
    const sanitised = harness.system.serialize();
    expect(Object.keys(sanitised.log).sort()).toEqual(['catfish', 'rohu']);
    expect(sanitised.log.rohu).toEqual({ count: 2, best: 1.5 });
    expect(sanitised.log.catfish!.count).toBeLessThanOrEqual(1_000_000);
    expect(sanitised.log.catfish!.best).toBeLessThanOrEqual(speciesById('catfish')!.size[1] * 1.25);
    expect(harness.system.ui().log.map((row) => row.id)).toEqual(['rohu', 'catfish']);
  });
});
