import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('@/game/procedural/geometry', () => ({
  cone: () => new THREE.ConeGeometry(1, 1, 3),
  blob: () => new THREE.SphereGeometry(1, 4, 3),
}));
vi.mock('@/game/procedural/materials', () => {
  const stub = () => new THREE.MeshToonMaterial();
  return { MAT: { dirt: stub, woodDark: stub, leafMid: stub, flowerPink: stub } };
});

const { FarmSystem } = await import('@/game/systems/FarmSystem');

describe('FarmSystem', () => {
  it('plants, grows over world time, and harvests a crop', () => {
    const farm = new FarmSystem(0, 0, 0);
    expect(farm.isPlanted).toBe(false);
    expect(farm.plant(1)).toBe(true);
    expect(farm.plant(1)).toBe(false); // already planted
    expect(farm.label).toBe('Water the sprouts');

    farm.update(1 + 0.17);
    expect(farm.ready).toBe(true);
    expect(farm.label).toBe('Harvest the crop');
    expect(farm.harvest()).toBe('flower');
    expect(farm.isPlanted).toBe(false);
  });

  it('does not harvest before the crop is ready', () => {
    const farm = new FarmSystem(0, 0, 0);
    farm.plant(1);
    farm.update(1 + 0.05);
    expect(farm.ready).toBe(false);
    expect(farm.harvest()).toBeNull();
  });

  it('round-trips planted state through serialization', () => {
    const farm = new FarmSystem(0, 0, 0);
    farm.plant(3.2);
    const save = farm.serialize();
    const restored = new FarmSystem(0, 0, 0);
    restored.load(save);
    expect(restored.isPlanted).toBe(true);
    restored.update(3.2 + 0.17);
    expect(restored.ready).toBe(true);
  });
});
