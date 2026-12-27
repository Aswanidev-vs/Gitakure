import { describe, it, expect } from 'vitest';
import { ScreenShake } from '@/game/rendering/ScreenShake';

describe('ScreenShake', () => {
  it('punch sets a nonzero offset', () => {
    const s = new ScreenShake();
    s.punch(0.5);
    const o = s.offset;
    expect(Math.hypot(o.x, o.y)).toBeGreaterThan(0);
  });

  it('decays to zero', () => {
    const s = new ScreenShake();
    s.punch(1, 0.1);
    const o = s.update(1);
    expect(o.x).toBe(0);
    expect(o.y).toBe(0);
    expect(s.offset.x).toBe(0);
    expect(s.offset.y).toBe(0);
  });

  it('multiple punches stack (capped)', () => {
    const s = new ScreenShake();
    s.punch(0.6);
    s.punch(0.6);
    const magStacked = Math.hypot(s.offset.x, s.offset.y);

    const single = new ScreenShake();
    single.punch(1);
    const magSingle = Math.hypot(single.offset.x, single.offset.y);

    expect(magStacked).toBeLessThanOrEqual(magSingle + 1e-9);
    expect(magStacked).toBeGreaterThan(0);
  });

  it('reset clears', () => {
    const s = new ScreenShake();
    s.punch(1);
    s.reset();
    expect(s.offset).toEqual({ x: 0, y: 0 });
  });

  it('update returns the current offset', () => {
    const s = new ScreenShake();
    s.punch(0.5);
    const r = s.update(0.01);
    expect(r).toBe(s.offset);
  });
});
