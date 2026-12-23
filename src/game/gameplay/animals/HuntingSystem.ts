import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import type { Season } from '@/types';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import type { Interactable } from '@/game/systems/InteractionSystem';
import { buildWildMesh, type AnimalMesh } from './meshes';
import { registerAnimalItems } from './items';
import {
  HUNT_HOLD_SECONDS,
  HUNT_RANGE,
  HUNT_THANKS,
  SIGN_WARM_RADIUS,
  WILD_CALM_SECONDS,
  WILD_DASH_SECONDS,
  WILD_KINDS,
  WILD_SOFT_CAP,
  canHunt,
  catchChance,
  compassWord,
  describeYield,
  huntYield,
  nextWildState,
  playerNoise,
  replenishPopulation,
  resolveCatch,
  seasonalCap,
  seasonalLine,
  signWord,
  stepToward,
  wildDoing,
  windCarry,
  windPhrase,
  windVector,
  type HuntingUiState,
  type Point2,
  type WildAnimalView,
  type WildKind,
  type WildState,
  type Wind,
} from './rules';

// Wild game past the village edge, and the one quiet verb that ends the day.
//
// The three species live in a ring out in the far fields. What keeps them
// alive is sign: scent carries on the day's wind and the noise of your boots
// carries at any wind, so a stalk is about standing still, staying downwind
// and letting a bolting animal run itself out of breath. The hold that follows
// is resolved on real odds from ./rules. Nothing here bleeds and nothing is
// counted: a clean catch is thanked and carried home, and the ground is left
// alone for a day before the species fills back up to its seasonal ceiling.

/** The wilderness edge post, where tracks are read. */
const GROUNDS_X = 44;
const GROUNDS_Z = 44;
/** The ring the game lives in, measured from the village centre. */
const RING_MIN = 45;
const RING_MAX = 60;
/** A returning animal never appears closer to the player than this. */
const RETURN_CLEARANCE = 26;
const FADE_SECONDS = 0.45;
const ROAM_RADIUS = 9;
const ARRIVE_RADIUS = 0.6;
/** Break off the hold if the player drifts further than this. */
const HOLD_LEASH = 3.4;
const UNKNOWN_DISTANCE = 999;

const WILD_WALK: Record<WildKind, number> = { hare: 0.85, pheasant: 0.8, deer: 1.15, fox: 1.0, boar: 0.9 };
const WILD_FLEE_SPEED: Record<WildKind, number> = { hare: 4.2, pheasant: 3.4, deer: 5, fox: 4.6, boar: 4.0 };
const NAMES: Record<WildKind, string> = { hare: 'hare', pheasant: 'pheasant', deer: 'deer', fox: 'fox', boar: 'boar' };
const KIND_ORDER: Record<WildKind, string> = { hare: 'Hare', pheasant: 'Pheasant', deer: 'Deer', fox: 'Fox', boar: 'Boar' };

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
  /** Seconds of the winded window left. */
  calmLeft: number;
  /** Cached for the panel, which is read without a context. */
  distance: number;
  bearing: string;
  carry: number;
  present: boolean;
  fadeLeft: number;
  stride: number;
  grazing: number;
}

export class HuntingSystem implements GameplayModule {
  readonly id = 'hunting';

  private ctx: GameplayContext | null = null;
  private rng = new Rng(0x6875);
  private roster: WildAnimal[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private wind: Wind = { x: 1, z: 0 };
  private day = 1;
  private restedDay = 1;
  private season: Season = 'spring';
  private open = false;
  private aiming = false;
  private aimId: string | null = null;
  private aimLeft = 0;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    registerAnimalItems();
    this.rng = ctx.rng.fork(0x68756e74);
    const clock = ctx.clock();
    this.day = Number.isFinite(clock.day) ? Math.max(1, Math.trunc(clock.day)) : 1;
    this.restedDay = this.day;
    this.season = clock.season;
    this.wind = windVector(this.day, clock.timeOfDay);

    this.buildRoster(ctx);
    const grounds: Interactable = {
      id: 'hunting-grounds',
      label: 'Look for tracks',
      position: new THREE.Vector3(GROUNDS_X, ctx.heightAt(GROUNDS_X, GROUNDS_Z), GROUNDS_Z),
      radius: 4,
      onInteract: () => {
        this.track(ctx);
      },
    };
    ctx.addInteractable(grounds);
  }

  update(dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    const clock = ctx.clock();
    this.wind = windVector(this.day, clock.timeOfDay);
    this.season = clock.season;
    this.restDay(clock.day, ctx);

    const player = ctx.player.group.position;
    const noise = playerNoise(ctx.movement.speed);
    for (const animal of this.roster) this.step(animal, dt, ctx, player, noise);
    this.tickAim(dt, ctx, player, noise);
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
    const animals: WildAnimalView[] = this.roster
      .filter((animal) => animal.present)
      .map((animal) => ({
        id: animal.id,
        kind: animal.kind,
        distance: Math.round(Math.min(animal.distance, UNKNOWN_DISTANCE)),
        bearing: animal.bearing,
        sign: signWord(animal.distance),
        doing: wildDoing(animal.state),
        inReach: animal.distance <= HUNT_RANGE,
      }))
      .sort((a, b) => a.distance - b.distance);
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
      day: this.day,
      restedDay: this.restedDay,
      animals: this.roster.map((animal) => ({ id: animal.id, present: animal.present })),
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const data = saved as { day?: unknown; restedDay?: unknown; animals?: unknown };
    const clockDay = this.ctx ? this.ctx.clock().day : this.day;
    const ceiling = Number.isFinite(clockDay) ? Math.max(1, Math.trunc(clockDay)) : this.day;
    if (typeof data.day === 'number' && Number.isFinite(data.day)) {
      this.day = Math.min(ceiling, Math.max(1, Math.trunc(data.day)));
    }
    this.restedDay =
      typeof data.restedDay === 'number' && Number.isFinite(data.restedDay)
        ? Math.min(this.day, Math.max(1, Math.trunc(data.restedDay)))
        : this.day;
    if (!Array.isArray(data.animals)) return;
    for (const entry of data.animals) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as { id?: unknown; present?: unknown };
      const animal = this.roster.find((candidate) => candidate.id === row.id);
      if (!animal) continue;
      animal.present = row.present === true;
      animal.fadeLeft = 0;
      animal.mesh.group.visible = animal.present;
      animal.mesh.group.scale.setScalar(1);
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    ctx?.removeInteractable('hunting-grounds');
    for (const animal of this.roster) animal.mesh.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries = [];
    this.roster = [];
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;
    this.ctx = null;
  }

  // --- setup --------------------------------------------------------------

  /**
   * The whole seasonal ceiling of every species exists as a slot from the
   * start; the season decides how many of those slots are actually out there.
   */
  private buildRoster(ctx: GameplayContext): void {
    for (const [kindIndex, kind] of WILD_KINDS.entries()) {
      const slots = WILD_SOFT_CAP[kind] ?? 1;
      const out = seasonalCap(kind, this.season);
      for (let i = 0; i < slots; i++) {
        const angle = (i + 1) * 2.39996 + kindIndex * 1.7;
        const radius = RING_MIN + ((i * 13 + kindIndex * 7) % (RING_MAX - RING_MIN));
        const point = { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
        const mesh = buildWildMesh(kind);
        this.geometries.push(...mesh.geometries);
        mesh.group.position.set(point.x, ctx.heightAt(point.x, point.z), point.z);
        mesh.group.rotation.y = this.rng.range(-Math.PI, Math.PI);
        ctx.scene.add(mesh.group);
        const present = i < out;
        mesh.group.visible = present;
        this.roster.push({
          id: `wild-${kind}-${i}`,
          kind,
          name: NAMES[kind],
          mesh,
          home: point,
          target: this.roamPoint(point),
          state: 'graze',
          stateTimer: this.rng.range(3, 7),
          dashLeft: WILD_DASH_SECONDS,
          calmLeft: 0,
          distance: UNKNOWN_DISTANCE,
          bearing: 'here',
          carry: 0,
          present,
          fadeLeft: 0,
          stride: this.rng.range(0, Math.PI * 2),
          grazing: 0,
        });
      }
    }
  }

  private roamPoint(home: Point2): Point2 {
    const angle = this.rng.range(-Math.PI, Math.PI);
    const radius = this.rng.range(2, ROAM_RADIUS);
    return { x: home.x + Math.cos(angle) * radius, z: home.z + Math.sin(angle) * radius };
  }

  /** A fresh patch out in the ring, kept clear of where the player is standing. */
  private ringPoint(player: THREE.Vector3 | null): Point2 {
    let point = this.randomRingPoint();
    for (let attempt = 0; attempt < 6 && player; attempt++) {
      if (Math.hypot(point.x - player.x, point.z - player.z) < RETURN_CLEARANCE) {
        point = this.randomRingPoint();
      }
    }
    return point;
  }

  private randomRingPoint(): Point2 {
    const angle = this.rng.range(-Math.PI, Math.PI);
    const radius = this.rng.range(RING_MIN, RING_MAX);
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }

  // --- the day's rest -----------------------------------------------------

  /**
   * On a day boundary the ground gives back one animal per species, up to the
   * season's ceiling, and never leaves a species with nothing out there.
   */
  private restDay(day: number, ctx: GameplayContext): void {
    const today = Number.isFinite(day) ? Math.trunc(day) : this.day;
    if (today <= this.restedDay) {
      this.day = Math.max(this.day, today);
      return;
    }
    const elapsed = today - this.restedDay;
    this.restedDay = today;
    this.day = today;
    const player = ctx.player.group.position;
    for (const kind of WILD_KINDS) {
      const slots = this.roster.filter((animal) => animal.kind === kind);
      const present = slots.filter((animal) => animal.present).length;
      const want = replenishPopulation(present, seasonalCap(kind, this.season), elapsed);
      const away = slots.filter((animal) => !animal.present);
      for (let i = present; i < want && i - present < away.length; i++) {
        const slot = away[i - present];
        if (slot) this.reappear(slot, ctx, player);
      }
    }
  }

  private reappear(animal: WildAnimal, ctx: GameplayContext, player: THREE.Vector3): void {
    const point = this.ringPoint(player);
    animal.home = point;
    animal.target = this.roamPoint(point);
    animal.state = 'graze';
    animal.stateTimer = this.rng.range(3, 7);
    animal.dashLeft = WILD_DASH_SECONDS;
    animal.calmLeft = 0;
    animal.fadeLeft = 0;
    animal.present = true;
    animal.distance = UNKNOWN_DISTANCE;
    const group = animal.mesh.group;
    group.position.set(point.x, ctx.heightAt(point.x, point.z), point.z);
    group.scale.setScalar(1);
    group.visible = true;
  }

  // --- per-tick behaviour -------------------------------------------------

  private step(
    animal: WildAnimal,
    dt: number,
    ctx: GameplayContext,
    player: THREE.Vector3,
    noise: number,
  ): void {
    const group = animal.mesh.group;

    if (animal.fadeLeft > 0) {
      animal.fadeLeft = Math.max(0, animal.fadeLeft - dt);
      group.scale.setScalar(Math.max(0.001, animal.fadeLeft / FADE_SECONDS));
      if (animal.fadeLeft === 0) group.visible = false;
    }
    if (!animal.present) return;

    const gx = group.position.x;
    const gz = group.position.z;
    const distance = Math.hypot(player.x - gx, player.z - gz);
    animal.distance = distance;
    animal.bearing = compassWord(gx - player.x, gz - player.z);
    animal.carry = windCarry({ x: player.x, z: player.z }, { x: gx, z: gz }, this.wind);
    animal.calmLeft = Math.max(0, animal.calmLeft - dt);

    const wanted = nextWildState(
      animal.state,
      { distance, noise, carry: animal.carry, winded: animal.calmLeft > 0 },
      animal.kind,
    );
    if (wanted !== animal.state) this.enterState(animal, wanted);

    let moved = 0;
    if (animal.state === 'flee') {
      animal.dashLeft = Math.max(0, animal.dashLeft - dt);
      if (animal.dashLeft === 0) {
        animal.calmLeft = WILD_CALM_SECONDS;
        this.enterState(animal, 'winded');
      } else {
        const ax = gx - player.x;
        const az = gz - player.z;
        const len = Math.hypot(ax, az) || 1;
        const target = { x: gx + (ax / len) * 6, z: gz + (az / len) * 6 };
        moved = this.moveToward(animal, target, WILD_FLEE_SPEED[animal.kind], dt);
      }
    } else if (animal.state === 'graze') {
      if (Math.hypot(animal.target.x - gx, animal.target.z - gz) <= ARRIVE_RADIUS) {
        this.enterState(animal, 'rest');
        animal.stateTimer = this.rng.range(2, 5);
      } else {
        moved = this.moveToward(animal, animal.target, WILD_WALK[animal.kind], dt);
        animal.stateTimer -= dt;
        if (animal.stateTimer <= 0) {
          animal.target = this.roamPoint(animal.home);
          animal.stateTimer = this.rng.range(4, 8);
        }
      }
    } else if (animal.state === 'rest') {
      animal.stateTimer -= dt;
      if (animal.stateTimer <= 0) {
        this.enterState(animal, 'graze');
        animal.target = this.roamPoint(animal.home);
      }
    } else if (animal.state === 'alert') {
      // Head up, watching the player. It holds its ground until it bolts.
      group.rotation.y = Math.atan2(player.x - gx, player.z - gz);
    }

    group.position.y = ctx.heightAt(group.position.x, group.position.z);
    this.animate(animal, moved, dt);
  }

  private moveToward(animal: WildAnimal, target: Point2, speed: number, dt: number): number {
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

  private animate(animal: WildAnimal, moved: number, dt: number): void {
    const walking = moved > 0.0002;
    const lowered = animal.state === 'rest' ? 1 : animal.state === 'graze' ? 0.35 : 0;
    animal.grazing += (lowered - animal.grazing) * Math.min(1, dt * 4);
    animal.mesh.head.rotation.x = animal.grazing * 0.8;
    if (walking) animal.stride += moved * 8;
    const swing = walking ? Math.sin(animal.stride) * 0.4 : 0;
    for (const [index, leg] of animal.mesh.legs.entries()) {
      leg.rotation.x = index % 2 === 0 ? swing : -swing;
    }
  }

  private enterState(animal: WildAnimal, state: WildState): void {
    if (animal.state === state) return;
    animal.state = state;
    if (state === 'flee') animal.dashLeft = WILD_DASH_SECONDS;
    if (state === 'winded') animal.calmLeft = WILD_CALM_SECONDS;
    if (state === 'rest') animal.stateTimer = this.rng.range(2, 5);
  }

  // --- the hold -----------------------------------------------------------

  private beginHunt(payload: unknown, ctx: GameplayContext): boolean {
    if (this.aiming) return true;
    const animal = this.resolveTarget(payload, ctx);
    if (!animal || !animal.present) {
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

  private tickAim(dt: number, ctx: GameplayContext, player: THREE.Vector3, noise: number): void {
    if (!this.aiming) return;
    const animal = this.roster.find((candidate) => candidate.id === this.aimId);
    if (!animal || !animal.present) {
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
    this.resolveHunt(animal, ctx, distance, noise);
  }

  private cancelAim(ctx: GameplayContext, text: string): void {
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;
    ctx.toast(text, 'warn');
    ctx.refreshUi();
  }

  /**
   * The hold lands: one roll against the odds this stance has earned. A clean
   * catch is thanked and carried home; a miss is a miss, and the sign is still
   * on the ground for the next try.
   */
  private resolveHunt(animal: WildAnimal, ctx: GameplayContext, distance: number, noise: number): void {
    this.aiming = false;
    this.aimId = null;
    this.aimLeft = 0;

    const chance = catchChance({ kind: animal.kind, distance, noise, carry: animal.carry, state: animal.state });
    if (!resolveCatch(this.rng.next(), chance)) {
      this.enterState(animal, 'flee');
      ctx.toast(`The ${animal.name} slips away. Its sign is still on the ground.`, 'warn');
      ctx.refreshUi();
      return;
    }

    const yields = huntYield(animal.kind);
    for (const [id, count] of Object.entries(yields)) ctx.inventory.add(id, count);
    animal.fadeLeft = FADE_SECONDS;
    animal.present = false;
    animal.distance = UNKNOWN_DISTANCE;
    animal.calmLeft = 0;
    this.enterState(animal, 'graze');
    ctx.feedback?.play('catch');
    ctx.toast(`${HUNT_THANKS[animal.kind]} ${describeYield(yields)} to carry.`, 'success');
    ctx.refreshUi();
  }

  private track(ctx: GameplayContext): void {
    this.open = true;
    const player = ctx.player.group.position;
    let nearest: WildAnimal | null = null;
    let best = Infinity;
    for (const animal of this.roster) {
      if (!animal.present) continue;
      const distance = Math.hypot(player.x - animal.mesh.group.position.x, player.z - animal.mesh.group.position.z);
      if (distance < best) {
        best = distance;
        nearest = animal;
      }
    }
    if (!nearest) {
      ctx.toast(`${seasonalLine(this.season)} Nothing has passed this way.`);
    } else {
      const dx = nearest.mesh.group.position.x - player.x;
      const dz = nearest.mesh.group.position.z - player.z;
      ctx.toast(`${KIND_ORDER[nearest.kind]} sign, ${Math.round(best)} paces ${compassWord(dx, dz)}.`);
    }
    ctx.refreshUi();
  }

  private resolveTarget(payload: unknown, ctx: GameplayContext): WildAnimal | null {
    const id = typeof payload === 'string' ? payload : (payload as { id?: unknown } | null)?.id;
    if (typeof id === 'string') return this.roster.find((animal) => animal.id === id) ?? null;
    const player = ctx.player.group.position;
    let best: WildAnimal | null = null;
    let bestDistance = Infinity;
    for (const animal of this.roster) {
      if (!animal.present) continue;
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
    const nearest = animals[0];
    if (!nearest) return seasonalLine(this.season);
    if (nearest.distance <= HUNT_RANGE) return 'Close enough. Begin when you are settled.';
    if (nearest.distance > SIGN_WARM_RADIUS) return `${seasonalLine(this.season)} The sign is cold.`;
    const animal = this.roster.find((candidate) => candidate.id === nearest.id);
    return this.windHint(animal?.carry ?? 0);
  }

  /** What the day's wind means for the stalk, in one sentence. */
  private windHint(carry: number): string {
    const phrase = windPhrase(carry);
    if (phrase === 'your scent carries to it') return 'Your scent carries to it. Circle round, or wait for the wind to turn.';
    if (phrase === 'the wind is in your favour') return 'The wind is in your favour. Stand still and let it drift past.';
    return 'The wind crosses you. Either side of it is quiet enough.';
  }
}
