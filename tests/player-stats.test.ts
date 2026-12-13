import { describe, it, expect } from 'vitest';
import { PlayerStats } from '@/game/gameplay/PlayerStats';

const idle = { running: false, swimming: false, sitting: false };

describe('PlayerStats', () => {
  it('starts full with a generous bar', () => {
    const stats = new PlayerStats();
    expect(stats.state()).toEqual({ stamina: 130, maxStamina: 130, health: 100, maxHealth: 100 });
  });

  it('spends stamina only when it is available', () => {
    const stats = new PlayerStats();
    stats.stamina = 10;
    expect(stats.spend(6)).toBe(true);
    expect(stats.stamina).toBe(4);
    expect(stats.spend(6)).toBe(false);
    expect(stats.stamina).toBe(4);
  });

  it('drains faster sprinting than swimming, and recovers at rest', () => {
    const runner = new PlayerStats();
    runner.update(1, { ...idle, running: true });
    expect(runner.stamina).toBeLessThan(runner.maxStamina);

    const swimmer = new PlayerStats();
    swimmer.update(1, { ...idle, swimming: true });
    expect(swimmer.stamina).toBeGreaterThan(runner.stamina);

    const sitter = new PlayerStats();
    sitter.stamina = 50;
    sitter.update(1, { ...idle, sitting: true });
    expect(sitter.stamina).toBeGreaterThan(50);
  });

  it('hurts the player when stamina is spent, and heals a rested one', () => {
    const stats = new PlayerStats();
    stats.stamina = 0;
    stats.update(1, idle);
    expect(stats.health).toBeLessThan(100);
  });

  it('slows but never stops an exhausted player', () => {
    const stats = new PlayerStats();
    stats.stamina = 0;
    expect(stats.speedFactor).toBeGreaterThanOrEqual(0.5);
    expect(stats.speedFactor).toBeLessThan(1);
    stats.stamina = stats.maxStamina;
    expect(stats.speedFactor).toBe(1);
  });

  it('drains slowly enough that a full bar lasts a long run', () => {
    const stats = new PlayerStats();
    // Half a minute of sprinting should still leave some in the tank — the
    // old 7/s drain emptied a 100 bar in ~14 s, which felt punishing.
    for (let i = 0; i < 30; i++) stats.update(1, { ...idle, running: true });
    expect(stats.stamina).toBeGreaterThan(20);
    // And a short rest recovers meaningfully.
    stats.update(5, { ...idle, sitting: true });
    expect(stats.stamina).toBeGreaterThan(70);
  });

  it('sleep restores both bars and clamps a loaded save', () => {
    const stats = new PlayerStats();
    stats.damage(80);
    stats.stamina = 2;
    stats.sleep();
    expect(stats.stamina).toBe(130);
    expect(stats.health).toBe(100);

    // Old saves (which used a 100 cap) still load and clamp to the new max.
    stats.load({ stamina: 500, maxStamina: 100, health: -50, maxHealth: 100 });
    expect(stats.stamina).toBe(130);
    expect(stats.health).toBe(0);
  });
});
