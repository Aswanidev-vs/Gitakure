import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { VillageGenerator } from '@/game/world/VillageGenerator';
import { resolveCollisionsPure, type Collider, type CylinderCollider } from '@/game/systems/MovementSystem';

function box(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number): Collider {
  return {
    min: new THREE.Vector3(minX, minY, minZ),
    max: new THREE.Vector3(maxX, maxY, maxZ),
  };
}

const R = 0.4;

describe('resolveCollisionsPure', () => {
  const wall = box(-2, 2, 0, 3, -2, 2);

  it('pushes the player out of a solid wall', () => {
    const out = resolveCollisionsPure(0, 2.1, 0, R, [wall], []);
    expect(out.z).toBeCloseTo(2 + R, 5);
  });

  it('leaves a clear position untouched', () => {
    const out = resolveCollisionsPure(10, 10, 0, R, [wall], []);
    expect(out).toEqual({ x: 10, z: 10 });
  });

  it('lets the player pass over a low obstacle when airborne above it', () => {
    const bench = box(-1, 1, 0, 0.5, -0.3, 0.3);
    expect(resolveCollisionsPure(0, 0, 0, R, [bench], [])).not.toEqual({ x: 0, z: 0 });
    // Feet above the bench top: no push.
    expect(resolveCollisionsPure(0, 0, 0.6, R, [bench], [])).toEqual({ x: 0, z: 0 });
  });

  it('lets the player walk under an obstacle that is entirely overhead', () => {
    const bridgeDeck = box(-3, 3, 3, 3.6, -1, 1);
    expect(resolveCollisionsPure(0, 0, 0, R, [bridgeDeck], [])).toEqual({ x: 0, z: 0 });
  });

  it('pushes out of a tree trunk radially to trunk + player radius', () => {
    const trunk: CylinderCollider = { x: 0, z: 0, radius: 0.25, top: 5 };
    const out = resolveCollisionsPure(0.1, 0, 0, R, [], [trunk]);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(0.65, 5);
  });

  it('does not divide by zero when the player stands dead centre of a trunk', () => {
    const trunk: CylinderCollider = { x: 5, z: 5, radius: 0.3, top: 5 };
    const out = resolveCollisionsPure(5, 5, 0, R, [], [trunk]);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(Number.isFinite(out.z)).toBe(true);
    expect(Math.hypot(out.x - 5, out.z - 5)).toBeCloseTo(0.7, 5);
  });

  it('resolves dynamic actor blockers with the actor height supplied by the caller', () => {
    const npc = { x: 0, z: 0, radius: 0.34, top: 1.4 };
    const blocked = resolveCollisionsPure(0.1, 0, 0, R, [], [], 1.75, [npc]);
    expect(Math.hypot(blocked.x, blocked.z)).toBeCloseTo(0.74, 5);

    const overhead = resolveCollisionsPure(0.1, 0, 0, R, [], [], 1.75, [{ ...npc, top: -0.1 }]);
    expect(overhead).toEqual({ x: 0.1, z: 0 });
  });
});

describe('Village collision detection', () => {
  const terrain = new TerrainSystem({ segments: 48 });
  const village = new VillageGenerator(terrain);
  village.build();

  it('registers colliders for solid landmarks', () => {
    expect(village.colliders.length).toBeGreaterThan(8);
  });

  it('wraps each house footprint in an AABB above ground', () => {
    const houses = village.colliders.filter((c) => c.max.y - c.min.y > 3);
    expect(houses.length).toBeGreaterThanOrEqual(4);
    for (const c of houses) {
      expect(c.max.x).toBeGreaterThan(c.min.x);
      expect(c.max.z).toBeGreaterThan(c.min.z);
      const centre = new THREE.Vector3().addVectors(c.min, c.max).multiplyScalar(0.5);
      expect(centre.x).toBeGreaterThan(-40);
      // The pagoda collider at z=-72 is a tall landmark, not a house.
      expect(centre.z).toBeGreaterThan(-80);
    }
  });

  it('collides with the village fences and the pagoda base', () => {
    const inside = (x: number, z: number) =>
      village.colliders.some((c) => x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z);
    // Fence segments (VillageGenerator.buildVillageFences): vertical at x=14,
    // horizontals at z=-18 and z=-4.
    expect(inside(14, -5)).toBe(true);
    expect(inside(23, -18)).toBe(true);
    expect(inside(8.5, -4)).toBe(true);
    const pagodaZ = -72;
    const pagodaX = terrain.riverCenterAt(pagodaZ) + terrain.opts.riverHalfWidth + 2;
    expect(inside(pagodaX, pagodaZ)).toBe(true);
  });

  it('registers the dock deck as walkable instead of pass-through', () => {
    const dock = village.walkableArches.find((a) => a.arch === 0 && a.halfLen === 1.6);
    expect(dock).toBeDefined();
  });

  it('keeps the ground around the campfire walkable', () => {
    const clear = village.campfirePosition;
    const spot = { x: clear.x + 1.5, z: clear.z };
    const blocking = village.colliders.some((c) =>
      spot.x > c.min.x - 0.4 && spot.x < c.max.x + 0.4 &&
      spot.z > c.min.z - 0.4 && spot.z < c.max.z + 0.4,
    );
    expect(blocking).toBe(false);
  });
});
