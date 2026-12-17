import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, transform } from '../geometry';

export interface BambooParams {
  stalkCount: number;
  stalkHeight: number;
  stalkRadius: number;
  nodeSegments: number;
  spread: number;
  seed: number;
}

// §7 silhouette: bamboo comes in runs of 5-9 culms at 8-14 m, #8FB34A with
// #6B7F3A nodes. The run is the unit of planting; a single culm never stands.
export const BAMBOO_CULMS = { min: 5, max: 9 } as const;
export const BAMBOO_HEIGHT = { min: 8, max: 14 } as const;

export const DEFAULT_BAMBOO: BambooParams = {
  stalkCount: 7,
  stalkHeight: 9,
  stalkRadius: 0.12,
  nodeSegments: 8,
  spread: 1.2,
  seed: 2,
};

/**
 * Bamboo run: 5-9 vertical segmented culms with visible nodes, varied heights
 * standing in the 8-14 m band and slight lean, in a small spread.
 */
export function createBamboo(p: Partial<BambooParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BAMBOO, ...p };
  const rng = new Rng(params.seed);
  const cluster = new THREE.Group();
  cluster.name = 'bamboo-run';

  const culms = THREE.MathUtils.clamp(Math.round(params.stalkCount), BAMBOO_CULMS.min, BAMBOO_CULMS.max);
  const stalkHeight = THREE.MathUtils.clamp(params.stalkHeight, BAMBOO_HEIGHT.min, BAMBOO_HEIGHT.max);
  // One vertex-coloured twin for the whole run: the culm colour stays #8FB34A
  // and the lowest 0.4 m of each culm carries the baked ground darkening.
  const leaf = variantMaterial(MAT.bamboo());
  const node = MAT.bambooNode();

  for (let s = 0; s < culms; s++) {
    const angle = (s / culms) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const dist = rng.range(0, params.spread);
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist;
    const h = THREE.MathUtils.clamp(stalkHeight * rng.range(0.86, 1.08), BAMBOO_HEIGHT.min, BAMBOO_HEIGHT.max);
    const lean = rng.range(0.04, 0.18);
    const leanDir = rng.range(0, Math.PI * 2);

    // Stalk: a thin cylinder. Every culm carries the baked contact darkening
    // at its base, which is what pins a stand of bamboo to the ground.
    const stalk = taperedCylinder(params.stalkRadius, params.stalkRadius * 0.7, h, 5);
    transform(stalk, { rotX: Math.cos(leanDir) * lean, rotZ: Math.sin(leanDir) * lean, x: bx, z: bz });
    bakeGroundShade(stalk);
    cluster.add(new THREE.Mesh(stalk, leaf));

    // Nodes: small torus-like rings along the stalk (simplified as short cylinders).
    for (let n = 1; n < params.nodeSegments; n++) {
      const t = n / params.nodeSegments;
      const ring = new THREE.CylinderGeometry(
        params.stalkRadius * 1.25,
        params.stalkRadius * 1.25,
        params.stalkRadius * 0.6,
        5,
      );
      ring.translate(
        bx + Math.cos(leanDir) * lean * t * h,
        t * h,
        bz + Math.sin(leanDir) * lean * t * h,
      );
      cluster.add(new THREE.Mesh(ring, node));
    }
  }

  return cluster;
}