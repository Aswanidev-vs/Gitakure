// Lightweight quest tracker: small, cosy goals advance through normal play.
// Progress is event-driven and serializable so the journal survives saves.

export interface Quest {
  id: string;
  title: string;
  description: string;
  target: number;
}

export interface QuestProgress {
  id: string;
  progress: number;
  done: boolean;
  claimed: boolean;
}

export const QUESTS: Quest[] = [
  { id: 'forage', title: 'Village Forager', description: 'Gather 5 items from the fields and riverbank.', target: 5 },
  { id: 'farm', title: 'First Harvest', description: 'Harvest a crop from your farm plot.', target: 1 },
  { id: 'fish', title: 'A Quiet Catch', description: 'Catch a fish in the village stream.', target: 1 },
  { id: 'friends', title: 'New Friends', description: 'Give gifts to 3 villagers.', target: 3 },
  { id: 'explore', title: 'Wanderer', description: 'Discover 6 village landmarks.', target: 6 },
];

export class QuestSystem {
  private progress = new Map<string, QuestProgress>(
    QUESTS.map((q) => [q.id, { id: q.id, progress: 0, done: false, claimed: false }]),
  );

  /** Record an event. Returns the quest that just completed, if any. */
  advance(id: string, amount = 1): Quest | null {
    const state = this.progress.get(id);
    const def = QUESTS.find((q) => q.id === id);
    if (!state || !def || state.done) return null;
    state.progress = Math.min(def.target, state.progress + amount);
    if (state.progress >= def.target) {
      state.done = true;
      return def;
    }
    return null;
  }

  claim(id: string): boolean {
    const state = this.progress.get(id);
    if (!state?.done || state.claimed) return false;
    state.claimed = true;
    return true;
  }

  list(): Array<Quest & QuestProgress> {
    return QUESTS.map((q) => ({ ...q, ...this.progress.get(q.id)! }));
  }

  serialize(): Record<string, QuestProgress> {
    return Object.fromEntries(this.progress);
  }

  load(saved: Record<string, QuestProgress> | undefined): void {
    if (!saved) return;
    for (const [id, state] of Object.entries(saved)) {
      if (this.progress.has(id) && state) this.progress.set(id, { ...state, id });
    }
  }
}
