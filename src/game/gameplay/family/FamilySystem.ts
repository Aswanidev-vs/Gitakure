// Family & relationships.
//
// The villagers keep their own daily routines already, so this module never
// moves or spawns them: it reads the roster, talks through the shared
// friendship ledger, and keeps the one thing the ledger cannot hold — who you
// are courting, who you married, which children are growing up in the house,
// and how many days the household has put behind it.
//
// Every progression rule below is a pure function with no scene dependency, so
// the arc, its worded thresholds, the gentle refusals and the naming can be
// read and tested without booting Three.js.

import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import { friendshipPoints } from '@/game/systems/VillagerPreferences';
import type { Rng } from '@/utils/rng';

// --- The arc ---------------------------------------------------------------
//
// stranger -> acquaintance -> friend -> close -> courtship -> engaged -> married.
// Regard (the shared ledger) walks the first five steps; a ring and a morning
// walk the last two. Nothing here ever subtracts regard, and no step asks for
// more than an ordinary day of talking, something liked and a shared plate.

export type FamilyStage =
  | 'stranger'
  | 'acquaintance'
  | 'friend'
  | 'close'
  | 'courtship'
  | 'engaged'
  | 'married';

export const STAGES: readonly FamilyStage[] = [
  'stranger',
  'acquaintance',
  'friend',
  'close',
  'courtship',
  'engaged',
  'married',
];

/** Regard alone reaches these steps; courtship is the last of them. */
export const REGARD_STEPS: readonly { stage: FamilyStage; min: number }[] = [
  { stage: 'stranger', min: 0 },
  { stage: 'acquaintance', min: 10 },
  { stage: 'friend', min: 25 },
  { stage: 'close', min: 45 },
  { stage: 'courtship', min: 55 },
];

export const STAGE_LABELS: Record<FamilyStage, string> = {
  stranger: 'Stranger',
  acquaintance: 'Acquaintance',
  friend: 'Friend',
  close: 'Close friend',
  courtship: 'Courtship',
  engaged: 'Engaged',
  married: 'Married',
};

export const TALK_POINTS = 2;
export const MEAL_POINTS = 3;
export const HOUSEHOLD_POINTS = 2;
/** The regard at which a ring gets a yes. */
export const PROPOSE_POINTS = 60;
export const CHILD_POINTS = 80;
/** One night between the yes and the wedding morning. */
export const ENGAGEMENT_DAYS = 1;
export const CHILD_SPACING_DAYS = 10;
export const MAX_CHILDREN = 4;

export const HEARTH_ID = 'village-hearth';
export const HEARTH_LABEL = 'Visit the neighbours';
export const HEARTH_RADIUS = 1.6;

/** The stage regard alone reaches. */
export function arcFor(points: number): FamilyStage {
  const safe = Number.isFinite(points) ? Math.max(0, points) : 0;
  let reached: FamilyStage = 'stranger';
  for (const row of REGARD_STEPS) if (safe >= row.min) reached = row.stage;
  return reached;
}

export function stageLabel(stage: FamilyStage): string {
  return STAGE_LABELS[stage];
}

export function stageAtLeast(stage: FamilyStage, floor: FamilyStage): boolean {
  return STAGES.indexOf(stage) >= STAGES.indexOf(floor);
}

/**
 * The stage one villager is in, given the promises the house has already made.
 * A promised house keeps its friendships warm and asks nothing more of them, so
 * a third courtship never appears beside a marriage or an engagement.
 */
export function stageOf(
  points: number,
  name: string,
  spouse: string | null,
  engagedTo: string | null,
): FamilyStage {
  if (spouse !== null && spouse === name) return 'married';
  if (engagedTo !== null && engagedTo === name) return 'engaged';
  const arc = arcFor(points);
  if ((spouse !== null || engagedTo !== null) && arc === 'courtship') return 'close';
  return arc;
}

/** The next step of the arc, in plain words. Never a counter, never a timer. */
export function thresholdNote(stage: FamilyStage): string {
  switch (stage) {
    case 'stranger':
      return 'a familiar face at 10 regard';
    case 'acquaintance':
      return 'a friend at 25 regard';
    case 'friend':
      return 'a close friend at 45 regard';
    case 'close':
      return 'courtship at 55 regard';
    case 'courtship':
      return 'an engagement at 60 regard, with a ring';
    case 'engaged':
      return 'the wedding morning, after one more night';
    case 'married':
      return 'the days do the rest';
  }
}

/** A ring may be offered from courtship, with one carried and no promise made. */
export function canOfferRing(points: number, hasRing: boolean, married = false, engaged = false): boolean {
  if (married || engaged || !hasRing) return false;
  return stageAtLeast(arcFor(points), 'courtship');
}

/** The ring gets a yes at sixty regard; below that the answer is a gentle no. */
export function canPropose(points: number, hasRing: boolean, married = false): boolean {
  if (married || !hasRing) return false;
  return Number.isFinite(points) && points >= PROPOSE_POINTS;
}

/**
 * The answer a question gets when the regard is not there yet: plain words
 * with a reason, never a failure. Clicks are not lost and regard is not spent.
 */
export function refusalReason(name: string, points: number): string | null {
  if (canPropose(points, true)) return null;
  switch (arcFor(points)) {
    case 'stranger':
      return `${name} turns the ring over, hands it back gently, and says not yet — they do not know you well enough to answer.`;
    case 'acquaintance':
      return `${name} smiles and says not yet — the two of you have only begun to talk.`;
    case 'friend':
      return `${name} is glad of the ring, and says not yet — friendship is not the same thing as this.`;
    case 'close':
      return `${name} says not yet — the days have been good, and they would like more of them before answering.`;
    case 'courtship':
      return `${name} holds the ring a moment and says not yet — a few more days of this, and the answer may change.`;
    default:
      return `${name} says not yet.`;
  }
}

/** Children come after the marriage, and only once the days have piled up. */
export function canHaveChild(married: boolean, points: number): boolean {
  if (!married) return false;
  return Number.isFinite(points) && points >= CHILD_POINTS;
}

/** A child needs a marriage, the regard, a free cradle and room in the days. */
export function canWelcomeChild(
  married: boolean,
  points: number,
  lastBirthDay: number | null,
  children: number,
  currentDay: number,
): boolean {
  if (!canHaveChild(married, points)) return false;
  if (children >= MAX_CHILDREN) return false;
  if (lastBirthDay === null) return true;
  return ageOf(lastBirthDay, currentDay) >= CHILD_SPACING_DAYS;
}

/** Days lived, clamped so a save from a different clock cannot go negative. */
export function ageOf(birthDay: number, currentDay: number): number {
  if (!Number.isFinite(birthDay) || !Number.isFinite(currentDay)) return 0;
  return Math.max(0, Math.floor(currentDay) - Math.floor(birthDay));
}

/** Days the household has stood, counting the wedding day as the first. */
export function daysTogether(weddingDay: number | null, currentDay: number): number {
  if (weddingDay === null || !Number.isFinite(weddingDay) || !Number.isFinite(currentDay)) return 0;
  return Math.max(0, Math.floor(currentDay) - Math.floor(weddingDay) + 1);
}

// --- Children --------------------------------------------------------------

export type ChildStage = 'infant' | 'toddler' | 'child';

export const CHILD_STAGES: readonly { stage: ChildStage; fromDay: number }[] = [
  { stage: 'infant', fromDay: 0 },
  { stage: 'toddler', fromDay: 7 },
  { stage: 'child', fromDay: 30 },
];

export const CHILD_STAGE_LABELS: Record<ChildStage, string> = {
  infant: 'Infant',
  toddler: 'Toddler',
  child: 'Child',
};

/** A child's stage is read from the days since the birth, never a global date. */
export function childStageFor(ageDays: number): ChildStage {
  const age = Number.isFinite(ageDays) ? Math.max(0, ageDays) : 0;
  let reached: ChildStage = 'infant';
  for (const row of CHILD_STAGES) if (age >= row.fromDay) reached = row.stage;
  return reached;
}

export function childStageLabel(stage: ChildStage): string {
  return CHILD_STAGE_LABELS[stage];
}

export interface ChildMilestone {
  day: number;
  /** Completes "<name> ..." for the toast and the family tree. */
  label: string;
}

export const MILESTONES: readonly ChildMilestone[] = [
  { day: 1, label: 'takes a long look at the room, and at you' },
  { day: 7, label: 'pulls up on the doorframe and takes a first step' },
  { day: 30, label: 'carries a cup of tea to the bench without spilling' },
];

/** How many milestones an age has passed. */
export function milestoneIndex(ageDays: number): number {
  if (!Number.isFinite(ageDays)) return 0;
  let count = 0;
  for (const milestone of MILESTONES) if (ageDays >= milestone.day) count += 1;
  return count;
}

/** The last milestone reached, or null before the first day is over. */
export function milestoneFor(ageDays: number): ChildMilestone | null {
  const reached = milestoneIndex(ageDays);
  return reached === 0 ? null : (MILESTONES[reached - 1] ?? null);
}

export function milestoneLabel(ageDays: number): string | null {
  return milestoneFor(ageDays)?.label ?? null;
}

// --- Naming ----------------------------------------------------------------

export const CHILD_NAMES: readonly string[] = [
  'Nila', 'Ito', 'Meera', 'Sora', 'Kaveri', 'Ren',
  'Anaya', 'Haruki', 'Tara', 'Yuto', 'Lakshmi', 'Kaito',
];

/** The slice of Rng the naming needs, so tests can pass a stub. */
export interface NameSource {
  pick<T>(items: readonly T[]): T;
}

/**
 * A name drawn from a fixed pool, skipping names the house already uses.
 * Deterministic for a given rng and sibling list, so a save cannot rename a
 * child by being reloaded.
 */
export function childName(rng: NameSource, taken: readonly string[] = []): string {
  const used = new Set(taken.map((name) => String(name).trim().toLowerCase()).filter(Boolean));
  const free = CHILD_NAMES.filter((name) => !used.has(name.toLowerCase()));
  const picked = rng.pick(free.length > 0 ? free : CHILD_NAMES);
  if (free.length > 0) return picked;
  let suffix = 2;
  while (used.has(`${picked} ${suffix}`.toLowerCase())) suffix += 1;
  return `${picked} ${suffix}`;
}

// --- Voice -----------------------------------------------------------------

export const TALK_LINES: readonly string[] = [
  '{name} asks how the walk up the hill went, and listens to the whole answer.',
  '{name} moves a stool out of the wind so you can sit while you talk.',
  '{name} puts the kettle on without being asked, and the room settles.',
  '{name} mentions the river height, the rice, a cousin who writes rarely.',
  '{name} says your name the way people do when they have decided to trust you.',
  '{name} is quiet for a while, then says the thing they had been holding.',
];

export function talkLine(name: string, talks: number): string {
  const index = Math.abs(Math.floor(Number.isFinite(talks) ? talks : 1) - 1) % TALK_LINES.length;
  return TALK_LINES[index]!.replace('{name}', name);
}

export function giftLine(name: string, itemName: string, points: number): string {
  if (points <= 0) return `${name} turns the ${itemName} over once, and sets it down quietly.`;
  if (points === 1) return `${name} nods at the ${itemName} and finds a place for it by the door.`;
  if (points === 2) return `${name} thanks you for the ${itemName}, and means it.`;
  return `${name} holds the ${itemName} a moment before saying anything at all.`;
}

export const MEAL_LINES: readonly string[] = [
  'You share the {item} with {name}, and the day slows down around it.',
  '{name} puts out two plates for the {item} and sits down properly.',
  'You set the {item} between you and {name}. Nothing needs saying.',
  '{name} takes half the {item} and leaves you the better half.',
];

export function mealLine(name: string, itemName: string, meals: number): string {
  const index = Math.abs(Math.floor(Number.isFinite(meals) ? meals : 1) - 1) % MEAL_LINES.length;
  return MEAL_LINES[index]!.replace('{item}', itemName).replace('{name}', name);
}

export const CHILD_TALK: Record<ChildStage, readonly string[]> = {
  infant: [
    '{name} is asleep within moments of being picked up.',
    '{name} grips your finger and holds on.',
    '{name} is awake in the night, and settles at the sound of your voice.',
  ],
  toddler: [
    '{name} hands you a wet pebble and waits for you to admire it.',
    '{name} takes three running steps and sits down, delighted with the floor.',
    '{name} has decided the broom is a boat, and you are the river.',
  ],
  child: [
    '{name} asks why the river goes one way and the clouds the other.',
    '{name} wants to help with the seeds and does, in their own way.',
    '{name} has decided to build a boat, and needs a rope and a plan.',
  ],
};

/** A child's line of talk, chosen by the stage they have grown into. */
export function childTalk(name: string, stage: ChildStage, step = 0): string {
  const lines = CHILD_TALK[stage];
  const index = Math.abs(Math.floor(Number.isFinite(step) ? step : 0)) % lines.length;
  return lines[index]!.replace('{name}', name);
}

export type DayPart = 'morning' | 'evening';

export const MORNING_BEATS: readonly string[] = [
  'The kettle is on before you ask. {name} is at the step, watching the mist lift off the river.',
  'You wake to sweeping. {name} has already been out to the garden and back.',
  'Two cups are set out on the step, and {name} is humming, badly, on purpose.',
  "The house still smells of last night's rice. {name} has left the door open for the day.",
];

export const EVENING_BEATS: readonly string[] = [
  '{name} leaves a lamp in the window until you are home.',
  '{name} sits out on the step with you until the frogs start up in the paddies.',
  '{name} is mending something by the lamp, and the evening goes by without a word needed.',
  'There is a plate covered on the table, and {name} pretends not to watch you find it.',
];

/** Morning beats run from before dawn to mid-afternoon; the rest of the day is evening. */
export function partOfDay(timeOfDay: number): DayPart {
  const safe = Number.isFinite(timeOfDay) ? timeOfDay : 0;
  return safe >= 0.2 && safe < 0.55 ? 'morning' : 'evening';
}

export function householdBeat(name: string, day: number, part: DayPart): string {
  const lines = part === 'morning' ? MORNING_BEATS : EVENING_BEATS;
  const offset = part === 'morning' ? 0 : 1;
  const index = Math.abs(Math.floor(Number.isFinite(day) ? day : 1) + offset) % lines.length;
  return lines[index]!.replace('{name}', name);
}

export const KEEPSAKE_LINES: readonly string[] = [
  'The keepsake goes on the shelf by the door, where the morning light finds it.',
  '{name} turns the keepsake over twice and gives it the place beside the lamp.',
  'The keepsake is wrapped in cloth and laid with the others. The shelf is filling.',
];

export function keepsakeLine(name: string, kept: number): string {
  const index = Math.abs(Math.floor(Number.isFinite(kept) ? kept : 1) - 1) % KEEPSAKE_LINES.length;
  return KEEPSAKE_LINES[index]!.replace('{name}', name);
}

// --- Hints -----------------------------------------------------------------

export interface HintInput {
  hasRing: boolean;
  spouse: string | null;
  spousePoints: number;
  bestName: string | null;
  bestStage: FamilyStage;
  children: number;
}

export function hintFor(input: HintInput): string {
  if (input.spouse === null) {
    if (input.hasRing && input.bestName && stageAtLeast(input.bestStage, 'courtship')) {
      return `You carry a ring. ${input.bestName} has been asked nothing yet.`;
    }
    if (input.hasRing && input.bestName) {
      return `The ring stays in your pocket until ${input.bestName} knows you well.`;
    }
    if (input.hasRing) return 'The ring stays in your pocket until someone knows you well.';
    return 'Talk with the village and bring something small. The days do the rest.';
  }
  if (!canHaveChild(true, input.spousePoints)) {
    return `${input.spouse} would like more days like these before the house grows.`;
  }
  if (input.children === 0) return 'The house is quiet. There is room for another voice.';
  return 'The house is full, and the evenings are shorter than they were.';
}

// --- Published slice -------------------------------------------------------

export interface FamilyVillagerView {
  name: string;
  points: number;
  stage: FamilyStage;
  stageWord: string;
  /** The ring would get a yes right now. */
  canPropose: boolean;
  /** A ring may be offered now: courtship reached, ring carried, no promise made. */
  canOfferRing: boolean;
  canChild: boolean;
}

export interface FamilyChildView {
  name: string;
  ageDays: number;
  stage: ChildStage;
  stageWord: string;
  milestone: string | null;
  talkLine: string;
  affection: number;
}

export interface FamilyGiftView {
  id: string;
  name: string;
  count: number;
}

export type FamilyRowKind = 'partner' | 'engaged' | 'child' | 'neighbour';

export interface FamilyRowView {
  name: string;
  kind: FamilyRowKind;
  /** The stage in one word: Married, Toddler, Close friend. */
  stageWord: string;
  /** One plain line: the days together, or what the next step asks for. */
  detail: string;
  /** Inline tabular figure: the regard for this person; blank where none. */
  figure: string;
  selected: boolean;
}

export interface FamilyActionView {
  command: string;
  label: string;
  payload: Record<string, unknown>;
  tone: 'primary' | 'quiet';
}

export interface FamilyPlateView {
  figure: number;
  label: string;
}

export interface FamilyUiState {
  open: boolean;
  villagers: FamilyVillagerView[];
  spouse: string | null;
  children: FamilyChildView[];
  hasRing: boolean;
  hint: string;
  /** The last thing that was said or done at the hearth. */
  line: string;
  /** Giftable items the player is actually carrying. */
  gifts: FamilyGiftView[];
  engagedTo: string | null;
  /** Days the household has stood; 0 until the wedding. */
  daysTogether: number;
  keepsakes: number;
  statusWord: string;
  statusLine: string;
  plate: FamilyPlateView;
  rows: FamilyRowView[];
  actions: FamilyActionView[];
  /** One sentence for the footer when there is nothing to do. */
  footerNote: string;
}

export function emptyFamilyUi(): FamilyUiState {
  return {
    open: false,
    villagers: [],
    spouse: null,
    children: [],
    hasRing: false,
    hint: hintFor({ hasRing: false, spouse: null, spousePoints: 0, bestName: null, bestStage: 'stranger', children: 0 }),
    line: '',
    gifts: [],
    engagedTo: null,
    daysTogether: 0,
    keepsakes: 0,
    statusWord: 'Quiet',
    statusLine: '',
    plate: { figure: 0, label: 'regard between you and the village' },
    rows: [],
    actions: [],
    footerNote: 'The village is quiet today.',
  };
}

// --- Internal state --------------------------------------------------------

interface VillagerAffinity {
  talks: number;
  gifts: number;
  meals: number;
  lastTalkDay: number;
  lastGiftDay: number;
  lastMealDay: number;
}

interface FamilyChild {
  name: string;
  birthDay: number;
  affection: number;
  /** Milestones already announced, so a toast fires once and never repeats. */
  seen: number;
}

interface FamilySave {
  v: 2;
  open: boolean;
  spouse: string | null;
  engagedTo: string | null;
  engagedDay: number;
  weddingDay: number;
  keepsakes: number;
  children: FamilyChild[];
  affinity: Record<string, VillagerAffinity>;
  selected: string | null;
  lastHouseholdDay: number;
}

// The shared ledger only credits points through `gift`, and only for the items
// in its own gift list. A conversation, a shared plate and an evening at home
// are credited through the same call with a marker item that is never consumed —
// the ledger holds regard, the inventory holds goods, and neither touches the
// other's list.
const TALK_CREDIT_ITEM = 'tea';

const GIFTABLE_IDS = ['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone'];

// Raw tea leaves and a chilli are not a plate set down between two people.
const NOT_MEALS: ReadonlySet<string> = new Set(['tea', 'chili']);

export function isMeal(itemId: string): boolean {
  return ITEM_DEFS[itemId]?.category === 'food' && !NOT_MEALS.has(itemId);
}

const MAX_SAVED_CHILDREN = 8;
const MAX_SAVED_VILLAGERS = 64;

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function stringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function nameOf(payload: unknown): string | null {
  if (typeof payload === 'string') return stringOrNull(payload);
  if (payload && typeof payload === 'object') return stringOrNull((payload as { name?: unknown }).name);
  return null;
}

function itemOf(payload: unknown): string | null {
  if (payload && typeof payload === 'object') return stringOrNull((payload as { itemId?: unknown }).itemId);
  return null;
}

interface RowFact {
  name: string;
  kind: FamilyRowKind;
  points: number;
  stageWord: string;
  detail: string;
  figure: string;
}

export class FamilySystem implements GameplayModule {
  readonly id = 'family';

  private ctx: GameplayContext | null = null;
  private panelOpen = false;
  private spouse: string | null = null;
  private engagedTo: string | null = null;
  private engagedDay = 0;
  private weddingDay = 0;
  private keepsakes = 0;
  private children: FamilyChild[] = [];
  private affinity = new Map<string, VillagerAffinity>();
  private selected: string | null = null;
  private line = '';
  private lastDay = 1;
  private lastPeriod: DayPart = 'morning';
  private lastHouseholdDay = 0;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    const clock = ctx.clock();
    this.lastDay = clock.day;
    this.lastPeriod = partOfDay(clock.timeOfDay);
    // A save is loaded before init, so children return with their milestones
    // already counted: time away should not arrive as a burst of toasts.
    for (const child of this.children) {
      child.seen = Math.max(child.seen, milestoneIndex(ageOf(child.birthDay, this.lastDay)));
    }
    // A wedding that fell due while the game was closed happens quietly, with
    // nothing over the top of the main menu.
    this.catchUpWedding(ctx, this.lastDay, false);
    ctx.addInteractable({
      id: HEARTH_ID,
      label: HEARTH_LABEL,
      position: ctx.benchPosition,
      radius: HEARTH_RADIUS,
      onInteract: () => this.openPanel(ctx),
    });
  }

  update(_dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    const clock = ctx.clock();
    const day = clock.day;
    const part = partOfDay(clock.timeOfDay);
    if (day !== this.lastDay) {
      this.lastDay = day;
      this.lastPeriod = part;
      this.advanceDay(ctx, day);
      ctx.refreshUi();
      return;
    }
    // The household beat follows the part of the day, so the morning line gives
    // way to the evening one without anyone asking for it.
    if (part !== this.lastPeriod) {
      this.lastPeriod = part;
      ctx.refreshUi();
    }
  }

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    this.ctx = ctx;
    switch (command) {
      case 'open':
        return this.openPanel(ctx);
      case 'close':
      case 'close-panel':
        return this.closePanel(ctx);
      case 'select':
        return this.select(payload, ctx);
      case 'talk':
        return this.talk(payload, ctx);
      case 'gift':
        return this.gift(payload, ctx);
      case 'share':
        return this.share(payload, ctx);
      case 'propose':
        return this.propose(payload, ctx);
      case 'child':
        return this.child(ctx);
      case 'play':
        return this.play(payload, ctx);
      case 'keep':
        return this.keep(payload, ctx);
      case 'household':
        return this.household(ctx);
      default:
        return false;
    }
  }

  ui(): FamilyUiState {
    const ctx = this.ctx;
    const day = ctx ? ctx.clock().day : this.lastDay;
    const hasRing = ctx ? ctx.inventory.has('ring') : false;
    const promised = this.spouse !== null || this.engagedTo !== null;
    const lastBirth = this.lastBirthDay();

    // The world mirror adds each child to the villager roster as a yard figure,
    // so the roster is read without them: a child is a row of their own and
    // never a neighbour to court.
    const names = ctx
      ? ctx
          .villagers()
          .map((villager) => villager.name)
          .filter((name) => !this.children.some((child) => child.name === name))
      : [];
    const villagers: FamilyVillagerView[] = names.map((name) => {
      const points = ctx ? ctx.friendship.pointsWith(name) : 0;
      const stage = stageOf(points, name, this.spouse, this.engagedTo);
      const free = this.spouse === null && this.engagedTo === null;
      return {
        name,
        points,
        stage,
        stageWord: stageLabel(stage),
        canPropose: free && canPropose(points, hasRing),
        canOfferRing: free && canOfferRing(points, hasRing),
        canChild: this.spouse === name && canWelcomeChild(true, points, lastBirth, this.children.length, day),
      };
    });

    let bestName: string | null = null;
    let bestPoints = -1;
    for (const villager of villagers) {
      if (villager.points > bestPoints) {
        bestPoints = villager.points;
        bestName = villager.name;
      }
    }
    const bestStage = bestName ? stageOf(bestPoints, bestName, this.spouse, this.engagedTo) : 'stranger';

    const children: FamilyChildView[] = this.children.map((child) => {
      const ageDays = ageOf(child.birthDay, day);
      const stage = childStageFor(ageDays);
      return {
        name: child.name,
        ageDays,
        stage,
        stageWord: childStageLabel(stage),
        milestone: milestoneLabel(ageDays),
        talkLine: childTalk(child.name, stage, child.affection),
        affection: child.affection,
      };
    });

    const facts: RowFact[] = [];
    if (this.spouse !== null) {
      const together = daysTogether(this.weddingDay, day);
      facts.push({
        name: this.spouse,
        kind: 'partner',
        points: ctx ? ctx.friendship.pointsWith(this.spouse) : 0,
        stageWord: stageLabel('married'),
        detail: `${together} ${together === 1 ? 'day' : 'days'} together`,
        figure: '',
      });
    } else if (this.engagedTo !== null) {
      facts.push({
        name: this.engagedTo,
        kind: 'engaged',
        points: ctx ? ctx.friendship.pointsWith(this.engagedTo) : 0,
        stageWord: stageLabel('engaged'),
        detail: thresholdNote('engaged'),
        figure: '',
      });
    }
    for (const child of children) {
      facts.push({
        name: child.name,
        kind: 'child',
        points: 0,
        stageWord: child.stageWord,
        detail: `${child.ageDays} ${child.ageDays === 1 ? 'day' : 'days'}`,
        figure: '',
      });
    }
    for (const villager of villagers) {
      if (villager.name === this.spouse || villager.name === this.engagedTo) continue;
      facts.push({
        name: villager.name,
        kind: 'neighbour',
        points: villager.points,
        stageWord: villager.stageWord,
        detail: promised ? 'a friend of the house' : thresholdNote(villager.stage),
        figure: `${villager.points}`,
      });
    }

    const selectedName = this.resolveSelected(facts);
    const selectedFact = facts.find((fact) => fact.name === selectedName) ?? null;
    const rows: FamilyRowView[] = facts.map((fact) => ({
      name: fact.name,
      kind: fact.kind,
      stageWord: fact.stageWord,
      detail: fact.detail,
      figure: fact.figure,
      selected: fact.name === selectedName,
    }));

    let plate: FamilyPlateView;
    if (this.spouse !== null) {
      plate = { figure: daysTogether(this.weddingDay, day), label: `days together with ${this.spouse}` };
    } else if (selectedFact && selectedFact.kind !== 'child') {
      plate = { figure: selectedFact.points, label: `${selectedFact.name}'s regard for you` };
    } else {
      plate = { figure: 0, label: 'regard between you and the village' };
    }

    const statusWord =
      this.spouse !== null ? 'Married' : this.engagedTo !== null ? 'Engaged' : selectedFact ? selectedFact.stageWord : 'Quiet';

    const hint =
      this.engagedTo !== null
        ? `${this.engagedTo} said yes. The wedding morning is close.`
        : hintFor({
            hasRing,
            spouse: this.spouse,
            spousePoints: this.spouse && ctx ? ctx.friendship.pointsWith(this.spouse) : 0,
            bestName,
            bestStage,
            children: this.children.length,
          });

    const beat =
      this.spouse !== null && ctx ? householdBeat(this.spouse, day, partOfDay(ctx.clock().timeOfDay)) : '';
    const childLine =
      selectedFact?.kind === 'child'
        ? (children.find((child) => child.name === selectedFact.name)?.talkLine ?? '')
        : '';
    const statusLine = this.line || childLine || beat || hint;

    const { actions, footerNote } = this.actionsFor(selectedFact, ctx, day);

    return {
      open: this.panelOpen,
      villagers,
      spouse: this.spouse,
      children,
      hasRing,
      hint,
      line: this.line,
      gifts: ctx ? this.giftsCarried(ctx) : [],
      engagedTo: this.engagedTo,
      daysTogether: daysTogether(this.spouse === null ? null : this.weddingDay, day),
      keepsakes: this.keepsakes,
      statusWord,
      statusLine,
      plate,
      rows,
      actions,
      footerNote,
    };
  }

  serialize(): FamilySave {
    const affinity: Record<string, VillagerAffinity> = {};
    for (const [name, record] of this.affinity) affinity[name] = { ...record };
    return {
      v: 2,
      open: this.panelOpen,
      spouse: this.spouse,
      engagedTo: this.engagedTo,
      engagedDay: this.engagedDay,
      weddingDay: this.weddingDay,
      keepsakes: this.keepsakes,
      children: this.children.map((child) => ({ ...child })),
      affinity,
      selected: this.selected,
      lastHouseholdDay: this.lastHouseholdDay,
    };
  }

  load(saved: unknown): void {
    this.panelOpen = false;
    this.spouse = null;
    this.engagedTo = null;
    this.engagedDay = 0;
    this.weddingDay = 0;
    this.keepsakes = 0;
    this.children = [];
    this.affinity.clear();
    this.selected = null;
    this.line = '';
    this.lastHouseholdDay = 0;
    if (!saved || typeof saved !== 'object') return;
    const raw = saved as Record<string, unknown>;

    this.spouse = stringOrNull(raw.spouse);
    this.engagedTo = stringOrNull(raw.engagedTo);
    // A stale engagement beside a marriage is dropped: one promise at a time.
    if (this.spouse !== null && this.engagedTo === this.spouse) this.engagedTo = null;
    if (this.spouse !== null) {
      // Version 1 saves married without recording the day; the house counts
      // from the beginning of the save rather than from nothing.
      this.weddingDay = Math.max(1, Math.floor(numberOr(raw.weddingDay, 1)));
      this.engagedTo = null;
    } else if (this.engagedTo !== null) {
      this.engagedDay = Math.max(1, Math.floor(numberOr(raw.engagedDay, 1)));
    }
    this.keepsakes = Math.max(0, Math.floor(numberOr(raw.keepsakes, 0)));
    this.selected = stringOrNull(raw.selected);
    this.lastHouseholdDay = Math.max(0, Math.floor(numberOr(raw.lastHouseholdDay, 0)));

    if (Array.isArray(raw.children)) {
      for (const entry of raw.children.slice(0, MAX_SAVED_CHILDREN)) {
        if (!entry || typeof entry !== 'object') continue;
        const child = entry as Record<string, unknown>;
        const name = stringOrNull(child.name);
        if (!name) continue;
        if (this.children.some((existing) => existing.name === name)) continue;
        this.children.push({
          name,
          birthDay: Math.max(0, Math.floor(numberOr(child.birthDay, 1))),
          affection: Math.max(0, Math.floor(numberOr(child.affection, 0))),
          seen: Math.max(0, Math.floor(numberOr(child.seen, 0))),
        });
      }
    }

    const affinity = raw.affinity;
    if (affinity && typeof affinity === 'object') {
      for (const [name, value] of Object.entries(affinity as Record<string, unknown>)) {
        if (this.affinity.size >= MAX_SAVED_VILLAGERS) break;
        const key = name.trim();
        if (!key || !value || typeof value !== 'object') continue;
        const record = value as Record<string, unknown>;
        this.affinity.set(key, {
          talks: Math.max(0, Math.floor(numberOr(record.talks, 0))),
          gifts: Math.max(0, Math.floor(numberOr(record.gifts, 0))),
          meals: Math.max(0, Math.floor(numberOr(record.meals, 0))),
          lastTalkDay: Math.max(0, Math.floor(numberOr(record.lastTalkDay, 0))),
          lastGiftDay: Math.max(0, Math.floor(numberOr(record.lastGiftDay, 0))),
          lastMealDay: Math.max(0, Math.floor(numberOr(record.lastMealDay, 0))),
        });
      }
    }
  }

  dispose(): void {
    this.ctx?.removeInteractable(HEARTH_ID);
    this.ctx = null;
    this.panelOpen = false;
  }

  // --- Commands ------------------------------------------------------------

  private openPanel(ctx: GameplayContext): boolean {
    if (!this.panelOpen) {
      this.panelOpen = true;
      ctx.refreshUi();
    }
    return true;
  }

  private closePanel(ctx: GameplayContext): boolean {
    if (this.panelOpen) {
      this.panelOpen = false;
      ctx.refreshUi();
    }
    return true;
  }

  private select(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    if (!name) return false;
    const known =
      name === this.spouse ||
      name === this.engagedTo ||
      this.children.some((child) => child.name === name) ||
      this.isVillager(name, ctx);
    if (!known) return false;
    this.selected = name;
    ctx.refreshUi();
    return true;
  }

  private talk(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    if (!name || !this.isVillager(name, ctx)) return false;
    const record = this.affinityFor(name);
    const today = ctx.clock().day;
    // One real conversation a day: repeat clicks hear a kind refusal instead
    // of farming points. There is no penalty for the days that pass between.
    if (record.lastTalkDay === today) {
      this.line = `${name} smiles warmly. You have already spoken today — tomorrow there will be more to say.`;
      ctx.refreshUi();
      return true;
    }
    ctx.friendship.gift(name, TALK_CREDIT_ITEM, TALK_POINTS);
    record.talks += 1;
    record.lastTalkDay = today;
    this.line = talkLine(name, record.talks);
    ctx.refreshUi();
    return true;
  }

  private gift(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    const itemId = itemOf(payload);
    if (!name || !itemId || !this.isVillager(name, ctx)) return false;
    const itemName = ITEM_DEFS[itemId]?.name ?? itemId;
    if (!FriendshipSystem.isGift(itemId)) {
      this.line = `${name} would not know what to do with a ${itemName}.`;
      ctx.refreshUi();
      return true;
    }
    if (!ctx.inventory.has(itemId)) {
      this.line = `There is no ${itemName} in the pack.`;
      ctx.refreshUi();
      return true;
    }
    const record = this.affinityFor(name);
    const today = ctx.clock().day;
    // One gift a day carries the weight: a second is held kindly and costs
    // nothing, so an ordinary day is enough and a pile of flowers is not needed.
    if (record.lastGiftDay === today) {
      this.line = `${name} is still holding the last thing you gave them. Tomorrow there will be room for another.`;
      ctx.refreshUi();
      return true;
    }
    const points = friendshipPoints(name, itemId);
    record.gifts += 1;
    record.lastGiftDay = today;
    ctx.friendship.gift(name, itemId, points);
    ctx.inventory.remove(itemId, 1);
    this.line = giftLine(name, itemName, points);
    ctx.refreshUi();
    return true;
  }

  private share(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    const itemId = itemOf(payload);
    if (!name || !itemId || !this.isVillager(name, ctx)) return false;
    const itemName = ITEM_DEFS[itemId]?.name ?? itemId;
    if (!isMeal(itemId)) {
      this.line = `${name} would not sit down to a ${itemName}.`;
      ctx.refreshUi();
      return true;
    }
    if (!ctx.inventory.has(itemId)) {
      this.line = `There is no ${itemName} in the pack.`;
      ctx.refreshUi();
      return true;
    }
    const record = this.affinityFor(name);
    const today = ctx.clock().day;
    if (record.lastMealDay === today) {
      this.line = `You have already shared a meal with ${name} today. There will be another tomorrow.`;
      ctx.refreshUi();
      return true;
    }
    ctx.friendship.gift(name, TALK_CREDIT_ITEM, MEAL_POINTS);
    ctx.inventory.remove(itemId, 1);
    record.meals += 1;
    record.lastMealDay = today;
    this.line = mealLine(name, itemName, record.meals);
    ctx.refreshUi();
    return true;
  }

  private propose(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    if (!name || !this.isVillager(name, ctx)) return false;
    const day = ctx.clock().day;
    const points = ctx.friendship.pointsWith(name);
    if (this.spouse !== null) {
      this.line = `You are already married to ${this.spouse}.`;
    } else if (this.engagedTo !== null) {
      this.line = `You have already said yes to ${this.engagedTo}.`;
    } else if (!ctx.inventory.has('ring')) {
      this.line = 'You have no ring to offer.';
    } else {
      const reason = refusalReason(name, points);
      if (reason) {
        // A not yet is an answer, not a failure: the ring stays in the cloth,
        // the regard stays where it was, and the question may be asked again.
        this.line = reason;
      } else {
        ctx.inventory.remove('ring', 1);
        this.engagedTo = name;
        this.engagedDay = day;
        this.line = `${name} turns the ring once, and says yes.`;
        ctx.toast(`${name} said yes. The wedding morning is close.`, 'success');
      }
    }
    ctx.refreshUi();
    return true;
  }

  private child(ctx: GameplayContext): boolean {
    const spouse = this.spouse;
    if (spouse === null) {
      this.line = 'There is no one to raise a child with yet.';
      ctx.refreshUi();
      return true;
    }
    const day = ctx.clock().day;
    const points = ctx.friendship.pointsWith(spouse);
    if (!canWelcomeChild(true, points, this.lastBirthDay(), this.children.length, day)) {
      this.line =
        this.children.length >= MAX_CHILDREN
          ? 'The house is full, and the evenings are loud enough.'
          : `${spouse} would like more days like these first.`;
      ctx.refreshUi();
      return true;
    }
    const name = this.nameForChild(ctx.rng.fork(this.children.length + 1));
    this.children.push({ name, birthDay: day, affection: 0, seen: 0 });
    this.line = `${name} arrives, small and certain, and the house changes shape around them.`;
    ctx.toast(`${name} is born.`, 'success');
    ctx.refreshUi();
    return true;
  }

  private play(payload: unknown, ctx: GameplayContext): boolean {
    const wanted = nameOf(payload);
    const child = wanted ? this.children.find((entry) => entry.name === wanted) : this.children[0];
    if (!child) {
      this.line = 'There is no child here to play with.';
      ctx.refreshUi();
      return true;
    }
    child.affection += 1;
    const stage = childStageFor(ageOf(child.birthDay, ctx.clock().day));
    this.line = childTalk(child.name, stage, child.affection - 1);
    ctx.refreshUi();
    return true;
  }

  private keep(payload: unknown, ctx: GameplayContext): boolean {
    const name = this.spouse;
    if (name === null) {
      this.line = 'The keepsake has no shelf yet. That comes with a marriage.';
      ctx.refreshUi();
      return true;
    }
    const itemId = itemOf(payload) ?? 'keepsake';
    if (itemId !== 'keepsake') {
      this.line = 'Only a keepsake goes on that shelf.';
      ctx.refreshUi();
      return true;
    }
    if (!ctx.inventory.has('keepsake')) {
      this.line = 'There is no keepsake in the pack.';
      ctx.refreshUi();
      return true;
    }
    ctx.inventory.remove('keepsake', 1);
    this.keepsakes += 1;
    this.line = keepsakeLine(name, this.keepsakes);
    ctx.toast('The keepsake goes on the shelf by the door.', 'success');
    ctx.refreshUi();
    return true;
  }

  private household(ctx: GameplayContext): boolean {
    const name = this.spouse;
    if (name === null) {
      this.line = 'There is no household yet.';
      ctx.refreshUi();
      return true;
    }
    const clock = ctx.clock();
    if (this.lastHouseholdDay === clock.day) {
      this.line = `You have already sat a while with ${name} today. The day keeps its own pace.`;
      ctx.refreshUi();
      return true;
    }
    this.lastHouseholdDay = clock.day;
    ctx.friendship.gift(name, TALK_CREDIT_ITEM, HOUSEHOLD_POINTS);
    this.line = householdBeat(name, clock.day, partOfDay(clock.timeOfDay));
    ctx.refreshUi();
    return true;
  }

  // --- Helpers -------------------------------------------------------------

  private advanceDay(ctx: GameplayContext, day: number): void {
    // A new day puts yesterday's last words to rest, so the panel opens on this
    // day's household beat instead of an old line.
    this.line = '';
    this.catchUpWedding(ctx, day, true);
    this.announceChildren(ctx, day);
  }

  private catchUpWedding(ctx: GameplayContext, day: number, announce: boolean): void {
    const name = this.engagedTo;
    if (name === null) return;
    if (day < this.engagedDay + ENGAGEMENT_DAYS) return;
    this.spouse = name;
    this.weddingDay = day;
    this.engagedTo = null;
    this.engagedDay = 0;
    this.line = `${name} and you are married. The house has two names on it now.`;
    if (announce) ctx.toast(`${name} and you are married.`, 'success');
  }

  private announceChildren(ctx: GameplayContext, day: number): void {
    for (const child of this.children) {
      const reached = milestoneIndex(ageOf(child.birthDay, day));
      if (reached <= child.seen) continue;
      for (let index = child.seen; index < reached; index += 1) {
        const milestone = MILESTONES[index];
        if (milestone) ctx.toast(`${child.name} ${milestone.label}.`, 'success');
      }
      child.seen = reached;
    }
  }

  private actionsFor(
    fact: RowFact | null,
    ctx: GameplayContext | null,
    day: number,
  ): { actions: FamilyActionView[]; footerNote: string } {
    const actions: FamilyActionView[] = [];
    if (!fact) {
      return { actions, footerNote: 'The village is quiet today.' };
    }
    if (fact.kind === 'child') {
      actions.push({ command: 'play', label: `Play with ${fact.name}`, payload: { name: fact.name }, tone: 'primary' });
      return { actions, footerNote: '' };
    }
    if (!ctx) {
      return { actions, footerNote: 'The village is quiet today.' };
    }

    const points = ctx.friendship.pointsWith(fact.name);
    const hasRing = ctx.inventory.has('ring');
    const promised = this.spouse !== null || this.engagedTo !== null;

    // One primary: the biggest move the day offers this person.
    if (fact.kind === 'neighbour' && canOfferRing(points, hasRing, promised)) {
      actions.push({ command: 'propose', label: 'Offer the ring', payload: { name: fact.name }, tone: 'primary' });
    } else if (fact.kind === 'partner' && ctx.inventory.has('keepsake')) {
      actions.push({
        command: 'keep',
        label: 'Set the keepsake on the shelf',
        payload: { itemId: 'keepsake' },
        tone: 'primary',
      });
    } else {
      const meal = this.bestMeal(ctx, fact.name, day);
      const gift = meal ? null : this.bestGift(ctx, fact.name, day);
      if (meal) {
        actions.push({
          command: 'share',
          label: `Share the ${ITEM_DEFS[meal]?.name ?? meal}`,
          payload: { name: fact.name, itemId: meal },
          tone: 'primary',
        });
      } else if (gift) {
        actions.push({
          command: 'gift',
          label: `Give the ${ITEM_DEFS[gift]?.name ?? gift}`,
          payload: { name: fact.name, itemId: gift },
          tone: 'primary',
        });
      }
    }

    // One quiet: the everyday act, or the household's own small moment.
    if (fact.kind === 'partner') {
      const householdReady = canWelcomeChild(true, points, this.lastBirthDay(), this.children.length, day);
      actions.push(
        householdReady
          ? { command: 'child', label: 'Welcome a child', payload: {}, tone: 'quiet' }
          : { command: 'household', label: 'Sit a while', payload: {}, tone: 'quiet' },
      );
    } else {
      actions.push({ command: 'talk', label: 'Talk', payload: { name: fact.name }, tone: 'quiet' });
    }
    return { actions, footerNote: '' };
  }

  /** A cooked dish is the warmer thing to set down, so it is offered first. */
  private bestMeal(ctx: GameplayContext, name: string, day: number): string | null {
    const record = this.affinity.get(name);
    if (record && record.lastMealDay === day) return null;
    let fallback: string | null = null;
    for (const id of Object.keys(ITEM_DEFS)) {
      if (!isMeal(id) || !ctx.inventory.has(id)) continue;
      if (id.startsWith('dish-')) return id;
      if (fallback === null) fallback = id;
    }
    return fallback;
  }

  /** The carried gift this villager would actually like best. */
  private bestGift(ctx: GameplayContext, name: string, day: number): string | null {
    const record = this.affinity.get(name);
    if (record && record.lastGiftDay === day) return null;
    let best: string | null = null;
    let bestPoints = 0;
    for (const id of GIFTABLE_IDS) {
      if (!ctx.inventory.has(id)) continue;
      const points = friendshipPoints(name, id);
      if (points > bestPoints) {
        bestPoints = points;
        best = id;
      }
    }
    return best;
  }

  private giftsCarried(ctx: GameplayContext): FamilyGiftView[] {
    return GIFTABLE_IDS.filter((id) => ctx.inventory.has(id)).map((id) => ({
      id,
      name: ITEM_DEFS[id]?.name ?? id,
      count: ctx.inventory.count(id),
    }));
  }

  private resolveSelected(facts: readonly RowFact[]): string | null {
    if (this.selected !== null && facts.some((fact) => fact.name === this.selected)) return this.selected;
    const promised = facts.find((fact) => fact.kind === 'partner' || fact.kind === 'engaged');
    if (promised) return promised.name;
    const child = facts.find((fact) => fact.kind === 'child');
    if (child) return child.name;
    let best: RowFact | null = null;
    for (const fact of facts) {
      if (fact.kind === 'neighbour' && (best === null || fact.points > best.points)) best = fact;
    }
    return best?.name ?? null;
  }

  private lastBirthDay(): number | null {
    let last: number | null = null;
    for (const child of this.children) if (last === null || child.birthDay > last) last = child.birthDay;
    return last;
  }

  private nameForChild(rng: Rng): string {
    return childName(rng, this.children.map((child) => child.name));
  }

  private isVillager(name: string, ctx: GameplayContext): boolean {
    // A child of the house is greeted at the yard, never courted or gifted as a
    // villager, even though the world mirror keeps them on the same roster.
    if (this.children.some((child) => child.name === name)) return false;
    return ctx.villagers().some((villager) => villager.name === name);
  }

  private affinityFor(name: string): VillagerAffinity {
    let record = this.affinity.get(name);
    if (!record) {
      record = { talks: 0, gifts: 0, meals: 0, lastTalkDay: 0, lastGiftDay: 0, lastMealDay: 0 };
      this.affinity.set(name, record);
    }
    return record;
  }
}
