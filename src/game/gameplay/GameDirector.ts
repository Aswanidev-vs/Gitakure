import type { ActionResult, GoalState, WorldChange } from '@/types/gameplay';

// Owns the one current intention and the consequences of the verbs that advance
// it. Deliberately free of Three.js and DOM: the engine applies the world
// changes it returns, and the bridge publishes the snapshot it returns.

export interface DirectorSnapshot {
  goal: GoalState | null;
  recentAction: ActionResult | null;
  daySummary: string | null;
  unlocks: string[];
  worldChanges: WorldChange[];
}

interface GoalDefinition {
  title: string;
  hint: string;
  target: number;
  placeId?: string;
  villagerId?: string;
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
  goal: GoalState | null;
  recentAction: ActionResult | null;
  daySummary: string | null;
  unlocks: string[];
  worldChanges: WorldChange[];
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

  constructor() {
    this.activate('devan-seed');
  }

  /** Back to the first morning (New Journey on a built world). */
  reset(): void {
    this.day = 1;
    this.talkedToDevan = false;
    this.gatheredSeed = 0;
    this.bedsSeen = false;
    this.recentAction = null;
    this.daySummary = null;
    this.unlocks.clear();
    this.worldChanges.clear();
    this.activate('devan-seed');
  }

  private activate(id: string): void {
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
    };
  }

  /** Keep the summary's day label in step with the engine clock. */
  syncDay(day: number): void {
    this.day = day;
  }

  reportAction(action: string, payload: Record<string, unknown> = {}): ActionResult {
    const result: ActionResult = { action, success: false, text: '', changed: [] };
    const villagerId = payload.villagerId;

    if (action === 'talk' && villagerId === 'Devan' && this.goal?.id === 'devan-seed') {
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
      result.nextGoalId = 'rest';
      this.activate('rest');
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
      goal: snapshot.goal,
      recentAction: snapshot.recentAction,
      daySummary: snapshot.daySummary,
      unlocks: snapshot.unlocks,
      worldChanges: snapshot.worldChanges,
    };
  }

  load(saved: SavedDirector | null | undefined): void {
    if (!saved) return;
    this.day = saved.day ?? 1;
    this.talkedToDevan = saved.talkedToDevan === true;
    this.gatheredSeed = saved.gatheredSeed ?? 0;
    this.bedsSeen = saved.bedsSeen === true;
    this.goal = saved.goal ? { ...saved.goal } : null;
    this.recentAction = saved.recentAction ? { ...saved.recentAction } : null;
    this.daySummary = saved.daySummary ?? null;
    for (const unlock of saved.unlocks ?? []) this.unlocks.add(unlock);
    for (const change of saved.worldChanges ?? []) this.worldChanges.set(change.id, change);
  }
}
