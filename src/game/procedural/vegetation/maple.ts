import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, blob, transform } from '../geometry';

export interface MapleParams {
  height: number;
  trunkThickness: number;
  canopyClusters: number;
  canopyRadius: number;
  seed: number;
}

export const DEFAULT_MAPLE: MapleParams = {
  height: 4.5,
  trunkThickness: 0.32,
  canopyClusters: 12,
  canopyRadius: 1.0,
  seed: 7,
};

/**
 * Momiji (Japanese maple): slender trunk spreading into a wide, flattened
 * vermilion canopy. Layered reds (deep underneath, amber on top) give the
 * autumn volume. Deterministic per seed.
 */
export function createMaple(p: Partial<MapleParams> = {}): THREE.Group {
  const params = { ...DEFAULT_MAPLE, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();

  // Trunk — the foot carries the §7 baked ground darkening.
  const trunk = bakeGroundShade(taperedCylinder(params.trunkThickness, params.trunkThickness * 0.65, params.height, 6));
  tree.add(new THREE.Mesh(trunk, variantMaterial(MAT.barkDark())));

  // Branches spread wider and flatter than sakura's.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const br = taperedCylinder(params.trunkThickness * 0.3, params.trunkThickness * 0.12, 1.8, 5);
    transform(br, { rotZ: 0.85, rotY: a, y: params.height * 0.62 });
    tree.add(new THREE.Mesh(br, MAT.barkDark()));
  }

  // Flattened crown mass.
  const crownY = params.height * 0.88;
  const crown = blob(params.canopyRadius * 1.25, 0.55, 8);
  transform(crown, { y: crownY + 0.3 });
  tree.add(new THREE.Mesh(crown, MAT.leafMaple()));

  for (let i = 0; i < params.canopyClusters; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.3, 1.7) * params.canopyRadius;
    const dy = rng.range(-0.5, 1.0);
    const b = blob(params.canopyRadius * rng.range(0.55, 1.0), 0.55, 7);
    transform(b, {
      x: Math.cos(a) * r,
      y: crownY + dy,
      z: Math.sin(a) * r,
    });
    const material = dy < -0.3 ? MAT.leafMapleDeep() : dy > 0.4 ? MAT.leafMapleLight() : MAT.leafMaple();
    tree.add(new THREE.Mesh(b, material));
  }

  return tree;
}
