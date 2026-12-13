import * as THREE from 'three';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import { buoyancyStep } from '@/game/physics/WaterField';
import { MAT } from '@/game/procedural/materials';
import { Rng } from '@/utils/rng';
import type { ToastTone } from '@/types/gameplay';
import { createReel, reelOutcome, rollLoot, stepReel, type ReelState } from './tension';

// Fishing: one spot on the near bank, one float, one fish at a time.
//
// The module owns a small state machine — the player casts, waits, strikes
// inside a short window, then wins or loses a tug-of-war with the line. It
// reads the world only through GameplayContext and publishes a serializable
// slice, so the panel can be swapped or removed without touching the game.

export type FishPhase =
  | 'idle'
  | 'casting'
  | 'waiting'
  | 'bite'
  | 'reeling'
  | 'caught'
  | 'escaped'
  | 'snapped';

/** Serializable slice the DOM layer renders. */
export interface FishingUiState {
  open: boolean;
  phase: FishPhase;
  tension: number;
  progress: number;
  /** True only inside the strike window, so the panel can shout. */
  bite: boolean;
  result: string | null;
  caughtCount: number;
  hasRod: boolean;
  hint: string;
}

const SPOT_ID = 'fishing-spot';
const SPOT_LABEL = 'Cast your line';
const SPOT_X = 12;
const SPOT_Z = 16;
const SPOT_RADIUS = 3.2;

const CAST_SECONDS = 1.4;
const BITE_WINDOW_SECONDS = 1.1;
const BITE_MIN_SECONDS = 3;
const BITE_MAX_SECONDS = 9;
/** Below this depth the float would just lie on the grass. */
const MIN_CAST_DEPTH = 0.08;
const CAST_REACH = [2.5, 4, 5.5, 7, 8.5] as const;
const CAST_HEADINGS = 16;

const ROD_TIP_HEIGHT = 1.45;
const ROD_TIP_FORWARD = 0.35;
const BOBBER_RADIUS = 0.085;
const BOBBER_STEM_RADIUS = 0.012;
const BOBBER_STEM_HEIGHT = 0.24;

/** A stalled tab must not skip the whole strike window in one frame. */
const MAX_STEP = 0.1;

const HINTS: Record<FishPhase, string> = {
  idle: 'Stand at the bank and cast. The river runs slow here.',
  casting: 'The line arcs out over the water.',
  waiting: 'Watch the float. Give it time.',
  bite: 'The float is under. Strike now.',
  reeling: 'Hold to reel. Let go when the line goes tight.',
  caught: 'Another cast whenever you like.',
  escaped: 'It will come back. Cast again.',
  snapped: 'Nothing to do but tie on a new line.',
};

/** What a landed item reads like. Plain, observant, no drum roll. */
const LOOT_COPY: Record<string, { line: string; tone: ToastTone }> = {
  fish: { line: 'It goes into the pack.', tone: 'success' },
  stone: { line: 'A smooth stone came up instead. The river keeps its fish.', tone: 'info' },
  feather: { line: 'A pheasant feather, snagged on the hook.', tone: 'info' },
  keepsake: { line: 'Something small and old came up from the riverbed.', tone: 'success' },
};
const FALLBACK_LOOT_COPY = { line: 'It goes into the pack.', tone: 'success' as ToastTone };

const LINE_COLOUR = 0xe4d6bd;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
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

  /** Successful catches that landed a river fish (the panel's tally). */
  private caughtCount = 0;
  /** Every successful catch, fish or not. Persisted for the save file. */
  private lifetimeCatches = 0;

  private castLeft = 0;
  private biteLeft = 0;
  private holding = false;
  private reel: ReelState = createReel();
  private bobTime = 0;

  private readonly castTarget = new THREE.Vector3();
  private readonly rodTip = new THREE.Vector3();
  private bobber: { group: THREE.Group; x: number; y: number; z: number; velocity: number } | null = null;
  private line: THREE.Line | null = null;
  private lineMaterial: THREE.LineBasicMaterial | null = null;
  private readonly linePositions = new Float32Array(6);
  private readonly spawnedGeometry: THREE.BufferGeometry[] = [];

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    this.rng = new Rng(Math.floor(ctx.rng.next() * 0xffffffff) >>> 0);
    const spot: Interactable = {
      id: SPOT_ID,
      label: SPOT_LABEL,
      position: new THREE.Vector3(SPOT_X, ctx.heightAt(SPOT_X, SPOT_Z), SPOT_Z),
      radius: SPOT_RADIUS,
      onInteract: () => this.useSpot(),
    };
    ctx.addInteractable(spot);
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    const step = Math.min(Math.max(dt, 0), MAX_STEP);
    if (step === 0) return;
    switch (this.phase) {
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

  action(command: string, _payload: unknown, ctx: GameplayContext): boolean {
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
        this.beginCast(ctx);
        return true;
      case 'strike':
        this.strike(ctx);
        return true;
      case 'reel-start':
        this.hold(ctx, true);
        return true;
      case 'reel-stop':
        this.hold(ctx, false);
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
    return {
      open: this.open,
      phase: this.phase,
      tension: round3(this.reel.tension),
      progress: round3(this.reel.progress),
      bite: this.phase === 'bite',
      result: this.result,
      caughtCount: this.caughtCount,
      hasRod: this.hasRod(),
      hint: this.hasRod() ? this.hint : 'You need a rod. The bamboo rod in your kit will do.',
    };
  }

  serialize(): { caughtCount: number; lifetimeCatches: number } {
    return { caughtCount: this.caughtCount, lifetimeCatches: this.lifetimeCatches };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const data = saved as Record<string, unknown>;
    this.caughtCount = readCount(data.caughtCount);
    this.lifetimeCatches = Math.max(readCount(data.lifetimeCatches), this.caughtCount);
  }

  dispose(): void {
    this.clearBobber(this.ctx);
    this.ctx?.removeInteractable(SPOT_ID);
    this.open = false;
    this.phase = 'idle';
    this.holding = false;
    this.result = null;
    this.reel = createReel();
    this.ctx = null;
  }

  // --- interaction -------------------------------------------------------

  private useSpot(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.hasRod()) {
      ctx.toast('You need a rod to fish here. The bamboo rod in your kit will do.', 'warn');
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

  // --- phase machine -----------------------------------------------------

  private beginCast(ctx: GameplayContext): void {
    if (this.phase !== 'idle' && this.phase !== 'caught' && this.phase !== 'escaped' && this.phase !== 'snapped') {
      return;
    }
    if (!this.hasRod()) {
      ctx.toast('You need a rod to fish here.', 'warn');
      ctx.refreshUi();
      return;
    }
    if (!this.pickCastTarget(ctx)) {
      ctx.toast('The bank is dry there. Step closer to the water.', 'warn');
      ctx.refreshUi();
      return;
    }
    const p = ctx.player.group.position;
    ctx.movement.faceToward(p.x, p.z, this.castTarget.x, this.castTarget.z);

    this.phase = 'casting';
    this.castLeft = CAST_SECONDS;
    this.result = null;
    this.hint = HINTS.casting;
    this.holding = false;
    this.reel = createReel();
    this.bobTime = 0;
    this.spawnBobber(ctx);
    ctx.setAnim('fish_cast', 1.5);
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.1);
    ctx.feedback?.play('splash');
    ctx.refreshUi();
  }

  private updateCasting(dt: number, ctx: GameplayContext): void {
    this.castLeft = Math.max(0, this.castLeft - dt);
    const travelled = 1 - this.castLeft / CAST_SECONDS;
    const eased = 1 - (1 - travelled) ** 3;
    const bobber = this.bobber;
    if (bobber) {
      const tip = this.rodTipOf(ctx, this.rodTip);
      bobber.group.position.set(
        tip.x + (this.castTarget.x - tip.x) * eased,
        tip.y + (this.castTarget.y - tip.y) * eased + Math.sin(Math.PI * eased) * 1.1,
        tip.z + (this.castTarget.z - tip.z) * eased,
      );
      this.placeLine(ctx);
    }
    if (this.castLeft === 0) this.enterWaiting(ctx);
  }

  private enterWaiting(ctx: GameplayContext): void {
    this.phase = 'waiting';
    this.hint = HINTS.waiting;
    this.biteLeft = this.rng.range(BITE_MIN_SECONDS, BITE_MAX_SECONDS);
    const bobber = this.bobber;
    if (bobber) {
      bobber.y = this.castTarget.y;
      bobber.velocity = 0;
      bobber.group.position.set(bobber.x, bobber.y, bobber.z);
    }
    this.placeLine(ctx);
    ctx.refreshUi();
  }

  private updateWaiting(dt: number, ctx: GameplayContext): void {
    this.settleBobber(dt, ctx, 0);
    this.biteLeft -= dt;
    if (this.biteLeft <= 0) this.enterBite(ctx);
  }

  private enterBite(ctx: GameplayContext): void {
    this.phase = 'bite';
    this.hint = HINTS.bite;
    this.biteLeft = BITE_WINDOW_SECONDS;
    const bobber = this.bobber;
    if (bobber) bobber.velocity = -1.6;
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.4);
    // The bite is heard as well as seen: a pluck the player strikes on.
    ctx.feedback?.play('bite');
    ctx.refreshUi();
  }

  private updateBite(dt: number, ctx: GameplayContext): void {
    this.settleBobber(dt, ctx, 0.5);
    this.biteLeft -= dt;
    if (this.biteLeft <= 0) this.escape(ctx);
  }

  private strike(ctx: GameplayContext): void {
    if (this.phase !== 'bite') return;
    this.phase = 'reeling';
    this.hint = HINTS.reeling;
    this.biteLeft = 0;
    this.holding = false;
    this.reel = createReel();
    ctx.setAnim('fish_reel', 2);
    ctx.ripple(this.castTarget.x, this.castTarget.z, 1.4);
    ctx.refreshUi();
  }

  private updateReeling(dt: number, ctx: GameplayContext): void {
    this.reel = stepReel(this.reel, dt, this.holding);
    this.settleBobber(dt, ctx, 0.4 + this.reel.tension * 0.9);

    const outcome = reelOutcome(this.reel);
    if (outcome === 'snapped') {
      this.snap(ctx);
      return;
    }
    if (outcome === 'caught') {
      this.land(ctx);
      return;
    }
    // The tension and progress meters are live: the panel needs every tick.
    ctx.refreshUi();
  }

  private hold(ctx: GameplayContext, holding: boolean): void {
    this.holding = holding;
    // Re-arm the held pose so a long fight cannot drop back to idle mid-reel.
    if (holding && this.phase === 'reeling') ctx.setAnim('fish_reel', 2);
    ctx.refreshUi();
  }

  private escape(ctx: GameplayContext): void {
    const { x, z } = this.castTarget;
    this.phase = 'escaped';
    this.hint = HINTS.escaped;
    this.result = 'The float went still. The fish let go.';
    this.holding = false;
    this.reel = createReel();
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(x, z, 0.7);
    ctx.refreshUi();
  }

  private snap(ctx: GameplayContext): void {
    const { x, z } = this.castTarget;
    this.phase = 'snapped';
    this.hint = HINTS.snapped;
    this.result = 'The line parted. Whatever was on it is still in the river.';
    this.holding = false;
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(x, z, 1.1);
    ctx.feedback?.play('splash');
    ctx.toast('The line parted.', 'warn');
    ctx.refreshUi();
  }

  private land(ctx: GameplayContext): void {
    const { x, z } = this.castTarget;
    const id = rollLoot(this.rng.next());
    const copy = LOOT_COPY[id] ?? FALLBACK_LOOT_COPY;
    const name = ITEM_DEFS[id]?.name ?? 'Something';

    ctx.inventory.add(id);
    this.lifetimeCatches += 1;
    if (id === 'fish') this.caughtCount += 1;

    this.phase = 'caught';
    this.hint = HINTS.caught;
    this.result = `${name}. ${copy.line}`;
    this.holding = false;
    this.clearBobber(ctx);
    ctx.setAnim('idle');
    ctx.ripple(x, z, 1.6);
    ctx.feedback?.play('catch');
    ctx.toast(this.result, copy.tone);
    ctx.refreshUi();
  }

  /** Reel in whatever is out there without a verdict (close, reset, teardown). */
  private closeLine(ctx: GameplayContext): void {
    this.castLeft = 0;
    this.biteLeft = 0;
    this.holding = false;
    this.reel = createReel();
    this.clearBobber(ctx);
    if (this.phase === 'casting' || this.phase === 'waiting' || this.phase === 'bite' || this.phase === 'reeling') {
      this.phase = 'idle';
      this.hint = HINTS.idle;
      ctx.setAnim('idle');
    }
  }

  // --- bobber, line and water -------------------------------------------

  /**
   * Where the float should land: the deepest water within a rod's length of the
   * player. Sampling a ring rather than the facing direction keeps the cast
   * working when the bank runs parallel to the river.
   */
  private pickCastTarget(ctx: GameplayContext): boolean {
    const p = ctx.player.group.position;
    let bestX = p.x;
    let bestZ = p.z;
    let bestDepth = 0;
    for (let i = 0; i < CAST_HEADINGS; i++) {
      const yaw = (i / CAST_HEADINGS) * Math.PI * 2;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      for (const reach of CAST_REACH) {
        const x = p.x + dx * reach;
        const z = p.z + dz * reach;
        const depth = ctx.water.depth(x, z);
        if (depth > bestDepth) {
          bestDepth = depth;
          bestX = x;
          bestZ = z;
        }
      }
    }
    if (bestDepth < MIN_CAST_DEPTH) return false;
    this.castTarget.set(bestX, ctx.water.surfaceY(bestX, bestZ), bestZ);
    return true;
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

  /** Float the bobber on the sampled surface and let it breathe. */
  private settleBobber(dt: number, ctx: GameplayContext, excite: number): void {
    const bobber = this.bobber;
    if (!bobber) return;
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

function readCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}
