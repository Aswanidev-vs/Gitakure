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

describe('FarmSystem seasonal growth', () => {
  it('grows faster in summer than in winter', () => {
    const summer = new FarmSystem(0, 0, 0);
    const winter = new FarmSystem(0, 0, 0);
    summer.plant(1); winter.plant(1);
    summer.update(1.14, 'summer');
    winter.update(1.14, 'winter');
    expect(summer.ready).toBe(true);
    expect(winter.ready).toBe(false);
    expect(winter.progressValue).toBeLessThan(summer.progressValue);
  });

  it('eventually ripens in winter', () => {
    const farm = new FarmSystem(0, 0, 0);
    farm.plant(1);
    farm.update(1 + 0.16 / 0.3 + 0.01, 'winter');
    expect(farm.ready).toBe(true);
  });
});
