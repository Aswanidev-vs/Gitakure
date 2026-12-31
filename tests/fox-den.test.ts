import { describe, expect, it } from 'vitest';
import { FoxDen } from '@/game/world/setpieces/FoxDen';

function makeCtx(overrides: Partial<{ playerX: number; playerZ: number; fish: boolean }> = {}) {
  const grants: string[] = [];
  const consumed: string[] = [];
  const c = {
    playerX: overrides.playerX ?? 0,
    playerZ: overrides.playerZ ?? 0,
    time: 0,
    hasItem: (id: string) => (id === 'fish' ? (overrides.fish ?? false) : false),
    consumeItem: (id: string) => { consumed.push(id); return true; },
    grantReward: (id: string) => { grants.push(id); },
  };
  return { c, grants, consumed };
}

describe('FoxDen', () => {
  it('starts undiscovered', () => {
    const den = new FoxDen();
    expect(den.phase).toBe('undiscovered');
    expect(den.progress).toBe(0);
  });

  it('becomes available near the tracks', () => {
    const den = new FoxDen();
    const { c } = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, c);
    expect(den.phase).toBe('available');
  });

  it('becomes active near the den', () => {
    const den = new FoxDen();
    const a = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, a.c);
    const b = makeCtx({ playerX: 42, playerZ: -30 });
    den.update(0.1, b.c);
    expect(den.phase).toBe('active');
  });

  it('active without fish fails and stays active', () => {
    const den = new FoxDen();
    const a = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, a.c);
    const b = makeCtx({ playerX: 42, playerZ: -30 });
    den.update(0.1, b.c);
    const res = den.interact(b.c);
    expect(res.ok).toBe(false);
    expect(den.phase).toBe('active');
  });

  it('with fish completes and grants reward', () => {
    const den = new FoxDen();
    const a = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, a.c);
    const b = makeCtx({ playerX: 42, playerZ: -30, fish: true });
    den.update(0.1, b.c);
    const res = den.interact(b.c);
    expect(res.ok).toBe(true);
    expect(den.phase).toBe('completed');
    expect(den.progress).toBe(1);
    expect(b.grants).toContain('fox_companion');
  });

  it('completed re-interact is friendly', () => {
    const den = new FoxDen();
    const a = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, a.c);
    const b = makeCtx({ playerX: 42, playerZ: -30, fish: true });
    den.update(0.1, b.c);
    den.interact(b.c);
    const res = den.interact(b.c);
    expect(res.ok).toBe(true);
    expect(res.message).toBe('The fox curls beside you.');
  });

  it('serialize round-trips', () => {
    const den = new FoxDen();
    const a = makeCtx({ playerX: 30, playerZ: -18 });
    den.update(0.1, a.c);
    const b = makeCtx({ playerX: 42, playerZ: -30, fish: true });
    den.update(0.1, b.c);
    den.interact(b.c);
    const data = den.serialize();
    const den2 = new FoxDen();
    den2.load(data);
    expect(den2.phase).toBe('completed');
    expect(den2.progress).toBe(1);
  });

  it('far away stays undiscovered', () => {
    const den = new FoxDen();
    const { c } = makeCtx({ playerX: 0, playerZ: 0 });
    den.update(0.1, c);
    expect(den.phase).toBe('undiscovered');
  });
});
