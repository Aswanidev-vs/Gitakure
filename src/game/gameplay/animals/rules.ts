import type { Season } from '@/types';

// Pure rules for the farm animals and the wild game.
//
// No THREE, no scene state, no clock: everything here is a function of numbers
// so `tests/animals.test.ts` can drive the whole progression headless. The two
// systems add meshes and the DOM layer reads the view types below.

export type FarmKind = 'chicken' | 'goat' | 'cow' | 'sheep' | 'duck';
export type WildKind = 'hare' | 'pheasant' | 'deer' | 'fox' | 'boar';

export const FARM_KINDS: readonly FarmKind[] = ['chicken', 'goat', 'cow', 'sheep', 'duck'];
export const WILD_KINDS: readonly WildKind[] = ['hare', 'pheasant', 'deer', 'fox', 'boar'];

export interface Point2 {
  x: number;
  z: number;
}

// --- the day --------------------------------------------------------------

export type DayPhase = 'night' | 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk';

/**
 * Named part of the day from a day fraction.
 *
 * Fractions follow TimeSystem: 0 is midnight, 0.25 sunrise, 0.5 noon, 0.75
 * sunset. The pen's routine and the animal's temper both hang off this.
 */
export function dayPhase(timeOfDay: number): DayPhase {
  if (!Number.isFinite(timeOfDay)) return 'morning';
  // Floor rather than a modulo chain: `((t % 1) + 1) % 1` lands 0.2 on
  // 0.19999999999999996 and pushes the whole dawn boundary a notch late.
  const t = timeOfDay - Math.floor(timeOfDay);
  if (t < 0.2 || t >= 0.82) return 'night';
  if (t < 0.3) return 'dawn';
  if (t < 0.45) return 'morning';
  if (t < 0.58) return 'midday';
  if (t < 0.72) return 'afternoon';
  return 'dusk';
}

// --- farm animals ---------------------------------------------------------

/** Every state the pen's routine can put an animal in. */
export type FarmState = 'graze' | 'wander' | 'drink' | 'rest' | 'shelter' | 'follow' | 'flee';
export const FARM_STATES: readonly FarmState[] = ['graze', 'wander', 'drink', 'rest', 'shelter', 'follow', 'flee'];

/** The word the panel prints for an animal. Always one of these three. */
export type FarmWord = 'Hungry' | 'Content' | 'In milk';

/** Seconds an animal stays near the player after being fed. */
export const FOLLOW_SECONDS = 20;
/** A fed animal follows while the player is inside this radius. */
export const FOLLOW_RADIUS = 3;
/** Player sprinting this close spooks any animal, tame or wild. */
export const FLEE_RADIUS = 2.5;
/** Horizontal speed that reads as a run; walking tops out at 3.2 m/s. */
export const SPRINT_SPEED = 4.4;

/** Things that can go in the trough, best first. */
export const FEED_ITEMS: readonly string[] = ['vegetable', 'seed_rice', 'rice'];
/** Fullness restored by one offering. */
export const FEED_RESTORE: Record<string, number> = { vegetable: 0.6, seed_rice: 0.5, rice: 0.7 };

/** Fullness is 0..1: how well today's grazing and feeding has carried them. */
export const MAX_TRUST = 5;
export const TRUST_PER_FEED = 1;
export const TRUST_PER_PET = 0.25;
/** A fuss every few seconds is enough; keeps petting from replacing feeding. */
export const PET_COOLDOWN = 6;

/** Under this fullness an animal reads as Hungry. */
export const HUNGRY_BELOW = 0.45;
/** What a night without an offering costs. */
export const DAILY_FULLNESS_DROP = 0.5;
/** A fed animal only loses this much overnight. */
export const FEED_LINGER = 0.15;
/** An afternoon of grazing puts this much back. */
export const GRAZE_RESTORE = 0.2;
/** They forage for themselves, so neglect never empties them. */
export const FORAGE_FLOOR = 0.25;
/** Trust slips this far per unfed day, and never below zero. */
export const TRUST_DECAY_PER_DAY = 0.5;

/** What a well-kept animal gives on a day. */
export const PRODUCE_ITEM: Record<FarmKind, string> = { chicken: 'egg', goat: 'milk', cow: 'milk', sheep: 'wool', duck: 'egg' };
/** Trust at which keeping up with the daily round is enough. */
export const TRUST_FOR_DAILY = 2;
/** Days of keeping between products: one, plus one per unmet need. */
export const PRODUCE_BASE_DAYS = 1;
export const PRODUCE_NEGLECT_DAYS = 1;

export function clampTrust(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_TRUST, value));
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function fullnessAfterFeed(fullness: number, item: string): number {
  const restore = FEED_RESTORE[item];
  if (restore === undefined) return clampUnit(fullness);
  return clampUnit(clampUnit(fullness) + restore);
}

/** Trust only moves on the first offering of the day; the rest is just supper. */
export function trustAfterFeed(current: number, alreadyFedToday: boolean): number {
  if (alreadyFedToday) return clampTrust(current);
  return clampTrust(current + TRUST_PER_FEED);
}

export function trustAfterPet(current: number): number {
  return clampTrust(current + TRUST_PER_PET);
}

export interface CareDay {
  fullness: number;
  trust: number;
  /** Offered something today. */
  fed: boolean;
  /** Got out and grazed today. */
  grazed: boolean;
}

/**
 * One night of keeping: grazing puts something back, an offering holds the
 * loss off, an unfed day costs fullness and a little trust. They forage for
 * themselves, so FORAGE_FLOOR sits under every night whatever it brought:
 * nothing here can empty an animal.
 */
export function nextDayCare(today: CareDay): CareDay {
  const grazed = clampUnit(today.fullness + (today.grazed ? GRAZE_RESTORE : 0));
  const drop = today.fed ? FEED_LINGER : DAILY_FULLNESS_DROP;
  const fullness = Math.max(FORAGE_FLOOR, grazed - drop);
  const trust = today.fed ? clampTrust(today.trust) : clampTrust(today.trust - TRUST_DECAY_PER_DAY);
  return { fullness: clampUnit(fullness), trust, fed: false, grazed: false };
}

/** The state word the panel prints: Hungry, Content or In milk. */
export function farmWord(kind: FarmKind, fullness: number, produceWaiting: boolean): FarmWord {
  if (clampUnit(fullness) < HUNGRY_BELOW) return 'Hungry';
  if (produceWaiting && kind !== 'chicken') return 'In milk';
  return 'Content';
}

/** What the day's keeping gives: a hen lays, a cow milks, a goat alternates. */
export function productForDay(kind: FarmKind, day: number): string {
  const safeDay = Number.isFinite(day) ? Math.abs(Math.trunc(day)) : 0;
  if (kind === 'goat' && safeDay % 2 === 0) return 'wool';
  return PRODUCE_ITEM[kind] ?? 'egg';
}

/** Days between products under today's care: neglect only ever slows it. */
export function produceIntervalDays(fullness: number, trust: number): number {
  let days = PRODUCE_BASE_DAYS;
  if (clampUnit(fullness) < HUNGRY_BELOW) days += PRODUCE_NEGLECT_DAYS;
  if (clampTrust(trust) < TRUST_FOR_DAILY) days += PRODUCE_NEGLECT_DAYS;
  return days;
}

/** True once enough days have passed since the last product for today's keeping. */
export function produceReady(day: number, lastProductDay: number, fullness: number, trust: number): boolean {
  if (!Number.isFinite(day) || !Number.isFinite(lastProductDay)) return false;
  return day - lastProductDay >= produceIntervalDays(fullness, trust);
}

export interface AnimalSenses {
  /** Metres from the animal to the player. */
  distance: number;
  /** The player is running this tick. */
  sprinting: boolean;
  /** Seconds left in the current follow window. */
  followLeft: number;
  phase: DayPhase;
}

/**
 * Where the day sends them: out to graze from dawn to afternoon, to the trough
 * at midday, and under the eave from dusk onward.
 */
export function routineFor(phase: DayPhase): FarmState {
  switch (phase) {
    case 'night':
      return 'rest';
    case 'dusk':
      return 'shelter';
    case 'midday':
      return 'drink';
    default:
      return 'graze';
  }
}

/**
 * The state an animal wants to be in, given the hour and what it can see.
 *
 * Priority: a running player wins over everything (flee), then an active feed
 * window inside arm's reach, then the hour's routine. Grazing keeps whatever
 * the pen is already doing between patches, so the wander cycle is not broken.
 */
export function nextAnimalState(current: FarmState, senses: AnimalSenses): FarmState {
  if (senses.sprinting && senses.distance <= FLEE_RADIUS) return 'flee';
  if (senses.followLeft > 0 && senses.distance <= FOLLOW_RADIUS && current !== 'flee') return 'follow';
  const routine = routineFor(senses.phase);
  if (current === 'flee' || current === 'follow') return routine;
  if (routine !== 'graze') return routine;
  return current === 'wander' ? 'wander' : 'graze';
}

const DOING: Record<FarmState, string> = {
  graze: 'grazing',
  wander: 'wandering',
  drink: 'at the trough',
  rest: 'under the eave',
  shelter: 'heading in',
  follow: 'at your heel',
  flee: 'startled',
};

/** One or two words for what the animal is up to, for the panel's detail line. */
export function doingWord(state: FarmState): string {
  return DOING[state] ?? 'about';
}

/** Interaction prompt for an animal. A hen's egg is picked up at the nest. */
export function animalLabel(kind: FarmKind, product: string | null): string {
  if (kind === 'cow') return product ? 'Milk the cow' : 'Feed the cow';
  if (kind === 'goat') {
    if (product === 'milk') return 'Milk the goat';
    if (product === 'wool') return 'Comb the goat';
    return 'Feed the goat';
  }
  if (kind === 'sheep') return product ? 'Shear the sheep' : 'Feed the sheep';
  if (kind === 'duck') return product ? 'Collect the duck egg' : 'Feed the duck';
  return 'Feed the hen';
}

/** Interaction prompt for the nesting box. */
export function nestLabel(eggs: number): string {
  if (!Number.isFinite(eggs) || eggs <= 0) return 'Look in the nesting box';
  return eggs === 1 ? 'Collect one egg' : `Collect the eggs (${eggs})`;
}

export type FarmAction = 'feed' | 'collect' | 'pet';

/** What pressing interact on an animal does when the player has not chosen. */
export function impliedAction(kind: FarmKind, ready: boolean, canFeed: boolean): FarmAction {
  if (kind !== 'chicken' && ready) return 'collect';
  return canFeed ? 'feed' : 'pet';
}

// --- wild game ------------------------------------------------------------

export type WildState = 'graze' | 'rest' | 'alert' | 'flee' | 'winded';
export const WILD_STATES: readonly WildState[] = ['graze', 'rest', 'alert', 'flee', 'winded'];

/** Scent reach in metres with the wind dead against you and the player still. */
export const SMELL_RADIUS: Record<WildKind, number> = { hare: 7, pheasant: 9, deer: 14, fox: 11, boar: 16 };
/** Sound reach in metres at a full run. */
export const SOUND_RADIUS: Record<WildKind, number> = { hare: 5, pheasant: 6, deer: 9, fox: 7, boar: 10 };
/** A following wind carries a scent this much further. */
export const WIND_LEEWAY = 0.6;
/** At or above this, the wind is carrying your scent to the animal. */
export const WIND_FAVOURABLE = 0.35;
/** Full run speed (MovementSystem), the divisor for noise. */
export const RUN_SPEED = 6;
/** Getting inside this share of the awareness radius makes them bolt. */
export const BOLT_FACTOR = 0.5;
/** A bolting animal keeps running while you stay inside this share of it. */
export const FLIGHT_FACTOR = 1.6;
/** How long a wild animal can keep running before it stands winded. */
export const WILD_DASH_SECONDS = 6;
/** How long it then stays put, whatever the player does. */
export const WILD_CALM_SECONDS = 8;

/** 0..1 how much noise a speed makes: still is silent, a run is a full racket. */
export function playerNoise(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0.2) return 0;
  return clampUnit(speed / RUN_SPEED);
}

export interface Wind {
  x: number;
  z: number;
}

/**
 * The day's wind as a unit vector. It turns slowly with the hour, so a stalk
 * can simply wait for it to swing round.
 */
export function windVector(day: number, timeOfDay: number): Wind {
  const safeDay = Number.isFinite(day) ? day : 0;
  const safeTime = Number.isFinite(timeOfDay) ? timeOfDay : 0;
  const angle = safeDay * 1.1 + safeTime * Math.PI * 2;
  return { x: Math.cos(angle), z: Math.sin(angle) };
}

/**
 * How strongly the wind carries your scent from you to the animal: 1 when it
 * blows straight at it, -1 straight back at you, 0 across the pair of you.
 */
export function windCarry(player: Point2, animal: Point2, wind: Wind): number {
  const dx = animal.x - player.x;
  const dz = animal.z - player.z;
  const reach = Math.hypot(dx, dz);
  const blow = Math.hypot(wind.x, wind.z);
  if (reach === 0 || blow === 0) return 0;
  return (dx / reach) * (wind.x / blow) + (dz / reach) * (wind.z / blow);
}

/** The sentence the hunting panel prints about the wind. */
export function windPhrase(carry: number): string {
  if (!Number.isFinite(carry)) return 'the air is still';
  if (carry >= WIND_FAVOURABLE) return 'your scent carries to it';
  if (carry <= -WIND_FAVOURABLE) return 'the wind is in your favour';
  return 'the wind crosses you';
}

/** How far this animal can tell you are there, from scent and from sound. */
export function awarenessRadius(kind: WildKind, noise: number, carry: number): number {
  const smell = (SMELL_RADIUS[kind] ?? 9) * (1 + WIND_LEEWAY * clampUnit(carry));
  const sound = (SOUND_RADIUS[kind] ?? 6) * clampUnit(noise);
  return smell + sound;
}

export interface StalkSenses {
  distance: number;
  /** 0..1 noise the player is making this tick. */
  noise: number;
  /** -1..1: where the wind takes your scent. */
  carry: number;
  /** Out of breath: it stands in the grass for a few seconds. */
  winded: boolean;
}

/**
 * Wild state for this tick.
 *
 * Scent and sound set a radius. Inside it the animal is alert and wary; half
 * that far and it bolts. Running costs it its breath, and a winded animal
 * stands inside your reach for a few seconds — that window is the clean catch.
 */
export function nextWildState(current: WildState, senses: StalkSenses, kind: WildKind): WildState {
  if (!Number.isFinite(senses.distance)) return current;
  if (senses.winded) return current === 'flee' ? 'winded' : current;
  if (current === 'winded') return 'rest';
  const radius = awarenessRadius(kind, senses.noise, senses.carry);
  if (current === 'flee') return senses.distance <= radius * FLIGHT_FACTOR ? 'flee' : 'graze';
  if (senses.distance <= radius * BOLT_FACTOR) return 'flee';
  if (senses.distance <= radius) return 'alert';
  return current === 'alert' ? 'graze' : current;
}

const WILD_DOING: Record<WildState, string> = {
  graze: 'grazing',
  rest: 'lying up',
  alert: 'head up',
  flee: 'moving off',
  winded: 'blown',
};

export function wildDoing(state: WildState): string {
  return WILD_DOING[state] ?? 'somewhere';
}

export const HUNT_RANGE = 2.2;
export const HUNT_HOLD_SECONDS = 2.6;

/** A clean catch from a standing start against a grazing animal. */
export const CATCH_BASE: Record<WildKind, number> = { hare: 0.55, pheasant: 0.5, deer: 0.3, fox: 0.4, boar: 0.25 };
export const CATCH_MIN = 0.08;
export const CATCH_MAX = 0.95;
/** What its temper does to the odds. */
export const CATCH_TEMPER: Record<WildState, number> = {
  graze: 1,
  rest: 1,
  alert: 0.55,
  flee: 0.25,
  winded: 1.2,
};
/** Noise and a scent carried to it each cost a share of the odds. */
export const NOISE_PENALTY = 0.3;
export const CARRY_PENALTY = 0.25;

export interface CatchInput {
  kind: WildKind;
  distance: number;
  /** 0..1 player noise. */
  noise: number;
  /** -1..1 wind carry. */
  carry: number;
  state: WildState;
}

/**
 * Odds of a clean catch. Closer, quieter, downwind and unaware all help; the
 * result is floored so an attempt always has a chance, and capped so it never
 * becomes a certainty.
 */
export function catchChance(input: CatchInput): number {
  const base = CATCH_BASE[input.kind];
  if (!base || !Number.isFinite(input.distance) || input.distance > HUNT_RANGE) return 0;
  const proximity = 1 - 0.5 * clampUnit(input.distance / HUNT_RANGE);
  const quiet = 1 - NOISE_PENALTY * clampUnit(input.noise);
  const downwind = 1 - CARRY_PENALTY * clampUnit(input.carry);
  const temper = CATCH_TEMPER[input.state] ?? 1;
  const chance = base * proximity * quiet * downwind * temper;
  return Math.max(CATCH_MIN, Math.min(CATCH_MAX, chance));
}

/** One roll decides it: `roll` is uniform on [0,1). */
export function resolveCatch(roll: number, chance: number): boolean {
  if (!Number.isFinite(roll) || !Number.isFinite(chance)) return false;
  return roll < chance;
}

export const HUNT_YIELDS: Record<WildKind, Readonly<Record<string, number>>> = {
  hare: { meat: 1, hide: 1 },
  pheasant: { meat: 1, feather: 2 },
  deer: { meat: 2, hide: 2 },
  fox: { meat: 1, hide: 1 },
  boar: { meat: 3, hide: 1 },
};

/** The line said over a clean catch: thanks, nothing grisly. */
export const HUNT_THANKS: Record<WildKind, string> = {
  hare: 'You thank the hare for the small gift of its life.',
  pheasant: 'You thank the pheasant and tuck the long feathers away.',
  deer: 'You thank the deer and leave the clearing quiet.',
  fox: 'You thank the fox and leave its brush to the wind.',
  boar: 'You thank the boar and step back from the thicket.',
};

export function huntYield(kind: WildKind): Record<string, number> {
  const table = HUNT_YIELDS[kind];
  return table ? { ...table } : {};
}

export function canHunt(hasKnife: boolean, distance: number): boolean {
  return hasKnife && Number.isFinite(distance) && distance <= HUNT_RANGE;
}

export const SIGN_FRESH_RADIUS = 30;
export const SIGN_WARM_RADIUS = 60;

/** How much the sign has to say: fresh up close, cold far off. */
export function signWord(distance: number): 'fresh' | 'warm' | 'cold' {
  if (!Number.isFinite(distance) || distance <= SIGN_FRESH_RADIUS) return 'fresh';
  if (distance <= SIGN_WARM_RADIUS) return 'warm';
  return 'cold';
}

/** How many of each are around at the best of times. */
export const WILD_SOFT_CAP: Record<WildKind, number> = { hare: 4, pheasant: 3, deer: 2, fox: 3, boar: 2 };
/** A species is never emptied: one always finds its way back. */
export const MIN_POPULATION = 1;
/** Days before a caught animal's place fills again. */
export const WILD_RETURN_DAYS = 1;

/** Seasonal density: what a month of weather does to the cover. */
export const SEASONS: readonly Season[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];

// Deer run wide of a soft cap of two, so the swing has to be wide enough that
// rounding still moves it: does lie up with their fawns in spring, the rut
// makes them bold in autumn.
export const SEASON_DENSITY: Record<Season, Record<WildKind, number>> = {
  spring: { hare: 1.2, pheasant: 1, deer: 0.7, fox: 1.1, boar: 0.9 },
  summer: { hare: 1, pheasant: 1.2, deer: 1, fox: 1, boar: 1 },
  monsoon: { hare: 0.8, pheasant: 0.7, deer: 1, fox: 0.8, boar: 1.1 },
  autumn: { hare: 1, pheasant: 1.3, deer: 1.3, fox: 1.2, boar: 1.2 },
  winter: { hare: 0.8, pheasant: 1.1, deer: 0.9, fox: 0.9, boar: 0.8 },
};

/** How many of a species this season keeps around, never fewer than one. */
export function seasonalCap(kind: WildKind, season: Season): number {
  const base = WILD_SOFT_CAP[kind] ?? MIN_POPULATION;
  const density = SEASON_DENSITY[season]?.[kind] ?? 1;
  return Math.max(MIN_POPULATION, Math.round(base * density));
}

/**
 * The most of a species any season puts out. A flock or a herd cannot grow a
 * new slot when the weather turns, so this is how many places the ground keeps
 * for it and how many meshes the system builds.
 */
export function seasonalMaxCap(kind: WildKind): number {
  let most = MIN_POPULATION;
  for (const season of SEASONS) most = Math.max(most, seasonalCap(kind, season));
  return most;
}

/**
 * The population after `days` of the ground resting: one animal a day back up
 * to the cap, and never fewer than one around whatever the count says.
 */
export function replenishPopulation(current: number, cap: number, days: number): number {
  const safeCap = Math.max(MIN_POPULATION, Math.trunc(Number.isFinite(cap) ? cap : MIN_POPULATION));
  const now = Math.max(0, Math.trunc(Number.isFinite(current) ? current : 0));
  const rested = Math.max(0, Math.trunc(Number.isFinite(days) ? days : 0));
  return Math.min(safeCap, Math.max(MIN_POPULATION, now + rested));
}

/** One sentence about what this season puts in the cover. */
export function seasonalLine(season: Season): string {
  switch (season) {
    case 'spring':
      return 'New cover, and the hares are out in it.';
    case 'summer':
      return 'Dry grass. The pheasants range wide.';
    case 'monsoon':
      return 'Rain keeps the small game in deep cover.';
    case 'autumn':
      return 'The cover is loud with birds and the deer are bold.';
    case 'winter':
      return 'Thin cover. Everything is down by the water.';
    default:
      return 'The ground is still.';
  }
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** Rough bearing word for a world-space offset (+z is north, +x is east). */
export function compassWord(dx: number, dz: number): string {
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || (dx === 0 && dz === 0)) return 'here';
  const index = Math.round(Math.atan2(dx, dz) / (Math.PI / 4));
  return COMPASS[((index % 8) + 8) % 8] ?? 'here';
}

const YIELD_NAMES: Record<string, string> = { meat: 'game meat', feather: 'feather', hide: 'hide' };

/** "2 game meat and 1 hide" — the toast copy, kept pure so it is testable. */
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

// --- Serializable view types shared with the Vue panels -------------------

export interface FarmAnimalView {
  id: string;
  kind: FarmKind;
  name: string;
  /** Hungry, Content or In milk. */
  word: FarmWord;
  /** What they are up to this hour, in a word or two. */
  doing: string;
  /** Trust, rounded to half a step. */
  trust: number;
  /** Item id waiting, otherwise null. For a hen the egg waits in the nest. */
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
  /** Compass word for the bearing of the sign. */
  bearing: string;
  /** fresh, warm or cold. */
  sign: string;
  /** grazing, head up, moving off or blown. */
  doing: string;
  /** True when a clean catch can be tried on this one right now. */
  inReach: boolean;
}

export interface HuntingUiState {
  open: boolean;
  /** One row per wild animal: the sign it has left on the ground. */
  animals: WildAnimalView[];
  hasKnife: boolean;
  aiming: boolean;
  /** 0..1 hold progress while aiming. */
  progress: number;
  hint: string;
}
