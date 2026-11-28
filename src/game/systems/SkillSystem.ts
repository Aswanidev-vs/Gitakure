// Profession-style progression: everyday actions grant XP in five skills.
// Higher levels reduce energy costs and add small yield bonuses.

export type SkillId = 'foraging' | 'farming' | 'fishing' | 'mining' | 'social';
export const SKILLS: SkillId[] = ['foraging', 'farming', 'fishing', 'mining', 'social'];

const XP_PER_LEVEL = 10;
const MAX_LEVEL = 10;

export interface SkillView {
  id: SkillId;
  xp: number;
  level: number;
}

export class SkillSystem {
  private xp = new Map<SkillId, number>(SKILLS.map((s) => [s, 0]));

  level(id: SkillId): number {
    return Math.min(MAX_LEVEL, 1 + Math.floor((this.xp.get(id) ?? 0) / XP_PER_LEVEL));
  }

  add(id: SkillId, amount = 1): boolean {
    const before = this.level(id);
    this.xp.set(id, (this.xp.get(id) ?? 0) + amount);
    return this.level(id) > before;
  }

  /** Energy saved per action at higher levels (never makes an action free). */
  discount(id: SkillId): number {
    return Math.max(0, Math.floor((this.level(id) - 2) / 3));
  }

  /** Extra items from a successful harvest at higher levels. */
  bonus(id: SkillId): number {
    return this.level(id) >= 5 ? 1 : 0;
  }

  list(): SkillView[] {
    return SKILLS.map((id) => ({ id, xp: this.xp.get(id) ?? 0, level: this.level(id) }));
  }

  serialize(): Record<string, number> {
    return Object.fromEntries(this.xp);
  }

  load(saved: Record<string, number> | undefined): void {
    if (!saved) return;
    for (const id of SKILLS) {
      const value = saved[id];
      if (typeof value === 'number' && Number.isFinite(value)) this.xp.set(id, Math.max(0, value));
    }
  }
}
