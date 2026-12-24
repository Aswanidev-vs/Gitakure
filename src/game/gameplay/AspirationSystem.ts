// Self-authored life directions. No XP, no levels, no failure state, no
// exclusive locks: releasing an aspiration is as valid as finishing one.

export type MeasureKey =
  | 'structuresBuilt'
  | 'sharedMeals'
  | 'hearthsWoken'
  | 'basinsVisited'
  | 'childrenRaised'
  | 'lanternsRelit'
  | 'driftersWelcomed'
  | 'giftsGiven';

export interface AspirationMilestone {
  id: string;
  label: string;
  measure: MeasureKey;
  target: number;
  /** Capability or rite unlocked by reaching this milestone. */
  unlock: string;
}

export interface AspirationDef {
  id: string;
  title: string;
  hint: string;
  milestones: readonly AspirationMilestone[];
}

export interface AspirationState {
  id: string;
  title: string;
  status: 'active' | 'complete';
  achieved: number;
  total: number;
  nextLabel: string;
  unlocks: readonly string[];
}

export const ASPIRATIONS: readonly AspirationDef[] = [
  {
    id: 'wake-village',
    title: 'Wake a sleeping place',
    hint: 'Repair frames, place work orders and light the hearth of a quiet village.',
    milestones: [
      { id: 'wv1', label: 'Raise a first structure', measure: 'structuresBuilt', target: 1, unlock: 'Work Orders: lantern tower' },
      { id: 'wv2', label: 'Wake a second hearth', measure: 'hearthsWoken', target: 2, unlock: 'Hearth travel' },
      { id: 'wv3', label: 'Restore three structures', measure: 'structuresBuilt', target: 3, unlock: 'Village assembly' },
    ],
  },
  {
    id: 'raise-household',
    title: 'Raise a household',
    hint: 'Share meals, court a neighbour, and see a child take up a trade.',
    milestones: [
      { id: 'rh1', label: 'Share three warm meals', measure: 'sharedMeals', target: 3, unlock: 'Joint home work order' },
      { id: 'rh2', label: 'Give a heartfelt gift', measure: 'giftsGiven', target: 3, unlock: 'Courtship' },
      { id: 'rh3', label: 'See a child grow', measure: 'childrenRaised', target: 1, unlock: 'Apprenticeship' },
    ],
  },
  {
    id: 'chart-hearths',
    title: 'Chart the hearth-network',
    hint: 'Walk beyond the home valley and learn the five cultures.',
    milestones: [
      { id: 'ch1', label: 'Visit four named basins', measure: 'basinsVisited', target: 4, unlock: 'Route-Chartist map' },
      { id: 'ch2', label: 'Wake four hearths', measure: 'hearthsWoken', target: 4, unlock: 'Sky-cart passages' },
    ],
  },
  {
    id: 'keep-lantern-road',
    title: 'Keep the lantern road lit',
    hint: 'Relight frayed paths through the Thinning and offer shelter to drifters.',
    milestones: [
      { id: 'lr1', label: 'Relight two lanterns', measure: 'lanternsRelit', target: 2, unlock: 'Lantern-chain defence' },
      { id: 'lr2', label: 'Welcome a drifter', measure: 'driftersWelcomed', target: 1, unlock: 'Drifter-Captain companion' },
    ],
  },
  {
    id: 'broker-warmths',
    title: 'Become a Broker of Warmths',
    hint: 'Cook, trade and carry food between cultures.',
    milestones: [
      { id: 'bw1', label: 'Share five meals', measure: 'sharedMeals', target: 5, unlock: 'Festival kitchen' },
      { id: 'bw2', label: 'Open a market stall', measure: 'structuresBuilt', target: 4, unlock: 'Inter-basin caravans' },
    ],
  },
];

const MEASURES: readonly MeasureKey[] = [
  'structuresBuilt', 'sharedMeals', 'hearthsWoken', 'basinsVisited',
  'childrenRaised', 'lanternsRelit', 'driftersWelcomed', 'giftsGiven',
];

export interface SavedAspirations {
  chosen: string[];
  counters: Record<MeasureKey, number>;
  unlocked: string[];
}

export class AspirationSystem {
  private readonly chosen = new Set<string>();
  private readonly counters = Object.fromEntries(MEASURES.map((m) => [m, 0])) as Record<MeasureKey, number>;
  private readonly unlocked = new Set<string>();

  get activeIds(): readonly string[] {
    return [...this.chosen];
  }

  get unlocks(): readonly string[] {
    return [...this.unlocked];
  }

  choose(id: string): boolean {
    const def = ASPIRATIONS.find((a) => a.id === id);
    if (!def || this.chosen.has(id)) return false;
    this.chosen.add(id);
    return true;
  }

  /** Releasing an aspiration is honoured, never a failure or lockout. */
  release(id: string): boolean {
    return this.chosen.delete(id);
  }

  /** Record real world verbs; returns any newly unlocked capabilities. */
  record(measure: MeasureKey, amount = 1): string[] {
    if (!(measure in this.counters) || amount <= 0) return [];
    this.counters[measure] += amount;
    const gained: string[] = [];
    for (const def of ASPIRATIONS) {
      if (!this.chosen.has(def.id)) continue;
      for (const milestone of def.milestones) {
        if (milestone.measure !== measure) continue;
        if (this.counters[measure] >= milestone.target && !this.unlocked.has(milestone.unlock)) {
          this.unlocked.add(milestone.unlock);
          gained.push(milestone.unlock);
        }
      }
    }
    return gained;
  }

  counter(measure: MeasureKey): number {
    return this.counters[measure];
  }

  snapshot(): AspirationState[] {
    return ASPIRATIONS.filter((a) => this.chosen.has(a.id)).map((def) => {
      const achieved = def.milestones.filter((m) => this.counters[m.measure] >= m.target).length;
      const next = def.milestones.find((m) => this.counters[m.measure] < m.target);
      return {
        id: def.id,
        title: def.title,
        status: achieved === def.milestones.length ? 'complete' : 'active',
        achieved,
        total: def.milestones.length,
        nextLabel: next?.label ?? 'Complete',
        unlocks: def.milestones.slice(0, achieved).map((m) => m.unlock),
      };
    });
  }

  serialize(): SavedAspirations {
    return {
      chosen: [...this.chosen],
      counters: { ...this.counters },
      unlocked: [...this.unlocked],
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const data = saved as Partial<SavedAspirations>;
    this.chosen.clear();
    this.unlocked.clear();
    for (const id of data.chosen ?? []) if (ASPIRATIONS.some((a) => a.id === id)) this.chosen.add(id);
    for (const measure of MEASURES) this.counters[measure] = Math.max(0, Math.floor(data.counters?.[measure] ?? 0));
    for (const unlock of data.unlocked ?? []) this.unlocked.add(unlock);
  }

  reset(): void {
    this.chosen.clear();
    this.unlocked.clear();
    for (const measure of MEASURES) this.counters[measure] = 0;
  }
}
