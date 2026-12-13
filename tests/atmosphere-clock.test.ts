import { describe, it, expect } from 'vitest';
import { AtmosphereClock } from '@/game/rendering/AtmosphereClock';

describe('AtmosphereClock', () => {
  it('agrees with itself at golden hour: warm sky and warm key light together', () => {
    const clock = new AtmosphereClock();
    const at = clock.update(0.74, 'clear');
    expect(at.sunStrength).toBeCloseTo(1);
    expect(at.sunIntensity).toBeGreaterThan(2);
    // Horizon reads warm (red channel dominant) at the same moment the
    // key light is at its amber peak — one clock, no disagreement.
    expect(at.skyHorizon.r).toBeGreaterThan(at.skyHorizon.b);
    expect(at.sunColor.r).toBeGreaterThan(at.sunColor.b);
  });

  it('has no sun strength or disc at night', () => {
    const clock = new AtmosphereClock();
    const at = clock.update(0.0, 'clear');
    expect(at.sunStrength).toBe(0);
    expect(at.cloudOpacity).toBeGreaterThan(0);
  });

  it('dims and greys the whole scene in heavy rain, not just the fog', () => {
    const clock = new AtmosphereClock();
    const clear = { ...clock.update(0.5, 'clear') };
    const rain = clock.update(0.5, 'heavyRain');
    expect(rain.sunIntensity).toBeLessThan(clear.sunIntensity * 0.6);
    expect(rain.hemiIntensity).toBeLessThan(clear.hemiIntensity);
    expect(rain.cloudOpacity).toBeGreaterThanOrEqual(clear.cloudOpacity);
  });

  it('reuses one sample object instead of allocating per call', () => {
    const clock = new AtmosphereClock();
    const first = clock.update(0.3, 'clear');
    const second = clock.update(0.31, 'clear');
    expect(second).toBe(first);
    expect(second.skyTop).toBe(first.skyTop);
  });
});
