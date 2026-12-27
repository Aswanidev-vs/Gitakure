import { describe, expect, it } from 'vitest';
import { TutorialQuestline } from '@/game/gameplay/TutorialQuestline';

describe('TutorialQuestline', () => {
  it('progresses through the six steps in order', () => {
    const t = new TutorialQuestline();
    expect(t.currentStep).toBe('walk-overlook');
    t.advance({ playerX: 12, playerZ: -14 });
    expect(t.currentStep).toBe('greet-villager');
    t.advance({ talkedToday: 1 });
    expect(t.currentStep).toBe('gather-reed');
    t.advance({ gatheredReed: 1 });
    expect(t.currentStep).toBe('cook-meal');
    t.advance({ cookedMeal: 1 });
    expect(t.currentStep).toBe('wake-hearth');
    t.advance({ hearthWoken: 1 });
    expect(t.currentStep).toBe('rest-hearth');
    t.advance({ rested: 1 });
    expect(t.currentStep).toBe('done');
    expect(t.completed).toBe(true);
  });

  it('is idempotent and never moves backward', () => {
    const t = new TutorialQuestline();
    t.advance({ playerX: 12, playerZ: -14 });
    const step = t.currentStep;
    t.advance({});
    expect(t.currentStep).toBe(step);
  });

  it('skip completes immediately', () => {
    const t = new TutorialQuestline();
    t.skip();
    expect(t.skipped).toBe(true);
    expect(t.completed).toBe(true);
    expect(t.currentStep).toBe('done');
  });

  it('round-trips serialize/load', () => {
    const t = new TutorialQuestline();
    t.advance({ playerX: 12, playerZ: -14 });
    t.advance({ talkedToday: 1 });
    const saved = t.serialize();
    const t2 = new TutorialQuestline();
    t2.load(saved);
    expect(t2.currentStep).toBe(t.currentStep);
    expect(t2.state).toBe(t.state);
  });

  it('ignores invalid load input', () => {
    const t = new TutorialQuestline();
    t.load(null);
    t.load('foo');
    expect(t.currentStep).toBe('walk-overlook');
  });
});
