import { describe, it, expect } from 'vitest';
import { WeatherDirector } from '@/game/immersive/WeatherDirector';

describe('WeatherDirector', () => {
  it('defaults to clear with expected values', () => {
    const d = new WeatherDirector();
    const s = d.snapshot();
    expect(s.id).toBe('clear');
    expect(s.label).toBe('Clear');
    expect(s.movementMultiplier).toBe(1);
    expect(s.fishingBonus).toBe(1);
    expect(s.wetness).toBe(0);
    expect(s.rainIntensity).toBe(0);
  });

  it('rain raises wetness over time and dries after clear', () => {
    const d = new WeatherDirector();
    d.setWeather('rain');
    const before = d.snapshot().wetness;
    d.update(5);
    expect(d.snapshot().wetness).toBeGreaterThan(before);
    d.setWeather('clear');
    d.update(100);
    expect(d.snapshot().wetness).toBe(0);
  });

  it('storm movement multiplier is < 1', () => {
    const d = new WeatherDirector();
    d.setWeather('storm');
    expect(d.snapshot().movementMultiplier).toBeLessThan(1);
  });

  it('rain fishing bonus is > 1', () => {
    const d = new WeatherDirector();
    d.setWeather('rain');
    expect(d.snapshot().fishingBonus).toBeGreaterThan(1);
  });

  it('fog has the highest fog density', () => {
    const d = new WeatherDirector();
    const densities = (['clear', 'golden', 'rain', 'storm', 'fog', 'wind'] as const).map((w) => {
      d.setWeather(w);
      return d.snapshot().fogDensity;
    });
    const fogIdx = 4;
    expect(densities[fogIdx]).toBe(Math.max(...densities));
  });

  it('auto-cycle advances after interval when enabled', () => {
    const d = new WeatherDirector();
    d.enableAutoCycle(true);
    d.setCycleInterval(1);
    const start = d.snapshot().id;
    d.update(1);
    expect(d.snapshot().id).not.toBe(start);
  });

  it('serialize round-trips', () => {
    const d = new WeatherDirector();
    d.setWeather('rain');
    d.update(3);
    d.enableAutoCycle(true);
    const s = d.serialize();
    const d2 = new WeatherDirector();
    d2.load(s);
    expect(d2.serialize()).toEqual(s);
    expect(d2.snapshot().id).toBe('rain');
  });

  it('invalid weather id is ignored', () => {
    const d = new WeatherDirector();
    d.setWeather('rain');
    d.setWeather('notaweather' as any);
    expect(d.snapshot().id).toBe('rain');
  });
});
