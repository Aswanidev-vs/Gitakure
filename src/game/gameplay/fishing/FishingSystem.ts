import * as THREE from 'three';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { CREEK_LEVEL, RIVER_LEVEL, buoyancyStep } from '@/game/physics/WaterField';
import { MAT } from '@/game/procedural/materials';
import { Rng } from '@/utils/rng';
import { registerFishingItems } from './items';
import {
  FISH_SPECIES,
  bandOf,
  planBite,
  rollSize,
  speciesById,
  type FishSpecies,
  type WaterConditions,
  type WaterKind,
} from './species';
import {
  CALM_FIGHT,
  createReel,
  reelOutcome,
  stepReel,
  type FightProfile,
  type FishState,
  type ReelState,
} from './tension';

// Fishing: one bank, one rod, one fish at a time.
//
// The player turns the line, holds to wind the cast, lets go to send it, then
// waits for a float that dips before it goes under. A hooked fish is fought
// through the line model in tension.ts: hold to reel, let go when it runs, and
// never leave the line slack for long. The module reads the world only through
// GameplayContext and publishes a serializable slice, so the panel can be
// swapped or removed without touching the game.

export type FishPhase =
  | 'idle'
  | 'winding'
  | 'casting'
  | 'waiting'
  | 'bite'
  | 'reeling'
  | 'caught'
  | 'escaped'
  | 'snapped';

/** One line of the catch log: how many of it, and the best it ever weighed. */
export interface FishingLogRow {
  id: string;
  name: string;
  count: number;
  best: number;
}

/** Serializable slice the DOM layer renders. */
export interface FishingUiState {
  open: boolean;
  phase: FishPhase;
  /** The float is being tested, before the real bite. */
  nibble: boolean;
  /** Line tension, 0..1 — the live figure of a fight. */
  tension: number;
  /** Line back in hand, 0..1. */
  progress: number;
  /** What the hooked fish is doing, in a word. */
  fishState: FishState | null;
  /** Wind-up in the cast, 0..1. */
  charge: number;
  /** Metres the aim and the current charge would reach. */
  reach: number;
  /** What lies under the aim point. */
  aimWater: WaterKind | 'land';
  aimDepth: number;
  /** Aim heading in degrees clockwise from north. */
  aim: number;
  /** Water depth under the float while the line is out. */
  floatDepth: number | null;
  result: string | null;
  caughtCount: number;
  hasRod: boolean;
  hint: string;
  log: FishingLogRow[];
}

const SPOT_ID = 'fishing-spot';
const SPOT_LABEL = 'Cast your line';
const SPOT_X = 12;
const SPOT_Z = 16;
const SPOT_RADIUS = 3.2;

/** Where the line falls: a flick of the rod to a full swing. */
const CAST_MIN_REACH = 2.4;
const CAST_MAX_REACH = 9.6;
/** Charge a tap-cast commits to, and the one the panel previews when idle. */
const DEFAULT_CHARGE = 0.55;
/** Wind starts here, so even a tap is a cast rather than a drop at the rod tip. */
const WIND_FLOOR = 0.25;
/** Seconds of holding the cast to wind from a flick to a full swing. */
const WIND_SECONDS = 1.1;
/** Headings the line can be turned through. */
const AIM_STEPS = 12;
/** Charges sampled when choosing which way the line should lie by default. */
const AIM_PROBES = [0.15, 0.4, 0.65, 0.9] as const;
/** Below this depth the float would just lie on the grass. */
const MIN_CAST_DEPTH = 0.08;
const BITE_WINDOW_SECONDS = 1.25;
/** How much of its wait a fish keeps after a missed bite, before trying again. */
const MISSED_BITE_PACE = 0.7;
/** The float comes in this far towards the bank at a full reel. */
const PULL_IN = 0.55;

/** The cast is a real arc: long casts fly longer and higher. */
const FLIGHT_BASE_SECONDS = 0.42;
const FLIGHT_SECONDS_PER_METRE = 0.07;
const ARC_BASE = 0.35;
const ARC_METRES_PER_METRE = 0.12;

const ROD_TIP_HEIGHT = 1.45;
const ROD_TIP_FORWARD = 0.35;
const BOBBER_RADIUS = 0.085;
const BOBBER_STEM_RADIUS = 0.012;
const BOBBER_STEM_HEIGHT = 0.24;

/** A stalled tab must not skip a whole bite window in one frame. */
const MAX_STEP = 0.1;
/** The bridge carries the whole play state, so the live figures tick at ~14 Hz. */
const UI_SECONDS = 0.07;

const HINTS: Record<FishPhase, string> = {
  idle: 'Turn the line, then hold to wind the cast.',
  winding: 'Let go to send the line.',
  casting: 'The line is in the air.',
  waiting: 'Watch the float. Give it time.',
  bite: 'The float is under. Strike.',
  reeling: 'Hold to reel. Let go when it runs.',
  caught: 'Another cast whenever you like.',
  escaped: 'It will come back. Cast again.',
  snapped: 'Nothing to do but tie on a new line.',
};
const HINT_NIBBLE = 'Something is testing the bait.';
const HINT_MISSED = 'It let go of the float. Watch it again.';
const HINT_DRY = 'Dry bank that far out. Turn the line or wind less.';
const HINT_NO_ROD = 'You need a rod. The bamboo rod in your kit will do.';

const RESULT_SLIPPED = 'The line went slack and it slipped the hook.';
const RESULT_SNAPPED = 'The line parted. Whatever was on it is still in the river.';

const LINE_COLOUR = 0xe4d6bd;
/** A catch log cannot plausibly hold more than this; anything above is corrupt. */
const MAX_COUNT = 1_000_000;

interface SavedFishing {
  caughtCount: number;
  lifetimeCatches: number;
  log: Record<string, { count: number; best: number }>;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Metres a given wind-up reaches. */
function reachFor(charge: number): number {
  return CAST_MIN_REACH + clamp01(charge) * (CAST_MAX_REACH - CAST_MIN_REACH);
}

/** River or creek: the two water planes sit at different heights. */
function kindOfWater(ctx: GameplayContext, x: number, z: number): WaterKind {
  const surface = ctx.water.surfaceY(x, z);
  return Math.abs(surface - RIVER_LEVEL) <= Math.abs(surface - CREEK_LEVEL) ? 'river' : 'creek';
}

export class FishingSystem implements GameplayModule {
  readonly id = 'fishing';

  private ctx: GameplayContext | null = null;
  /** Own stream: ctx.rng is rebuilt with the context, so it cannot be read twice. */
  private rng = new Rng(1);

  private open = false;
  private phase: FishPhase = 'idle';
  private result: string | null = null;
  private hint: string = HINTS.idle;

  /** Landed fish (the panel's tally), and every landing, for the save file. */
  private caughtCount = 0;
  private lifetimeCatches = 0;
  private log = new Map<string, { count: number; best: number }>();

  /** Aim and wind-up. */
  private aimStep = 0;
  private charge = DEFAULT_CHARGE;

  /** The arc the float is on, and where it is headed. */
  private flightLeft = 0;
  private flightSeconds = 0;
  private flightArc = 0;
  private readonly flightFrom = new THREE.Vector3();
  private readonly castTarget = new THREE.Vector3();
  private readonly bankPoint = new THREE.Vector3();
  private landingWater: WaterKind = 'river';

  /** What is thinking about the bait, and when it will commit. */
  private nibbleLeft = 0;
  private biteLeft = 0;
  private nibbling = false;
  private hooked: FishSpecies | null = null;

  private holding = false;
  private reel: ReelState = createReel();
  private bobTime = 0;
  private uiClock = 0;

  private bobber: { group: THREE.Group; x: number; y: number; z: number; velocity: number } | null = null;
  private line: THREE.Line | null = null;
  private lineMaterial: THREE.LineBasicMaterial | null = null;
  private readonly linePositions = new Float32Array(6);
  private readonly spawnedGeometry: THREE.BufferGeometry[] = [];
  private readonly rodTip = new THREE.Vector3();

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    this.rng = new Rng(Math.floor(ctx.rng.next() * 0xffffffff) >>> 0);
    registerFishingItems();
    const spot: Interactable = {
      id: SPOT_ID,
      label: SPOT_LABEL,
      position: new THREE.Vector3(SPOT_X, ctx.heightAt(SPOT_X, SPOT_Z), SPOT_Z),
      radius: SPOT_RADIUS,
      onInteract: () => this.useSpot(),
    };
    ctx.addInteractable(spot);
    this.aimStep = this.deepestHeading(ctx);
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    const step = Math.min(Math.max(dt, 0), MAX_STEP);
    if (step === 0) return;
    switch (this.phase) {
      case 'winding':
        this.updateWinding(step, ctx);
        break;
      case 'casting':
        this.updateCasting(step, ctx);
        break;
      case 'waiting':
        this.updateWaiting(step, ctx);
        break;
      case 'bite':
        this.updateBite(step, ctx);
        break;
      case 'reeling':
        this.updateReeling(step, ctx);
        break;
      default:
        break;
    }
  }

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    this.ctx = ctx;
    switch (command) {
      case 'open':
        this.setOpen(ctx, true);
        return true;
      case 'close':
        this.closeLine(ctx);
        this.setOpen(ctx, false);
        return true;
      case 'begin':
        this.cast(ctx, DEFAULT_CHARGE);
        return true;
      case 'wind-start':
        this.startWind(ctx);
        return true;
      case 'wind-release':
        this.releaseWind(ctx);
        return true;
      case 'turn':
        this.turn(ctx, readDirection(payload));
        return true;
      case 'strike':
        this.strike(ctx);
        return true;
      case 'reel-start':
        this.setHolding(ctx, true);
        return true;
      case 'reel-stop':
        this.setHolding(ctx, false);
        return true;
      case 'reset':
        this.closeLine(ctx);
        this.phase = 'idle';
        this.result = null;
        this.hint = HINTS.idle;
        ctx.refreshUi();
        return true;
      default:
        return false;
    }
  }

  ui(): FishingUiState {
    const ctx = this.ctx;
    const probe = this.aimProbe(ctx);
    const lineOut = this.phase === 'waiting' || this.phase === 'bite' || this.phase === 'reeling';
    return {
      open: this.open,
      phase: this.phase,
      nibble: this.phase === 'waiting' && this.nibbling,
      tension: round3(this.reel.tension),
      progress: round3(this.reel.progress),
      fishState: this.phase === 'reeling' ? this.reel.fish : null,
      charge: round3(this.charge),
      reach: round3(probe.reach),
      aimWater: probe.water,
      aimDepth: round3(probe.depth),
      aim: Math.round((this.aimStep / AIM_STEPS) * 360),
      floatDepth: lineOut && ctx ? round3(this.floatDepthOf(ctx)) : null,
      result: this.result,
      caughtCount: this.caughtCount,
      hasRod: this.hasRod(),
      hint: this.hasRod() ? this.hint : HINT_NO_ROD,
      log: this.logRows(),
    };
  }

  serialize(): SavedFishing {
    const log: Record<string, { count: number; best: number }> = {};
    for (const [id, entry] of this.log) log[id] = { count: entry.count, best: entry.best };
    return { caughtCount: this.caughtCount, lifetimeCatches: this.lifetimeCatches, log };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
    const data = saved as Record<string, unknown>;
    this.caughtCount = readCount(data.caughtCount);
    this.lifetimeCatches = Math.max(readCount(data.lifetimeCatches), this.caughtCount);
    this.log = readLog(data.log);
  }

  dispose(): void {
    this.clearBobber(this.ctx);
    this.ctx?.removeInteractable(SPOT_ID);
    this.open = false;
    this.phase = 'idle';
    this.holding = false;
    this.nibbling = false;
    this.nibbleLeft = 0;
    this.biteLeft = 0;
    this.flightLeft = 0;
    this.hooked = null;
    this.result = null;
    this.hint = HINTS.idle;
    this.reel = createReel();
    this.ctx = null;
  }

  // --- interaction -------------------------------------------------------

  private useSpot(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.hasRod()) {
      ctx.toast(HINT_NO_ROD, 'warn');
      ctx.refreshUi();
      return;
    }
    this.setOpen(ctx, true);
  }

  private hasRod(): boolean {
    return this.ctx?.inventory.has('fishing_rod') ?? false;
  }

  private setOpen(ctx: GameplayContext, open: boolean): void {
    this.open = open;
    ctx.refreshUi();
  }

  private needRod(ctx: GameplayContext): void {
    ctx.toast('You need a rod to fish here.', 'warn');
    ctx.refreshUi();
  }

  // --- the cast ----------------------------------------------------------

  /** Aim: one of AIM_STEPS headings, clockwise from north. */
  private aimYaw(): number {
    return (this.aimStep / AIM_STEPS) * Math.PI * 2;
  }

  private turn(ctx: GameplayContext, dir: number): void {
    if (!this.isSettled()) return;
    this.aimStep = (((this.aimStep + dir) % AIM_STEPS) + AIM_STEPS) % AIM_STEPS;
    // The avatar turns with the line, so the world shows where the cast will go.
    const p = ctx.player.group.position;
    const yaw = this.aimYaw();
    ctx.movement.faceToward(p.x, p.z, p.x + Math.sin(yaw), p.z + Math.cos(yaw));
    ctx.refreshUi();
  }

  /**
   * Where the line should lie before anything is touched: the heading with the
   * most water in front of it, sampled at several reaches so that the river has
   * to be there for more than one cast length.
   */
  private deepestHeading(ctx: GameplayContext): number {
    const p = ctx.player.group.position;
    let best = 0;
    let bestScore = 0;
    for (let i = 0; i < AIM_STEPS; i++) {
      const yaw = (i / AIM_STEPS) * Math.PI * 2;
      let score = 0;
      for (const charge of AIM_PROBES) {
        const reach = reachFor(charge);
        score += ctx.water.depth(p.x + Math.sin(yaw) * reach, p.z + Math.cos(yaw) * reach);
      }
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  private startWind(ctx: GameplayContext): void {
    if (!this.isSettled()) return;
    if (!this.hasRod()) {
      this.needRod(ctx);
      return;
    }
    this.phase = 'winding';
    this.charge = WIND_FLOOR;
    this.result = null;
    this.hint = HINTS.winding;
    this.uiClock = UI_SECONDS;
    ctx.refreshUi();
  }

  private updateWinding(dt: number, ctx: GameplayContext): void {
    this.charge = Math.min(1, this.charge + dt / WIND_SECONDS);
    this.pumpUi(dt, ctx);
  }

  private releaseWind(ctx: GameplayContext): void {
    if (this.phase !== 'winding') return;
    this.cast(ctx, this.charge);
  }

  /** Send the line. Dry ground is not a failure: nothing is spent and nothing moves. */
  private cast(ctx: GameplayContext, charge: number): void {
    if (!this.isSettled() && this.phase !== 'winding') return;
    if (!this.hasRod()) {
      this.needRod(ctx);
      return;
    }

    const p = ctx.player.group.position;
    const yaw = this.aimYaw();
    const reach = reachFor(charge);
    const x = p.x + Math.sin(yaw) * reach;
    const z = p.z + Math.cos(yaw) * reach;
    const depth = ctx.water.depth(x, z);

    this.charge = clamp01(charge);
    this.phase = 'idle';
    if (!(depth >= MIN_CAST_DEPTH)) {
      this.hint = HINT_DRY;
      this.result = null;
      ctx.toast('Not here. The bank is dry at that reach.', 'info');
      ctx.refreshUi();
      return;
    }

    this.castTarget.set(x, ctx.water.surfaceY(x, z), z);
    this.bankPoint.set(p.x, p.y, p.z);
    this.landingWater = kindOfWater(ctx, x, z);

    this.result = null;
    this.hint = HINTS.casting;
    this.nibbling = false;
    this.nibbleLeft = 0;
    this.biteLeft = 0;
    this.holding = false;
    this.hooked = null;
    this.reel = createReel();
    this.bobTime = 0;

    this.flightSeconds = FLIGHT_BASE_SECONDS + reach * FLIGHT_SECONDS_PER_METRE;
    this.flightLeft = this.flightSeconds;
    this.flightArc = ARC_BASE + reach * ARC_METRES_PER_METRE;
    this.rodTipOf(ctx, this.flightFrom);

    ctx.movement.faceToward(p.x, p.z, x, z);
    ctx.setAnim('fish_cast', 1.5);
    this.phase = 'casting';
    this.spawnBobber(ctx);
    ctx.refreshUi();
  }

  private updateCasting(dt: number, ctx: GameplayContext): void {
    this.flightLeft = Math.max(0, this.flightLeft - dt);
    const flight = 1 - this.flightLeft / this.flightSeconds;
    const bobber = this.bobber;
    if (bobber) {
      const from = this.flightFrom;
      const to = this.castTarget;
      // Level travel with a parabola over it: a real arc, not a glide.
      bobber.group.position.set(
        from.x + (to.x - from.x) * flight,
        from.y + (to.y - from.y) * flight + Math.sin(Math.PI * flight) * this.flightArc,
        from.z + (to.z - from.z) * flight,
      );
      this.placeLine(ctx);
    }
    if (this.flightLeft === 0) this.enterWaiting(ctx);
  }

  private enterWaiting(ctx: GameplayContext): void {
    const bobber = this.bobber;
    if (bobber) {
      bobber.x = this.castTarget.x;
      bobber.y = this.castTarget.y;
      bobber.z = this.castTarget.z;
      bobber.velocity = 0;
      bobber.group.position.copy(this.castTarget);
    }
    this.phase = 'waiting';
    this.hint = HINTS.waiting;
    this.planNextBite(ctx, 1);
    // The water answers where the float landed.
    ctx.ripple(this.castTarget.x, this.castTarget.z, 0.8 + this.charge * 0.5);
    ctx.feedback?.play('splash');
    this.placeLine(ctx);
    ctx.refreshUi();
  }

  // --- the bite ----------------------------------------------------------

  private conditionsAt(ctx: GameplayContext): WaterConditions {
    const clock = ctx.clock();
    return { water: this.landingWater, season: clock.season, band: bandOf(clock.timeOfDay) };
  }

  private planNextBite(ctx: GameplayContext, pace: number): void {
    const plan = planBite(this.conditionsAt(ctx), this.rng);
    this.hooked = plan.species;
    this.nibbleLeft = plan.nibble * pace;
    this.biteLeft = plan.bite * pace;
    this.nibbling = false;
  }

  private updateWaiting(dt: number, ctx: GameplayContext): void {
    this.settleBobber(dt, ctx, this.nibbling ? 0.35 : 0, 0);
    this.biteLeft -= dt;
    this.nibbleLeft -= dt;
    if (!this.nibbling && this.nibbleLeft <= 0) this.nibble(ctx);
    if (this.biteLeft <= 0) this.takeBite(ctx);
  }

  /** The soft warning: the float dimples and the line twitches, and that is all. */
  private nibble(ctx: GameplayContext): void {
    this.nibbling = true;
    this.hint = HINT_NIBBLE;
    const bobber = this.bobber;
    if (bobber) bobber.velocity = -0.5;
    ctx.ripple(this.castTarget.x, this.castTarget.z, 0.35);
    ctx.refreshUi();
  }

  private takeBite(ctx: GameplayContext): void {
    this.phase = 'bite';
    this.hint = HINTS.bite;
    this.biteLeft = BITE_WINDOW_SECONDS;
    const bobber = this.bobber;
    if (bobber) bobber.velocity = -1.5;
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.3);
    // The bite is heard as well as seen: a pluck the player strikes on.
    ctx.feedback?.play('bite');
    ctx.refreshUi();
  }

  private updateBite(dt: number, ctx: GameplayContext): void {
    this.settleBobber(dt, ctx, 0.5, 0);
    this.biteLeft -= dt;
    if (this.biteLeft <= 0) this.missBite(ctx);
  }

  /**
   * A missed bite costs nothing at all: the float comes back up, the line stays
   * out, and something else — or the same fish — comes back to look at it.
   */
  private missBite(ctx: GameplayContext): void {
    this.phase = 'waiting';
    this.hint = HINT_MISSED;
    this.planNextBite(ctx, MISSED_BITE_PACE);
    const bobber = this.bobber;
    if (bobber) bobber.velocity = 0.6;
    ctx.refreshUi();
  }

  // --- the fight ---------------------------------------------------------

  private fightProfile(): FightProfile {
    return this.hooked?.fight ?? CALM_FIGHT;
  }

  private strike(ctx: GameplayContext): void {
    if (this.phase !== 'bite') return;
    this.phase = 'reeling';
    this.hint = HINTS.reeling;
    this.biteLeft = 0;
    this.nibbling = false;
    this.holding = false;
    this.reel = createReel(this.fightProfile());
    this.uiClock = UI_SECONDS;
    ctx.setAnim('fish_reel', 2);
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.4);
    ctx.refreshUi();
  }

  private updateReeling(dt: number, ctx: GameplayContext): void {
    const fight = this.fightProfile();
    this.reel = stepReel(this.reel, dt, this.holding, fight);
    const excite = 0.4 + this.reel.tension * 0.9 + (this.reel.fish === 'running' ? 0.4 : 0);
    this.settleBobber(dt, ctx, excite, this.reel.progress);

    const outcome = reelOutcome(this.reel);
    if (outcome === 'snapped') {
      this.snap(ctx);
      return;
    }
    if (outcome === 'slipped') {
      this.slip(ctx);
      return;
    }
    if (outcome === 'caught') {
      this.land(ctx);
      return;
    }
    this.pumpUi(dt, ctx);
  }

  private setHolding(ctx: GameplayContext, holding: boolean): void {
    this.holding = holding;
    // Re-arm the held pose so a long fight cannot drop back to idle mid-reel.
    if (holding && this.phase === 'reeling') ctx.setAnim('fish_reel', 2);
    ctx.refreshUi();
  }

  private slip(ctx: GameplayContext): void {
    this.phase = 'escaped';
    this.hint = HINTS.escaped;
    this.result = RESULT_SLIPPED;
    this.holding = false;
    this.reel = createReel();
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(this.castTarget.x, this.castTarget.z, 0.7);
    ctx.toast(RESULT_SLIPPED, 'info');
    ctx.refreshUi();
  }

  private snap(ctx: GameplayContext): void {
    this.phase = 'snapped';
    this.hint = HINTS.snapped;
    this.result = RESULT_SNAPPED;
    this.holding = false;
    this.reel = createReel();
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.1);
    ctx.feedback?.play('splash');
    ctx.toast(RESULT_SNAPPED, 'warn');
    ctx.refreshUi();
  }

  private land(ctx: GameplayContext): void {
    const species = this.hooked ?? FISH_SPECIES[0]!;
    const size = rollSize(species, this.rng.next());

    // Every landing feeds the pot; the named catches are kept whole as well.
    ctx.inventory.add('fish');
    if (species.itemId) ctx.inventory.add(species.itemId);
    this.lifetimeCatches += 1;
    this.caughtCount += 1;
    const entry = this.log.get(species.id) ?? { count: 0, best: 0 };
    this.log.set(species.id, { count: entry.count + 1, best: Math.max(entry.best, size) });

    this.phase = 'caught';
    this.hint = HINTS.caught;
    this.result = `${species.name}, ${size.toFixed(2)} kg. ${species.note}`;
    this.holding = false;
    this.hooked = null;
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.6);
    ctx.feedback?.play('catch');
    ctx.toast(this.result, 'success');
    ctx.reportAction('catch', { item: 'fish', species: species.id });
    ctx.refreshUi();
  }

  /** Reel in whatever is out there without a verdict (close, reset, teardown). */
  private closeLine(ctx: GameplayContext): void {
    this.flightLeft = 0;
    this.biteLeft = 0;
    this.nibbleLeft = 0;
    this.nibbling = false;
    this.holding = false;
    this.hooked = null;
    this.reel = createReel();
    this.clearBobber(ctx);
    if (this.phase !== 'idle' && this.phase !== 'caught' && this.phase !== 'escaped' && this.phase !== 'snapped') {
      this.phase = 'idle';
      this.hint = HINTS.idle;
      ctx.setAnim('idle');
    }
  }

  // --- bobber, line and water -------------------------------------------

  private isSettled(): boolean {
    return (
      this.phase === 'idle' ||
      this.phase === 'caught' ||
      this.phase === 'escaped' ||
      this.phase === 'snapped'
    );
  }

  /** Keep the live figures moving without flooding the bridge every frame. */
  private pumpUi(dt: number, ctx: GameplayContext): void {
    this.uiClock += dt;
    if (this.uiClock < UI_SECONDS) return;
    this.uiClock = 0;
    ctx.refreshUi();
  }

  private aimProbe(ctx: GameplayContext | null): { reach: number; water: WaterKind | 'land'; depth: number } {
    const reach = reachFor(this.charge);
    if (!ctx) return { reach, water: 'land', depth: 0 };
    const p = ctx.player.group.position;
    const yaw = this.aimYaw();
    const x = p.x + Math.sin(yaw) * reach;
    const z = p.z + Math.cos(yaw) * reach;
    const depth = ctx.water.depth(x, z);
    if (!(depth >= MIN_CAST_DEPTH)) return { reach, water: 'land', depth: 0 };
    return { reach, water: kindOfWater(ctx, x, z), depth };
  }

  private floatDepthOf(ctx: GameplayContext): number {
    const bobber = this.bobber;
    if (!bobber) return 0;
    return Math.max(0, ctx.water.depth(bobber.x, bobber.z));
  }

  private logRows(): FishingLogRow[] {
    const rows: FishingLogRow[] = [];
    for (const species of FISH_SPECIES) {
      const entry = this.log.get(species.id);
      if (entry) rows.push({ id: species.id, name: species.name, count: entry.count, best: round2(entry.best) });
    }
    return rows;
  }

  private spawnBobber(ctx: GameplayContext): void {
    this.clearBobber(ctx);
    const group = new THREE.Group();
    group.name = 'fishing-bobber';

    const top = new THREE.SphereGeometry(BOBBER_RADIUS, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const bottom = new THREE.SphereGeometry(BOBBER_RADIUS, 10, 5, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    const stem = new THREE.CylinderGeometry(BOBBER_STEM_RADIUS, BOBBER_STEM_RADIUS, BOBBER_STEM_HEIGHT, 6);
    this.spawnedGeometry.push(top, bottom, stem);

    const topMesh = new THREE.Mesh(top, MAT.vermillion());
    topMesh.position.y = 0.004;
    const bottomMesh = new THREE.Mesh(bottom, MAT.flowerWhite());
    const stemMesh = new THREE.Mesh(stem, MAT.rope());
    stemMesh.position.y = BOBBER_RADIUS + BOBBER_STEM_HEIGHT * 0.5 - 0.01;
    group.add(topMesh, bottomMesh, stemMesh);

    const tip = this.rodTipOf(ctx, this.rodTip);
    group.position.copy(tip);
    ctx.scene.add(group);

    this.lineMaterial = new THREE.LineBasicMaterial({
      color: LINE_COLOUR,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    const geometry = new THREE.BufferGeometry();
    this.linePositions.fill(0);
    geometry.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.line = new THREE.Line(geometry, this.lineMaterial);
    this.line.name = 'fishing-line';
    // The two endpoints move every frame; a stale bounding sphere would cull it.
    this.line.frustumCulled = false;
    ctx.scene.add(this.line);

    this.bobber = { group, x: this.castTarget.x, y: this.castTarget.y, z: this.castTarget.z, velocity: 0 };
    this.placeLine(ctx);
  }

  /**
   * Float the bobber on the sampled surface and let it breathe. `pull` is how
   * much of the line has been reeled back in: the float follows it towards the
   * bank for as long as there is still water under it.
   */
  private settleBobber(dt: number, ctx: GameplayContext, excite: number, pull: number): void {
    const bobber = this.bobber;
    if (!bobber) return;

    if (pull > 0) {
      const k = Math.min(1, pull) * PULL_IN;
      const x = this.castTarget.x + (this.bankPoint.x - this.castTarget.x) * k;
      const z = this.castTarget.z + (this.bankPoint.z - this.castTarget.z) * k;
      if (ctx.water.depth(x, z) >= MIN_CAST_DEPTH) {
        bobber.x = x;
        bobber.z = z;
      }
    }

    const surface = ctx.water.surfaceY(bobber.x, bobber.z);
    const next = buoyancyStep(bobber.y, bobber.velocity, surface, dt);
    bobber.y = next.y;
    bobber.velocity = next.velocity;

    this.bobTime += dt;
    const bob = Math.sin(this.bobTime * 2.3) * 0.012 + Math.sin(this.bobTime * 5.7) * 0.005;
    const tremor = excite > 0 ? Math.sin(this.bobTime * 21) * 0.018 * excite : 0;
    bobber.group.position.set(bobber.x + tremor * 0.6, bobber.y + bob + tremor, bobber.z + tremor * 0.4);
    this.placeLine(ctx);
  }

  private rodTipOf(ctx: GameplayContext, out: THREE.Vector3): THREE.Vector3 {
    const p = ctx.player.group.position;
    const yaw = ctx.player.group.rotation.y;
    return out.set(
      p.x + Math.sin(yaw) * ROD_TIP_FORWARD,
      p.y + ROD_TIP_HEIGHT,
      p.z + Math.cos(yaw) * ROD_TIP_FORWARD,
    );
  }

  private placeLine(ctx: GameplayContext): void {
    const line = this.line;
    const bobber = this.bobber;
    if (!line || !bobber) return;
    const tip = this.rodTipOf(ctx, this.rodTip);
    this.linePositions.set([
      tip.x,
      tip.y,
      tip.z,
      bobber.group.position.x,
      bobber.group.position.y + 0.05,
      bobber.group.position.z,
    ]);
    const attribute = line.geometry.getAttribute('position');
    attribute.needsUpdate = true;
  }

  private clearBobber(ctx: GameplayContext | null): void {
    if (this.bobber) {
      ctx?.scene.remove(this.bobber.group);
      this.bobber = null;
    }
    for (const geometry of this.spawnedGeometry) geometry.dispose();
    this.spawnedGeometry.length = 0;

    if (this.line) {
      ctx?.scene.remove(this.line);
      this.line.geometry.dispose();
      this.line = null;
    }
    // The float reuses the shared MAT palette, so only the line's own material
    // is ours to dispose.
    this.lineMaterial?.dispose();
    this.lineMaterial = null;
  }
}

/** Which way the panel asked the line to turn. A bare click turns clockwise. */
function readDirection(payload: unknown): number {
  if (payload && typeof payload === 'object') {
    const dir = (payload as { dir?: unknown }).dir;
    if (dir === -1) return -1;
  }
  return 1;
}

function readCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.floor(value), MAX_COUNT);
}

/**
 * Anything on disk may be old or damaged: only known species, with a whole
 * count and a weight that could have come out of that water, are kept. A save
 * written before the catch log existed simply arrives with no log at all.
 */
function readLog(value: unknown): Map<string, { count: number; best: number }> {
  const out = new Map<string, { count: number; best: number }>();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    const species = speciesById(id);
    if (!species || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as Record<string, unknown>;
    const count = readCount(entry.count);
    const best = readSize(entry.best, species);
    if (count === 0 || best === 0) continue;
    out.set(id, { count, best });
  }
  return out;
}

function readSize(value: unknown, species: FishSpecies): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  // A little slack over the species' largest, and no more: a 40 kg rohu is a
  // corrupted number, not a fish.
  return round2(Math.min(value, species.size[1] * 1.25));
}
