import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, cone } from '../geometry';

export interface PineParams {
  height: number;
  trunkThickness: number;
  layerCount: number;
  layerRadius: number;
  seed: number;
}

export const DEFAULT_PINE: PineParams = {
  height: 7,
  trunkThickness: 0.35,
  layerCount: 5,
  layerRadius: 1.8,
  seed: 4,
};

/**
 * Pine / conifer: straight trunk + stacked, slightly ragged conical foliage
 * tiers that narrow toward the top and lighten from deep forest green at the
 * skirt to mid/light needles on the crown. Japanese hillside influence.
 */
export function createPine(p: Partial<PineParams> = {}): THREE.Group {
  const params = { ...DEFAULT_PINE, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'pine';

  const barkMat = variantMaterial(MAT.bark());
  const trunk = bakeGroundShade(
    taperedCylinder(params.trunkThickness, params.trunkThickness * 0.42, params.height * 0.99, 7),
    Math.min(0.55, Math.max(0.3, params.height * 0.09)),
  );
  tree.add(new THREE.Mesh(trunk, barkMat));

  const flare = bakeGroundShade(
    taperedCylinder(params.trunkThickness * 1.42, params.trunkThickness * 1.02, 0.32, 7),
    0.32,
  );
  tree.add(new THREE.Mesh(flare, barkMat));

  const layers = Math.max(3, Math.round(params.layerCount));
  // One extra tier fills the lower skirt, and each tier carries a smaller
  // offset cone so the silhouette reads ragged instead of machined.
  const tiers = layers + 1;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = params.height * (0.27 + t * 0.62);
    const r = params.layerRadius * (1 - t * 0.72) * rng.range(0.86, 1.1);
    const h = params.height * rng.range(0.2, 0.24);
    const deep = t < 0.34;
    const mid = t >= 0.34 && t < 0.72;
    const mainMat = deep ? MAT.leafDark() : mid ? MAT.leafMid() : MAT.leafLight();

    const c = cone(r, h, 6);
    c.rotateY(rng.range(0, Math.PI * 2));
    c.translate(0, y, 0);
    tree.add(new THREE.Mesh(c, mainMat));

    // Smaller side skirt lobe gives the tier a wind-swept break.
    const a = rng.range(0, Math.PI * 2);
    const off = r * rng.range(0.28, 0.46);
    const sub = cone(r * rng.range(0.5, 0.62), h * rng.range(0.72, 0.86), 5);
    sub.translate(Math.cos(a) * off, y - h * 0.06, Math.sin(a) * off);
    const subMat = deep ? MAT.leafMid() : mid ? MAT.leafDark() : MAT.leafMid();
    tree.add(new THREE.Mesh(sub, subMat));
  }

  return tree;
}
