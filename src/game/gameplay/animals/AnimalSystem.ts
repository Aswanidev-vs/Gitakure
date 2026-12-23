import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { buildCoop, buildFarmMesh, buildShelter, type AnimalMesh } from './meshes';
import { registerAnimalItems } from './items';
import {
  FEED_ITEMS,
  FOLLOW_SECONDS,
  HUNGRY_BELOW,
  PET_COOLDOWN,
  SPRINT_SPEED,
  animalLabel,
  clampTrust,
  dayPhase,
  doingWord,
  farmWord,
  fullnessAfterFeed,
  impliedAction,
  nestLabel,
  nextAnimalState,
  nextDayCare,
  produceReady,
  productForDay,
  stepToward,
  trustAfterFeed,
  trustAfterPet,
  type AnimalsUiState,
  type DayPhase,
  type FarmAnimalView,
  type FarmKind,
  type FarmState,
  type Point2,
} from './rules';

// Four farm animals in a pen on the village edge: two hens, a goat and a cow.
//
// The pen is a fixed patch of ground, so their wandering is a target point and
// a clamped step; the terrain sampler keeps every paw and hoof on the hillside.
// The hour drives the routine (graze, the trough at midday, under the eave from
// dusk), and a day boundary is where care is settled: grazing and offerings
// carry them, a missed day costs fullness and a little trust, and the produce
// cadence stretches instead of stopping. The rules live in ./rules so the whole
// loop can be tested without a renderer.

const PEN_CENTER: Point2 = { x: -4, z: 8 };
const PEN_HALF: Point2 = { x: 2, z: 2 };
const ARRIVE_RADIUS = 0.45;
const WANDER_MIN = 4;
const WANDER_MAX = 8;
const GRAZE_MIN = 2;
const GRAZE_MAX = 4.5;
const FLEE_SPEED = 1.9;
/** A following animal stops this far short of the player's boots. */
const FOLLOW_GAP = 1.25;

/** The coop, the nesting box the eggs are lifted from, the lean-to and the trough. */
const COOP: Point2 = { x: -5.4, z: 9.45 };
const NEST: Point2 = { x: -5.4, z: 8.95 };
const SHELTER: Point2 = { x: -3.3, z: 9.15 };
const TROUGH: Point2 = { x: -2.8, z: 6.9 };

const WALK_SPEED: Record<FarmKind, number> = { chicken: 0.75, goat: 0.95, cow: 0.7, sheep: 0.85, duck: 0.8 };

const SPAWNS: readonly { kind: FarmKind; name: string; x: number; z: number }[] = [
  { kind: 'chicken', name: 'Mochi', x: -5.2, z: 6.8 },
  { kind: 'chicken', name: 'Kari', x: -4.4, z: 7.6 },
  { kind: 'goat', name: 'Ammini', x: -3.4, z: 7.4 },
  { kind: 'cow', name: 'Lakshmi', x: -2.9, z: 8.2 },
  { kind: 'sheep', name: 'Woolly', x: -2.6, z: 7.0 },
  { kind: 'duck', name: 'Puddle', x: -5.0, z: 8.4 },
  { kind: 'duck', name: 'Quack', x: -3.8, z: 6.4 },
];

const PRODUCT_TAKEN_TEXT: Record<string, string> = {
  egg: 'You lift one warm egg from the nesting box.',
  milk: 'You fill the pail with fresh milk.',
  wool: 'You comb a handful of soft wool.',
};

/** Short item words for the one-line summary when several are taken. */
const ITEM_WORD: Record<string, string> = { egg: 'an egg', milk: 'a pail of milk', wool: 'a tuft of wool' };

function describeTaken(items: readonly string[]): string {
  const words = items.map((id) => ITEM_WORD[id] ?? `a ${id}`);
  if (words.length === 1) return words[0]!;
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

interface FarmAnimal {
  id: string;
  kind: FarmKind;
  name: string;
  mesh: AnimalMesh;
  /** The vector handed to InteractionSystem; mutated in place each tick. */
  anchor: THREE.Vector3;
  target: Point2;
  state: FarmState;
  /** 0..1: how well grazing and offerings have carried them. */
  fullness: number;
  trust: number;
  /** Day the last offering was taken, for the trust step and the night's bill. */
  fedDay: number;
  /** Day the last product was collected. */
  productDay: number;
  /** Out on the grass today. */
  grazed: boolean;
  followLeft: number;
  stateTimer: number;
  petCooldown: number;
  grazeT: number;
  stride: number;
}

export class AnimalSystem implements GameplayModule {
  readonly id = 'animals';

  private ctx: GameplayContext | null = null;
  private rng = new Rng(0xa11a1);
  private animals: FarmAnimal[] = [];
  private structures: THREE.Group[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private nestAnchor = new THREE.Vector3(NEST.x, 0, NEST.z);
  private day = 1;
  private phase: DayPhase = 'morning';
  private open = false;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    registerAnimalItems();
    this.rng = ctx.rng.fork(0x414e494d);
    const clock = ctx.clock();
    this.day = Number.isFinite(clock.day) ? Math.max(1, Math.trunc(clock.day)) : 1;
    this.phase = dayPhase(clock.timeOfDay);

    this.buildPen(ctx);
    for (const [index, spawn] of SPAWNS.entries()) this.animals.push(this.spawn(index, spawn, ctx));

    this.nestAnchor.y = ctx.heightAt(NEST.x, NEST.z);
    const nest: Interactable = {
      id: 'animals-nest',
      label: nestLabel(this.nestEggs()),
      position: this.nestAnchor,
      radius: 1.6,
      onInteract: () => this.collectNest(ctx),
    };
    ctx.addInteractable(nest);
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    if (this.animals.length === 0) return;
    const clock = ctx.clock();
    this.settleDay(clock.day);
    this.phase = dayPhase(clock.timeOfDay);

    const player = ctx.player.group.position;
    const sprinting = ctx.movement.speed > SPRINT_SPEED;
    for (const animal of this.animals) this.step(animal, dt, ctx, player, sprinting);
    ctx.interactions.setLabel('animals-nest', nestLabel(this.nestEggs()));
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
        const animal = this.targetById(payload) ?? this.hungriest();
        if (!animal) return false;
        this.feed(animal, ctx);
        return true;
      }
      case 'pet': {
        const animal = this.targetById(payload) ?? this.nearest(ctx);
        if (!animal) return false;
        this.pet(animal, ctx);
        return true;
      }
      case 'collect': {
        const animal = this.targetById(payload);
        if (animal) this.collect(animal, ctx);
        else this.collectAll(ctx);
        return true;
      }
      default:
        return false;
    }
  }

  ui(): AnimalsUiState {
    const animals: FarmAnimalView[] = this.animals.map((animal) => {
      const product = this.productWaiting(animal);
      return {
        id: animal.id,
        kind: animal.kind,
        name: animal.name,
        word: farmWord(animal.kind, animal.fullness, product !== null),
        doing: doingWord(animal.state),
        trust: Math.round(animal.trust * 2) / 2,
        readyProduct: product,
      };
    });
    return { open: this.open, animals, hint: this.hintText() };
  }

  serialize(): unknown {
    return {
      day: this.day,
      animals: this.animals.map((animal) => ({
        id: animal.id,
        fullness: animal.fullness,
        trust: animal.trust,
        fedDay: animal.fedDay,
        productDay: animal.productDay,
        grazed: animal.grazed,
      })),
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const data = saved as { day?: unknown; animals?: unknown };
    if (typeof data.day === 'number' && Number.isFinite(data.day)) {
      // Never trust a saved day to be ahead of the world clock: a day that is
      // already in the future would freeze the pen's produce for good.
      const clockDay = this.ctx ? this.ctx.clock().day : this.day;
      const ceiling = Number.isFinite(clockDay) ? Math.max(1, Math.trunc(clockDay)) : this.day;
      this.day = Math.min(ceiling, Math.max(1, Math.trunc(data.day)));
    }
    if (!Array.isArray(data.animals)) return;
    for (const entry of data.animals) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      const animal = this.animals.find((candidate) => candidate.id === row.id);
      if (!animal) continue;
      if (typeof row.fullness === 'number' && Number.isFinite(row.fullness)) {
        animal.fullness = Math.max(0, Math.min(1, row.fullness));
      }
      if (typeof row.trust === 'number' && Number.isFinite(row.trust)) {
        animal.trust = clampTrust(row.trust);
      }
      if (typeof row.fedDay === 'number' && Number.isFinite(row.fedDay)) {
        animal.fedDay = Math.min(this.day, Math.max(0, Math.trunc(row.fedDay)));
      }
      if (typeof row.productDay === 'number' && Number.isFinite(row.productDay)) {
        // A save from the future would otherwise never produce again.
        animal.productDay = Math.min(this.day, Math.max(0, Math.trunc(row.productDay)));
      }
      animal.grazed = row.grazed === true;
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    ctx?.removeInteractable('animals-nest');
    for (const animal of this.animals) {
      ctx?.removeInteractable(animal.id);
      animal.mesh.group.removeFromParent();
    }
    for (const group of this.structures) group.removeFromParent();
    this.structures = [];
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
      state: 'graze',
      fullness: 0.8,
      trust: 0,
      fedDay: 0,
      productDay: this.day,
      grazed: false,
      followLeft: 0,
      stateTimer: this.rng.range(GRAZE_MIN, GRAZE_MAX),
      petCooldown: 0,
      grazeT: 0,
      stride: this.rng.range(0, Math.PI * 2),
    };

    const item: Interactable = {
      id: animal.id,
      label: animalLabel(animal.kind, this.productWaiting(animal)),
      position: anchor,
      radius: 1.7,
      onInteract: () => this.interactWith(animal, ctx),
    };
    ctx.addInteractable(item);
    return animal;
  }

  /** Post-and-rail pen, open on the south side, with a coop and a lean-to. */
  private buildPen(ctx: GameplayContext): void {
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

    // A stone trough gives the midday round somewhere to go.
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.45), MAT.stoneDark());
    this.geometries.push(trough.geometry);
    trough.position.set(TROUGH.x, ctx.heightAt(TROUGH.x, TROUGH.z) + 0.15, TROUGH.z);
    group.add(trough);
    ctx.scene.add(group);
    this.structures.push(group);

    this.placeStructure(buildCoop(), COOP, ctx);
    this.placeStructure(buildShelter(), SHELTER, ctx);
  }

  private placeStructure(prop: { group: THREE.Group; geometries: THREE.BufferGeometry[] }, at: Point2, ctx: GameplayContext): void {
    this.geometries.push(...prop.geometries);
    prop.group.position.set(at.x, ctx.heightAt(at.x, at.z), at.z);
    ctx.scene.add(prop.group);
    this.structures.push(prop.group);
  }

  // --- care over the days -------------------------------------------------

  /** Everything the night settles, run on the first tick of a new day. */
  private settleDay(day: number): void {
    const today = Number.isFinite(day) ? Math.trunc(day) : this.day;
    if (today <= this.day) return;
    const missed = today - this.day;
    this.day = today;
    for (const animal of this.animals) {
      for (let i = 0; i < missed; i++) {
        const settled = nextDayCare({
          fullness: animal.fullness,
          trust: animal.trust,
          // Only the night right after the last offering counts as fed.
          fed: animal.fedDay === today - missed + i,
          grazed: animal.grazed,
        });
        animal.fullness = settled.fullness;
        animal.trust = settled.trust;
      }
      animal.grazed = false;
    }
  }

  /** The item waiting from this animal today, or null. */
  private productWaiting(animal: FarmAnimal): string | null {
    if (!produceReady(this.day, animal.productDay, animal.fullness, animal.trust)) return null;
    return productForDay(animal.kind, this.day);
  }

  private nestEggs(): number {
    return this.animals.filter((animal) => animal.kind === 'chicken' && this.productWaiting(animal) === 'egg').length;
  }

  // --- per-tick behaviour -------------------------------------------------

  private step(
    animal: FarmAnimal,
    dt: number,
    ctx: GameplayContext,
    player: THREE.Vector3,
    sprinting: boolean,
  ): void {
    const group = animal.mesh.group;
    const gx = group.position.x;
    const gz = group.position.z;
    const distance = Math.hypot(player.x - gx, player.z - gz);

    animal.followLeft = Math.max(0, animal.followLeft - dt);
    animal.petCooldown = Math.max(0, animal.petCooldown - dt);

    const wanted = nextAnimalState(animal.state, {
      distance,
      sprinting,
      followLeft: animal.followLeft,
      phase: this.phase,
    });
    if (wanted !== animal.state) this.enterState(animal, wanted);

    let moved = 0;
    switch (animal.state) {
      case 'wander': {
        moved = this.moveToward(animal, animal.target, WALK_SPEED[animal.kind], dt);
        animal.stateTimer -= dt;
        if (Math.hypot(animal.target.x - group.position.x, animal.target.z - group.position.z) <= ARRIVE_RADIUS) {
          this.enterState(animal, 'graze');
        } else if (animal.stateTimer <= 0) {
          animal.target = this.penPoint();
          animal.stateTimer = this.rng.range(WANDER_MIN, WANDER_MAX);
        }
        break;
      }
      case 'graze': {
        animal.grazed = true;
        animal.stateTimer -= dt;
        if (animal.stateTimer <= 0) this.enterState(animal, 'wander');
        break;
      }
      case 'drink':
      case 'shelter':
      case 'rest': {
        moved = this.moveToward(animal, animal.target, WALK_SPEED[animal.kind], dt);
        break;
      }
      case 'follow': {
        if (distance > FOLLOW_GAP) {
          const target = this.clampToPen({ x: player.x, z: player.z });
          moved = this.moveToward(animal, target, WALK_SPEED[animal.kind] * 1.3, dt);
        }
        break;
      }
      default: {
        const ax = gx - player.x;
        const az = gz - player.z;
        const len = Math.hypot(ax, az) || 1;
        const target = this.clampToPen({ x: gx + (ax / len) * 3, z: gz + (az / len) * 3 });
        moved = this.moveToward(animal, target, FLEE_SPEED, dt);
        break;
      }
    }

    group.position.y = ctx.heightAt(group.position.x, group.position.z);
    animal.anchor.copy(group.position);
    this.animate(animal, moved, dt);
    ctx.interactions.setLabel(animal.id, animalLabel(animal.kind, this.productWaiting(animal)));
  }

  private moveToward(animal: FarmAnimal, target: Point2, speed: number, dt: number): number {
    const group = animal.mesh.group;
    const gx = group.position.x;
    const gz = group.position.z;
    const next = stepToward({ x: gx, z: gz }, target, speed, dt, ARRIVE_RADIUS);
    const moved = Math.hypot(next.x - gx, next.z - gz);
    if (moved <= 0.0001) return 0;
    group.position.x = next.x;
    group.position.z = next.z;
    group.rotation.y = Math.atan2(next.x - gx, next.z - gz);
    return moved;
  }

  private animate(animal: FarmAnimal, moved: number, dt: number): void {
    const walking = moved > 0.0002;
    const lowered = animal.state === 'graze' || animal.state === 'drink' ? 1 : animal.state === 'rest' ? 0.55 : 0;
    animal.grazeT += (lowered - animal.grazeT) * Math.min(1, dt * 5);
    animal.mesh.head.rotation.x = animal.grazeT * 0.85;
    if (walking) animal.stride += moved * 9;
    const swing = walking ? Math.sin(animal.stride) * 0.42 : 0;
    for (const [index, leg] of animal.mesh.legs.entries()) {
      leg.rotation.x = index % 2 === 0 ? swing : -swing;
    }
  }

  private enterState(animal: FarmAnimal, state: FarmState): void {
    if (animal.state === state) return;
    animal.state = state;
    switch (state) {
      case 'wander':
        animal.target = this.penPoint();
        animal.stateTimer = this.rng.range(WANDER_MIN, WANDER_MAX);
        break;
      case 'graze':
        animal.stateTimer = this.rng.range(GRAZE_MIN, GRAZE_MAX);
        break;
      case 'drink':
        animal.target = this.troughPoint(animal);
        break;
      case 'shelter':
      case 'rest':
        animal.target = this.shelterPoint(animal);
        break;
      default:
        break;
    }
  }

  /** A grazing patch: the open half of the pen, clear of the coop and lean-to. */
  private penPoint(): Point2 {
    return {
      x: PEN_CENTER.x + this.rng.range(-PEN_HALF.x + 0.7, PEN_HALF.x - 0.6),
      z: PEN_CENTER.z + this.rng.range(-PEN_HALF.z + 0.4, PEN_HALF.z - 1.6),
    };
  }

  private troughPoint(animal: FarmAnimal): Point2 {
    const side = animal.kind === 'chicken' ? 0.45 : -0.35;
    return this.clampToPen({ x: TROUGH.x + side * 0.6, z: TROUGH.z + 0.5 + side * 0.3 });
  }

  /** Hens roost at the coop, the goat and cow go under the lean-to. */
  private shelterPoint(animal: FarmAnimal): Point2 {
    if (animal.kind === 'chicken') {
      return { x: NEST.x + this.rng.range(-0.25, 0.25), z: NEST.z + this.rng.range(0.1, 0.35) };
    }
    return { x: SHELTER.x + this.rng.range(-0.55, 0.55), z: SHELTER.z + this.rng.range(-0.2, 0.15) };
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
    const product = this.productWaiting(animal);
    switch (impliedAction(animal.kind, product !== null, canFeed)) {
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
      ctx.toast('You have nothing to offer. Greens, paddy seed or rice will do.', 'warn');
      ctx.refreshUi();
      return;
    }
    ctx.inventory.remove(carried, 1);
    const alreadyFed = animal.fedDay === this.day;
    animal.fullness = fullnessAfterFeed(animal.fullness, carried);
    animal.trust = trustAfterFeed(animal.trust, alreadyFed);
    animal.fedDay = this.day;
    animal.followLeft = FOLLOW_SECONDS;
    ctx.feedback?.play('feed');
    ctx.toast(
      alreadyFed
        ? `${animal.name} eats, though they are full already.`
        : `${animal.name} eats, and keeps close for a while.`,
      'success',
    );
    ctx.refreshUi();
  }

  private pet(animal: FarmAnimal, ctx: GameplayContext): void {
    if (animal.petCooldown > 0) {
      ctx.toast(`${animal.name} has had enough fuss for now.`);
      ctx.refreshUi();
      return;
    }
    animal.petCooldown = PET_COOLDOWN;
    animal.trust = trustAfterPet(animal.trust);
    ctx.setAnim('pet', 1.2);
    ctx.feedback?.play('pet');
    ctx.toast(`${animal.name} leans into your hand.`);
    ctx.refreshUi();
  }

  private collect(animal: FarmAnimal, ctx: GameplayContext): void {
    const product = this.take(animal);
    if (!product) {
      ctx.toast(`${animal.name} has nothing to give just yet.`);
      ctx.refreshUi();
      return;
    }
    ctx.inventory.add(product, 1);
    ctx.feedback?.play('gather');
    ctx.toast(PRODUCT_TAKEN_TEXT[product] ?? `You take a ${product} from ${animal.name}.`, 'success');
    ctx.refreshUi();
  }

  private collectAll(ctx: GameplayContext): void {
    const taken: string[] = [];
    for (const animal of this.animals) {
      const product = this.take(animal);
      if (!product) continue;
      ctx.inventory.add(product, 1);
      taken.push(product);
    }
    if (taken.length === 0) {
      ctx.toast('Nothing is waiting at the pen yet.');
      ctx.refreshUi();
      return;
    }
    ctx.feedback?.play('gather');
    ctx.toast(`You bring in ${describeTaken(taken)}.`, 'success');
    ctx.refreshUi();
  }

  private collectNest(ctx: GameplayContext): void {
    let eggs = 0;
    for (const animal of this.animals) {
      if (animal.kind !== 'chicken' || this.take(animal) === null) continue;
      ctx.inventory.add('egg', 1);
      eggs++;
    }
    if (eggs === 0) {
      ctx.toast('The nesting box is empty.');
      ctx.refreshUi();
      return;
    }
    ctx.feedback?.play('gather');
    ctx.toast(eggs === 1 ? PRODUCT_TAKEN_TEXT.egg! : `You lift ${eggs} warm eggs from the nesting box.`, 'success');
    ctx.refreshUi();
  }

  /** Move today's product off the animal and into the player's hands. */
  private take(animal: FarmAnimal): string | null {
    const product = this.productWaiting(animal);
    if (!product) return null;
    animal.productDay = this.day;
    return product;
  }

  private hungriest(): FarmAnimal | null {
    let best: FarmAnimal | null = null;
    for (const animal of this.animals) {
      if (!best || animal.fullness < best.fullness) best = animal;
    }
    return best;
  }

  private targetById(payload: unknown): FarmAnimal | null {
    const id = typeof payload === 'string' ? payload : (payload as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') return null;
    return this.animals.find((animal) => animal.id === id) ?? null;
  }

  private nearest(ctx: GameplayContext): FarmAnimal | null {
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
    if (this.animals.some((animal) => this.productWaiting(animal) !== null)) {
      return 'Something is waiting to be collected.';
    }
    if (this.animals.some((animal) => animal.fullness < HUNGRY_BELOW)) {
      return 'Greens, paddy seed or rice will settle them.';
    }
    if (this.phase === 'night' || this.phase === 'dusk') return 'They are under the eave for the night.';
    return 'The pen is settled.';
  }
}
