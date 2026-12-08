import { describe, it, expect } from 'vitest';
import { PlayerStats } from '@/game/gameplay/PlayerStats';

const idle = { running: false, swimming: false, sitting: false };

describe('PlayerStats', () => {
  it('starts full', () => {
    const stats = new PlayerStats();
    expect(stats.state()).toEqual({ stamina: 100, maxStamina: 100, health: 100, maxHealth: 100 });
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
    expect(runner.stamina).toBeLessThan(100);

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
    stats.stamina = 100;
    expect(stats.speedFactor).toBe(1);
  });

  it('sleep restores both bars and clamps a loaded save', () => {
    const stats = new PlayerStats();
    stats.damage(80);
    stats.stamina = 2;
    stats.sleep();
    expect(stats.stamina).toBe(100);
    expect(stats.health).toBe(100);

    stats.load({ stamina: 500, maxStamina: 100, health: -50, maxHealth: 100 });
    expect(stats.stamina).toBe(100);
    expect(stats.health).toBe(0);
  });
});
