// Pure rules for the farm animals and the hunt.
//
// No THREE, no scene state, no clock: everything here is a function of numbers
// so `tests/animals.test.ts` can drive the whole progression headless. The two
// systems add meshes and the DOM layer reads the view types below.

export type FarmKind = 'chicken' | 'goat' | 'cow';
export type WildKind = 'deer' | 'boar' | 'pheasant';

export const FARM_KINDS: readonly FarmKind[] = ['chicken', 'goat', 'cow'];
export const WILD_KINDS: readonly WildKind[] = ['deer', 'boar', 'pheasant'];

/** AI states a farm animal cycles through. */
export type FarmState = 'wander' | 'graze' | 'follow' | 'flee';
export type FarmMood = 'wary' | 'curious' | 'settled' | 'content' | 'fond';

/** Seconds an animal stays near the player after being fed. */
export const FOLLOW_SECONDS = 20;
/** A fed animal follows while the player is inside this radius. */
export const FOLLOW_RADIUS = 3;
/** Player sprinting this close spooks any animal, tame or wild. */
export const FLEE_RADIUS = 2.5;
/** Horizontal speed that reads as a sprint (see locomotionFor). */
export const SPRINT_SPEED = 4.4;

export const FEED_ITEMS: readonly string[] = ['vegetable', 'seed_rice'];
export const FEED_AFFECTION = 1;
export const PET_AFFECTION = 0.5;
export const MAX_AFFECTION = 5;
/** Products only appear once an animal trusts you this much. */
export const PRODUCT_AFFECTION = 2;
/** Seconds until the next product, per animal. */
export const PRODUCT_SECONDS: Record<FarmKind, number> = { chicken: 90, goat: 120, cow: 150 };
export const PRODUCT_ITEM: Record<FarmKind, string> = { chicken: 'egg', goat: 'wool', cow: 'milk' };
/** A fuss every few seconds is enough; keeps petting from replacing feeding. */
export const PET_COOLDOWN = 6;

export const HUNT_RANGE = 2.2;
export const HUNT_HOLD_SECONDS = 2.6;
export const WILD_FLEE_RADIUS = 6;
/** Once running, an animal keeps running past the radius that startled it. */
export const WILD_FLIGHT_RADIUS = 10;
export const WILD_RESPAWN_SECONDS = 120;
export const WILD_MIN_RADIUS = 45;
export const WILD_MAX_RADIUS = 60;
/** How long a wild animal can keep running before it stands winded. */
export const WILD_DASH_SECONDS = 6;
/** How long it then stays put, whatever the player does. */
export const WILD_CALM_SECONDS = 8;

export type WildState = 'wander' | 'rest' | 'flee';

export interface WildSenses {
  distance: number;
  /** Out of breath: it will not bolt again until the calm window ends. */
  spent: boolean;
}

/**
 * Wild state for this tick.
 *
 * Flight has hysteresis: six paces startles it, ten keep it going. Pressing the
 * chase costs it its breath, and a spent animal stands for a few seconds inside
 * your reach — that window is the hunt.
 */
export function nextWildState(current: WildState, senses: WildSenses): WildState {
  if (!Number.isFinite(senses.distance)) return current;
  if (senses.spent) return current === 'flee' ? 'rest' : current;
  if (current === 'flee') return senses.distance <= WILD_FLIGHT_RADIUS ? 'flee' : 'wander';
  return senses.distance <= WILD_FLEE_RADIUS ? 'flee' : current;
}

export const HUNT_YIELDS: Record<WildKind, Readonly<Record<string, number>>> = {
  deer: { meat: 2, feather: 1 },
  boar: { meat: 3 },
  pheasant: { feather: 2, meat: 1 },
};

export interface Point2 {
  x: number;
  z: number;
}

export interface AnimalSenses {
  /** Metres from the animal to the player. */
  distance: number;
  /** The player is sprinting this tick. */
  sprinting: boolean;
  /** Seconds left in the current follow window. */
  followLeft: number;
}

/**
 * The state an animal wants to be in, given what it can see.
 *
 * Priority: a sprinting player wins over everything (flee), then an active
 * follow window inside arm's reach, then the ambient wander/graze cycle.
 */
export function nextAnimalState(current: FarmState, senses: AnimalSenses): FarmState {
  if (senses.sprinting && senses.distance <= FLEE_RADIUS) return 'flee';
  if (current === 'flee') return 'wander';
  if (senses.followLeft > 0 && senses.distance <= FOLLOW_RADIUS) return 'follow';
  if (current === 'follow') return 'wander';
  return current === 'graze' ? 'graze' : 'wander';
}

export function clampAffection(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_AFFECTION, value));
}

export function affectionAfterFeed(current: number): number {
  return clampAffection(current + FEED_AFFECTION);
}

export function affectionAfterPet(current: number): number {
  return clampAffection(current + PET_AFFECTION);
}

/** True once affection has opened the produce timer and enough time has passed. */
export function productReady(kind: FarmKind, affection: number, elapsed: number): boolean {
  const needed = PRODUCT_SECONDS[kind];
  if (!needed || !Number.isFinite(elapsed)) return false;
  return clampAffection(affection) >= PRODUCT_AFFECTION && elapsed >= needed;
}

export function moodFor(affection: number, state: FarmState): FarmMood {
  if (state === 'flee') return 'wary';
  if (affection >= 4) return 'fond';
  if (affection >= PRODUCT_AFFECTION) return 'content';
  return affection > 0 ? 'curious' : 'settled';
}

const REST_LABEL: Record<FarmKind, string> = {
  chicken: 'Feed the hen',
  goat: 'Pet the goat',
  cow: 'Feed the cow',
};

const READY_LABEL: Record<FarmKind, string> = {
  chicken: 'Collect an egg',
  goat: 'Collect the wool',
  cow: 'Milk the cow',
};

/** Interaction prompt for an animal, which changes with its readiness. */
export function animalLabel(kind: FarmKind, ready: boolean): string {
  const table = ready ? READY_LABEL : REST_LABEL;
  return table[kind] ?? 'Visit the animal';
}

export type FarmAction = 'feed' | 'collect' | 'pet';

/** What pressing interact on an animal does when the player has not chosen. */
export function impliedAction(kind: FarmKind, ready: boolean, canFeed: boolean): FarmAction {
  if (ready) return 'collect';
  if (kind === 'goat') return 'pet';
  return canFeed ? 'feed' : 'pet';
}

export function huntYield(kind: WildKind): Record<string, number> {
  const table = HUNT_YIELDS[kind];
  return table ? { ...table } : {};
}

export function canHunt(hasKnife: boolean, distance: number): boolean {
  return hasKnife && Number.isFinite(distance) && distance <= HUNT_RANGE;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** Rough bearing word for a world-space offset (+z is north, +x is east). */
export function compassWord(dx: number, dz: number): string {
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || (dx === 0 && dz === 0)) return 'here';
  const index = Math.round(Math.atan2(dx, dz) / (Math.PI / 4));
  return COMPASS[((index % 8) + 8) % 8] ?? 'here';
}

const YIELD_NAMES: Record<string, string> = { meat: 'game meat', feather: 'feather' };

/** "2 game meat and 1 feather" — the toast copy, kept pure so it is testable. */
export function describeYield(yields: Record<string, number>): string {
  const parts = Object.entries(yields)
    .filter(([, count]) => Number.isFinite(count) && count > 0)
    .map(([id, count]) => `${count} ${YIELD_NAMES[id] ?? id}`);
  if (parts.length === 0) return 'nothing';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * One steering step: move `speed * dt` toward `to`, never overshooting and
 * never leaving the arrival radius. Returns the new position.
 */
export function stepToward(from: Point2, to: Point2, speed: number, dt: number, arrive = 0): Point2 {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const step = Math.max(0, speed) * Math.max(0, dt);
  if (distance <= arrive || distance === 0 || step === 0) return { x: from.x, z: from.z };
  const ratio = Math.min(1, step / distance);
  return { x: from.x + dx * ratio, z: from.z + dz * ratio };
}

export type HeartFill = 'full' | 'half' | 'none';

/** Five heart slots for an affection value, half-steps included. */
export function affectionHearts(affection: number): HeartFill[] {
  const value = clampAffection(affection);
  const slots: HeartFill[] = [];
  for (let i = 0; i < MAX_AFFECTION; i++) {
    const fill = value - i;
    slots.push(fill >= 1 ? 'full' : fill >= PET_AFFECTION ? 'half' : 'none');
  }
  return slots;
}

// --- Serializable view types shared with the Vue panels -------------------

export interface FarmAnimalView {
  id: string;
  kind: FarmKind;
  name: string;
  affection: number;
  mood: FarmMood;
  /** Item id when something is waiting, otherwise null. */
  readyProduct: string | null;
}

export interface AnimalsUiState {
  open: boolean;
  animals: FarmAnimalView[];
  hint: string;
}

export interface WildAnimalView {
  id: string;
  kind: WildKind;
  /** Metres from the player, rounded. */
  distance: number;
}

export interface HuntingUiState {
  open: boolean;
  animals: WildAnimalView[];
  hasKnife: boolean;
  aiming: boolean;
  /** 0..1 hold progress while aiming. */
  progress: number;
  hint: string;
}
