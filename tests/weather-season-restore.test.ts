import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { WeatherSystem } from '@/game/systems/WeatherSystem';
import { SeasonSystem } from '@/game/systems/SeasonSystem';

describe('WeatherSystem.setWeather (save restore + debug override)', () => {
  it('jumps to a saved weather and notifies once', () => {
    const system = new WeatherSystem(new THREE.Scene());
    const seen = vi.fn();
    system.onWeatherChange(seen);

    system.setWeather('mist');
    expect(system.current).toBe('mist');
    expect(seen).toHaveBeenCalledWith('mist');
    expect(system.fogDensity()).toBeGreaterThan(0.02);

    // Re-setting the same weather does not re-notify.
    seen.mockClear();
    system.setWeather('mist');
    expect(seen).not.toHaveBeenCalled();
    system.dispose();
  });

  it('holds the restored weather through ticks instead of snapping back to clear', () => {
    const system = new WeatherSystem(new THREE.Scene());
    system.setWeather('heavyRain');
    system.update(1, new THREE.Vector3());
    expect(system.current).toBe('heavyRain');
    system.dispose();
  });
});

describe('SeasonSystem day-based length', () => {
  it('a season spans three whole days, not part of one', () => {
    const seasons = new SeasonSystem();
    seasons.update(600); // one full day
    expect(seasons.season).toBe('spring');
    seasons.update(600); // two days
    expect(seasons.season).toBe('spring');
    seasons.update(600); // three days: the season turns
    expect(seasons.season).toBe('summer');
    expect(seasons.elapsedSeconds).toBeLessThan(1);
  });
});

describe('SeasonSystem.restore', () => {
  it('restores a saved season mid-flight', () => {
    const seasons = new SeasonSystem();
    seasons.restore('winter', 100);
    expect(seasons.season).toBe('winter');
    expect(seasons.elapsedSeconds).toBe(100);
  });

  it('clamps elapsed into the season instead of overflowing', () => {
    const seasons = new SeasonSystem();
    seasons.restore('autumn', 99999);
    expect(seasons.elapsedSeconds).toBeLessThan(1800);
    seasons.restore('autumn', -5);
    expect(seasons.elapsedSeconds).toBe(0);
  });
});
