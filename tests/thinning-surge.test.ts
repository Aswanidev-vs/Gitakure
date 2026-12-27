import { describe, it, expect, vi } from 'vitest';
import { ThinningSurge } from '@/game/gameplay/ThinningSurge';

function makeCtx(overrides: Partial<any> = {}) {
  return {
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
    ...overrides,
  };
}

describe('ThinningSurge', () => {
  it('trigger conditions', () => {
    const s = new ThinningSurge();
    // too early day
    expect(s.shouldTrigger(1, 0.78, 'autumn', 0.7)).toBe(false);
    // low intensity
    expect(s.shouldTrigger(3, 0.78, 'autumn', 0.4)).toBe(false);
    // time out of range
    expect(s.shouldTrigger(3, 0.5, 'autumn', 0.7)).toBe(false);
    expect(s.shouldTrigger(3, 0.9, 'autumn', 0.7)).toBe(false);
    // valid
    expect(s.shouldTrigger(3, 0.78, 'autumn', 0.7)).toBe(true);
    // boundary inclusive
    expect(s.shouldTrigger(2, 0.72, 'autumn', 0.55)).toBe(true);
    expect(s.shouldTrigger(2, 0.85, 'autumn', 0.55)).toBe(true);
    // not idle after begin
    const ctx = makeCtx();
    s.begin(ctx);
    expect(s.shouldTrigger(3, 0.78, 'autumn', 0.7)).toBe(false);
  });

  it('begin spawns exactly 4 threats', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    expect(s.state).toBe('active');
    expect(s.secondsLeft).toBe(90);
    expect(s.relit).toBe(0);
    expect(s.progress).toBe(0);
    expect(ctx.threatsSpawned).toHaveBeenCalledTimes(1);
    const threats = ctx.threatsSpawned.mock.calls[0][0];
    expect(Array.isArray(threats)).toBe(true);
    expect(threats).toHaveLength(4);
    expect(threats[0]).toMatchObject({ kind: 'hollow', id: 'surge-champion' });
    // positions relative to player
    expect(threats[0].x).toBe(24); // 10+14
    expect(threats[0].z).toBe(20);
    expect(ctx.onTick).toHaveBeenCalled();
  });

  it('timer decrement', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.update(5, ctx);
    expect(s.secondsLeft).toBe(85);
    s.update(2.5, ctx);
    expect(s.secondsLeft).toBe(82.5);
  });

  it('relight progress', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.relightLantern();
    expect(s.relit).toBe(1);
    expect(s.progress).toBeCloseTo(1 / 3);
    s.relightLantern();
    expect(s.relit).toBe(2);
    expect(s.progress).toBeCloseTo(2 / 3);
    // cap
    s.relightLantern();
    s.relightLantern();
    expect(s.relit).toBe(3);
    expect(s.progress).toBe(1);
  });

  it('victory at 3', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.relightLantern();
    s.relightLantern();
    s.relightLantern();
    // ensure state reflects victory (either via relight or update)
    expect(s.state).toBe('victory');
    expect(ctx.onVictory).toHaveBeenCalled();
  });

  it('defeat at 0', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.update(90, ctx);
    expect(s.secondsLeft).toBe(0);
    expect(s.state).toBe('defeat');
    expect(ctx.onDefeat).toHaveBeenCalled();
  });

  it('reset', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.update(10, ctx);
    s.relightLantern();
    s.reset();
    expect(s.state).toBe('idle');
    expect(s.secondsLeft).toBe(0);
    expect(s.progress).toBe(0);
    expect(s.relit).toBe(0);
  });

  it('serialize/load roundtrip', () => {
    const s = new ThinningSurge();
    const ctx = makeCtx();
    s.begin(ctx);
    s.update(12.3, ctx);
    s.relightLantern();
    const saved = s.serialize();
    const s2 = new ThinningSurge();
    s2.load(saved);
    expect(s2.state).toBe(s.state);
    expect(s2.secondsLeft).toBe(s.secondsLeft);
    expect(s2.progress).toBe(s.progress);
    expect(s2.relit).toBe(s.relit);
    expect(s2.targetLanterns).toBe(s.targetLanterns);
  });

  it('load ignores invalid', () => {
    const s = new ThinningSurge();
    s.load(null);
    s.load('foo');
    s.load({ state: 'nope', secondsLeft: -5, relit: 100 });
    expect(s.state).toBe('idle');
  });
});