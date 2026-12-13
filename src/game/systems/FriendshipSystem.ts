// Tracks the player's relationships with villagers. Gift items raise
// friendship; the state is small and serializable for save files.

const GIFT_ITEMS = new Set(['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone', 'ore', 'wool', 'feather']);

export type FriendLevel = 'stranger' | 'acquaintance' | 'friend' | 'close friend' | 'partner';

/**
 * Canonical thresholds, shared with FamilySystem's TIERS so the gift text,
 * NPC dialogue and the family panel all describe the same relationship.
 * (This used to run a second, much faster scale — "close friend" at 4
 * points while the panel still said Stranger.)
 */
const LEVEL_MINS: ReadonlyArray<{ level: FriendLevel; min: number }> = [
  { level: 'partner', min: 70 },
  { level: 'close friend', min: 45 },
  { level: 'friend', min: 25 },
  { level: 'acquaintance', min: 10 },
];

export class FriendshipSystem {
  private points = new Map<string, number>();

  static isGift(id: string): boolean {
    return GIFT_ITEMS.has(id);
  }

  gift(name: string, itemId: string, points = 1): boolean {
    if (!FriendshipSystem.isGift(itemId)) return false;
    this.points.set(name, (this.points.get(name) ?? 0) + points);
    return true;
  }

  level(name: string): FriendLevel {
    const p = this.points.get(name) ?? 0;
    for (const row of LEVEL_MINS) if (p >= row.min) return row.level;
    return 'stranger';
  }

  pointsWith(name: string): number {
    return this.points.get(name) ?? 0;
  }

  serialize(): Record<string, number> {
    return Object.fromEntries(this.points);
  }

  load(saved: Record<string, number> | undefined): void {
    if (!saved) return;
    this.points = new Map(Object.entries(saved).filter(([, v]) => Number.isFinite(v) && v >= 0));
  }

  /** Forget every relationship (New Journey on a built world). */
  reset(): void {
    this.points.clear();
  }
}
