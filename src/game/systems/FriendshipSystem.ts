// Tracks the player's relationships with villagers. Gift items raise
// friendship; the state is small and serializable for save files.

const GIFT_ITEMS = new Set(['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone']);

export type FriendLevel = 'stranger' | 'acquaintance' | 'friend' | 'close friend';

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
    if (p >= 8) return 'close friend';
    if (p >= 4) return 'friend';
    if (p >= 1) return 'acquaintance';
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
}
