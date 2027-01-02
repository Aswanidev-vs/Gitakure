import { describe, expect, it } from 'vitest';
import { WorldMemory } from '@/game/immersive/WorldMemory';

describe('WorldMemory', () => {
  it('records and returns recent entries', () => {
    const wm = new WorldMemory();
    wm.record('rest', 'Rested at camp.', 10, 1, 2);
    wm.record('kindness', 'Fed the fox.', 20, 3, 4);
    expect(wm.count()).toBe(2);
    expect(wm.count('kindness')).toBe(1);
    expect(wm.has('rest')).toBe(true);
    expect(wm.recent(1)[0].text).toBe('Fed the fox.');
  });

  it('produces an ambient line and round-trips serialization', () => {
    const wm = new WorldMemory();
    wm.record('offering', 'Rang the bell.', 5, 0, 0);
    const line = wm.ambientLine(50);
    expect(line).toContain('Rang the bell');

    const loaded = new WorldMemory();
    loaded.load(wm.serialize());
    expect(loaded.count()).toBe(1);
    expect(loaded.recent(1)[0].kind).toBe('offering');
  });
});
