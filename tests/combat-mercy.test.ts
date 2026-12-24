import { describe, it, expect } from 'vitest';
import { CombatSystem } from '@/game/gameplay/CombatSystem';
import { CombatAI } from '@/game/gameplay/CombatAI';

describe('Combat mercy', () => {
  it('blocks attacks when stamina is exhausted but never locks the player', () => {
    const cs = new CombatSystem();
    cs.stamina = 0;
    const out = cs.light();
    expect(out.success).toBe(false);
    cs.update(1);
    expect(cs.stamina).toBeGreaterThan(0);
    cs.stamina = 0;
    expect(() => cs.heavy()).not.toThrow();
  });

  it('dodge grants i-frames that negate a hit', () => {
    const cs = new CombatSystem();
    const d = cs.dodge();
    expect((d.iframes ?? d.iFrames ?? 0)).toBeGreaterThan(0);
    expect(cs.iframes).toBeGreaterThan(0);
    expect(cs.receiveHit(10)).toBe(false);
  });

  it('parry window staggers and refunds stamina', () => {
    const cs = new CombatSystem();
    cs.stamina = 50;
    cs.parry();
    const spent = 50 - cs.stamina;
    const out = cs.tryParry();
    expect(out.result).toBe('stagger');
    expect(cs.stamina).toBeGreaterThan(50 - spent);
  });

  it('Spirit Pulse calms a Hollow', () => {
    const ai = new CombatAI();
    ai.spawn('hollow', 'h1', 0, 0);
    const cs = new CombatSystem();
    cs.spiritPulse({ threats: ai.list, x: 0, z: 0, radius: 6 });
    expect(ai.get('h1')?.state).toBe('calmed');
  });

  it('Drifter mercy resolution marks them recruitable', () => {
    const ai = new CombatAI();
    ai.spawn('drifter', 'd1', 0, 0);
    const ok = ai.resolveMercy('d1', 'disarm');
    expect(ok).toBe(true);
    expect(ai.get('d1')?.recruitable).toBe(true);
  });

  it('AI activeCount never exceeds 6', () => {
    const ai = new CombatAI();
    for (let i = 0; i < 10; i++) ai.spawn('rooter', 'r' + i, i, i);
    expect(ai.activeCount).toBeLessThanOrEqual(6);
  });

  it('no XP or kill counters exist in state', () => {
    const cs = new CombatSystem();
    const ai = new CombatAI();
    const serialized = JSON.stringify({ cs: cs.serialize(), threats: ai.threats });
    expect(serialized.toLowerCase()).not.toContain('xp');
    expect(serialized.toLowerCase()).not.toContain('kill');
    expect((cs as any).xp).toBeUndefined();
    expect((cs as any).kills).toBeUndefined();
    expect((ai as any).kills).toBeUndefined();
  });
});
