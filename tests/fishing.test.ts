import { describe, it, expect } from 'vitest';
import { FishingSystem } from '@/game/systems/FishingSystem';

describe('FishingSystem minigame', () => {
  it('rewards a well-timed reel', () => {
    const f = new FishingSystem();
    expect(f.cast()).toBe(true);
    expect(f.cast()).toBe(false); // already casting
    f.update(1.7);
    expect(f.phase).toBe('bite');
    expect(f.reel()).toBe('fish');
    expect(f.phase).toBe('caught');
  });

  it('misses a reel before the bite', () => {
    const f = new FishingSystem();
    f.cast();
    f.update(0.3);
    expect(f.reel()).toBeNull();
    expect(f.phase).toBe('missed');
  });

  it('expires the bite window if the player waits too long', () => {
    const f = new FishingSystem();
    f.cast();
    f.update(1.7);
    f.update(1.0);
    expect(f.phase).toBe('missed');
    expect(f.reel()).toBeNull();
    f.reset();
    expect(f.phase).toBe('idle');
  });
});
