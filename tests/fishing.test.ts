import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FishingSystem, type FishingUiState } from '@/game/gameplay/fishing/FishingSystem';
import {
  createReel,
  reelOutcome,
  rollLoot,
  stepReel,
  REEL_RATES,
  SNAP_HOLD_SECONDS,
  LOOT_ROLLS,
} from '@/game/gameplay/fishing/tension';
import { InventorySystem } from '@/game/systems/InventorySystem';
import type { Interactable } from '@/game/systems/InteractionSystem';
import type { GameplayContext } from '@/game/gameplay/types';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';
import type { PlayerStats } from '@/game/gameplay/PlayerStats';
import type { GameBridge } from '@/game/core/GameBridge';
import type { WaterField } from '@/game/physics/WaterField';
import type { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import type { AnimState } from '@/game/animations/AnimationStateMachine';
import type { ToastTone } from '@/types/gameplay';
import { Rng } from '@/utils/rng';

// Pure logic only: a fake world samplers stand in for the terrain, and the
// scene is a plain THREE.Scene (no renderer, no canvas, no DOM).

const STEP = 1 / 60;
const RIVER_CENTER = 14;
const RIVER_HALF = 2;
const RIVER_SURFACE = -0.55;
const RIVER_DEPTH = 0.7;
const LOOT_IDS = ['fish', 'stone', 'feather', 'keepsake'];

function riverDepth(x: number): number {
  return Math.abs(x - RIVER_CENTER) < RIVER_HALF ? RIVER_DEPTH : 0;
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
  refreshes: () => number;
  tick: (seconds: number) => void;
  interact: () => void;
}

function makeHarness(options: { withRod?: boolean; seed?: number } = {}): Harness {
  const scene = new THREE.Scene();
  const playerGroup = new THREE.Group();
  playerGroup.position.set(12, 0, 16);
  const inventory = new InventorySystem();
  inventory.load(options.withRod === false ? {} : { fishing_rod: 1 });

  const interactables = new Map<string, Interactable>();
  const toasts: { text: string; tone: ToastTone }[] = [];
  const animations: { state: AnimState; duration?: number }[] = [];
  const ripples: { x: number; z: number; strength: number }[] = [];
  let refreshes = 0;

  const water = {
    sample: (x: number) => ({
      inChannel: riverDepth(x) > 0,
      surfaceY: riverDepth(x) > 0 ? RIVER_SURFACE : 0,
      depth: riverDepth(x),
      deep: riverDepth(x) > 0.72,
    }),
    surfaceY: (x: number) => (riverDepth(x) > 0 ? RIVER_SURFACE : 0),
    depth: (x: number) => riverDepth(x),
  } as unknown as WaterField;

  const ctx: GameplayContext = {
    scene,
    player: { group: playerGroup } as unknown as Player,
    movement: { faceToward: () => {} } as unknown as MovementSystem,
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
    toast: (text, tone = 'info') => {
      toasts.push({ text, tone });
    },
    refreshUi: () => {
      refreshes += 1;
    },
    clock: () => ({ timeOfDay: 0.5, day: 1, season: 'spring' }),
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
  while (harness.system.ui().phase !== phase) {
    if (elapsed > limit) break;
    harness.system.update(STEP, harness.ctx);
    elapsed += STEP;
  }
  return elapsed;
}

function castAndHook(harness: Harness): void {
  harness.system.action('begin', undefined, harness.ctx);
  runUntil(harness, 'bite', 12);
  harness.system.action('strike', undefined, harness.ctx);
}

describe('rollLoot', () => {
  it('follows the published thresholds', () => {
    expect(rollLoot(0)).toBe('fish');
    expect(rollLoot(0.69)).toBe('fish');
    expect(rollLoot(0.7)).toBe('stone');
    expect(rollLoot(0.79)).toBe('stone');
    expect(rollLoot(0.8)).toBe('feather');
    expect(rollLoot(0.849)).toBe('feather');
    expect(rollLoot(0.85)).toBe('keepsake');
    expect(rollLoot(0.869)).toBe('keepsake');
    expect(rollLoot(0.87)).toBe('fish');
    expect(rollLoot(0.999)).toBe('fish');
  });

  it('only ever yields ids that exist in the item catalogue', () => {
    for (let i = 0; i < 500; i++) {
      expect(LOOT_IDS).toContain(rollLoot(i / 500));
    }
    expect(LOOT_ROLLS.map((row) => row.id)).toEqual(['fish', 'stone', 'feather', 'keepsake']);
  });

  it('takes garbage without throwing', () => {
    expect(rollLoot(Number.NaN)).toBe('fish');
    expect(rollLoot(Number.POSITIVE_INFINITY)).toBe('fish');
    expect(rollLoot(-1)).toBe('fish');
  });
});

describe('reel tug-of-war', () => {
  it('winds tension up while held and pays it out when released', () => {
    const held = stepReel(createReel(), 1, true);
    expect(held.tension).toBeCloseTo(REEL_RATES.tensionRise, 6);
    expect(held.progress).toBeCloseTo(REEL_RATES.progressRise, 6);

    const released = stepReel(held, 0.5, false);
    expect(released.tension).toBeCloseTo(REEL_RATES.tensionRise - REEL_RATES.tensionFall * 0.5, 6);
    expect(released.progress).toBeCloseTo(REEL_RATES.progressRise - REEL_RATES.progressFall * 0.5, 6);
  });

  it('clamps both meters into 0..1', () => {
    const flooded = stepReel({ tension: 1, progress: 1, highFor: 0 }, 10, true);
    expect(flooded.tension).toBe(1);
    expect(flooded.progress).toBe(1);

    const empty = stepReel({ tension: 0, progress: 0, highFor: 0 }, 10, false);
    expect(empty.tension).toBe(0);
    expect(empty.progress).toBe(0);
  });

  it('snaps once tension has sat above the threshold for the hold window', () => {
    let state = createReel();
    let snappedAt = -1;
    for (let i = 0; i < 180; i++) {
      state = stepReel(state, STEP, true);
      if (reelOutcome(state) === 'snapped') {
        snappedAt = i * STEP;
        break;
      }
    }
    expect(snappedAt).toBeGreaterThan(0);
    expect(state.tension).toBe(1);
    expect(state.progress).toBeLessThan(1);
  });

  it('survives a breather and lands the fish', () => {
    let state = createReel();
    let elapsed = 0;
    let snapped = false;
    // Half a second on, half a second off: tension never climbs near the limit.
    while (reelOutcome(state) !== 'caught') {
      const holding = Math.round(elapsed / STEP) % 60 < 30;
      state = stepReel(state, STEP, holding);
      snapped ||= reelOutcome(state) === 'snapped';
      elapsed += STEP;
      if (elapsed > 20) break;
    }
    expect(snapped).toBe(false);
    expect(reelOutcome(state)).toBe('caught');
    expect(elapsed).toBeLessThan(SNAP_HOLD_SECONDS + 20);
    expect(state.tension).toBeLessThan(0.95);
  });
});

describe('FishingSystem', () => {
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

  it('publishes exactly the documented UI slice', () => {
    const harness = makeHarness();
    const slice = harness.system.ui();
    expect(Object.keys(slice).sort()).toEqual([
      'bite',
      'caughtCount',
      'hasRod',
      'hint',
      'open',
      'phase',
      'progress',
      'result',
      'tension',
    ]);
    expect(slice).toMatchObject({ open: false, phase: 'idle', tension: 0, progress: 0, bite: false });
    expect(JSON.parse(JSON.stringify(slice))).toEqual(slice);
  });

  it('sends a rodless player away with a toast instead of opening', () => {
    const harness = makeHarness({ withRod: false });
    harness.interact();
    expect(harness.system.ui().open).toBe(false);
    expect(harness.system.ui().hasRod).toBe(false);
    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.text).toMatch(/rod/i);
    expect(harness.toasts[0]!.tone).toBe('warn');
    expect(harness.refreshes()).toBeGreaterThan(0);

    harness.system.action('begin', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('idle');
  });

  it('opens the panel on interaction when the rod is in the pack', () => {
    const harness = makeHarness();
    harness.interact();
    expect(harness.system.ui().open).toBe(true);
    harness.system.action('close', undefined, harness.ctx);
    expect(harness.system.ui().open).toBe(false);
  });

  it('walks idle -> casting -> waiting and floats the bobber on the water', () => {
    const harness = makeHarness();
    harness.system.action('open', undefined, harness.ctx);
    harness.system.action('begin', undefined, harness.ctx);

    const casting = harness.system.ui();
    expect(casting.phase).toBe('casting');
    expect(harness.animations.some((a) => a.state === 'fish_cast')).toBe(true);
    expect(harness.ripples.length).toBeGreaterThan(0);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeDefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeDefined();

    const castTime = runUntil(harness, 'waiting', 3);
    expect(castTime).toBeGreaterThan(1.2);
    expect(castTime).toBeLessThan(1.6);

    const bobber = harness.scene.getObjectByName('fishing-bobber')!;
    expect(Math.abs(bobber.position.y - RIVER_SURFACE)).toBeLessThan(0.06);
    expect(Math.abs(bobber.position.x - RIVER_CENTER)).toBeLessThan(RIVER_HALF);
  });

  it('bites between three and nine seconds after the float settles', () => {
    for (const seed of [1, 7, 99, 2024]) {
      const harness = makeHarness({ seed });
      harness.system.action('begin', undefined, harness.ctx);
      runUntil(harness, 'waiting', 3);
      const biteDelay = runUntil(harness, 'bite', 12);
      expect(biteDelay).toBeGreaterThan(2.9);
      expect(biteDelay).toBeLessThan(9.2);
      expect(harness.system.ui().bite).toBe(true);
    }
  });

  it('strikes inside the window and lands a fish', () => {
    const harness = makeHarness();
    const before = LOOT_IDS.map((id) => harness.inventory.count(id));

    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'bite', 12);
    harness.system.action('strike', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('reeling');
    expect(harness.animations.some((a) => a.state === 'fish_reel')).toBe(true);

    // Half a second of reeling, half a second of slack, until the reel fills.
    let cycles = 0;
    while (harness.system.ui().phase === 'reeling' && cycles < 40) {
      harness.system.action('reel-start', undefined, harness.ctx);
      harness.tick(0.5);
      if (harness.system.ui().phase !== 'reeling') break;
      harness.system.action('reel-stop', undefined, harness.ctx);
      harness.tick(0.5);
      cycles += 1;
    }

    const settled = harness.system.ui();
    expect(settled.phase).toBe('caught');
    expect(settled.result).not.toBeNull();

    const after = LOOT_IDS.map((id) => harness.inventory.count(id));
    const added = after.reduce((sum, count, index) => sum + (count - before[index]!), 0);
    expect(added).toBe(1);

    // caughtCount tracks river fish; the lifetime tally counts every landing.
    const landedFish = harness.inventory.count('fish') - before[0]!;
    expect(settled.caughtCount).toBe(landedFish);
    expect(harness.system.serialize().lifetimeCatches).toBe(1);

    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.text).toBe(settled.result);
    expect(['success', 'info']).toContain(harness.toasts[0]!.tone);

    // The float and line go away with the fish.
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeUndefined();
  });

  it('persists only the catch tallies', () => {
    const harness = makeHarness();
    const restored = new FishingSystem();
    restored.load({ caughtCount: 4, lifetimeCatches: 9, bobber: 'not saved' });
    expect(restored.serialize()).toEqual({ caughtCount: 4, lifetimeCatches: 9 });
    restored.load(restored.serialize());
    expect(restored.serialize()).toEqual({ caughtCount: 4, lifetimeCatches: 9 });
    expect(harness.system.serialize()).toEqual({ caughtCount: 0, lifetimeCatches: 0 });
  });

  it('loses the fish when the strike window passes', () => {
    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'bite', 12);
    const window = runUntil(harness, 'escaped', 3);
    expect(window).toBeGreaterThan(1);
    expect(window).toBeLessThan(1.3);
    expect(harness.system.ui().result).not.toBeNull();
    expect(harness.system.ui().bite).toBe(false);
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('snaps the line when the reel is never let go', () => {
    const harness = makeHarness();
    const before = LOOT_IDS.map((id) => harness.inventory.count(id));

    castAndHook(harness);
    harness.system.action('reel-start', undefined, harness.ctx);
    runUntil(harness, 'snapped', 6);

    const settled = harness.system.ui();
    expect(settled.phase).toBe('snapped');
    expect(settled.tension).toBe(1);
    expect(settled.progress).toBeLessThan(1);
    expect(harness.toasts.at(-1)?.tone).toBe('warn');
    expect(LOOT_IDS.map((id) => harness.inventory.count(id))).toEqual(before);
  });

  it('lets tension off when the reel is released', () => {
    const harness = makeHarness();
    castAndHook(harness);
    harness.system.action('reel-start', undefined, harness.ctx);
    harness.tick(0.6);
    const tight = harness.system.ui().tension;
    expect(tight).toBeGreaterThan(0.2);

    harness.system.action('reel-stop', undefined, harness.ctx);
    harness.tick(0.3);
    expect(harness.system.ui().tension).toBeLessThan(tight);
    expect(harness.system.ui().phase).toBe('reeling');
  });

  it('reels the line in on close and reset without a verdict', () => {
    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    runUntil(harness, 'waiting', 3);
    harness.system.action('close', undefined, harness.ctx);

    expect(harness.system.ui().open).toBe(false);
    expect(harness.system.ui().phase).toBe('idle');
    expect(harness.system.ui().result).toBeNull();
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();

    harness.system.action('reset', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('idle');
  });

  it('ignores commands it does not own', () => {
    const harness = makeHarness();
    expect(harness.system.action('harvest', undefined, harness.ctx)).toBe(false);
    expect(harness.system.action('begin', undefined, harness.ctx)).toBe(true);
  });

  it('refuses to cast when the bank is dry', () => {
    const harness = makeHarness();
    harness.ctx.player.group.position.set(0, 0, 0);
    harness.system.action('begin', undefined, harness.ctx);
    expect(harness.system.ui().phase).toBe('idle');
    expect(harness.toasts.at(-1)?.tone).toBe('warn');
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
  });

  it('survives garbage saves and round-trips real ones', () => {
    const harness = makeHarness();
    for (const garbage of [undefined, null, 'nonsense', 42, [], {}]) {
      harness.system.load(garbage);
      expect(harness.system.serialize()).toEqual({ caughtCount: 0, lifetimeCatches: 0 });
    }

    harness.system.load({ caughtCount: 3.7, lifetimeCatches: 'x' });
    expect(harness.system.serialize()).toEqual({ caughtCount: 3, lifetimeCatches: 3 });

    harness.system.load({ caughtCount: 5, lifetimeCatches: 8 });
    expect(harness.system.serialize()).toEqual({ caughtCount: 5, lifetimeCatches: 8 });
    expect(harness.system.ui().caughtCount).toBe(5);
  });

  it('disposes the bobber, the line and the interactable', () => {
    const harness = makeHarness();
    harness.system.action('begin', undefined, harness.ctx);
    expect(harness.scene.children.length).toBeGreaterThan(0);

    harness.system.dispose();
    expect(harness.scene.getObjectByName('fishing-bobber')).toBeUndefined();
    expect(harness.scene.getObjectByName('fishing-line')).toBeUndefined();
    expect(harness.spot()).toBeUndefined();
    expect(() => harness.system.dispose()).not.toThrow();
  });
});
