import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createPaddyPlot, createRiverBoat } from '@/game/procedural/props';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { VillageGenerator } from '@/game/world/VillageGenerator';

const positions = (group: THREE.Group): number[][] =>
  group.children.map((child) =>
    Array.from((child as THREE.Mesh).geometry.getAttribute('position').array as Float32Array),
  );

describe('reference-signature procedural assets', () => {
  it('creates seeded paddy plots with water cells and seedlings', () => {
    const first = createPaddyPlot({ columns: 2, rows: 2, seed: 7 });
    const second = createPaddyPlot({ columns: 2, rows: 2, seed: 7 });

    expect(first.name).toBe('paddy-plot');
    // Merged to one draw call per material: water, seedlings, posts, markers.
    expect(first.children.length).toBe(4);
    expect(new Set(first.children.map((child) => ((child as THREE.Mesh).material as THREE.Material).uuid)).size).toBe(4);
    expect(positions(first)).toEqual(positions(second));
    expect(positions(first).every((vertices) => vertices.length > 0)).toBe(true);
  });

  it('normalizes empty dimensions instead of creating invalid geometry', () => {
    expect(() => createPaddyPlot({ width: 0, depth: 0, columns: 0, rows: 0 })).not.toThrow();
    expect(() => createRiverBoat({ length: 0, width: 0 })).not.toThrow();
  });

  it('creates a river boat with a stable scene name', () => {
    const boat = createRiverBoat({ seed: 3 });

    expect(boat.name).toBe('river-boat');
    // Hull, laterite trim rail, timber (cabin + mast) and sail share four
    // materials, so four draws.
    expect(boat.children).toHaveLength(4);
  });

  it('keeps merged props standing on the local origin so callers only set .position', () => {
    for (const prop of [createPaddyPlot({ columns: 2, rows: 2, seed: 7 }), createRiverBoat({ seed: 3 })]) {
      const bounds = new THREE.Box3().setFromObject(prop);
      expect(bounds.min.y).toBeCloseTo(0, 6);
      expect(bounds.max.y).toBeGreaterThan(0);
    }
  });

  it('places both reference-signature props in the village build', () => {
    const terrain = new TerrainSystem({ seed: 3, segments: 12 });
    const village = new VillageGenerator(terrain);
    const result = village.build();

    expect(result.group.getObjectByName('paddy-plot')).toBeDefined();
    expect(result.group.getObjectByName('river-boat')).toBeDefined();

    village.dispose();
    terrain.dispose();
  });
});
