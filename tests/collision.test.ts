import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { VillageGenerator } from '@/game/world/VillageGenerator';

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
      expect(centre.z).toBeGreaterThan(-40);
    }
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
