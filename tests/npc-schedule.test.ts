import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { MovementSystem } from '@/game/systems/MovementSystem';

vi.mock('@/game/entities/contactShadow', () => ({
  createContactShadow: () => new THREE.Group(),
}));

beforeAll(() => {
  const gradient = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = new Proxy({}, {
    get: (t, p) => p in t ? t[p as string] : () => gradient,
    set: (t, p, v) => { t[p as string] = v; return true; },
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
});

const { NPC } = await import('@/game/entities/NPC');

function make() {
  return new NPC({
    name: 'Test', role: 'maiden', wanderRadius: 3, seed: 7,
    schedule: [
      { start: 0, x: 5, z: 5 },
      { start: 0.4, x: 12, z: -8 },
      { start: 0.75, x: 5, z: 5 },
    ],
  }, new THREE.Vector3(5, 0, 5));
}

describe('NPC expressions', () => {
  it('talkTo flashes a reaction face that relaxes back over time', () => {
    const npc = make();
    expect(() => npc.setExpression('happy')).not.toThrow();
    expect(() => npc.talkTo(new THREE.Vector3(6, 0, 5))).not.toThrow();
    // Past the reaction window the base face is restored without error.
    expect(() => npc.update(3)).not.toThrow();
  });
});

describe('NPC contextual dialogue', () => {
  it('falls back to the everyday line with no context', () => {
    const npc = make();
    expect(npc.getDialogue()).toContain('beautiful day');
  });

  it('notices rain', () => {
    const npc = new NPC({ name: 'Rain', role: 'farmer', wanderRadius: 3, seed: 3 }, new THREE.Vector3());
    expect(npc.getDialogue({ timeOfDay: 0.5, weather: 'lightRain', friendship: 0 })).toContain('paddy');
  });

  it('notices night', () => {
    const npc = new NPC({ name: 'Night', role: 'elder-man', wanderRadius: 3, seed: 3 }, new THREE.Vector3());
    expect(npc.getDialogue({ timeOfDay: 0.9, weather: 'clear', friendship: 0 })).toContain('lanterns');
  });

  it('lets friendship outrank weather and time', () => {
    const npc = new NPC({ name: 'Friend', role: 'child', wanderRadius: 3, seed: 3 }, new THREE.Vector3());
    const line = npc.getDialogue({ timeOfDay: 0.9, weather: 'heavyRain', friendship: 8 });
    expect(line).toContain('skipping stone');
  });

  it('uses the same context through talkTo', () => {
    const npc = make();
    const context = { timeOfDay: 0.5, weather: 'heavyRain', friendship: 0 };
    expect(npc.talkTo(new THREE.Vector3(0, 0, 0), context)).toBe(npc.getDialogue(context));
  });
});

describe('NPC daily schedules', () => {
  it('moves toward the morning waypoint', () => {
    const npc = make();
    npc.setWorldTime(0.1);
    npc.update(0.5);
    // Starting at home (5,5) equals the morning waypoint, so no forced travel.
    expect(npc.group.position.x).toBeCloseTo(5, 1);
  });

  it('switches to the work waypoint when time advances', () => {
    const npc = make();
    npc.setWorldTime(0.5);
    for (let i = 0; i < 60; i++) npc.update(0.1);
    expect(npc.group.position.x).toBeGreaterThan(5);
    expect(npc.group.position.z).toBeLessThan(5);
  });

  it('stops at a solid world collider instead of phasing through it', () => {
    const npc = new NPC({
      name: 'Blocked',
      role: 'maiden',
      wanderRadius: 3,
      seed: 8,
      schedule: [{ start: 0, x: 12, z: 5 }],
    }, new THREE.Vector3(5, 0, 5));
    const movement = new MovementSystem(new TerrainSystem({ segments: 24 }));
    movement.addCollider(new THREE.Vector3(6, 0, -10), new THREE.Vector3(8, 3, 10));

    npc.setWorldTime(0.1);
    for (let i = 0; i < 100; i++) npc.update(0.1, movement);

    expect(npc.group.position.x).toBeLessThanOrEqual(6 - npc.collisionRadius + 0.001);
  });
});
