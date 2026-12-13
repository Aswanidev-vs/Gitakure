import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { buildFarmMesh, type AnimalMesh } from './meshes';
import {
  FEED_ITEMS,
  FOLLOW_SECONDS,
  PET_COOLDOWN,
  PRODUCT_AFFECTION,
  PRODUCT_ITEM,
  SPRINT_SPEED,
  affectionAfterFeed,
  affectionAfterPet,
  animalLabel,
  clampAffection,
  impliedAction,
  moodFor,
  nextAnimalState,
  productReady,
  stepToward,
  type AnimalsUiState,
  type FarmAnimalView,
  type FarmKind,
  type FarmMood,
  type FarmState,
  type Point2,
} from './rules';

// Four farm animals in a pen on the village edge: two hens, a goat and a cow.
//
// The pen is a fixed patch of ground, so their wandering is just a target point
// and a clamped step; the terrain sampler keeps every paw and hoof on the
// hillside. The rules (state priority, timers, yields) live in ./rules so the
// progression can be tested without a renderer.

const PEN_CENTER: Point2 = { x: -4, z: 8 };
const PEN_HALF: Point2 = { x: 2, z: 2 };
const ARRIVE_RADIUS = 0.45;
const WANDER_MIN = 4;
const WANDER_MAX = 8;
const GRAZE_MIN = 1.4;
const GRAZE_MAX = 2.8;
const FLEE_SPEED = 1.9;
/** A following animal stops this far short of the player's boots. */
const FOLLOW_GAP = 1.25;

const WALK_SPEED: Record<FarmKind, number> = { chicken: 0.75, goat: 0.95, cow: 0.7 };

const SPAWNS: readonly { kind: FarmKind; name: string; x: number; z: number }[] = [
  { kind: 'chicken', name: 'Mochi', x: -5.2, z: 6.8 },
  { kind: 'chicken', name: 'Kari', x: -4.4, z: 9.2 },
  { kind: 'goat', name: 'Ammini', x: -5.4, z: 9.0 },
  { kind: 'cow', name: 'Lakshmi', x: -2.8, z: 7.2 },
];

const PRODUCT_READY_TEXT: Record<FarmKind, string> = {
  chicken: 'An egg is waiting in the straw.',
  goat: 'There is soft wool to comb.',
  cow: 'The pail is ready for milking.',
};

const PRODUCT_TAKEN_TEXT: Record<FarmKind, string> = {
  chicken: 'You lift one warm egg from the nesting box.',
  goat: 'You comb a handful of soft wool.',
  cow: 'You fill the pail with fresh milk.',
};

interface FarmAnimal {
  id: string;
  kind: FarmKind;
  name: string;
  mesh: AnimalMesh;
  /** The vector handed to InteractionSystem; mutated in place each tick. */
  anchor: THREE.Vector3;
  target: Point2;
  state: FarmState;
  mood: FarmMood;
  affection: number;
  followLeft: number;
  stateTimer: number;
  petCooldown: number;
  /** Seconds banked toward the next product. */
  produceElapsed: number;
  ready: boolean;
  grazeT: number;
  stride: number;
}

export class AnimalSystem implements GameplayModule {
  readonly id = 'animals';

  private ctx: GameplayContext | null = null;
  private rng = new Rng(0xa11a1);
  private animals: FarmAnimal[] = [];
  private fence: THREE.Group | null = null;
  private geometries: THREE.BufferGeometry[] = [];
  private open = false;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    this.rng = ctx.rng.fork(0x414e494d);
    this.fence = this.buildPen(ctx);
    ctx.scene.add(this.fence);
    for (const [index, spawn] of SPAWNS.entries()) this.animals.push(this.spawn(index, spawn, ctx));
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    if (this.animals.length === 0) return;
    const player = ctx.player.group.position;
    const sprinting = ctx.movement.speed > SPRINT_SPEED;
    for (const animal of this.animals) this.step(animal, dt, ctx, player, sprinting);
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
      case 'feed': {
        const animal = this.resolveTarget(payload, ctx);
        if (!animal) return false;
        this.feed(animal, ctx);
        return true;
      }
      case 'pet': {
        const animal = this.resolveTarget(payload, ctx);
        if (!animal) return false;
        this.pet(animal, ctx);
        return true;
      }
      case 'collect': {
        const animal = this.resolveTarget(payload, ctx);
        if (!animal) return false;
        this.collect(animal, ctx);
        return true;
      }
      default:
        return false;
    }
  }

  ui(): AnimalsUiState {
    const animals: FarmAnimalView[] = this.animals.map((animal) => ({
      id: animal.id,
      kind: animal.kind,
      name: animal.name,
      affection: Math.round(animal.affection * 2) / 2,
      mood: animal.mood,
      readyProduct: animal.ready ? PRODUCT_ITEM[animal.kind] : null,
    }));
    return { open: this.open, animals, hint: this.hintText() };
  }

  serialize(): unknown {
    return {
      animals: this.animals.map((animal) => ({
        id: animal.id,
        affection: animal.affection,
        produce: animal.produceElapsed,
        ready: animal.ready,
      })),
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const list = (saved as { animals?: unknown }).animals;
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as { id?: unknown; affection?: unknown; produce?: unknown; ready?: unknown };
      const animal = this.animals.find((candidate) => candidate.id === row.id);
      if (!animal) continue;
      if (typeof row.affection === 'number' && Number.isFinite(row.affection)) {
        animal.affection = clampAffection(row.affection);
      }
      if (typeof row.produce === 'number' && Number.isFinite(row.produce)) {
        animal.produceElapsed = Math.max(0, row.produce);
      }
      animal.ready = row.ready === true;
      animal.mood = moodFor(animal.affection, animal.state);
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    for (const animal of this.animals) {
      ctx?.removeInteractable(animal.id);
      animal.mesh.group.removeFromParent();
    }
    this.fence?.removeFromParent();
    this.fence = null;
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries = [];
    this.animals = [];
    this.ctx = null;
  }

  // --- setup --------------------------------------------------------------

  private spawn(index: number, spec: (typeof SPAWNS)[number], ctx: GameplayContext): FarmAnimal {
    const mesh = buildFarmMesh(spec.kind);
    this.geometries.push(...mesh.geometries);
    mesh.group.position.set(spec.x, ctx.heightAt(spec.x, spec.z), spec.z);
    mesh.group.rotation.y = this.rng.range(-Math.PI, Math.PI);
    ctx.scene.add(mesh.group);

    const anchor = mesh.group.position.clone();
    const animal: FarmAnimal = {
      id: `animal-${index}`,
      kind: spec.kind,
      name: spec.name,
      mesh,
      anchor,
      target: { x: spec.x, z: spec.z },
      state: 'wander',
      mood: 'settled',
      affection: 0,
      followLeft: 0,
      stateTimer: this.rng.range(WANDER_MIN, WANDER_MAX),
      petCooldown: 0,
      produceElapsed: 0,
      ready: false,
      grazeT: 0,
      stride: this.rng.range(0, Math.PI * 2),
    };

    const item: Interactable = {
      id: animal.id,
      label: animalLabel(animal.kind, false),
      position: anchor,
      radius: 1.7,
      onInteract: () => this.interactWith(animal, ctx),
    };
    ctx.addInteractable(item);
    return animal;
  }

  /** Post-and-rail pen, open on the south side so the player can walk in. */
  private buildPen(ctx: GameplayContext): THREE.Group {
    const group = new THREE.Group();
    group.name = 'animal-pen';
    const x0 = PEN_CENTER.x - PEN_HALF.x;
    const x1 = PEN_CENTER.x + PEN_HALF.x;
    const z0 = PEN_CENTER.z - PEN_HALF.z;
    const z1 = PEN_CENTER.z + PEN_HALF.z;
    const sides: readonly (readonly [Point2, Point2])[] = [
      [{ x: x0, z: z1 }, { x: x1, z: z1 }],
      [{ x: x1, z: z0 }, { x: x1, z: z1 }],
      [{ x: x0, z: z0 }, { x: x0, z: z1 }],
    ];
    const postGeometry = new THREE.CylinderGeometry(0.055, 0.065, 0.9, 6);
    this.geometries.push(postGeometry);
    const postMat = MAT.woodDark();

    for (const [from, to] of sides) {
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const posts = Math.max(2, Math.round(length / 0.9) + 1);
      for (let i = 0; i < posts; i++) {
        const t = posts === 1 ? 0 : i / (posts - 1);
        const x = from.x + (to.x - from.x) * t;
        const z = from.z + (to.z - from.z) * t;
        const post = new THREE.Mesh(postGeometry, postMat);
        post.position.set(x, ctx.heightAt(x, z) + 0.45, z);
        group.add(post);
      }
      for (const railHeight of [0.34, 0.66]) {
        const geometry = new THREE.BoxGeometry(0.05, 0.055, length);
        this.geometries.push(geometry);
        const rail = new THREE.Mesh(geometry, MAT.woodPlank());
        const midX = (from.x + to.x) / 2;
        const midZ = (from.z + to.z) / 2;
        rail.position.set(midX, ctx.heightAt(midX, midZ) + railHeight, midZ);
        rail.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        group.add(rail);
      }
    }

    // A stone trough gives the pen a reason to exist at this spot.
    const troughX = PEN_CENTER.x + 1.2;
    const troughZ = PEN_CENTER.z - 1.1;
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.45), MAT.stoneDark());
    this.geometries.push(trough.geometry);
    trough.position.set(troughX, ctx.heightAt(troughX, troughZ) + 0.15, troughZ);
    group.add(trough);
    return group;
  }

  // --- per-tick behaviour -------------------------------------------------

  private step(animal: FarmAnimal, dt: number, ctx: GameplayContext, player: THREE.Vector3, sprinting: boolean): void {
    const group = animal.mesh.group;
    const gx = group.position.x;
    const gz = group.position.z;
    const distance = Math.hypot(player.x - gx, player.z - gz);

    animal.followLeft = Math.max(0, animal.followLeft - dt);
    animal.petCooldown = Math.max(0, animal.petCooldown - dt);

    const wanted = nextAnimalState(animal.state, { distance, sprinting, followLeft: animal.followLeft });
    if (wanted !== animal.state) this.enterState(animal, wanted);

    let moved = 0;
    if (animal.state === 'wander') {
      animal.stateTimer -= dt;
      if (Math.hypot(animal.target.x - gx, animal.target.z - gz) <= ARRIVE_RADIUS) {
        this.enterState(animal, 'graze');
      } else {
        const next = stepToward({ x: gx, z: gz }, animal.target, WALK_SPEED[animal.kind], dt);
        moved = Math.hypot(next.x - gx, next.z - gz);
        group.position.x = next.x;
        group.position.z = next.z;
        group.rotation.y = Math.atan2(next.x - gx, next.z - gz);
      }
      if (animal.state === 'wander' && animal.stateTimer <= 0) {
        animal.target = this.penPoint();
        animal.stateTimer = this.rng.range(WANDER_MIN, WANDER_MAX);
      }
    } else if (animal.state === 'graze') {
      animal.stateTimer -= dt;
      if (animal.stateTimer <= 0) this.enterState(animal, 'wander');
    } else if (animal.state === 'follow') {
      const gap = Math.hypot(player.x - gx, player.z - gz);
      if (gap > FOLLOW_GAP) {
        const target = this.clampToPen({ x: player.x, z: player.z });
        const next = stepToward({ x: gx, z: gz }, target, WALK_SPEED[animal.kind] * 1.3, dt);
        moved = Math.hypot(next.x - gx, next.z - gz);
        group.position.x = next.x;
        group.position.z = next.z;
        group.rotation.y = Math.atan2(player.x - next.x, player.z - next.z);
      }
    } else {
      const ax = gx - player.x;
      const az = gz - player.z;
      const len = Math.hypot(ax, az) || 1;
      const target = this.clampToPen({ x: gx + (ax / len) * 3, z: gz + (az / len) * 3 });
      const next = stepToward({ x: gx, z: gz }, target, FLEE_SPEED, dt);
      moved = Math.hypot(next.x - gx, next.z - gz);
      group.position.x = next.x;
      group.position.z = next.z;
      group.rotation.y = Math.atan2(ax, az);
    }

    group.position.y = ctx.heightAt(group.position.x, group.position.z);
    animal.anchor.copy(group.position);
    animal.mood = moodFor(animal.affection, animal.state);
    this.animate(animal, moved, dt);
    this.tickProduce(animal, dt, ctx);
    ctx.interactions.setLabel(animal.id, animalLabel(animal.kind, animal.ready));
  }

  private animate(animal: FarmAnimal, moved: number, dt: number): void {
    const walking = moved > 0.0002;
    animal.grazeT += ((animal.state === 'graze' ? 1 : 0) - animal.grazeT) * Math.min(1, dt * 5);
    animal.mesh.head.rotation.x = animal.grazeT * 0.85;
    if (walking) animal.stride += moved * 9;
    const swing = walking ? Math.sin(animal.stride) * 0.42 : 0;
    for (const [index, leg] of animal.mesh.legs.entries()) {
      leg.rotation.x = index % 2 === 0 ? swing : -swing;
    }
  }

  private tickProduce(animal: FarmAnimal, dt: number, ctx: GameplayContext): void {
    if (animal.ready) return;
    if (animal.affection < PRODUCT_AFFECTION) return;
    animal.produceElapsed += dt;
    if (!productReady(animal.kind, animal.affection, animal.produceElapsed)) return;
    animal.ready = true;
    ctx.toast(PRODUCT_READY_TEXT[animal.kind], 'success');
    ctx.refreshUi();
  }

  private enterState(animal: FarmAnimal, state: FarmState): void {
    animal.state = state;
    if (state === 'wander') {
      animal.target = this.penPoint();
      animal.stateTimer = this.rng.range(WANDER_MIN, WANDER_MAX);
    } else if (state === 'graze') {
      animal.stateTimer = this.rng.range(GRAZE_MIN, GRAZE_MAX);
    }
  }

  private penPoint(): Point2 {
    return {
      x: PEN_CENTER.x + this.rng.range(-PEN_HALF.x + 0.3, PEN_HALF.x - 0.3),
      z: PEN_CENTER.z + this.rng.range(-PEN_HALF.z + 0.3, PEN_HALF.z - 0.3),
    };
  }

  private clampToPen(point: Point2): Point2 {
    return {
      x: Math.max(PEN_CENTER.x - PEN_HALF.x + 0.25, Math.min(PEN_CENTER.x + PEN_HALF.x - 0.25, point.x)),
      z: Math.max(PEN_CENTER.z - PEN_HALF.z + 0.25, Math.min(PEN_CENTER.z + PEN_HALF.z - 0.25, point.z)),
    };
  }

  // --- verbs --------------------------------------------------------------

  /** E on an animal: collect what is ready, otherwise feed or pet it. */
  private interactWith(animal: FarmAnimal, ctx: GameplayContext): void {
    const canFeed = FEED_ITEMS.some((id) => ctx.inventory.has(id));
    switch (impliedAction(animal.kind, animal.ready, canFeed)) {
      case 'collect':
        this.collect(animal, ctx);
        return;
      case 'feed':
        this.feed(animal, ctx);
        return;
      default:
        this.pet(animal, ctx);
    }
  }

  private feed(animal: FarmAnimal, ctx: GameplayContext): void {
    const carried = FEED_ITEMS.find((id) => ctx.inventory.has(id));
    if (!carried) {
      this.open = true;
      ctx.toast('You have nothing to offer. Garden greens or paddy seed will do.', 'warn');
      ctx.refreshUi();
      return;
    }
    ctx.inventory.remove(carried, 1);
    animal.affection = affectionAfterFeed(animal.affection);
    animal.followLeft = FOLLOW_SECONDS;
    animal.state = 'follow';
    animal.mood = moodFor(animal.affection, animal.state);
    ctx.feedback?.play('feed');
    ctx.toast(`${animal.name} eats, then keeps close.`, 'success');
    ctx.refreshUi();
  }

  private pet(animal: FarmAnimal, ctx: GameplayContext): void {
    if (animal.petCooldown > 0) {
      ctx.toast(`${animal.name} has had enough fuss for now.`);
      ctx.refreshUi();
      return;
    }
    animal.petCooldown = PET_COOLDOWN;
    animal.affection = affectionAfterPet(animal.affection);
    animal.mood = moodFor(animal.affection, animal.state);
    ctx.setAnim('pet', 1.2);
    ctx.feedback?.play('pet');
    ctx.refreshUi();
  }

  private collect(animal: FarmAnimal, ctx: GameplayContext): void {
    if (!animal.ready) {
      ctx.toast(`${animal.name} has nothing to give just yet.`);
      ctx.refreshUi();
      return;
    }
    const item = PRODUCT_ITEM[animal.kind];
    animal.ready = false;
    animal.produceElapsed = 0;
    ctx.inventory.add(item, 1);
    ctx.feedback?.play('gather');
    ctx.toast(PRODUCT_TAKEN_TEXT[animal.kind], 'success');
    ctx.refreshUi();
  }

  private resolveTarget(payload: unknown, ctx: GameplayContext): FarmAnimal | null {
    const id = typeof payload === 'string' ? payload : (payload as { id?: unknown } | null)?.id;
    if (typeof id === 'string') return this.animals.find((animal) => animal.id === id) ?? null;
    const player = ctx.player.group.position;
    let best: FarmAnimal | null = null;
    let bestDistance = Infinity;
    for (const animal of this.animals) {
      const distance = Math.hypot(player.x - animal.anchor.x, player.z - animal.anchor.z);
      if (distance < bestDistance) {
        best = animal;
        bestDistance = distance;
      }
    }
    return best;
  }

  private hintText(): string {
    if (this.animals.length === 0) return 'The pen is quiet.';
    if (this.animals.some((animal) => animal.ready)) return 'Something is waiting to be collected.';
    if (this.animals.every((animal) => animal.affection < PRODUCT_AFFECTION)) {
      return 'Garden greens or paddy seed will bring them closer.';
    }
    return 'The pen is settled. They come to you now.';
  }
}
