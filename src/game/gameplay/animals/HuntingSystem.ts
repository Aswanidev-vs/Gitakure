import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { buildWildMesh, type AnimalMesh } from './meshes';
import {
  HUNT_HOLD_SECONDS,
  HUNT_RANGE,
  WILD_CALM_SECONDS,
  WILD_DASH_SECONDS,
  WILD_MAX_RADIUS,
  WILD_MIN_RADIUS,
  WILD_RESPAWN_SECONDS,
  canHunt,
  compassWord,
  describeYield,
  huntYield,
  nextWildState,
  stepToward,
  type HuntingUiState,
  type Point2,
  type WildAnimalView,
  type WildKind,
  type WildState,
} from './rules';

// Three wild animals out past the village edge, and the one quiet verb that
// ends their day. Nothing here bleeds: a hunted animal shrinks back into the
// grass and the ground is left alone for two minutes.
//
// Tracking is the point. The wild three bolt while you are inside six paces,
// but running costs them their breath — follow the sign, let one tire, and the
// hold is winnable without a chase that never ends.

/** The wilderness edge post, where tracks are read. */
const GROUNDS_X = 44;
const GROUNDS_Z = 44;
const FADE_SECONDS = 0.45;
const ROAM_RADIUS = 9;
const ARRIVE_RADIUS = 0.6;
/** Break off the hold if the player drifts further than this. */
const HOLD_LEASH = 3.4;
const UNKNOWN_DISTANCE = 999;

const WILD_WALK: Record<WildKind, number> = { deer: 1.15, boar: 0.7, pheasant: 0.8 };
const WILD_FLEE_SPEED: Record<WildKind, number> = { deer: 3.6, boar: 2.4, pheasant: 3.0 };
const NAMES: Record<WildKind, string> = { deer: 'deer', boar: 'boar', pheasant: 'pheasant' };

const SPAWNS: readonly { kind: WildKind; angle: number; radius: number }[] = [
  { kind: 'deer', angle: 0.7, radius: 48 },
  { kind: 'boar', angle: 2.5, radius: 54 },
  { kind: 'pheasant', angle: 4.3, radius: 57 },
];

interface WildAnimal {
  id: string;
  kind: WildKind;
  name: string;
  mesh: AnimalMesh;
  home: Point2;
  target: Point2;
  state: WildState;
  stateTimer: number;
  /** Seconds of running left before it stands winded. */
  dashLeft: number;
  /** Seconds until it can bolt again. */
  calmLeft: number;
  distance: number;
  /** Seconds until it walks back into the world; 0 while it is present. */
  respawnLeft: number;
  fadeLeft: number;
  stride: number;
  grazing: number;
}

export class HuntingSystem implements GameplayModule {
  readonly id = 'hunting';

  private ctx: GameplayContext | null = null;
  private rng = new Rng(0x6875);
  private animals: WildAnimal[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private open = false;
  private aiming = false;
  private aimId: string | null = null;
  private aimLeft = 0;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    this.rng = ctx.rng.fork(0x68756e74);
    for (const [index, spawn] of SPAWNS.entries()) this.animals.push(this.spawn(index, spawn, ctx));
    const grounds: Interactable = {
      id: 'hunting-grounds',
      label: 'Look for tracks',
      position: new THREE.Vector3(GROUNDS_X, ctx.heightAt(GROUNDS_X, GROUNDS_Z), GROUNDS_Z),
      radius: 4,
      onInteract: () => {
        this.open = true;
        ctx.refreshUi();
      },
    };
    ctx.addInteractable(grounds);
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    const player = ctx.player.group.position;
    for (const animal of this.animals) this.step(animal, dt, ctx, player);
    this.tickAim(dt, ctx, player);
  }

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    this.ctx = ctx;
    switch (command) {
      case 'open':
        this.open = true;
        ctx.refreshUi();
        return true;
      case 'close':
        this.open = false;
        ctx.refreshUi();
        return true;
      case 'hunt':
        return this.beginHunt(payload, ctx);
      case 'track':
        this.track(ctx);
        return true;
      default:
        return false;
    }
  }

  ui(): HuntingUiState {
    const animals: WildAnimalView[] = this.animals
      .filter((animal) => animal.respawnLeft === 0)
      .map((animal) => ({
        id: animal.id,
        kind: animal.kind,
        distance: Math.round(Math.min(animal.distance, UNKNOWN_DISTANCE)),
      }));
    return {
      open: this.open,
      animals,
      hasKnife: this.hasKnife(),
      aiming: this.aiming,
      progress: this.aiming ? Math.max(0, Math.min(1, 1 - this.aimLeft / HUNT_HOLD_SECONDS)) : 0,
      hint: this.hintText(animals),
    };
  }

  serialize(): unknown {
    return {
      animals: this.animals.map((animal) => ({ id: animal.id, respawnLeft: animal.respawnLeft })),
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const list = (saved as { animals?: unknown }).animals;
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as { id?: unknown; respawnLeft?: unknown };
      const animal = this.animals.find((candidate) => candidate.id === row.id);
      if (!animal || typeof row.respawnLeft !== 'number' || !Number.isFinite(row.respawnLeft)) continue;
      animal.respawnLeft = Math.max(0, row.respawnLeft);
      animal.fadeLeft = 0;
      animal.mesh.group.visible = animal.respawnLeft === 0;
    }
  }

  dispose(): void {
    this.ctx?.removeInteractable('hunting-grounds');
    for (const animal of this.animals) animal.mesh.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries = [];
    this.animals = [];
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;
    this.ctx = null;
  }

  // --- setup --------------------------------------------------------------

  private spawn(index: number, spec: (typeof SPAWNS)[number], ctx: GameplayContext): WildAnimal {
    const point = this.wildPoint(spec.angle, spec.radius);
    const mesh = buildWildMesh(spec.kind);
    this.geometries.push(...mesh.geometries);
    mesh.group.position.set(point.x, ctx.heightAt(point.x, point.z), point.z);
    mesh.group.rotation.y = this.rng.range(-Math.PI, Math.PI);
    ctx.scene.add(mesh.group);
    return {
      id: `wild-${index}`,
      kind: spec.kind,
      name: NAMES[spec.kind],
      mesh,
      home: point,
      target: this.roamPoint(point),
      state: 'wander',
      stateTimer: this.rng.range(3, 7),
      dashLeft: WILD_DASH_SECONDS,
      calmLeft: 0,
      distance: UNKNOWN_DISTANCE,
      respawnLeft: 0,
      fadeLeft: 0,
      stride: this.rng.range(0, Math.PI * 2),
      grazing: 0,
    };
  }

  private wildPoint(angle: number, radius: number): Point2 {
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }

  private roamPoint(home: Point2): Point2 {
    const angle = this.rng.range(-Math.PI, Math.PI);
    const radius = this.rng.range(2, ROAM_RADIUS);
    return { x: home.x + Math.cos(angle) * radius, z: home.z + Math.sin(angle) * radius };
  }

  /** A fresh patch somewhere in the ring the animals live in. */
  private respawnPoint(): Point2 {
    return this.wildPoint(this.rng.range(-Math.PI, Math.PI), this.rng.range(WILD_MIN_RADIUS, WILD_MAX_RADIUS));
  }

  // --- per-tick behaviour -------------------------------------------------

  private step(animal: WildAnimal, dt: number, ctx: GameplayContext, player: THREE.Vector3): void {
    const group = animal.mesh.group;

    if (animal.fadeLeft > 0) {
      animal.fadeLeft = Math.max(0, animal.fadeLeft - dt);
      group.scale.setScalar(Math.max(0.001, animal.fadeLeft / FADE_SECONDS));
      if (animal.fadeLeft === 0) group.visible = false;
    }

    if (animal.respawnLeft > 0) {
      animal.respawnLeft = Math.max(0, animal.respawnLeft - dt);
      animal.distance = UNKNOWN_DISTANCE;
      if (animal.respawnLeft === 0) this.reappear(animal, ctx);
      return;
    }

    const gx = group.position.x;
    const gz = group.position.z;
    const distance = Math.hypot(player.x - gx, player.z - gz);
    animal.distance = distance;
    animal.calmLeft = Math.max(0, animal.calmLeft - dt);

    const wanted = nextWildState(animal.state, { distance, spent: animal.calmLeft > 0 });
    if (wanted !== animal.state) this.enterWildState(animal, wanted);

    let moved = 0;
    if (animal.state === 'flee') {
      animal.dashLeft = Math.max(0, animal.dashLeft - dt);
      if (animal.dashLeft === 0) {
        animal.calmLeft = WILD_CALM_SECONDS;
        this.enterWildState(animal, 'rest');
        animal.stateTimer = WILD_CALM_SECONDS;
      } else {
        const ax = gx - player.x;
        const az = gz - player.z;
        const len = Math.hypot(ax, az) || 1;
        const target = { x: gx + (ax / len) * 6, z: gz + (az / len) * 6 };
        const next = stepToward({ x: gx, z: gz }, target, WILD_FLEE_SPEED[animal.kind], dt);
        moved = Math.hypot(next.x - gx, next.z - gz);
        group.position.x = next.x;
        group.position.z = next.z;
        group.rotation.y = Math.atan2(ax, az);
      }
    }

    if (animal.state === 'wander') {
      animal.stateTimer -= dt;
      if (Math.hypot(animal.target.x - gx, animal.target.z - gz) <= ARRIVE_RADIUS) {
        this.enterWildState(animal, 'rest');
        animal.stateTimer = this.rng.range(2, 5);
      } else {
        const next = stepToward({ x: gx, z: gz }, animal.target, WILD_WALK[animal.kind], dt);
        moved = Math.hypot(next.x - gx, next.z - gz);
        group.position.x = next.x;
        group.position.z = next.z;
        group.rotation.y = Math.atan2(next.x - gx, next.z - gz);
      }
      if (animal.state === 'wander' && animal.stateTimer <= 0) {
        animal.target = this.roamPoint(animal.home);
        animal.stateTimer = this.rng.range(3, 7);
      }
    } else if (animal.state === 'rest') {
      animal.stateTimer -= dt;
      if (animal.stateTimer <= 0) {
        this.enterWildState(animal, 'wander');
        animal.stateTimer = this.rng.range(3, 7);
      }
    }

    group.position.y = ctx.heightAt(group.position.x, group.position.z);
    const walking = moved > 0.0002;
    animal.grazing += ((animal.state === 'rest' ? 1 : 0) - animal.grazing) * Math.min(1, dt * 4);
    animal.mesh.head.rotation.x = animal.grazing * 0.8;
    if (walking) animal.stride += moved * 8;
    const swing = walking ? Math.sin(animal.stride) * 0.4 : 0;
    for (const [index, leg] of animal.mesh.legs.entries()) {
      leg.rotation.x = index % 2 === 0 ? swing : -swing;
    }
  }

  private enterWildState(animal: WildAnimal, state: WildState): void {
    if (animal.state === state) return;
    animal.state = state;
    if (state === 'flee') animal.dashLeft = WILD_DASH_SECONDS;
    if (state === 'wander') animal.target = this.roamPoint(animal.home);
  }

  private reappear(animal: WildAnimal, ctx: GameplayContext): void {
    const point = this.respawnPoint();
    animal.home = point;
    animal.target = this.roamPoint(point);
    animal.state = 'wander';
    animal.stateTimer = this.rng.range(3, 7);
    animal.dashLeft = WILD_DASH_SECONDS;
    animal.calmLeft = 0;
    animal.fadeLeft = 0;
    const group = animal.mesh.group;
    group.scale.setScalar(1);
    group.position.set(point.x, ctx.heightAt(point.x, point.z), point.z);
    group.visible = true;
  }

  // --- the hold -----------------------------------------------------------

  private beginHunt(payload: unknown, ctx: GameplayContext): boolean {
    if (this.aiming) return true;
    const animal = this.resolveTarget(payload, ctx);
    if (!animal || animal.respawnLeft > 0) {
      ctx.toast('Nothing in reach to follow.', 'warn');
      ctx.refreshUi();
      return false;
    }
    if (!this.hasKnife()) {
      this.open = true;
      ctx.toast('You need the field knife for this.', 'warn');
      ctx.refreshUi();
      return true;
    }
    const player = ctx.player.group.position;
    const distance = Math.hypot(player.x - animal.mesh.group.position.x, player.z - animal.mesh.group.position.z);
    if (!canHunt(true, distance)) {
      ctx.toast(`Too far. The ${animal.name} keeps its distance.`, 'warn');
      ctx.refreshUi();
      return true;
    }
    this.aiming = true;
    this.aimId = animal.id;
    this.aimLeft = HUNT_HOLD_SECONDS;
    ctx.setAnim('farm_till', HUNT_HOLD_SECONDS);
    ctx.refreshUi();
    return true;
  }

  private tickAim(dt: number, ctx: GameplayContext, player: THREE.Vector3): void {
    if (!this.aiming) return;
    const animal = this.animals.find((candidate) => candidate.id === this.aimId);
    if (!animal || animal.respawnLeft > 0) {
      this.cancelAim(ctx, 'The chance is gone.');
      return;
    }
    const distance = Math.hypot(player.x - animal.mesh.group.position.x, player.z - animal.mesh.group.position.z);
    if (distance > HOLD_LEASH || !this.hasKnife()) {
      this.cancelAim(ctx, `You lose your line on the ${animal.name}.`);
      return;
    }
    this.aimLeft = Math.max(0, this.aimLeft - dt);
    if (this.aimLeft > 0) return;
    this.resolveHunt(animal, ctx);
  }

  private cancelAim(ctx: GameplayContext, text: string): void {
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;
    ctx.toast(text, 'warn');
    ctx.refreshUi();
  }

  private resolveHunt(animal: WildAnimal, ctx: GameplayContext): void {
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;
    const yields = huntYield(animal.kind);
    for (const [id, count] of Object.entries(yields)) ctx.inventory.add(id, count);
    animal.fadeLeft = FADE_SECONDS;
    animal.respawnLeft = WILD_RESPAWN_SECONDS;
    animal.state = 'wander';
    animal.distance = UNKNOWN_DISTANCE;
    ctx.toast(`You dress the ${animal.name}. ${describeYield(yields)} to carry.`, 'success');
    ctx.refreshUi();
  }

  private track(ctx: GameplayContext): void {
    this.open = true;
    const player = ctx.player.group.position;
    let nearest: WildAnimal | null = null;
    let best = Infinity;
    for (const animal of this.animals) {
      if (animal.respawnLeft > 0) continue;
      const distance = Math.hypot(player.x - animal.mesh.group.position.x, player.z - animal.mesh.group.position.z);
      if (distance < best) {
        best = distance;
        nearest = animal;
      }
    }
    if (!nearest) {
      ctx.toast('The ground is still. Nothing has passed this way.');
    } else {
      const dx = nearest.mesh.group.position.x - player.x;
      const dz = nearest.mesh.group.position.z - player.z;
      ctx.toast(`Fresh sign, ${Math.round(best)} paces ${compassWord(dx, dz)}.`);
    }
    ctx.refreshUi();
  }

  private resolveTarget(payload: unknown, ctx: GameplayContext): WildAnimal | null {
    const id = typeof payload === 'string' ? payload : (payload as { id?: unknown } | null)?.id;
    if (typeof id === 'string') return this.animals.find((animal) => animal.id === id) ?? null;
    const player = ctx.player.group.position;
    let best: WildAnimal | null = null;
    let bestDistance = Infinity;
    for (const animal of this.animals) {
      const distance = Math.hypot(player.x - animal.mesh.group.position.x, player.z - animal.mesh.group.position.z);
      if (distance < bestDistance) {
        best = animal;
        bestDistance = distance;
      }
    }
    return best;
  }

  private hasKnife(): boolean {
    return this.ctx?.inventory.has('knife') === true;
  }

  private hintText(animals: readonly WildAnimalView[]): string {
    if (!this.hasKnife()) return 'The field knife is not in your pack.';
    if (this.aiming) return 'Hold still. Do not crowd it.';
    if (animals.length === 0) return 'The ground is still. Give it time.';
    const nearest = animals.reduce((best, animal) => (animal.distance < best.distance ? animal : best), animals[0]!);
    if (nearest.distance > HUNT_RANGE) return 'Follow the sign. It tires before you do.';
    return 'Close enough. Begin when you are settled.';
  }
}
