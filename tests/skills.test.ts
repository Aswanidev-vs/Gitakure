import { describe, it, expect } from 'vitest';
import { SkillSystem } from '@/game/systems/SkillSystem';

describe('SkillSystem', () => {
  it('levels up after enough XP and reports the moment it happens', () => {
    const s = new SkillSystem();
    expect(s.level('fishing')).toBe(1);
    expect(s.add('fishing', 9)).toBe(false);
    expect(s.add('fishing', 1)).toBe(true);
    expect(s.level('fishing')).toBe(2);
  });

  it('grants energy discounts and yield bonuses at higher levels', () => {
    const s = new SkillSystem();
    s.add('mining', 20); // level 3
    expect(s.discount('mining')).toBe(0);
    s.add('mining', 20); // level 5
    expect(s.discount('mining')).toBe(1);
    expect(s.bonus('mining')).toBe(1);
  });

  it('round-trips through save data', () => {
    const s = new SkillSystem();
    s.add('farming', 15);
    const restored = new SkillSystem();
    restored.load(s.serialize());
    expect(restored.level('farming')).toBe(s.level('farming'));
  });
});
