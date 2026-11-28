import { describe, it, expect } from 'vitest';
import { EconomySystem, SHOP } from '@/game/systems/EconomySystem';

describe('EconomySystem', () => {
  it('buys goods when affordable and refuses otherwise', () => {
    const eco = new EconomySystem();
    eco.load(0);
    const given: string[] = [];
    expect(eco.buy('seed', (id) => given.push(id))).toBe(false);
    eco.load(20);
    expect(eco.buy('seed', (id) => given.push(id))).toBe(true);
    expect(eco.coins).toBe(20 - SHOP[0]!.price);
    expect(given).toEqual(['seed']);
  });

  it('sells forage for coins', () => {
    const eco = new EconomySystem();
    let earned = 0;
    expect(eco.sell('fish', () => true, (n) => { earned += n; })).toBe(true);
    expect(eco.coins).toBe(50 + earned);
    expect(earned).toBe(9);
    expect(eco.sell('book', () => true, () => {})).toBe(false);
  });

  it('refuses a sale when the item is not carried', () => {
    const eco = new EconomySystem();
    expect(eco.sell('flower', () => false, () => {})).toBe(false);
    expect(eco.coins).toBe(50);
  });

  it('round-trips coins through save data', () => {
    const eco = new EconomySystem();
    eco.load(77);
    const restored = new EconomySystem();
    restored.load(eco.serialize());
    expect(restored.coins).toBe(77);
  });
});
