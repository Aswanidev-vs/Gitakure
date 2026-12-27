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

  it('resolveStrike affects threats within reach and forward arc', () => {
    const ai = new CombatAI();
    const t = ai.spawn('drifter', 'd1', 0, 1.5)!;
    const cs = new CombatSystem();
    const out = cs.resolveStrike(0, 0, ai.list, false, 0, 1);
    expect(out.success).toBe(true);
    expect(out.affectedIds).toContain('d1');
    expect(t.state).toBe('stagger');
    expect(t.mercyOpen).toBe(true);
  });

  it('resolveStrike ignores threats out of range or behind', () => {
    const ai = new CombatAI();
    ai.spawn('drifter', 'far', 0, 5);
    ai.spawn('drifter', 'behind', 0, -1);
    const cs = new CombatSystem();
    const out = cs.resolveStrike(0, 0, ai.list, false, 0, 1);
    expect(out.affectedIds).not.toContain('far');
    expect(out.affectedIds).not.toContain('behind');
  });

  it('CombatAI moves threats toward player and attacks when telegraph finishes', () => {
    const ai = new CombatAI();
    const t = ai.spawn('rooter', 'r1', 1, 0)!;
    const hits: string[] = [];
    // force telegraph
    t.state = 'telegraph';
    t.telegraphTimer = 0.01;
    t.idleTimer = 0;
    ai.update(0.02, { playerX: 0, playerZ: 0, onPlayerHit: (th) => hits.push(th.id) });
    expect(hits).toContain('r1');
  });

  it('CombatAI parry staggers threat and refunds stamina', () => {
    const cs = new CombatSystem();
    cs.stamina = 40;
    const ai = new CombatAI(cs);
    const t = ai.spawn('drifter', 'd1', 0, 0)!;
    t.state = 'telegraph';
    t.telegraphTimer = 0.01;
    const before = cs.stamina;
    ai.update(0.02, { playerX: 0, playerZ: 0, parrying: true, combat: cs });
    expect(t.state).toBe('stagger');
    expect(cs.stamina).toBeGreaterThanOrEqual(before);
  });

  it('mercyPrompt and resolveMercy set flags per threat kind', () => {
    const ai = new CombatAI();
    const r = ai.spawn('rooter', 'r', 0, 0)!;
    const d = ai.spawn('drifter', 'd', 0, 0)!;
    const h = ai.spawn('hollow', 'h', 0, 0)!;
    expect(ai.mercyPrompt(r)).toBe(true);
    ai.resolveMercy('r');
    expect(r.fed).toBe(true);
    ai.resolveMercy('d', 'disarm');
    expect(d.recruitable).toBe(true);
    ai.resolveMercy('h');
    expect(h.relit).toBe(true);
  });

  it('ThreatVisuals pools and disposes', async () => {
    const { ThreatVisuals } = await import('@/game/rendering/ThreatVisuals');
    const tv = new ThreatVisuals();
    const threats = [{ id: 'a', kind: 'rooter', x: 0, z: 0, state: 'idle' } as any];
    tv.sync(threats, () => 0, 0.1);
    expect(tv.group.children.length).toBeGreaterThan(0);
    // fx pool
    expect(tv.parryFlash(0, 0)).toBe(true);
    tv.dispose();
    expect(tv.group.children.length).toBe(0);
  });
});
