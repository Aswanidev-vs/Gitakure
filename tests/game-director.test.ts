import { describe, it, expect } from 'vitest';
import { GameDirector } from '@/game/gameplay/GameDirector';

function collectSeed(director: GameDirector, count = 2): void {
  for (let i = 0; i < count; i++) director.reportAction('gather', { item: 'seed_rice' });
}

describe('GameDirector first-day loop', () => {
  it('opens with one current intention and no loose goals', () => {
    const director = new GameDirector();
    expect(director.currentGoal).toMatchObject({
      id: 'devan-seed',
      status: 'active',
      progress: 0,
      target: 2,
      villagerId: 'Devan',
    });
  });

  it('talks, gathers, delivers, and answers with a world change and day summary', () => {
    const director = new GameDirector();
    const talk = director.reportAction('talk', { villagerId: 'Devan' });
    expect(talk.success).toBe(true);
    expect(director.currentGoal?.hint).toContain('market');

    collectSeed(director);
    expect(director.currentGoal?.progress).toBe(2);
    expect(director.currentGoal?.hint).toContain('Return');

    const deliver = director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
    expect(deliver.success).toBe(true);
    expect(deliver.nextGoalId).toBe('rest');
    expect(deliver.changed).toContain('world');
    expect(director.state().worldChanges[0]).toMatchObject({ kind: 'plantBed' });
    expect(director.state().daySummary).toContain('Day 1');
    expect(director.currentGoal?.id).toBe('rest');
  });

  it('delays delivery rather than silently consuming an unearned request', () => {
    const director = new GameDirector();
    const early = director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
    expect(early.success).toBe(false);
    expect(director.state().worldChanges).toHaveLength(0);

    director.reportAction('talk', { villagerId: 'Devan' });
    const short = director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
    expect(short.success).toBe(false);
    expect(short.text).toContain('2 more');
  });

  it('does not count seed gathered beyond the request', () => {
    const director = new GameDirector();
    collectSeed(director, 5);
    expect(director.currentGoal?.progress).toBe(2);
  });

  it('rest closes the day and offers a gentle next intention', () => {
    const director = new GameDirector();
    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });

    // The engine owns the clock: it advances the day, then reports the rest.
    director.syncDay(2);
    const rest = director.reportAction('rest');
    expect(rest.success).toBe(true);
    expect(director.state().daySummary).toContain('Day 2');
    expect(director.currentGoal?.id).toBe('check-beds');
  });

  it('inspect closes the day-2 intention only once the beds exist', () => {
    const director = new GameDirector();
    const early = director.reportAction('inspect');
    expect(early.success).toBe(false);
    expect(director.currentGoal?.id).toBe('devan-seed');

    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
    director.syncDay(2);
    director.reportAction('rest');

    const inspect = director.reportAction('inspect');
    expect(inspect.success).toBe(true);
    // Intentions keep arriving gently after the first day.
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('Day 2');

    // Feeding the cat its fish closes the loop and offers the evening rest.
    const fed = director.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(fed.success).toBe(true);
    expect(director.currentGoal?.id).toBe('rest');

    // Resting again skips the already-seen beds and returns to the cat.
    director.syncDay(3);
    const rest = director.reportAction('rest');
    expect(rest.success).toBe(true);
    expect(director.currentGoal?.id).toBe('cat-fish');
  });

  it('reset returns to the first morning (New Journey on a built world)', () => {
    const director = new GameDirector();
    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });

    director.reset();
    expect(director.currentGoal).toMatchObject({ id: 'devan-seed', progress: 0, status: 'active' });
    expect(director.state().worldChanges).toHaveLength(0);
    expect(director.state().daySummary).toBeNull();
    expect(director.serialize().talkedToDevan).toBe(false);
    expect(director.serialize().bedsSeen).toBe(false);
  });

  it('round-trips through a save without losing the world change', () => {
    const director = new GameDirector();
    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });

    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.state().worldChanges).toHaveLength(1);
    expect(restored.currentGoal?.id).toBe('rest');
    expect(restored.serialize().talkedToDevan).toBe(true);
  });
});
