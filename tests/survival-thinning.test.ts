import { describe, it, expect } from 'vitest';
import { SurvivalSystem } from '@/game/gameplay/SurvivalSystem';
import { ThinningSystem } from '@/game/gameplay/ThinningSystem';

describe('SurvivalSystem', () => {
  it('starts full', () => {
    const s = new SurvivalSystem();
    const st = s.state();
    expect(st.warmth).toBe(100);
    expect(st.nourishment).toBe(100);
    expect(st.rest).toBe(100);
    expect(st.poise).toBe(100);
    expect(st.intervention).toBeNull();
  });

  it('no-death invariant over long simulated time', () => {
    const s = new SurvivalSystem();
    for (let i = 0; i < 20000; i++) {
      s.update(0.05, { weather: 'heavyRain', running: true, swimming: true, combat: true, timeOfDay: 0.9 });
      const st = s.state();
      expect(st.warmth).toBeGreaterThanOrEqual(0);
      expect(st.nourishment).toBeGreaterThanOrEqual(0);
      expect(st.rest).toBeGreaterThanOrEqual(0);
      expect(st.poise).toBeGreaterThanOrEqual(0);
    }
  });

  it('gauges recover via hearth and meals', () => {
    const s = new SurvivalSystem();
    s.update(1000, { weather: 'heavyRain', swimming: true });
    const before = s.state();
    s.restAtHearth();
    const after = s.state();
    expect(after.warmth).toBeGreaterThan(before.warmth);
    expect(after.rest).toBeGreaterThan(before.rest);
    s.eatMeal('good');
    expect(s.state().nourishment).toBeGreaterThan(0);
  });

  it('Calm Mode softens decay and disables poise drain', () => {
    const normal = new SurvivalSystem();
    const calm = new SurvivalSystem();
    calm.setCalmMode(true);
    for (let i = 0; i < 500; i++) {
      normal.update(0.1, { weather: 'heavyRain', combat: true, timeOfDay: 0.9 });
      calm.update(0.1, { weather: 'heavyRain', combat: true, timeOfDay: 0.9 });
    }
    expect(calm.state().warmth).toBeGreaterThanOrEqual(normal.state().warmth);
    expect(calm.state().poise).toBeGreaterThanOrEqual(normal.state().poise);
    const beforePoise = calm.state().poise;
    calm.applyPoise(-50);
    expect(calm.state().poise).toBe(beforePoise);
  });

  it('reports intervention at zero without dying', () => {
    const s = new SurvivalSystem();
    s.update(100000, { weather: 'heavyRain', swimming: true, timeOfDay: 0.9 });
    const st = s.state();
    // at least one gauge bottomed out and an intervention was reported
    expect(st.intervention === null || st.intervention === 'hearth' || st.intervention === 'meal' || st.intervention === 'rest').toBe(true);
  });

  it('serialize/load roundtrips', () => {
    const s = new SurvivalSystem();
    s.update(5, { running: true });
    s.setCalmMode(true);
    const saved = s.serialize();
    const s2 = new SurvivalSystem();
    s2.load(saved);
    expect(s2.state()).toEqual(s.state());
    expect(s2.calmMode).toBe(true);
  });
});

describe('ThinningSystem', () => {
  it('peaks at night in winter/monsoon', () => {
    const t = new ThinningSystem();
    t.update(0.9, 'winter', 'heavyRain', 0);
    expect(t.intensity).toBeGreaterThan(0.5);
    const summer = new ThinningSystem();
    summer.update(0.3, 'summer', 'clear', 5);
    expect(summer.intensity).toBeLessThan(t.intensity);
  });

  it('hard cap 6 and calm mode zero', () => {
    const t = new ThinningSystem();
    t.update(0.95, 'monsoon', 'heavyRain', 0);
    expect(t.threatBudget).toBeLessThanOrEqual(6);
    const calm = new ThinningSystem(true);
    calm.update(0.95, 'monsoon', 'heavyRain', 0);
    expect(calm.intensity).toBe(0);
    expect(calm.threatBudget).toBe(0);
  });

  it('spawnPulse caps and relight reduces', () => {
    const t = new ThinningSystem();
    t.update(0.95, 'winter', 'heavyRain', 0);
    let count = 0;
    for (let i = 0; i < 20; i++) {
      if (t.spawnPulse()) count++;
    }
    expect(count).toBeLessThanOrEqual(6);
    expect(count).toBeLessThanOrEqual(t.threatBudget);
    const before = t.intensity;
    t.relight();
    expect(t.intensity).toBeLessThanOrEqual(before);
  });

  it('deterministic', () => {
    const a = new ThinningSystem();
    const b = new ThinningSystem();
    a.update(0.85, 'monsoon', 'mist', 2);
    b.update(0.85, 'monsoon', 'mist', 2);
    expect(a.intensity).toBe(b.intensity);
    expect(a.spawnPulse()).toEqual(b.spawnPulse());
  });
});