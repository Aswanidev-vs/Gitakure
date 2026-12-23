import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, cone } from '../geometry';
import { addMerged } from './foliage';

export interface PineParams {
  height: number;
  trunkThickness: number;
  layerCount: number;
  layerRadius: number;
  seed: number;
  /**
   * Radial segments for foliage cones. Undefined keeps legacy counts (main
   * tiers 6, skirt lobes 5) for background/wilderness pines; hero/village
   * pines pass ~10–12 and additionally get angle-jittered (ragged) tiers and
   * a second skirt lobe per tier. Tier placement never depends on this value.
   */
  detailSegments?: number;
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
 * Trunk+flare merge into one bark mesh and cones merge per colour pass
 * (deep/mid/light), so a background pine is 4 draws before cell merging.
 */
export function createPine(p: Partial<PineParams> = {}): THREE.Group {
  const params = { ...DEFAULT_PINE, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'pine';

  const detail =
    params.detailSegments === undefined ? undefined : THREE.MathUtils.clamp(Math.round(params.detailSegments), 6, 14);
  const segMain = detail ?? 6;
  const segSub = detail === undefined ? 5 : Math.max(5, detail - 2);
  const segBark = detail === undefined ? 7 : Math.max(7, Math.min(12, detail - 2));
  // Hero-only jitter/extra-lobe stream: kept off the placement rng so tier
  // positions for a seed are identical between background and hero builds.
  const heroRng = detail === undefined ? null : new Rng((params.seed ^ 0x51ab) >>> 0);

  const barkMat = variantMaterial(MAT.bark());
  const barkGeos: THREE.BufferGeometry[] = [];
  barkGeos.push(
    bakeGroundShade(
      taperedCylinder(params.trunkThickness, params.trunkThickness * 0.42, params.height * 0.99, segBark),
      Math.min(0.55, Math.max(0.3, params.height * 0.09)),
    ),
  );
  barkGeos.push(
    bakeGroundShade(taperedCylinder(params.trunkThickness * 1.42, params.trunkThickness * 1.02, 0.32, segBark), 0.32),
  );
  addMerged(tree, barkGeos, barkMat);

  const layers = Math.max(3, Math.round(params.layerCount));
  // One extra tier fills the lower skirt, and each tier carries a smaller
  // offset cone so the silhouette reads ragged instead of machined.
  const tiers = layers + 1;
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const pushCone = (geo: THREE.BufferGeometry, mat: THREE.Material): void => {
    const list = buckets.get(mat);
    if (list) list.push(geo);
    else buckets.set(mat, [geo]);
  };

  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = params.height * (0.27 + t * 0.62);
    const r = params.layerRadius * (1 - t * 0.72) * rng.range(0.86, 1.1);
    const h = params.height * rng.range(0.2, 0.24);
    const deep = t < 0.34;
    const mid = t >= 0.34 && t < 0.72;
    const mainMat = deep ? MAT.leafDark() : mid ? MAT.leafMid() : MAT.leafLight();

    const c = cone(r, h, segMain);
    c.rotateY(rng.range(0, Math.PI * 2));
    if (heroRng) {
      // Ragged rim: scale each vertex radially by a smooth angular function
      // (integer frequencies keep the cone seam welded). Phase draws come
      // from the hero stream, never the placement rng.
      const ph1 = heroRng.range(0, Math.PI * 2);
      const ph2 = heroRng.range(0, Math.PI * 2);
      const pos = c.getAttribute('position');
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vz = pos.getZ(v);
        if (vx * vx + vz * vz < 1e-8) continue;
        const ang = Math.atan2(vz, vx);
        const f = 1 + 0.09 * Math.sin(3 * ang + ph1) + 0.06 * Math.sin(5 * ang + ph2);
        pos.setX(v, vx * f);
        pos.setZ(v, vz * f);
      }
      c.computeVertexNormals();
    }
    c.translate(0, y, 0);
    pushCone(c, mainMat);

    // Smaller side skirt lobe gives the tier a wind-swept break.
    const a = rng.range(0, Math.PI * 2);
    const off = r * rng.range(0.28, 0.46);
    const sub = cone(r * rng.range(0.5, 0.62), h * rng.range(0.72, 0.86), segSub);
    sub.translate(Math.cos(a) * off, y - h * 0.06, Math.sin(a) * off);
    const subMat = deep ? MAT.leafMid() : mid ? MAT.leafDark() : MAT.leafMid();
    pushCone(sub, subMat);

    if (heroRng) {
      // Second skirt lobe on the opposite break of the tier (hero stream).
      const a2 = a + Math.PI + heroRng.range(-0.7, 0.7);
      const off2 = r * heroRng.range(0.24, 0.42);
      const sub2 = cone(r * heroRng.range(0.42, 0.55), h * heroRng.range(0.66, 0.82), segSub);
      sub2.translate(Math.cos(a2) * off2, y - h * 0.1, Math.sin(a2) * off2);
      pushCone(sub2, deep ? MAT.leafDark() : mid ? MAT.leafLight() : MAT.leafMid());
    }
  }

  for (const [mat, geos] of buckets) addMerged(tree, geos, mat);

  return tree;
}
