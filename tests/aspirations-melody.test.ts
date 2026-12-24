import { describe, expect, it } from 'vitest';
import { ASPIRATIONS, AspirationSystem } from '@/game/gameplay/AspirationSystem';
import { CULTURE_MODES, MAX_MELODY_VOICES, MelodySystem, type MelodyContext } from '@/game/gameplay/MelodySystem';
import { CULTURE_IDS } from '@/game/world/BasinSystem';

describe('AspirationSystem', () => {
  it('has no XP or level fields and lets the player choose or release freely', () => {
    const aspirations = new AspirationSystem();
    expect(ASPIRATIONS.length).toBeGreaterThanOrEqual(4);
    expect('xp' in aspirations).toBe(false);
    expect('level' in aspirations).toBe(false);

    expect(aspirations.choose('wake-village')).toBe(true);
    expect(aspirations.choose('wake-village')).toBe(false);
    expect(aspirations.choose('raise-household')).toBe(true);
    expect(aspirations.activeIds).toHaveLength(2);
    expect(aspirations.release('raise-household')).toBe(true);
    expect(aspirations.activeIds).toEqual(['wake-village']);
  });

  it('unlocks capabilities from real world verbs without locking out other directions', () => {
    const aspirations = new AspirationSystem();
    aspirations.choose('wake-village');
    const gained = aspirations.record('structuresBuilt', 3);
    expect(gained).toEqual(['Work Orders: lantern tower', 'Village assembly']);
    const snapshot = aspirations.snapshot()[0]!;
    expect(snapshot.status).toBe('active');
    expect(snapshot.achieved).toBe(2);

    expect(aspirations.record('structuresBuilt', 1)).toEqual([]);
    expect(aspirations.unlocks).toContain('Work Orders: lantern tower');
    aspirations.release('wake-village');
    aspirations.choose('broker-warmths');
    expect(aspirations.unlocks).toContain('Work Orders: lantern tower');

    const restored = new AspirationSystem();
    restored.load(aspirations.serialize());
    expect(restored.activeIds).toEqual(['broker-warmths']);
    expect(restored.counter('structuresBuilt')).toBe(4);
    restored.reset();
    expect(restored.activeIds).toHaveLength(0);
    expect(restored.counter('structuresBuilt')).toBe(0);
  });
});

describe('MelodySystem', () => {
  const ctx: MelodyContext = { river: 0.6, breeze: 0.5, culture: 'surali', litHearths: 2 };

  it('gives each of the five cultures its own bounded mode and audible notes', () => {
    expect(CULTURE_IDS).toHaveLength(5);
    expect(new Set(CULTURE_IDS.map((id) => CULTURE_MODES[id].join(','))).size).toBe(5);
    const melody = new MelodySystem(7);
    const notes = melody.ambientPhrase(ctx, 0.75);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.length).toBeLessThanOrEqual(MAX_MELODY_VOICES);
    for (const note of notes) {
      expect(note.hz).toBeGreaterThan(80);
      expect(note.hz).toBeLessThan(2000);
      expect(note.voice).toBeLessThan(MAX_MELODY_VOICES);
    }
    expect(melody.ambientPhrase(ctx, 0.75)).toEqual(notes);
  });

  it('turns real journey verbs into a bounded melodic day-line', () => {
    const melody = new MelodySystem(1);
    expect(melody.recordVerb('unknown-verb')).toEqual([]);
    const phrase = melody.recordVerb('bridge', 'arvale');
    expect(phrase.length).toBeGreaterThan(0);
    expect(phrase.length).toBeLessThanOrEqual(MAX_MELODY_VOICES);
    expect(phrase.every((n) => n.layer === 'journey')).toBe(true);

    for (let i = 0; i < 20; i++) melody.recordVerb('lantern', 'niruna');
    expect(melody.dayLine().length).toBeLessThanOrEqual(12);

    const restored = new MelodySystem(1);
    restored.load(melody.serialize());
    expect(restored.dayLine()).toEqual(melody.dayLine());
    restored.clearDay();
    expect(restored.dayLine()).toEqual([]);
  });
});
