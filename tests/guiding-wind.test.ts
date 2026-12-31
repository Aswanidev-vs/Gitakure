import { describe, it, expect } from 'vitest';
import { GuidingWind } from '@/game/immersive/GuidingWind';

describe('GuidingWind', () => {
  it('no target keeps intensity zero', () => {
    const w = new GuidingWind();
    for (let i = 0; i < 10; i++) w.update(0.1, 0, 0);
    expect(w.snapshot().intensity).toBe(0);
    expect(w.snapshot().active).toBe(false);
  });

  it('set target steers angle toward bearing', () => {
    const w = new GuidingWind();
    w.setTarget(10, 0);
    for (let i = 0; i < 200; i++) w.update(0.05, 0, 0);
    const s = w.snapshot();
    expect(s.angle).toBeCloseTo(Math.PI / 2, 1);
    expect(s.intensity).toBeGreaterThan(0.9);
    expect(s.active).toBe(true);
  });

  it('clear target fades intensity', () => {
    const w = new GuidingWind();
    w.setTarget(10, 0);
    for (let i = 0; i < 200; i++) w.update(0.05, 0, 0);
    w.clearTarget();
    const before = w.snapshot().intensity;
    for (let i = 0; i < 200; i++) w.update(0.05, 0, 0);
    expect(w.snapshot().intensity).toBeLessThan(before);
    expect(w.snapshot().intensity).toBeLessThan(0.01);
    expect(w.snapshot().active).toBe(false);
  });

  it('shortest-angle wrap does not take the long way', () => {
    const w = new GuidingWind();
    w.setTarget(0, -10);
    for (let i = 0; i < 200; i++) w.update(0.05, 0, 0);
    const before = w.snapshot().angle;
    w.setTarget(-0.01, -10);
    w.update(0.05, 0, 0);
    const after = w.snapshot().angle;
    expect(Math.abs(after - before)).toBeLessThan(0.5);
  });

  it('target exactly at player leaves angle unchanged', () => {
    const w = new GuidingWind();
    w.setTarget(10, 10);
    for (let i = 0; i < 100; i++) w.update(0.05, 0, 0);
    const before = w.snapshot().angle;
    w.setTarget(0, 0);
    for (let i = 0; i < 20; i++) w.update(0.05, 0, 0);
    expect(w.snapshot().angle).toBeCloseTo(before, 5);
  });

  it('serialize round-trips target and active', () => {
    const w = new GuidingWind();
    w.setTarget(3, 4);
    w.update(0.1, 1, 2);
    const s = w.serialize();
    const w2 = new GuidingWind();
    w2.load(s);
    expect(w2.serialize()).toEqual(s);
    w2.clearTarget();
    expect(w2.serialize()).toEqual({ target: null, active: false });
  });

  it('gust stays bounded 0.6..1', () => {
    const w = new GuidingWind();
    w.setTarget(1, 1);
    for (let i = 0; i < 100; i++) {
      w.update(0.13, 0, 0);
      const g = w.snapshot().gust;
      expect(g).toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(g).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('wind vector magnitude matches intensity*gust', () => {
    const w = new GuidingWind();
    w.setTarget(5, 5);
    for (let i = 0; i < 120; i++) w.update(0.05, 0, 0);
    const v = w.getWindVector();
    const s = w.snapshot();
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(s.intensity * s.gust, 5);
  });
});
