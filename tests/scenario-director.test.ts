import { describe, it, expect, vi } from 'vitest';
import { ScenarioDirector } from '@/game/gameplay/ScenarioDirector';
import { ThinningSurge } from '@/game/gameplay/ThinningSurge';

function makeCtx(overrides: Partial<any> = {}) {
  const surgeCtx = {
    timeOfDay: 0.78,
    season: 'autumn',
    day: 3,
    intensity: 0.7,
    litHearths: 2,
    playerX: 10,
    playerZ: 20,
    threatsSpawned: vi.fn(),
    onVictory: vi.fn(),
    onDefeat: vi.fn(),
    onTick: vi.fn(),
    ...overrides.surge,
  };
  return {
    tutorialCtx: overrides.tutorialCtx ?? {},
    surgeCtx: () => surgeCtx,
    day: overrides.day ?? 1,
    timeOfDay: overrides.timeOfDay ?? 0.5,
    season: overrides.season ?? 'spring',
    intensity: overrides.intensity ?? 0.2,
    ...overrides,
  };
}

describe('ScenarioDirector', () => {
  it('starts as tutorial', () => {
    const d = new ScenarioDirector();
    const s = d.snapshot();
    expect(s.kind).toBe('tutorial');
    expect(s.active).toBe(true);
    expect(typeof s.title).toBe('string');
    expect(typeof s.hint).toBe('string');
    expect(typeof s.progress).toBe('number');
    expect(s.secondsLeft).toBeNull();
  });

  it('advances tutorial', () => {
    const d = new ScenarioDirector();
    const before = d.snapshot().progress;
    d.update(1, makeCtx({ day: 1, timeOfDay: 0.3, intensity: 0.1 }));
    const after = d.snapshot().progress;
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it('triggers surge under conditions', () => {
    const d = new ScenarioDirector();
    // day 1 should not trigger
    d.update(0.1, makeCtx({ day: 1, timeOfDay: 0.78, season: 'autumn', intensity: 0.7 }));
    expect(d.snapshot().kind).not.toBe('surge');
    // valid trigger
    const d2 = new ScenarioDirector();
    d2.update(0.1, makeCtx({ day: 3, timeOfDay: 0.78, season: 'autumn', intensity: 0.7 }));
    expect(d2.snapshot().kind).toBe('surge');
    expect(d2.snapshot().secondsLeft).not.toBeNull();
  });

  it('surge trigger conditions mirror ThinningSurge', () => {
    const s = new ThinningSurge();
    expect(s.shouldTrigger(3, 0.78, 'autumn', 0.7)).toBe(true);
    expect(s.shouldTrigger(1, 0.78, 'autumn', 0.7)).toBe(false);
  });

  it('pauses tutorial during surge', () => {
    const d = new ScenarioDirector();
    d.update(0.1, makeCtx({ day: 3, timeOfDay: 0.78, season: 'autumn', intensity: 0.7 }));
    expect(d.snapshot().kind).toBe('surge');
    // tutorial progress should not advance while surge active
    const tp = d.tutorial.progress;
    d.update(0.5, makeCtx({ day: 3, timeOfDay: 0.78, season: 'autumn', intensity: 0.7 }));
    expect(d.tutorial.progress).toBe(tp);
  });

  it('skip tutorial', () => {
    const d = new ScenarioDirector();
    d.skipTutorial();
    expect(d.tutorial.skipped).toBe(true);
    expect(d.snapshot().kind).not.toBe('tutorial');
  });

  it('serialize/load roundtrip', () => {
    const d = new ScenarioDirector();
    d.update(0.5, makeCtx({ day: 2, timeOfDay: 0.3, intensity: 0.1 }));
    const saved = d.serialize();
    const d2 = new ScenarioDirector();
    d2.load(saved);
    expect(d2.snapshot().kind).toBe(d.snapshot().kind);
    expect(d2.tutorial.progress).toBe(d.tutorial.progress);
    expect(d2.tutorial.state).toBe(d.tutorial.state);
  });

  it('load ignores invalid', () => {
    const d = new ScenarioDirector();
    d.load(null);
    d.load('foo');
    expect(d.snapshot().kind).toBe('tutorial');
  });

  it('snapshot shape', () => {
    const d = new ScenarioDirector();
    const s = d.snapshot();
    expect(Object.keys(s).sort()).toEqual(['active', 'hint', 'kind', 'progress', 'secondsLeft', 'title'].sort());
  });
});