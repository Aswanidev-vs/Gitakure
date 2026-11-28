import { describe, it, expect } from 'vitest';
import { MiningSystem } from '@/game/systems/MiningSystem';

describe('MiningSystem', () => {
  it('yields ore or stone and puts the node on cooldown', () => {
    const m = new MiningSystem();
    expect(m.isAvailable('quarry-1')).toBe(true);
    expect(m.mine('quarry-1', 0.9)).toBe('ore');
    expect(m.isAvailable('quarry-1')).toBe(false);
    expect(m.mine('quarry-1', 0.9)).toBeNull();
    expect(m.mine('unknown')).toBeNull();
  });

  it('regenerates nodes over world time', () => {
    const m = new MiningSystem();
    m.mine('quarry-2', 0.1);
    m.update(25);
    expect(m.isAvailable('quarry-2')).toBe(true);
  });

  it('round-trips cooldowns through save data', () => {
    const m = new MiningSystem();
    m.mine('quarry-3', 0.9);
    const restored = new MiningSystem();
    restored.load(m.serialize());
    expect(restored.isAvailable('quarry-3')).toBe(false);
    restored.update(25);
    expect(restored.isAvailable('quarry-3')).toBe(true);
  });
});
