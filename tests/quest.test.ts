import { describe, it, expect } from 'vitest';
import { QuestSystem, QUESTS } from '@/game/systems/QuestSystem';

describe('QuestSystem', () => {
  it('advances toward a target and reports completion once', () => {
    const q = new QuestSystem();
    expect(q.advance('forage', 4)).toBeNull();
    const done = q.advance('forage');
    expect(done?.id).toBe('forage');
    expect(q.advance('forage')).toBeNull();
    expect(q.list().find((x) => x.id === 'forage')?.done).toBe(true);
  });

  it('claims a completed quest only once', () => {
    const q = new QuestSystem();
    expect(q.claim('farm')).toBe(false);
    q.advance('farm');
    expect(q.claim('farm')).toBe(true);
    expect(q.claim('farm')).toBe(false);
  });

  it('round-trips progress through save data', () => {
    const q = new QuestSystem();
    q.advance('fish');
    const restored = new QuestSystem();
    restored.load(q.serialize());
    expect(restored.list().find((x) => x.id === 'fish')?.done).toBe(true);
    expect(restored.list()).toHaveLength(QUESTS.length);
  });
});
