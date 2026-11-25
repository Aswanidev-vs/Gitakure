import { describe, it, expect } from 'vitest';
import { EnergySystem, MAX_ENERGY } from '@/game/systems/EnergySystem';

describe('EnergySystem', () => {
  it('spends energy and refuses unaffordable actions', () => {
    const e = new EnergySystem();
    expect(e.spend(30)).toBe(true);
    expect(e.current).toBe(MAX_ENERGY - 30);
    expect(e.spend(999)).toBe(false);
    expect(e.current).toBe(MAX_ENERGY - 30);
    expect(e.spend(-5)).toBe(false);
  });

  it('restores on rest and clamps to the maximum', () => {
    const e = new EnergySystem();
    e.spend(80);
    e.rest();
    expect(e.current).toBe(MAX_ENERGY);
    e.restore(999);
    expect(e.current).toBe(MAX_ENERGY);
  });

  it('recovers passively faster while resting', () => {
    const a = new EnergySystem();
    const b = new EnergySystem();
    a.spend(50); b.spend(50);
    a.tick(2);
    b.tick(2, true);
    expect(b.current).toBeGreaterThan(a.current);
  });

  it('reports exhaustion and round-trips through save data', () => {
    const e = new EnergySystem();
    e.spend(MAX_ENERGY);
    expect(e.exhausted).toBe(true);
    expect(e.ratio).toBe(0);
    const restored = new EnergySystem();
    restored.load(e.serialize());
    expect(restored.exhausted).toBe(true);
    restored.load(undefined); // no saved data: keep current state
    expect(restored.exhausted).toBe(true);
    restored.rest();
    expect(restored.current).toBe(MAX_ENERGY);
  });
});
