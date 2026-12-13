import { describe, it, expect } from 'vitest';
import { GameDirector } from '@/game/gameplay/GameDirector';

function collectSeed(director: GameDirector, count = 2): void {
  for (let i = 0; i < count; i++) director.reportAction('gather', { item: 'seed_rice' });
}

/** Drive through the main chain into the recurring cat-fish/rest cycle. */
function advanceToCatFish(director: GameDirector): void {
  director.reportAction('talk', { villagerId: 'Devan' });
  collectSeed(director);
  director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
  director.syncDay(2);
  director.reportAction('rest');
  director.reportAction('inspect');
  expect(director.currentGoal?.id).toBe('cat-fish');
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

describe('GameDirector seasonal intentions', () => {
  it('offers spring on a season change during cat-fish and completes on the second gather', () => {
    const director = new GameDirector();
    advanceToCatFish(director);

    director.syncDay(3, 'spring');
    expect(director.currentGoal).toMatchObject({
      id: 'seasonal-errand',
      title: 'Spring sowing',
      progress: 0,
      target: 2,
      status: 'active',
    });

    // Non-matching verbs fall through: inspecting the beds still gives its
    // flavour text, and gathering the wrong item does not count.
    const inspect = director.reportAction('inspect');
    expect(inspect.success).toBe(true);
    expect(director.currentGoal?.id).toBe('seasonal-errand');
    expect(director.reportAction('gather', { item: 'fish' }).success).toBe(false);
    expect(director.currentGoal?.progress).toBe(0);

    const first = director.reportAction('gather', { item: 'seed_rice' });
    expect(first.success).toBe(true);
    expect(first.text).toContain('1 of 2');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', progress: 1 });

    const second = director.reportAction('gather', { item: 'seed_rice' });
    expect(second.success).toBe(true);
    expect(second.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('Day 3');
    expect(director.state().daySummary).toContain('Spring');
    expect(director.serialize().seasonalDoneFor).toBe('spring');

    // Same-season ticks do not re-offer the completed errand; the next
    // season change does.
    director.syncDay(4, 'spring');
    expect(director.currentGoal?.id).toBe('cat-fish');
    director.syncDay(5, 'summer');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'A summer fish for the cat' });
  });

  it('offers a seasonal errand instead of plain rest during the recurring cycle (monsoon talk)', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(director.currentGoal?.id).toBe('rest');

    director.syncDay(3, 'monsoon');
    expect(director.currentGoal).toMatchObject({
      id: 'seasonal-errand',
      title: 'Devan’s monsoon rush',
      villagerId: 'Devan',
      target: 1,
    });

    expect(director.reportAction('talk', { villagerId: 'Cat' }).success).toBe(false);
    expect(director.currentGoal?.id).toBe('seasonal-errand');

    const talk = director.reportAction('talk', { villagerId: 'Devan' });
    expect(talk.success).toBe(true);
    expect(talk.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('monsoon');
    expect(director.serialize().seasonalDoneFor).toBe('monsoon');
  });

  it('does not interrupt the devan-seed chain or check-beds', () => {
    const director = new GameDirector();
    director.syncDay(1, 'spring');
    expect(director.currentGoal?.id).toBe('devan-seed');

    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director, 1);
    director.syncDay(2, 'summer');
    expect(director.currentGoal).toMatchObject({ id: 'devan-seed', progress: 1 });

    collectSeed(director, 1);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
    director.syncDay(2);
    director.reportAction('rest');
    expect(director.currentGoal?.id).toBe('check-beds');

    director.syncDay(3, 'autumn');
    expect(director.currentGoal?.id).toBe('check-beds');

    // The season seen while busy is stored, not offered retroactively.
    director.reportAction('inspect');
    expect(director.currentGoal?.id).toBe('cat-fish');
  });

  it('summer completes on delivering a fish to Cat', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(3, 'summer');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', villagerId: 'Cat', target: 1 });

    expect(director.reportAction('deliver', { villagerId: 'Cat', item: 'seed_rice' }).success).toBe(false);
    expect(director.reportAction('deliver', { villagerId: 'Devan', item: 'fish' }).success).toBe(false);
    expect(director.currentGoal?.id).toBe('seasonal-errand');

    const delivered = director.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(delivered.success).toBe(true);
    expect(delivered.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('summer');
    expect(director.serialize().seasonalDoneFor).toBe('summer');
  });

  it('autumn completes on inspecting the beds', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(3, 'autumn');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Checking the autumn beds' });

    expect(director.reportAction('rest').success).toBe(false);
    expect(director.currentGoal?.id).toBe('seasonal-errand');

    const inspect = director.reportAction('inspect');
    expect(inspect.success).toBe(true);
    expect(inspect.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('autumn');
    expect(director.serialize().seasonalDoneFor).toBe('autumn');
  });

  it('winter completes on resting at the campfire, returning straight to cat-fish', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(4, 'winter');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Winter by the fire' });

    const rest = director.reportAction('rest');
    expect(rest.success).toBe(true);
    expect(rest.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.state().daySummary).toContain('Day 4');
    expect(director.state().daySummary).toContain('Winter');
    expect(director.serialize().seasonalDoneFor).toBe('winter');
  });

  it('does not replace an active seasonal errand when the season turns again', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(3, 'spring');
    expect(director.currentGoal?.title).toBe('Spring sowing');

    director.syncDay(4, 'winter');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Spring sowing' });

    collectSeed(director);
    expect(director.currentGoal?.id).toBe('cat-fish');
    expect(director.serialize().seasonalDoneFor).toBe('spring');

    // Winter was already seen while the spring errand was active.
    director.syncDay(5, 'winter');
    expect(director.currentGoal?.id).toBe('cat-fish');
    director.syncDay(6, 'monsoon');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Devan’s monsoon rush' });
  });

  it('round-trips a mid-errand seasonal goal and does not re-offer a completed season after reload', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(3, 'spring');
    director.reportAction('gather', { item: 'seed_rice' });

    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.currentGoal).toMatchObject({ id: 'seasonal-errand', progress: 1, target: 2 });
    expect(restored.serialize().season).toBe('spring');
    expect(restored.serialize().seasonalDoneFor).toBeUndefined();

    const done = restored.reportAction('gather', { item: 'seed_rice' });
    expect(done.success).toBe(true);
    expect(restored.currentGoal?.id).toBe('cat-fish');
    expect(restored.serialize().seasonalDoneFor).toBe('spring');

    const reloaded = new GameDirector();
    reloaded.load(JSON.parse(JSON.stringify(restored.serialize())));
    expect(reloaded.currentGoal?.id).toBe('cat-fish');
    expect(reloaded.serialize()).toMatchObject({ season: 'spring', seasonalDoneFor: 'spring' });

    reloaded.syncDay(9, 'spring');
    expect(reloaded.currentGoal?.id).toBe('cat-fish');
    reloaded.syncDay(10, 'winter');
    expect(reloaded.currentGoal?.id).toBe('seasonal-errand');
  });

  it('defaults old saves without season fields and tolerates syncDay without a season', () => {
    const director = new GameDirector();
    advanceToCatFish(director);

    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.serialize().season).toBeUndefined();
    expect(restored.serialize().seasonalDoneFor).toBeUndefined();
    expect(restored.currentGoal?.id).toBe('cat-fish');

    restored.syncDay(3);
    expect(restored.currentGoal?.id).toBe('cat-fish');
    restored.syncDay(4, 'not-a-season');
    expect(restored.currentGoal?.id).toBe('cat-fish');
    restored.syncDay(5, ' Winter ');
    expect(restored.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Winter by the fire' });
  });

  it('reset clears seasonal state so the same season can be offered again', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    director.syncDay(3, 'spring');
    collectSeed(director);
    expect(director.serialize().seasonalDoneFor).toBe('spring');

    director.reset();
    expect(director.currentGoal?.id).toBe('devan-seed');
    expect(director.serialize().season).toBeUndefined();
    expect(director.serialize().seasonalDoneFor).toBeUndefined();

    advanceToCatFish(director);
    director.syncDay(3, 'spring');
    expect(director.currentGoal).toMatchObject({ id: 'seasonal-errand', title: 'Spring sowing' });
  });
});
