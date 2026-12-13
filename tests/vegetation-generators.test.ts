import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createBanana } from '@/game/procedural/vegetation/banana';
import { createMaple } from '@/game/procedural/vegetation/maple';

function meshCount(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) n += 1;
  });
  return n;
}

function disposeAll(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry?.dispose();
  });
}

function heightOf(root: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(root);
  return box.max.y - box.min.y;
}

describe('banana generator', () => {
  it('builds a clumped plant roughly the requested height', () => {
    const plant = createBanana({ height: 3, seed: 42 });
    expect(meshCount(plant)).toBeGreaterThan(8);
    const h = heightOf(plant);
    expect(h).toBeGreaterThan(2.2);
    expect(h).toBeLessThan(4.2);
    disposeAll(plant);
  });

  it('is deterministic per seed', () => {
    const a = createBanana({ height: 3, seed: 7 });
    const b = createBanana({ height: 3, seed: 7 });
    expect(meshCount(a)).toBe(meshCount(b));
    expect(heightOf(a)).toBeCloseTo(heightOf(b), 5);
    disposeAll(a);
    disposeAll(b);
  });
});

describe('maple generator', () => {
  it('builds a trunk with a flattened vermilion canopy near the requested height', () => {
    const tree = createMaple({ height: 4.5, seed: 11 });
    expect(meshCount(tree)).toBeGreaterThan(10);
    const h = heightOf(tree);
    expect(h).toBeGreaterThan(4.2);
    expect(h).toBeLessThan(6.8);
    disposeAll(tree);
  });

  it('is deterministic per seed', () => {
    const a = createMaple({ height: 4.5, seed: 3 });
    const b = createMaple({ height: 4.5, seed: 3 });
    expect(meshCount(a)).toBe(meshCount(b));
    expect(heightOf(a)).toBeCloseTo(heightOf(b), 5);
    disposeAll(a);
    disposeAll(b);
  });
});
