// Family & relationships.
//
// The villagers keep their own daily routines already, so this module never
// moves or spawns them: it reads the roster, talks through the shared
// friendship ledger, and keeps the one thing the ledger cannot hold — who you
// married and which children are growing up in the house.
//
// Every progression rule below is a pure function with no scene dependency, so
// the thresholds, the milestone days and the naming can be read and tested
// without booting Three.js.

import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { ITEM_DEFS } from '@/game/systems/InventorySystem';
import { friendshipPoints } from '@/game/systems/VillagerPreferences';
import type { Rng } from '@/utils/rng';

// --- Tiers -----------------------------------------------------------------

export type FamilyTier = 'stranger' | 'acquaintance' | 'friend' | 'close' | 'partner';

/** Lowest points that reach each tier. Marriage is a separate, explicit step. */
export const TIERS: readonly { tier: FamilyTier; min: number; label: string }[] = [
  { tier: 'stranger', min: 0, label: 'Stranger' },
  { tier: 'acquaintance', min: 10, label: 'Acquaintance' },
  { tier: 'friend', min: 25, label: 'Friend' },
  { tier: 'close', min: 45, label: 'Close friend' },
  { tier: 'partner', min: 70, label: 'Partner' },
];

const TIER_ORDER: readonly FamilyTier[] = TIERS.map((row) => row.tier);

export const TALK_POINTS = 2;
export const PROPOSE_POINTS = 60;
export const CHILD_POINTS = 80;

export const HEARTH_ID = 'village-hearth';
export const HEARTH_LABEL = 'Visit the neighbours';
export const HEARTH_RADIUS = 1.6;

export function tierFor(points: number): FamilyTier {
  const safe = Number.isFinite(points) ? Math.max(0, points) : 0;
  let reached: FamilyTier = 'stranger';
  for (const row of TIERS) if (safe >= row.min) reached = row.tier;
  return reached;
}

export function tierLabel(tier: FamilyTier): string {
  return TIERS.find((row) => row.tier === tier)?.label ?? 'Stranger';
}

export function tierAtLeast(tier: FamilyTier, floor: FamilyTier): boolean {
  return TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(floor);
}

/** A ring, sixty shared points, no promise already made. */
export function canPropose(points: number, hasRing: boolean, married = false): boolean {
  if (married || !hasRing) return false;
  if (!Number.isFinite(points) || points < PROPOSE_POINTS) return false;
  return tierAtLeast(tierFor(points), 'close');
}

/** Children come after the marriage, and only once the days have piled up. */
export function canHaveChild(married: boolean, points: number): boolean {
  if (!married) return false;
  return Number.isFinite(points) && points >= CHILD_POINTS;
}

/** Days lived, clamped so a save from a different clock cannot go negative. */
export function ageOf(birthDay: number, currentDay: number): number {
  if (!Number.isFinite(birthDay) || !Number.isFinite(currentDay)) return 0;
  return Math.max(0, Math.floor(currentDay) - Math.floor(birthDay));
}

// --- Milestones ------------------------------------------------------------

export interface ChildMilestone {
  day: number;
  /** Completes "<name> ..." for the toast and the family tree. */
  label: string;
}

export const MILESTONES: readonly ChildMilestone[] = [
  { day: 1, label: 'takes a first step across the floor' },
  { day: 7, label: 'says your name back to you' },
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

export const PLAY_LINES: readonly string[] = [
  '{name} hands you a wet pebble and waits for you to admire it.',
  '{name} wants to be carried to the top of the slope and back down again.',
  '{name} has decided the broom is a boat, and you are the river.',
  '{name} falls asleep against your shoulder mid-sentence.',
];

export function playLine(name: string, affection: number): string {
  const step = Math.max(1, Math.floor(Number.isFinite(affection) ? affection : 1));
  return PLAY_LINES[(step - 1) % PLAY_LINES.length]!.replace('{name}', name);
}

// --- Hints -----------------------------------------------------------------

export interface HintInput {
  hasRing: boolean;
  spouse: string | null;
  spousePoints: number;
  bestName: string | null;
  bestTier: FamilyTier;
  children: number;
}

export function hintFor(input: HintInput): string {
  if (input.spouse === null) {
    if (input.hasRing && input.bestName && tierAtLeast(input.bestTier, 'close')) {
      return `You carry a ring. ${input.bestName} might say yes.`;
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
  tier: FamilyTier;
  canPropose: boolean;
  canChild: boolean;
}

export interface FamilyChildView {
  name: string;
  ageDays: number;
  milestone: string | null;
  affection: number;
}

export interface FamilyGiftView {
  id: string;
  name: string;
  count: number;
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
}

export function emptyFamilyUi(): FamilyUiState {
  return {
    open: false,
    villagers: [],
    spouse: null,
    children: [],
    hasRing: false,
    hint: hintFor({ hasRing: false, spouse: null, spousePoints: 0, bestName: null, bestTier: 'stranger', children: 0 }),
    line: '',
    gifts: [],
  };
}

// --- Internal state --------------------------------------------------------

interface VillagerAffinity {
  talks: number;
  gifts: number;
  lastTalkDay: number;
}

interface FamilyChild {
  name: string;
  birthDay: number;
  affection: number;
  /** Milestones already announced, so a toast fires once and never repeats. */
  seen: number;
}

interface FamilySave {
  v: 1;
  open: boolean;
  spouse: string | null;
  children: FamilyChild[];
  affinity: Record<string, VillagerAffinity>;
}

// The shared ledger only credits points through `gift`. A conversation is
// credited through the same call with a marker item that is never consumed —
// the ledger holds points, the inventory holds goods, and neither touches the
// other's list.
const TALK_CREDIT_ITEM = 'tea';

const GIFTABLE_IDS = ['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone'];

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

export class FamilySystem implements GameplayModule {
  readonly id = 'family';

  private ctx: GameplayContext | null = null;
  private panelOpen = false;
  private spouse: string | null = null;
  private children: FamilyChild[] = [];
  private affinity = new Map<string, VillagerAffinity>();
  private line = '';
  private lastDay = 1;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    this.lastDay = ctx.clock().day;
    // A save is loaded before init, so children return with their milestones
    // already counted: time away should not arrive as a burst of toasts.
    for (const child of this.children) {
      child.seen = Math.max(child.seen, milestoneIndex(ageOf(child.birthDay, this.lastDay)));
    }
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
    const day = ctx.clock().day;
    if (day === this.lastDay) return;
    this.lastDay = day;
    // The day itself changes what the panel shows (ages, milestones), so the
    // UI is republished even when no toast fired.
    this.announce(ctx, day);
    ctx.refreshUi();
  }

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    this.ctx = ctx;
    switch (command) {
      case 'open':
        return this.openPanel(ctx);
      case 'close':
      case 'close-panel':
        return this.closePanel(ctx);
      case 'talk':
        return this.talk(payload, ctx);
      case 'gift':
        return this.gift(payload, ctx);
      case 'propose':
        return this.propose(payload, ctx);
      case 'child':
        return this.child(ctx);
      case 'play':
        return this.play(payload, ctx);
      default:
        return false;
    }
  }

  ui(): FamilyUiState {
    const ctx = this.ctx;
    const day = ctx ? ctx.clock().day : this.lastDay;
    const hasRing = this.readHasRing(ctx);
    const gifts = ctx
      ? GIFTABLE_IDS.filter((id) => ctx.inventory.has(id)).map((id) => ({
        id,
        name: ITEM_DEFS[id]?.name ?? id,
        count: ctx.inventory.count(id),
      }))
      : [];

    const names = ctx ? ctx.villagers().map((villager) => villager.name) : [];
    let bestName: string | null = null;
    let bestTier: FamilyTier = 'stranger';
    let bestPoints = -1;
    const villagers: FamilyVillagerView[] = names.map((name) => {
      const points = ctx ? ctx.friendship.pointsWith(name) : 0;
      const tier = tierFor(points);
      if (points > bestPoints) {
        bestPoints = points;
        bestName = name;
        bestTier = tier;
      }
      return {
        name,
        points,
        tier,
        canPropose: canPropose(points, hasRing, this.spouse !== null),
        canChild: this.spouse === name && canHaveChild(true, points),
      };
    });

    const children: FamilyChildView[] = this.children.map((child) => {
      const ageDays = ageOf(child.birthDay, day);
      return { name: child.name, ageDays, milestone: milestoneLabel(ageDays), affection: child.affection };
    });

    return {
      open: this.panelOpen,
      villagers,
      spouse: this.spouse,
      children,
      hasRing,
      hint: hintFor({
        hasRing,
        spouse: this.spouse,
        spousePoints: this.spouse && ctx ? ctx.friendship.pointsWith(this.spouse) : 0,
        bestName,
        bestTier,
        children: this.children.length,
      }),
      line: this.line,
      gifts,
    };
  }

  serialize(): FamilySave {
    const affinity: Record<string, VillagerAffinity> = {};
    for (const [name, record] of this.affinity) affinity[name] = { ...record };
    return {
      v: 1,
      open: this.panelOpen,
      spouse: this.spouse,
      children: this.children.map((child) => ({ ...child })),
      affinity,
    };
  }

  load(saved: unknown): void {
    this.panelOpen = false;
    this.spouse = null;
    this.children = [];
    this.affinity.clear();
    this.line = '';
    if (!saved || typeof saved !== 'object') return;
    const raw = saved as Record<string, unknown>;

    this.spouse = stringOrNull(raw.spouse);

    if (Array.isArray(raw.children)) {
      for (const entry of raw.children.slice(0, 8)) {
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
        const key = name.trim();
        if (!key || !value || typeof value !== 'object') continue;
        const record = value as Record<string, unknown>;
        this.affinity.set(key, {
          talks: Math.max(0, Math.floor(numberOr(record.talks, 0))),
          gifts: Math.max(0, Math.floor(numberOr(record.gifts, 0))),
          lastTalkDay: Math.max(0, Math.floor(numberOr(record.lastTalkDay, 0))),
        });
      }
    }
  }

  dispose(): void {
    this.ctx?.removeInteractable(HEARTH_ID);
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

  private talk(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    if (!name || !this.isVillager(name, ctx)) return false;
    const record = this.affinityFor(name);
    const today = ctx.clock().day;
    // One real conversation a day: repeat clicks hear a kind refusal instead
    // of farming points (lastTalkDay was recorded but never checked before).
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
    const points = friendshipPoints(name, itemId);
    ctx.friendship.gift(name, itemId, points);
    ctx.inventory.remove(itemId, 1);
    this.affinityFor(name).gifts += 1;
    this.line = giftLine(name, itemName, points);
    ctx.refreshUi();
    return true;
  }

  private propose(payload: unknown, ctx: GameplayContext): boolean {
    const name = nameOf(payload);
    if (!name || !this.isVillager(name, ctx)) return false;
    const points = ctx.friendship.pointsWith(name);
    const hasRing = ctx.inventory.has('ring');
    if (this.spouse !== null) {
      this.line = `You have already promised yourself to ${this.spouse}.`;
    } else if (!hasRing) {
      this.line = 'You have no ring to offer.';
    } else if (!canPropose(points, hasRing, false)) {
      this.line = tierAtLeast(tierFor(points), 'close')
        ? `${name} is not ready to answer that yet.`
        : `${name} would hear that from a stranger.`;
    } else {
      ctx.inventory.remove('ring', 1);
      this.spouse = name;
      this.line = `${name} turns the ring once, and says yes.`;
      ctx.toast(`${name} and you are married.`, 'success');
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
    const points = ctx.friendship.pointsWith(spouse);
    if (!canHaveChild(true, points)) {
      this.line = `${spouse} would like more days like these first.`;
      ctx.refreshUi();
      return true;
    }
    const name = this.nameForChild(ctx.rng.fork(this.children.length + 1));
    this.children.push({ name, birthDay: ctx.clock().day, affection: 0, seen: 0 });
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
    this.line = playLine(child.name, child.affection);
    ctx.refreshUi();
    return true;
  }

  // --- Helpers -------------------------------------------------------------

  private announce(ctx: GameplayContext, day: number): boolean {
    let changed = false;
    for (const child of this.children) {
      const reached = milestoneIndex(ageOf(child.birthDay, day));
      if (reached <= child.seen) continue;
      for (let index = child.seen; index < reached; index += 1) {
        const milestone = MILESTONES[index];
        if (milestone) ctx.toast(`${child.name} ${milestone.label}.`, 'success');
      }
      child.seen = reached;
      changed = true;
    }
    return changed;
  }

  private nameForChild(rng: Rng): string {
    return childName(rng, this.children.map((child) => child.name));
  }

  private isVillager(name: string, ctx: GameplayContext): boolean {
    return ctx.villagers().some((villager) => villager.name === name);
  }

  private readHasRing(ctx: GameplayContext | null): boolean {
    return ctx ? ctx.inventory.has('ring') : false;
  }

  private affinityFor(name: string): VillagerAffinity {
    let record = this.affinity.get(name);
    if (!record) {
      record = { talks: 0, gifts: 0, lastTalkDay: 0 };
      this.affinity.set(name, record);
    }
    return record;
  }
}
