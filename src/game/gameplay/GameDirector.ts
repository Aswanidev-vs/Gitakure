import type { ActionResult, GoalState, WorldChange } from '@/types/gameplay';

// Owns the one current intention and the consequences of the verbs that advance
// it. Deliberately free of Three.js and DOM: the engine applies the world
// changes it returns, and the bridge publishes the snapshot it returns.

export type DailyActivity =
  | 'talked'
  | 'gifted'
  | 'fished'
  | 'harvested'
  | 'cooked'
  | 'shared'
  | 'lanterns'
  | 'bellRung'
  | 'paddled';

export type DayJournal = Record<DailyActivity, number>;

export type ShrineBlessingId = 'calm-waters' | 'light-step' | 'sunlit-earth' | 'artisan-hands';

export interface ShrineBlessing {
  id: ShrineBlessingId;
  title: string;
  description: string;
  day: number;
}

export const SHRINE_BLESSINGS: Readonly<Record<ShrineBlessingId, Omit<ShrineBlessing, 'day'>>> = {
  'light-step': {
    id: 'light-step',
    title: 'Monsoon Breeze',
    description: 'Your stride feels light — running and swimming tire you more slowly today.',
  },
  'calm-waters': {
    id: 'calm-waters',
    title: "River's Favor",
    description: 'Quiet poise settles in — your stamina returns faster whenever you pause or walk.',
  },
  'sunlit-earth': {
    id: 'sunlit-earth',
    title: 'Sunlit Harvest',
    description: 'Every warm meal, cup of tea, and snack restores a little more strength today.',
  },
  'artisan-hands': {
    id: 'artisan-hands',
    title: "Artisan's Spark",
    description: 'Villagers feel the warmth of your company — gifts land with extra heart today.',
  },
};

export function emptyDayJournal(): DayJournal {
  return {
    talked: 0,
    gifted: 0,
    fished: 0,
    harvested: 0,
    cooked: 0,
    shared: 0,
    lanterns: 0,
    bellRung: 0,
    paddled: 0,
  };
}

/** Compose a warm, grounded closing sentence from the real verbs done today. */
export function composeDaySummary(day: number, log: DayJournal, season?: string): string {
  const parts: string[] = [];
  if (log.talked > 0) parts.push(`spoke with ${log.talked === 1 ? 'a neighbor' : `${log.talked} neighbors`}`);
  if (log.gifted > 0) parts.push(`offered ${log.gifted === 1 ? 'a gift' : `${log.gifted} gifts`}`);
  if (log.fished > 0) parts.push(`spent time fishing`);
  if (log.harvested > 0) parts.push(`tended the terraces`);
  if (log.cooked > 0) parts.push(`cooked by the fire`);
  if (log.shared > 0) parts.push(`shared a warm meal`);
  if (log.lanterns > 0) parts.push(`set ${log.lanterns === 1 ? 'a lantern' : `${log.lanterns} lanterns`} on the water`);
  if (log.paddled > 0) parts.push(`paddled the river`);
  if (log.bellRung > 0) parts.push(`rang the shrine bell`);

  const seasonWord = season ? `${season.toLowerCase()} ` : '';
  if (parts.length === 0) {
    return `Day ${day} — a quiet ${seasonWord}day of unhurried wandering.`;
  }
  const list =
    parts.length === 1
      ? parts[0]!
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`;
  return `Day ${day} — you ${list}.`;
}

export interface DirectorSnapshot {
  goal: GoalState | null;
  recentAction: ActionResult | null;
  daySummary: string | null;
  unlocks: string[];
  worldChanges: WorldChange[];
  blessing: ShrineBlessing | null;
  dayLog: DayJournal;
}

interface GoalDefinition {
  title: string;
  hint: string;
  target: number;
  placeId?: string;
  villagerId?: string;
}

type SeasonalVerb = 'gather' | 'deliver' | 'talk' | 'inspect' | 'rest';

interface SeasonalDefinition {
  title: string;
  hint: string;
  target: number;
  verb: SeasonalVerb;
  item?: string;
  placeId?: string;
  villagerId?: string;
  summary: string;
  completionText: string;
}

const GOALS: Record<string, GoalDefinition> = {
  'devan-seed': {
    title: 'Paddy seed for Devan',
    hint: 'Find Devan by the terraces and ask what he needs.',
    target: 2,
    placeId: 'paddy',
    villagerId: 'Devan',
  },
  rest: {
    title: 'End the day by the fire',
    hint: 'Sit by the village campfire when you are ready to rest.',
    target: 1,
    placeId: 'campfire',
  },
  'check-beds': {
    title: "See Devan's new beds",
    hint: 'The seeded beds are beside Devan’s field. Look how the seed is taking root.',
    target: 1,
    placeId: 'paddy',
    villagerId: 'Devan',
  },
  'cat-fish': {
    title: 'A fish for the cat',
    hint: 'The bench cat has been hopeful lately. Catch a fish by the river and feed it to her.',
    target: 1,
    placeId: 'bench',
    villagerId: 'Cat',
  },
};

const SEASONAL_ERRAND_ID = 'seasonal-errand';
const NEIGHBOR_FAVOR_ID = 'neighbor-favor';

/** Recurring-cycle goals a season change may gently replace. Main-chain goals
 * (devan-seed, check-beds) are never interrupted. */
const RECURRING_GOAL_IDS = new Set(['cat-fish', 'rest', NEIGHBOR_FAVOR_ID]);

/** Gentle, fully ignorable neighbor favors that rotate once the seasonal
 * errand has been completed. Each uses a verb the game already wires. */
export type NeighborFavorVerb = 'deliver' | 'lantern';

export interface NeighborFavorDefinition {
  title: string;
  hint: string;
  verb: NeighborFavorVerb;
  item?: string;
  villagerId?: string;
  summary: string;
  completionText: string;
}

export const NEIGHBOR_FAVORS: readonly NeighborFavorDefinition[] = [
  {
    title: 'Tea for Hiroshi',
    hint: 'Hiroshi is fond of green tea from the terraces. Bring him a pouch when you pass the bridge.',
    verb: 'deliver',
    item: 'tea',
    villagerId: 'Hiroshi',
    summary: 'Hiroshi cradled the tea leaves and promised to brew them slowly by the window.',
    completionText: 'Hiroshi: “Ah, the good leaves. I will brew this slowly and think of the terraces.”',
  },
  {
    title: 'Mushrooms for Yuki',
    hint: 'Yuki keeps the tea house and loves forest mushrooms for her pot. A handful would brighten her afternoon.',
    verb: 'deliver',
    item: 'mushroom',
    villagerId: 'Yuki',
    summary: 'Yuki set the mushrooms beside her pot and hummed an old kitchen song.',
    completionText: 'Yuki: “Earthy and fresh — these will make a fine pot of soup. Thank you, dear.”',
  },
  {
    title: 'A flower for Aoi',
    hint: 'Aoi tends the village flower garden. Bring her a blossom from the meadows to brighten the shrine path.',
    verb: 'deliver',
    item: 'flower',
    villagerId: 'Aoi',
    summary: 'Aoi tucked the flower behind the garden gate post, where everyone could see it.',
    completionText: 'Aoi: “It matches the garden gate perfectly. I will keep it by the lantern tonight.”',
  },
  {
    title: 'Citrus for Haru',
    hint: 'Haru has been eyeing the orchard fruit all morning. Bring the child a sweet citrus.',
    verb: 'deliver',
    item: 'orange',
    villagerId: 'Haru',
    summary: 'Haru peeled the citrus in one long spiral and laughed at the sunlight.',
    completionText: 'Haru: “Citrus! You remembered! It smells like a sunny afternoon.”',
  },
  {
    title: 'A lantern for the river',
    hint: 'When the day feels quiet, set a paper lantern adrift on the river from the bank near the bench or the bridge.',
    verb: 'lantern',
    summary: 'A paper lantern drifted out on the current, carrying a small warm light downstream.',
    completionText: 'You set a paper lantern adrift. It turns slowly on the current, glowing softly against the water.',
  },
];

/** One seasonal errand per season, completed only with verbs Game already wires. */
const SEASONAL_GOALS: Record<string, SeasonalDefinition> = {
  spring: {
    title: 'Spring sowing',
    hint: 'Gather 2 packets of seed_rice from the market stall for spring sowing.',
    target: 2,
    verb: 'gather',
    item: 'seed_rice',
    summary: 'Spring sowing is done. The valley smells of damp earth and fresh seed.',
    completionText: 'Two packets of seed are gathered for the spring beds.',
  },
  summer: {
    title: 'A summer fish for the cat',
    hint: 'Catch a fish by the river and give it to the bench cat while the days are long.',
    target: 1,
    verb: 'deliver',
    item: 'fish',
    placeId: 'bench',
    villagerId: 'Cat',
    summary: 'The cat has eaten in the long summer light, and pads closer than usual.',
    completionText: 'The cat accepts the summer fish with great seriousness.',
  },
  monsoon: {
    title: 'Devan’s monsoon rush',
    hint: 'Rain is close. Talk to Devan by the terraces about the coming monsoon.',
    target: 1,
    verb: 'talk',
    placeId: 'paddy',
    villagerId: 'Devan',
    summary: 'Devan is watching the monsoon clouds gather over the terraces, ready for the rain.',
    completionText: 'Devan: “Rain by evening, I reckon. The beds will drink well tonight.”',
  },
  autumn: {
    title: 'Checking the autumn beds',
    hint: 'Inspect Devan’s beds and see how the crop stands in autumn.',
    target: 1,
    verb: 'inspect',
    placeId: 'paddy',
    villagerId: 'Devan',
    summary: 'The beds stand tall in autumn. Devan says the harvest is coming along well.',
    completionText: 'The crop stands heavy in the autumn light. Devan nods, satisfied.',
  },
  winter: {
    title: 'Winter by the fire',
    hint: 'Rest at the village campfire and let the cold day close gently.',
    target: 1,
    verb: 'rest',
    placeId: 'campfire',
    summary: 'Winter settles over the valley. The fire is warm, and home is closer than it feels.',
    completionText: 'You wake to frost on the roofs. The valley is one winter day older.',
  },
};

function normalizeSeason(season: string | undefined): string | null {
  const normalized = season?.trim().toLowerCase();
  return normalized ? normalized : null;
}

const BEDS: WorldChange = {
  id: 'devan-beds',
  kind: 'plantBed',
  label: 'Seeded beds beside Devan’s paddy field',
  at: { x: -10, z: -14 },
};

export interface SavedDirector {
  day: number;
  talkedToDevan: boolean;
  gatheredSeed: number;
  bedsSeen?: boolean;
  /** Last season seen via syncDay; absent on saves from before seasonal intentions. */
  season?: string;
  /** Season string whose errand was last completed, so reloads do not re-offer it. */
  seasonalDoneFor?: string;
  goal: GoalState | null;
  recentAction: ActionResult | null;
  daySummary: string | null;
  unlocks: string[];
  worldChanges: WorldChange[];
  dayLog?: Partial<DayJournal>;
  blessing?: ShrineBlessing | null;
  /** Index into NEIGHBOR_FAVORS for the next rotating favor; optional for old saves. */
  favorIndex?: number;
}

export class GameDirector {
  private day = 1;
  private talkedToDevan = false;
  private gatheredSeed = 0;
  private bedsSeen = false;
  private goal: GoalState | null = null;
  private recentAction: ActionResult | null = null;
  private daySummary: string | null = null;
  private readonly unlocks = new Set<string>();
  private readonly worldChanges = new Map<string, WorldChange>();
  private lastSeason: string | null = null;
  private seasonalDoneFor: string | null = null;
  /** Season the active seasonal-errand belongs to (it may outlive a season turn). */
  private seasonalSeason: string | null = null;
  private dayLog: DayJournal = emptyDayJournal();
  private blessing: ShrineBlessing | null = null;
  private favorIndex = 0;

  constructor() {
    this.activate('devan-seed');
  }

  /** Back to the first morning (New Journey on a built world). */
  reset(): void {
    this.day = 1;
    this.talkedToDevan = false;
    this.gatheredSeed = 0;
    this.bedsSeen = false;
    this.lastSeason = null;
    this.seasonalDoneFor = null;
    this.seasonalSeason = null;
    this.recentAction = null;
    this.daySummary = null;
    this.dayLog = emptyDayJournal();
    this.blessing = null;
    this.favorIndex = 0;
    this.unlocks.clear();
    this.worldChanges.clear();
    this.activate('devan-seed');
  }

  /** Record a peaceful verb performed today for the poetic day-end summary. */
  recordActivity(kind: DailyActivity, count = 1): void {
    this.dayLog[kind] = (this.dayLog[kind] ?? 0) + Math.max(1, count);
  }

  /** Build the closing journal line from today's actual activities. */
  buildDaySummary(season?: string, blessing?: ShrineBlessing | null): string {
    const body = composeDaySummary(this.day, this.dayLog, season ?? this.lastSeason ?? undefined);
    const active = blessing === undefined ? this.activeBlessing : blessing;
    return active ? `${body} ${active.title} walked with you.` : body;
  }

  /** Backwards-compatible alias for the personal summary used by restAtCampfire. */
  buildPersonalSummary(): string {
    return this.buildDaySummary();
  }

  /** Grant today's quiet shrine blessing (replaces any older blessing). */
  setBlessing(id: ShrineBlessingId): ShrineBlessing {
    const def = SHRINE_BLESSINGS[id];
    this.blessing = { ...def, day: this.day };
    return { ...this.blessing };
  }

  get activeBlessing(): ShrineBlessing | null {
    return this.blessing && this.blessing.day === this.day ? { ...this.blessing } : null;
  }

  /** Reset daily ledger & expired blessing when a fresh morning begins. */
  resetDayLog(): void {
    this.dayLog = emptyDayJournal();
    if (this.blessing && this.blessing.day !== this.day) this.blessing = null;
  }

  private activate(id: string): void {
    if (id !== SEASONAL_ERRAND_ID) this.seasonalSeason = null;
    const def = GOALS[id];
    if (!def) {
      this.goal = null;
      return;
    }
    this.goal = {
      id,
      title: def.title,
      hint: def.hint,
      progress: 0,
      target: def.target,
      status: 'active',
      placeId: def.placeId,
      villagerId: def.villagerId,
    };
  }

  private activateSeasonal(season: string): boolean {
    const def = SEASONAL_GOALS[season];
    if (!def) return false;
    this.seasonalSeason = season;
    this.goal = {
      id: SEASONAL_ERRAND_ID,
      title: def.title,
      hint: def.hint,
      progress: 0,
      target: def.target,
      status: 'active',
      placeId: def.placeId,
      villagerId: def.villagerId,
    };
    return true;
  }

  private activateFavor(): boolean {
    const def = NEIGHBOR_FAVORS[this.favorIndex % NEIGHBOR_FAVORS.length];
    if (!def) return false;
    this.goal = {
      id: NEIGHBOR_FAVOR_ID,
      title: def.title,
      hint: def.hint,
      progress: 0,
      target: 1,
      status: 'active',
      villagerId: def.villagerId,
    };
    return true;
  }

  /** The favor definition behind the active neighbor favor, recovered by title after a load. */
  private activeFavor(): NeighborFavorDefinition | null {
    const goal = this.goal;
    if (!goal || goal.id !== NEIGHBOR_FAVOR_ID) return null;
    return (
      NEIGHBOR_FAVORS.find((def) => def.title === goal.title) ??
      NEIGHBOR_FAVORS[this.favorIndex % NEIGHBOR_FAVORS.length] ??
      null
    );
  }

  private completeFavor(result: ActionResult, def: NeighborFavorDefinition): void {
    if (!this.goal) return;
    this.goal.status = 'complete';
    this.goal.progress = 1;
    this.favorIndex = (this.favorIndex + 1) % NEIGHBOR_FAVORS.length;
    this.daySummary = `Day ${this.day} — ${def.summary}`;
    result.success = true;
    result.text = def.completionText;
    result.changed.push('goal', 'daySummary');
    result.nextGoalId = 'rest';
    this.activate('rest');
  }

  private seasonByTitle(title: string): string | null {
    for (const [season, def] of Object.entries(SEASONAL_GOALS)) {
      if (def.title === title) return season;
    }
    return null;
  }

  /** The seasonal definition behind the active errand, recovered after a load
   * (a restored goal carries its title, but not the season that offered it). */
  private activeSeasonal(): { season: string; def: SeasonalDefinition } | null {
    const goal = this.goal;
    if (!goal || goal.id !== SEASONAL_ERRAND_ID) return null;
    if (this.seasonalSeason && SEASONAL_GOALS[this.seasonalSeason]) {
      return { season: this.seasonalSeason, def: SEASONAL_GOALS[this.seasonalSeason] };
    }
    const byTitle = this.seasonByTitle(goal.title);
    if (byTitle) return { season: byTitle, def: SEASONAL_GOALS[byTitle]! };
    if (this.lastSeason && SEASONAL_GOALS[this.lastSeason]) {
      return { season: this.lastSeason, def: SEASONAL_GOALS[this.lastSeason] };
    }
    return null;
  }

  private completeSeasonal(result: ActionResult, season: string, def: SeasonalDefinition): void {
    if (!this.goal) return;
    this.goal.status = 'complete';
    this.goal.progress = def.target;
    this.seasonalDoneFor = season;
    this.seasonalSeason = null;
    this.daySummary = `Day ${this.day} — ${def.summary}`;
    result.success = true;
    result.text = def.completionText;
    result.changed.push('goal', 'daySummary');
    result.nextGoalId = 'cat-fish';
    this.activate('cat-fish');
  }

  /** The current intention is a snapshot, never a live object the UI can mutate. */
  get currentGoal(): GoalState | null {
    return this.goal ? { ...this.goal } : null;
  }

  state(): DirectorSnapshot {
    return {
      goal: this.currentGoal,
      recentAction: this.recentAction ? { ...this.recentAction, changed: [...this.recentAction.changed] } : null,
      daySummary: this.daySummary,
      unlocks: [...this.unlocks],
      worldChanges: [...this.worldChanges.values()].map((change) => ({ ...change })),
      blessing: this.activeBlessing,
      dayLog: { ...this.dayLog },
    };
  }

  /**
   * Keep the summary's day label in step with the engine clock, and notice
   * season turns. The optional weather argument is accepted (and ignored for
   * now) so callers can pass the full world state. A first sighting counts as
   * a change from unknown: on a fresh game the opening devan-seed goal blocks
   * the offer, and seasonalDoneFor blocks re-offering after a reload.
   */
  syncDay(day: number, season?: string, _weather?: string): void {
    this.day = day;
    const normalized = normalizeSeason(season);
    if (!normalized) return;
    const changed = normalized !== this.lastSeason;
    this.lastSeason = normalized;
    if (!changed) return;
    if (this.seasonalDoneFor === normalized) return;
    if (!this.goal || !RECURRING_GOAL_IDS.has(this.goal.id)) return;
    this.activateSeasonal(normalized);
  }

  reportAction(action: string, payload: Record<string, unknown> = {}): ActionResult {
    const result: ActionResult = { action, success: false, text: '', changed: [] };
    const villagerId = payload.villagerId;

    // Seasonal errands reuse the wired verbs; a non-matching verb falls
    // through to the branches below (e.g. inspecting the beds for flavour).
    const seasonal = this.activeSeasonal();
    const seasonalMatches =
      seasonal !== null &&
      action === seasonal.def.verb &&
      ((seasonal.def.verb === 'gather' && payload.item === seasonal.def.item) ||
        (seasonal.def.verb === 'deliver' &&
          villagerId === seasonal.def.villagerId &&
          payload.item === seasonal.def.item) ||
        (seasonal.def.verb === 'talk' && villagerId === seasonal.def.villagerId) ||
        seasonal.def.verb === 'inspect' ||
        seasonal.def.verb === 'rest');

    // Optional neighbor favors: deliver a favorite thing, or set a lantern adrift.
    const favor = this.activeFavor();
    const favorMatches =
      favor !== null &&
      ((favor.verb === 'deliver' &&
        action === 'deliver' &&
        villagerId === favor.villagerId &&
        payload.item === favor.item) ||
        (favor.verb === 'lantern' && action === 'lantern'));

    if (seasonal && seasonalMatches) {
      if (seasonal.def.verb === 'gather' && this.goal && this.goal.progress < seasonal.def.target) {
        this.goal.progress++;
        if (this.goal.progress >= seasonal.def.target) {
          this.completeSeasonal(result, seasonal.season, seasonal.def);
        } else {
          result.success = true;
          result.text = `${seasonal.def.title} — ${this.goal.progress} of ${seasonal.def.target} gathered.`;
          result.changed.push('goal');
        }
      } else {
        this.completeSeasonal(result, seasonal.season, seasonal.def);
      }
    } else if (favor && favorMatches) {
      this.completeFavor(result, favor);
    } else if (action === 'talk' && villagerId === 'Devan' && this.goal?.id === 'devan-seed') {
      if (this.talkedToDevan) {
        result.text = 'Devan: “The beds are ready. Bring me the seed when you have it.”';
      } else {
        this.talkedToDevan = true;
        this.goal.hint = 'The market stall sells paddy seed. Bring Devan 2 packets.';
        result.text = 'Devan: “The rain comes by evening. Two packets of paddy seed would see the beds sown.”';
        result.changed.push('goal');
      }
      result.success = true;
    } else if (action === 'gather' && payload.item === 'seed_rice' && this.goal?.id === 'devan-seed') {
      if (this.gatheredSeed < GOALS['devan-seed']!.target) {
        this.gatheredSeed++;
        this.goal.progress = this.gatheredSeed;
        result.success = true;
        result.text = `Paddy seed ${this.gatheredSeed} of 2 gathered.`;
        result.changed.push('goal');
        if (this.gatheredSeed === 2) this.goal.hint = 'Return to Devan with the seed.';
      } else {
        result.text = 'You have enough seed for Devan already.';
      }
    } else if (action === 'deliver' && villagerId === 'Devan' && payload.item === 'seed_rice' && this.goal?.id === 'devan-seed') {
      if (!this.talkedToDevan) {
        result.text = 'Devan has not told you what he needs yet.';
      } else if (this.gatheredSeed < GOALS['devan-seed']!.target) {
        result.text = `You need ${GOALS['devan-seed']!.target - this.gatheredSeed} more packet(s) of paddy seed.`;
      } else {
        this.goal.status = 'complete';
        this.goal.progress = GOALS['devan-seed']!.target;
        this.worldChanges.set(BEDS.id, BEDS);
        this.unlocks.add('paddy-bed');
        this.daySummary = `Day ${this.day} — Devan’s beds are sown. The rain holds off until evening.`;
        result.success = true;
        result.text = 'Devan: “You came before the rain. Look — the beds are in.”';
        result.changed.push('goal', 'world', 'daySummary');
        result.nextGoalId = 'rest';
        this.activate('rest');
      }
    } else if (action === 'deliver' && villagerId === 'Cat' && payload.item === 'fish' && this.goal?.id === 'cat-fish') {
      this.goal.status = 'complete';
      this.daySummary = `Day ${this.day} — the cat has eaten, and pads closer than usual.`;
      result.success = true;
      result.text = 'The cat accepts the fish with great seriousness.';
      result.changed.push('goal', 'daySummary');
      // Once the seasonal errand has been completed, the quiet cycle opens a
      // rotating, fully ignorable neighbor favor before the evening rest.
      if (this.seasonalDoneFor !== null) {
        result.nextGoalId = NEIGHBOR_FAVOR_ID;
        this.activateFavor();
      } else {
        result.nextGoalId = 'rest';
        this.activate('rest');
      }
    } else if (action === 'rest' && this.goal?.id === 'rest') {
      // The engine already advanced the day before reporting; the summary
      // reads the synced day rather than counting its own clock.
      this.goal.status = 'complete';
      this.daySummary = `Day ${this.day} — the seed you carried is taking root beside the terraces.`;
      result.success = true;
      result.text = 'You wake to a softer light. The valley is one day older.';
      result.changed.push('goal', 'daySummary');
      result.nextGoalId = this.bedsSeen ? 'cat-fish' : 'check-beds';
      this.activate(result.nextGoalId);
    } else if (action === 'inspect') {
      if (this.goal?.id === 'check-beds') {
        this.goal.status = 'complete';
        this.daySummary = `Day ${this.day} — the seed took root. Devan says there will be rice by the monsoon.`;
        result.success = true;
        result.text = 'Tiny green shoots stand in rows. Devan says there will be rice by the monsoon.';
        result.changed.push('goal', 'daySummary');
        this.bedsSeen = true;
        // Gentle intentions keep arriving after the first day; ignoring any
        // of them is always allowed — the card simply waits.
        result.nextGoalId = 'cat-fish';
        this.activate('cat-fish');
      } else if (this.worldChanges.has(BEDS.id)) {
        result.success = true;
        result.text = 'The seedlings stand straight in the rain-soft soil.';
      } else {
        result.text = 'The terraces are quiet, waiting for seed.';
      }
    }

    this.recentAction = { ...result, changed: [...result.changed] };
    return result;
  }

  serialize(): SavedDirector {
    const snapshot = this.state();
    return {
      day: this.day,
      talkedToDevan: this.talkedToDevan,
      gatheredSeed: this.gatheredSeed,
      bedsSeen: this.bedsSeen,
      season: this.lastSeason ?? undefined,
      seasonalDoneFor: this.seasonalDoneFor ?? undefined,
      goal: snapshot.goal,
      recentAction: snapshot.recentAction,
      daySummary: snapshot.daySummary,
      unlocks: snapshot.unlocks,
      worldChanges: snapshot.worldChanges,
      dayLog: { ...this.dayLog },
      blessing: this.blessing ? { ...this.blessing } : null,
      favorIndex: this.favorIndex,
    };
  }

  load(saved: SavedDirector | null | undefined): void {
    if (!saved) return;
    this.day = saved.day ?? 1;
    this.talkedToDevan = saved.talkedToDevan === true;
    this.gatheredSeed = saved.gatheredSeed ?? 0;
    this.bedsSeen = saved.bedsSeen === true;
    this.lastSeason = normalizeSeason(saved.season);
    this.seasonalDoneFor = normalizeSeason(saved.seasonalDoneFor);
    this.goal = saved.goal ? { ...saved.goal } : null;
    this.seasonalSeason =
      this.goal?.id === SEASONAL_ERRAND_ID
        ? (this.seasonByTitle(this.goal.title) ?? this.lastSeason)
        : null;
    this.recentAction = saved.recentAction ? { ...saved.recentAction } : null;
    this.daySummary = saved.daySummary ?? null;
    this.dayLog = { ...emptyDayJournal(), ...(saved.dayLog ?? {}) };
    this.blessing =
      saved.blessing && SHRINE_BLESSINGS[saved.blessing.id]
        ? { ...SHRINE_BLESSINGS[saved.blessing.id], day: saved.blessing.day ?? this.day }
        : null;
    this.favorIndex =
      Number.isFinite(saved.favorIndex) && (saved.favorIndex ?? 0) >= 0
        ? Math.floor((saved.favorIndex as number) % NEIGHBOR_FAVORS.length)
        : 0;
    for (const unlock of saved.unlocks ?? []) this.unlocks.add(unlock);
    for (const change of saved.worldChanges ?? []) this.worldChanges.set(change.id, change);
  }
}
