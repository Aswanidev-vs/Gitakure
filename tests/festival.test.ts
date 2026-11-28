import { describe, it, expect } from 'vitest';
import { FestivalSystem } from '@/game/systems/FestivalSystem';

describe('FestivalSystem', () => {
  it('holds a festival every seventh day, themed by season', () => {
    const f = new FestivalSystem();
    expect(f.current('spring', 3)?.name).toBe('Blossom Viewing');
    expect(f.current('autumn', 10)?.name).toBe('Harvest Moon');
    expect(f.current('spring', 4)).toBeNull();
  });

  it('announces each festival only once per day', () => {
    const f = new FestivalSystem();
    expect(f.begin('spring', 3)?.id).toBe('blossom');
    expect(f.begin('spring', 3)).toBeNull();
    expect(f.begin('spring', 10)?.id).toBe('blossom');
  });

  it('round-trips through save data', () => {
    const f = new FestivalSystem();
    f.begin('summer', 3);
    const restored = new FestivalSystem();
    restored.load(f.serialize());
    expect(restored.begin('summer', 3)).toBeNull();
  });
});
