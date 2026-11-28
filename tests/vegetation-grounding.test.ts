import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';

describe('procedural vegetation grounding', () => {
  it('keeps a Ghibli broadleaf trunk and root flare on the terrain plane', () => {
    const tree = createGhibliTree({ height: 5, canopy: 2, seed: 7 });
    const bounds = new THREE.Box3().setFromObject(tree);

    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(bounds.min.y).toBeLessThan(0.01);
  });
});
