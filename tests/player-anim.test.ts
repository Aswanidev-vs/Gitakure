import { describe, it, expect, vi, beforeAll } from 'vitest';

// Isolate the async GLB loader: in Node it would try to fetch a relative URL.
vi.mock('@/game/entities/RiggedCharacter', () => ({
  loadRiggedCharacter: () => new Promise(() => {}),
  peekRiggedCharacter: () => null,
}));

// Minimal canvas stub: the character rigs paint face/shadow textures on
// construction, which needs a DOM in the browser but not in Node tests.
beforeAll(() => {
  const gradient = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = new Proxy({}, {
    get: (target, prop) => prop in target ? target[prop as string] : () => gradient,
    set: (target, prop, value) => { target[prop as string] = value; return true; },
  });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  });
});

const { Player } = await import('@/game/entities/Player');

describe('Player one-shot animations', () => {
  it('plays a harvest action and protects it from locomotion overrides', () => {
    const player = new Player();
    player.playAction('harvest', 0.9);
    player.setAnim('walk');
    player.update(0.016, 1);
    expect(player.currentAnim).toBe('harvest');
  });

  it('returns to idle after the action timer expires', () => {
    const player = new Player();
    player.playAction('wave', 0.5);
    for (let i = 0; i < 40; i++) player.update(0.02, 0);
    expect(player.currentAnim).toBe('idle');
  });
});
