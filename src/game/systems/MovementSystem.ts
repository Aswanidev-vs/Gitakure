import * as THREE from 'three';
import { clamp, damp } from '@/utils/math';
import type { TerrainSystem } from '@/game/world/TerrainSystem';
import { SWIM_SUBMERSION, slopeSpeedFactor, type WaterField } from '@/game/physics/WaterField';

// WASD / arrow-key movement with smooth acceleration and deceleration,
// terrain-aware height following, and simple collision against world
// obstacles (sphere-vs-AABB against registered colliders). spec §11.

export interface MovementConfig {
  walkSpeed: number;
  runSpeed: number;
  accel: number;
  decel: number;
  turnSpeed: number;
  radius: number;
}

export const DEFAULT_MOVEMENT: MovementConfig = {
  walkSpeed: 3.2,
  runSpeed: 6.0,
  accel: 12,
  decel: 14,
  turnSpeed: 12,
  radius: 0.4,
};

export interface Collider {
  min: THREE.Vector3;
  max: THREE.Vector3;
}

/** Upright cylinder, used for tree trunks and posts. `top` is a world Y. */
export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  top: number;
}

/** Max height a deck may lift an actor whose feet are already near it. */
const DECK_STEP_HEIGHT = 1.15;

/** Surface drop within one tick that counts as walking off a ledge (vs a
 * steep slope, which sheds only a few centimetres per tick at run speed). */
const LEDGE_DROP_HEIGHT = 0.45;

/** Walkable arched bridge or dock deck overriding ground height when stepped onto. */
export interface WalkableArch {
  x: number;
  z: number;
  halfLen: number;
  halfWidth: number;
  rotY: number;
  baseY: number;
  arch: number;
}

export interface CollisionResolver {
  resolvePosition(
    position: THREE.Vector3,
    radius: number,
    actorHeight?: number,
    extraCylinders?: readonly CylinderCollider[],
  ): void;
  /** Ground or bridge-deck height at (x, z). */
  surfaceHeightAt(x: number, z: number, feetY?: number): number;
}

export const PLAYER_HEIGHT = 1.75;
const GRID_CELL = 8;
/** Radial dead zone shared by gamepad sticks; below it the stick reads as rest. */
export const STICK_DEADZONE = 0.18;

/** Rescale a raw stick axis so the dead zone costs no usable range. */
export function applyDeadzone(value: number, deadzone = STICK_DEADZONE): number {
  const magnitude = Math.abs(value);
  if (magnitude <= deadzone) return 0;
  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, scaled);
}

/**
 * Push a circle out of every collider it overlaps, ignoring anything it can
 * legitimately pass: obstacles whose top is below the feet (jump over the
 * bench) and obstacles entirely above the head (walk under the bridge deck).
 */
export function resolveCollisionsPure(
  x: number,
  z: number,
  feetY: number,
  radius: number,
  boxes: readonly Collider[],
  cylinders: readonly CylinderCollider[],
  actorHeight = PLAYER_HEIGHT,
  extraCylinders: readonly CylinderCollider[] = [],
): { x: number; z: number } {
  const headY = feetY + actorHeight;

  // A single attempted move can overlap more than one corner/obstacle. A
  // few cheap passes settle the actor outside all nearby shapes without
  // introducing a physics engine or changing the deliberately arcade-like
  // movement feel.
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;

    for (const c of boxes) {
      if (feetY > c.max.y) continue; // standing above it
      if (c.min.y > headY) continue; // passing underneath
      if (x > c.min.x - radius && x < c.max.x + radius && z > c.min.z - radius && z < c.max.z + radius) {
        const dxMin = Math.abs(x - (c.min.x - radius));
        const dxMax = Math.abs(c.max.x + radius - x);
        const dzMin = Math.abs(z - (c.min.z - radius));
        const dzMax = Math.abs(c.max.z + radius - z);
        const m = Math.min(dxMin, dxMax, dzMin, dzMax);
        if (m === dxMin) x = c.min.x - radius;
        else if (m === dxMax) x = c.max.x + radius;
        else if (m === dzMin) z = c.min.z - radius;
        else z = c.max.z + radius;
        changed = true;
      }
    }

    for (const c of [...cylinders, ...extraCylinders]) {
      if (feetY > c.top) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const minDist = c.radius + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) continue;
      const dist = Math.sqrt(distSq);
      if (dist < 1e-4) {
        // Dead centre: push out along +X rather than dividing by zero.
        x = c.x + minDist;
      } else {
        x = c.x + (dx / dist) * minDist;
        z = c.z + (dz / dist) * minDist;
      }
      changed = true;
    }

    if (!changed) break;
  }

  return { x, z };
}

export const GRAVITY = -20;
export const JUMP_VELOCITY = 6.4; // ~1.02 m apex, ~0.64 s airborne

/** Grace period to still launch just after leaving the ground without a jump. */
export const COYOTE_TIME = 0.1;
/** How long a jump press is remembered while it cannot be honoured yet. */
export const JUMP_BUFFER_TIME = 0.12;
/** Length of the touchdown window that drives the landing squash. */
export const LAND_WINDOW = 0.18;

export interface JumpState {
  /** Height above the ground sample, in metres. Always >= 0. */
  offset: number;
  velocity: number;
  airborne: boolean;
  /** Seconds of coyote grace left. Refilled whenever the actor is grounded. */
  coyote: number;
  /** Seconds of life left on an unhonoured jump press. */
  buffer: number;
  /** Seconds left in the landing window; > 0 means "just touched down". */
  landTimer: number;
  /** True for exactly the one step in which a touchdown settled. */
  justLanded: boolean;
  /** Seconds spent airborne this jump (for glide activation delay). */
  airtime: number;
}

export function createJumpState(): JumpState {
  return {
    offset: 0,
    velocity: 0,
    airborne: false,
    coyote: COYOTE_TIME,
    buffer: 0,
    landTimer: 0,
    justLanded: false,
    airtime: 0,
  };
}

/** Back to a grounded, un-armed state (pause, sit down, respawn). */
export function resetJumpState(state: JumpState): void {
  state.offset = 0;
  state.velocity = 0;
  state.airborne = false;
  state.coyote = COYOTE_TIME;
  state.buffer = 0;
  state.landTimer = 0;
  state.justLanded = false;
  state.airtime = 0;
}

/** Launch, unless already in the air with no coyote grace left. */
export function startJump(state: JumpState, velocity = JUMP_VELOCITY): boolean {
  if (state.airborne && state.coyote <= 0) return false;
  state.airborne = true;
  state.velocity = velocity;
  state.coyote = 0; // a real launch spends the grace window
  state.buffer = 0;
  state.justLanded = false;
  state.landTimer = 0;
  return true;
}

/**
 * Record a jump press. Launches if it is legal right now; otherwise the press
 * stays buffered and fires on touchdown. Returns whether it launched.
 */
export function requestJump(state: JumpState, buffer = JUMP_BUFFER_TIME): boolean {
  state.buffer = buffer;
  return startJump(state);
}

/**
 * Leave the ground without launching (walked off a step). The coyote window
 * survives, so a press in the next COYOTE_TIME still counts as a jump.
 */
export function fallOffLedge(state: JumpState, height = 0): boolean {
  if (state.airborne) return false;
  state.airborne = true;
  state.velocity = 0;
  state.offset = Math.max(0, height);
  return true;
}

/** Ballistic step. Lands (offset back to 0, airborne false) when it hits the ground. */
export function stepJump(state: JumpState, dt: number, gravity = GRAVITY): void {
  state.justLanded = false;
  state.buffer = state.buffer > dt ? state.buffer - dt : 0;
  state.landTimer = state.landTimer > dt ? state.landTimer - dt : 0;

  if (!state.airborne) {
    state.coyote = COYOTE_TIME;
    state.airtime = 0;
    return;
  }

  state.airtime += dt;

  state.coyote = state.coyote > dt ? state.coyote - dt : 0;

  state.velocity += gravity * dt;
  state.offset += state.velocity * dt;
  if (state.offset <= 0) {
    state.offset = 0;
    state.velocity = 0;
    state.airborne = false;
    state.coyote = COYOTE_TIME;
    state.airtime = 0;
    if (state.buffer > 0) {
      // A press held from just before touchdown: bounce straight back up.
      startJump(state);
      return;
    }
    state.justLanded = true;
    state.landTimer = LAND_WINDOW;
  }
}

/**
 * Camera-relative move direction from raw input and the camera's look yaw.
 * `ix` is +1 for D / -1 for A; `iz` is -1 for W / +1 for S. The result is the
 * horizontal direction "into the screen" for forward and "screen-right" for D,
 * rotated by the camera yaw, so W always moves away from the camera.
 */
export function moveInputToDir(ix: number, iz: number, cameraYaw: number): { x: number; z: number } {
  const sin = Math.sin(cameraYaw);
  const cos = Math.cos(cameraYaw);
  return {
    x: sin * iz + cos * ix,
    z: cos * iz - sin * ix,
  };
}

export class MovementSystem implements CollisionResolver {
  private velocity = new THREE.Vector3();
  private moveDir = new THREE.Vector3();
  private targetSpeed = 0;
  private keys = new Set<string>();
  private colliders: Collider[] = [];
  private cylinders: CylinderCollider[] = [];
  private dynamicCylinders: readonly CylinderCollider[] = [];
  /** Static + streamed cylinders flattened once per change, not per substep. */
  private readonly mergedCylinders: CylinderCollider[] = [];
  private cylindersDirty = true;
  private readonly nearbyScratch: Collider[] = [];
  private virtualX = 0;
  private virtualZ = 0;
  private virtualRun = false;
  private padJumpHeld = false;
  private walkableArches: WalkableArch[] = [];
  private grid = new Map<string, Collider[]>();
  private gridDirty = true;
  private enabled = false;
  private sitting = false;
  private allowKeysWhileSitting = false;
  private facing = 0;
  private speedMultiplier = 1;
  private readonly jump = createJumpState();
  /** True while a UI surface owns the keyboard (see setInputSuppressed). */
  private inputSuppressed = false;
  /** Surface height last tick while grounded; ledge drops are measured from it. */
  private lastSurfaceY = Number.NaN;
  private waterField: WaterField | null = null;
  private swimming = false;
  private gliding = false;

  constructor(
    private terrain: TerrainSystem,
    private cfg: MovementConfig = DEFAULT_MOVEMENT,
  ) {}

  addCollider(min: THREE.Vector3, max: THREE.Vector3): void {
    this.colliders.push({ min, max });
    this.gridDirty = true;
  }

  addCylinder(x: number, z: number, radius: number, top: number): void {
    this.cylinders.push({ x, z, radius, top });
    this.cylindersDirty = true;
  }

  addWalkableArch(arch: WalkableArch): void {
    this.walkableArches.push(arch);
  }

  /** Ground or bridge-deck surface height at (x, z). When `feetY` is given,
   * a deck only lifts the actor if their feet are already within step reach
   * of it — walking under a bridge no longer teleports you onto its planks. */
  surfaceHeightAt(x: number, z: number, feetY?: number): number {
    let h = this.terrain.heightAt(x, z);
    for (const a of this.walkableArches) {
      const dx = x - a.x;
      const dz = z - a.z;
      const c = Math.cos(a.rotY);
      const s = Math.sin(a.rotY);
      // Local deck coords (+lx along bridge span, +lz across bridge width)
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= a.halfLen + 0.9 && Math.abs(lz) <= a.halfWidth + 0.05) {
        const t = clamp(lx / a.halfLen, -1, 1);
        const deckY = a.baseY + Math.cos(t * Math.PI * 0.45) * a.arch + 0.16;
        if (feetY !== undefined && deckY > feetY + DECK_STEP_HEIGHT) continue;
        if (deckY > h) h = deckY;
      }
    }
    return h;
  }

  /** Replace streamed/actor blockers without rebuilding the static world grid. */
  setDynamicCylinders(cylinders: readonly CylinderCollider[]): void {
    // The wilderness keeps one array and mutates it as chunks stream, so the
    // reference cannot be trusted as a change signal. Mark dirty; the flatten
    // itself happens once per tick, on the first collision query.
    this.dynamicCylinders = cylinders;
    this.cylindersDirty = true;
  }

  /** Attach the water sampler that turns deep channels into swim zones. */
  setWaterField(field: WaterField | null): void {
    this.waterField = field;
  }

  /** True while the actor is swimming rather than walking. */
  get isSwimming(): boolean {
    return this.swimming;
  }
  get isGliding(): boolean {
    return this.gliding;
  }

  /** Input is only read while enabled (menus and pauses disable it). */
  get isEnabled(): boolean {
    return this.enabled && !this.sitting;
  }

  /** On-screen stick or any analog source: x = right, z = forward (W is -1). */
  setVirtualInput(x: number, z: number, run = false): void {
    const length = Math.hypot(x, z);
    const scale = length > 1 ? 1 / length : 1;
    this.virtualX = x * scale;
    this.virtualZ = z * scale;
    this.virtualRun = run;
  }

  /**
   * Stand the jump key down while a panel, dialogue or pause owns the
   * keyboard. Without this the loop stopping did not stop the listener:
   * Space pressed inside a menu armed a launch that fired on resume —
   * the "random jump" players kept reporting. Suppressing also drops any
   * jump already armed, mirroring the pause handler's cancelJump.
   */
  setInputSuppressed(suppressed: boolean): void {
    this.inputSuppressed = suppressed;
    if (suppressed) resetJumpState(this.jump);
  }

  /** Jump from a touch button or gamepad, honouring the same buffer as Space. */
  requestJump(): void {
    if (!this.enabled || this.sitting || this.swimming || this.inputSuppressed) return;
    requestJump(this.jump);
  }

  /** Turn toward a world point (used when starting a conversation or an action). */
  faceToward(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    if (dx * dx + dz * dz < 1e-6) return;
    this.facing = Math.atan2(dx, dz);
  }

  clearColliders(): void {
    this.colliders.length = 0;
    this.cylinders.length = 0;
    this.grid.clear();
    this.gridDirty = true;
    this.cylindersDirty = true;
  }

  get colliderCount(): number {
    return this.colliders.length + this.cylinders.length;
  }

  enable(): void {
    this.enabled = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  disable(): void {
    this.enabled = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.keys.clear();
    this.setVirtualInput(0, 0, false);
  }

  setSitting(sitting: boolean): void {
    this.sitting = sitting;
    if (sitting) {
      this.velocity.set(0, 0, 0);
      this.targetSpeed = 0;
      this.setVirtualInput(0, 0, false);
      resetJumpState(this.jump);
    }
  }

  get isSitting(): boolean {
    return this.sitting;
  }

  /** Drop an in-flight or queued jump (used when the loop pauses mid-air). */
  cancelJump(): void {
    resetJumpState(this.jump);
  }

  /** True while a jump is in the air (drives the airborne pose). */
  get isAirborne(): boolean {
    return this.jump.airborne;
  }

  /** Raw steering/throttle intent across keyboard, touch stick, and gamepad.
   *  `x` is +1 right / -1 left; `z` is -1 forward (W) / +1 back (S). */
  getRawInput(): { x: number; z: number; run: boolean } {
    if (!this.enabled || this.inputSuppressed) return { x: 0, z: 0, run: false };
    const pad = this.readGamepad();
    let x = this.virtualX + pad.x;
    let z = this.virtualZ + pad.z;
    if (this.isDown('KeyD', 'ArrowRight')) x += 1;
    if (this.isDown('KeyA', 'ArrowLeft')) x -= 1;
    if (this.isDown('KeyW', 'ArrowUp')) z -= 1;
    if (this.isDown('KeyS', 'ArrowDown')) z += 1;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    const run = this.virtualRun || pad.run || this.isDown('ShiftLeft', 'ShiftRight');
    return { x, z, run };
  }

  /** True for a short window after touchdown (drives the landing squash). */
  get isLanding(): boolean {
    return this.jump.landTimer > 0;
  }

  /** True for exactly one step on the frame the touchdown settled. */
  get justLanded(): boolean {
    return this.jump.justLanded;
  }

  /** Height above the ground sample. 0 when grounded. */
  get jumpOffset(): number {
    return this.jump.offset;
  }

  get speed(): number {
    return this.velocity.length();
  }

  get facingYaw(): number {
    return this.facing;
  }

  /** 1 = normal, < 1 when exhausted. */
  setSpeedMultiplier(value: number): void {
    this.speedMultiplier = Math.max(0.25, Math.min(1, value));
  }

  /** Keep keyboard axes live while seated in a vehicle (e.g. paddling the canoe). */
  setSteeringWhileSitting(active: boolean): void {
    this.allowKeysWhileSitting = active;
    if (!active) this.keys.clear();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (e.code === 'Space') {
      // A panel/pause owns the keyboard: leave Space to the focused control
      // (button activation) instead of scrolling-preventing it into a jump.
      if (this.inputSuppressed) return;
      // Stop the page from scrolling; the browser's default for Space on a
      // focused body is a scroll, not a game action.
      e.preventDefault();
      if (!e.repeat && !this.sitting) this.requestJump();
      return;
    }
    if (this.sitting && !this.allowKeysWhileSitting) return;
    this.keys.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private isDown(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  /** First connected gamepad, mapped to the same axes the keyboard produces. */
  private readGamepad(): { x: number; z: number; run: boolean; jump: boolean } {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return { x: 0, z: 0, run: false, jump: false };
    }
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected) continue;
      return {
        x: applyDeadzone(pad.axes[0] ?? 0),
        z: applyDeadzone(pad.axes[1] ?? 0),
        run: (pad.buttons[7]?.value ?? 0) > 0.15 || (pad.buttons[5]?.value ?? 0) > 0.15,
        jump: pad.buttons[0]?.pressed ?? false,
      };
    }
    return { x: 0, z: 0, run: false, jump: false };
  }

  update(
    dt: number,
    position: THREE.Vector3,
    cameraYaw = 0,
    extraCylinders: readonly CylinderCollider[] = [],
  ): void {
    if (!this.enabled) return;

    // Input → desired direction, relative to the camera's look yaw so that
    // W always moves away from the camera and A/D stay screen-left/right even
    // after the player orbits the view. Keyboard, gamepad and the on-screen
    // stick are additive, then clamped to a unit circle.
    let ix = 0;
    let iz = 0;
    if (this.isDown('KeyW', 'ArrowUp')) iz -= 1;
    if (this.isDown('KeyS', 'ArrowDown')) iz += 1;
    if (this.isDown('KeyA', 'ArrowLeft')) ix -= 1;
    if (this.isDown('KeyD', 'ArrowRight')) ix += 1;

    const pad = this.readGamepad();
    if (pad.jump && !this.padJumpHeld) this.requestJump();
    this.padJumpHeld = pad.jump;
    ix += pad.x + this.virtualX;
    iz += pad.z + this.virtualZ;

    const inputLength = Math.hypot(ix, iz);
    if (inputLength > 1) {
      ix /= inputLength;
      iz /= inputLength;
    }
    const hasInput = (ix !== 0 || iz !== 0) && !this.sitting;

    const running = this.isDown('ShiftLeft', 'ShiftRight') || pad.run || this.virtualRun;

    // Water and slope both act on the speed ceiling, not on the input: the
    // player keeps steering, the world just refuses to be crossed quickly.
    const water = this.waterField?.sample(position.x, position.z) ?? null;
    this.swimming = water?.deep ?? false;
    // Glide only activates after a short airtime and while falling, so a
    // normal jump is not immediately hijacked into a floaty glide.
    const canGlide = this.jump.airborne && running && !this.swimming &&
      this.jump.airtime > 0.15 && this.jump.velocity < 0;
    this.gliding = canGlide;
    let maxSpeed = (hasInput ? (running ? this.cfg.runSpeed : this.cfg.walkSpeed) : 0) * this.speedMultiplier;
    if (this.gliding) maxSpeed *= 1.35;
    if (this.swimming) maxSpeed *= 0.55;
    else maxSpeed *= slopeSpeedFactor(this.terrain.slopeAt(position.x, position.z));

    this.targetSpeed = damp(this.targetSpeed, maxSpeed, hasInput ? this.cfg.accel : this.cfg.decel, dt);

    if (hasInput) {
      const dir = moveInputToDir(ix, iz, cameraYaw);
      this.moveDir.set(dir.x, 0, dir.z).normalize();
      const desiredFacing = Math.atan2(this.moveDir.x, this.moveDir.z);
      this.facing = this.lerpAngle(this.facing, desiredFacing, this.cfg.turnSpeed * dt);
    }

    // Integrate horizontal velocity.
    // Substep long frames so a temporary tab stall or a fast run cannot jump
    // through a thin post/tree between collision samples.
    const distance = this.targetSpeed * dt;
    const substeps = Math.max(1, Math.ceil(distance / Math.max(0.08, this.cfg.radius * 0.5)));
    const subStep = distance / substeps;
    for (let i = 0; i < substeps; i++) {
      const nextX = position.x + this.moveDir.x * subStep;
      const nextZ = position.z + this.moveDir.z * subStep;
      const resolved = this.resolveCollisions(nextX, nextZ, position.y, this.cfg.radius, PLAYER_HEIGHT, extraCylinders);
      position.x = resolved.x;
      position.z = resolved.z;
    }
    // Vertical: a ballistic hop layered on top of the surface sample (terrain or
    // bridge deck). Deep water replaces the ground plane with buoyancy.
    stepJump(this.jump, dt, this.gliding ? -4 : GRAVITY);
    if (this.swimming && water) {
      if (this.jump.airborne) resetJumpState(this.jump);
      this.lastSurfaceY = water.surfaceY;
      position.y = damp(position.y, water.surfaceY - SWIM_SUBMERSION, 8, dt);
    } else {
      const surface = this.surfaceHeightAt(position.x, position.z, position.y - this.jump.offset);
      // Walking off a ledge: the ground falls away faster than a step, so fall
      // ballistically from the old height instead of snapping down. The coyote
      // window survives (stepJump just refreshed it while grounded), which is
      // what makes a last-second jump at the edge possible at all.
      if (!this.jump.airborne) {
        const drop = this.lastSurfaceY - surface;
        // A drop beyond fall range is a teleport/respawn, not a ledge: snap.
        if (Number.isFinite(drop) && drop > LEDGE_DROP_HEIGHT && drop <= 12) {
          fallOffLedge(this.jump, drop);
        }
        if (!this.jump.airborne) this.lastSurfaceY = surface;
      }
      position.y = surface + this.jump.offset;
    }

    this.velocity.set(this.moveDir.x * this.targetSpeed, 0, this.moveDir.z * this.targetSpeed);
  }

  /** Resolve an arbitrary upright actor against the same world blockers. */
  resolvePosition(
    position: THREE.Vector3,
    radius: number,
    actorHeight = PLAYER_HEIGHT,
    extraCylinders: readonly CylinderCollider[] = [],
  ): void {
    const resolved = this.resolveCollisions(position.x, position.z, position.y, radius, actorHeight, extraCylinders);
    position.x = resolved.x;
    position.z = resolved.z;
  }

  private resolveCollisions(
    toX: number,
    toZ: number,
    feetY: number,
    radius = this.cfg.radius,
    actorHeight = PLAYER_HEIGHT,
    extraCylinders: readonly CylinderCollider[] = [],
  ): { x: number; z: number } {
    if (this.gridDirty) this.rebuildGrid();
    const boxes = this.nearBy(toX, toZ, radius);
    return resolveCollisionsPure(
      toX,
      toZ,
      feetY,
      radius,
      boxes,
      this.mergedCylindersFor(),
      actorHeight,
      extraCylinders,
    );
  }

  /** Uniform XZ hash so per-frame collision is O(cell) instead of O(all colliders). */
  private rebuildGrid(): void {
    this.grid.clear();
    const pad = 1.5; // wider than the player radius, so a padded query never misses an edge
    for (const c of this.colliders) {
      const x0 = Math.floor((c.min.x - pad) / GRID_CELL);
      const x1 = Math.floor((c.max.x + pad) / GRID_CELL);
      const z0 = Math.floor((c.min.z - pad) / GRID_CELL);
      const z1 = Math.floor((c.max.z + pad) / GRID_CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = `${cx}:${cz}`;
          const bucket = this.grid.get(key);
          if (bucket) bucket.push(c);
          else this.grid.set(key, [c]);
        }
      }
    }
    this.gridDirty = false;
  }

  /** Static and streamed cylinders, flattened only when either list changes. */
  private mergedCylindersFor(): readonly CylinderCollider[] {
    if (!this.cylindersDirty) return this.mergedCylinders;
    this.mergedCylinders.length = 0;
    for (const c of this.cylinders) this.mergedCylinders.push(c);
    for (const c of this.dynamicCylinders) this.mergedCylinders.push(c);
    this.cylindersDirty = false;
    return this.mergedCylinders;
  }

  private nearBy(x: number, z: number, radius: number): Collider[] {
    // Reused scratch: this runs per collision substep, and the result is
    // consumed immediately before the next query.
    const out = this.nearbyScratch;
    out.length = 0;
    const x0 = Math.floor((x - radius) / GRID_CELL);
    const x1 = Math.floor((x + radius) / GRID_CELL);
    const z0 = Math.floor((z - radius) / GRID_CELL);
    const z1 = Math.floor((z + radius) / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this.grid.get(`${cx}:${cz}`);
        if (!bucket) continue;
        for (const c of bucket) if (!out.includes(c)) out.push(c);
      }
    }
    return out;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + clamp(diff, -t, t);
  }

  dispose(): void {
    this.disable();
  }
}
