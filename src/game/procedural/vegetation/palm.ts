import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, blob } from '../geometry';
import { curvedFrondGeometry } from './foliage';

export interface PalmParams {
  height: number;
  trunkThickness: number;
  frondCount: number;
  frondLength: number;
  frondWidth: number;
  coconutCount: number;
  curvature: number; // 0..1 where inside the lean band this palm sits
  seed: number;
}

// §7 silhouette: palms stand 7-11 m and lean 4-9° by seed. The 5-7 m band
// belongs to bamboo and the palms alone, so the horizon stays readable.
export const PALM_HEIGHT_BAND = { min: 7, max: 11 } as const;
export const PALM_LEAN_DEG = { min: 4, max: 9 } as const;

export const DEFAULT_PALM: PalmParams = {
  height: 9,
  trunkThickness: 0.35,
  frondCount: 7,
  frondLength: 3.2,
  frondWidth: 0.6,
  coconutCount: 2,
  curvature: 0.45,
  seed: 1,
};

/**
 * Coconut palm: curved/leaning ringed trunk, a full crown of arched, drooping
 * fronds (young upright leaves above mature outer fronds), optional coconuts.
 * Deterministic per seed. `height` and `curvature` are requests for a site, so
 * they are clamped into the §7 band rather than honoured exactly.
 */
export function createCoconutPalm(p: Partial<PalmParams> = {}): THREE.Group {
  const params = { ...DEFAULT_PALM, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'coconut-palm';

  // The crown of fronds rises ~1.2-1.7 m above the trunk, so the trunk is
  // clamped short of the top of the band: what lands in the world is a palm
  // whose silhouette is inside 7-11 m, not whose trunk is.
  // `??` because a caller spreading a Partial can pass an explicit undefined.
  const height = THREE.MathUtils.clamp(
    params.height ?? DEFAULT_PALM.height,
    PALM_HEIGHT_BAND.min,
    PALM_HEIGHT_BAND.max - 1.7,
  );
  // The lean is a true angle from vertical (4-9°), picked by seed inside the
  // band so no two palms in a grove share a silhouette.
  const leanDeg = THREE.MathUtils.clamp(
    PALM_LEAN_DEG.min +
      THREE.MathUtils.clamp(params.curvature ?? DEFAULT_PALM.curvature, 0, 1) * (PALM_LEAN_DEG.max - PALM_LEAN_DEG.min) +
      (rng.next() - 0.5) * 1.6,
    PALM_LEAN_DEG.min,
    PALM_LEAN_DEG.max,
  );
  const lean = Math.tan(THREE.MathUtils.degToRad(leanDeg)) * height;

  // Trunk: stacked segments following a quadratic lean curve.
  const trunkSegments = 6;
  const dir = rng.range(0, Math.PI * 2);
  const trunkPts: THREE.Vector3[] = [];
  for (let i = 0; i <= trunkSegments; i++) {
    const t = i / trunkSegments;
    const y = t * height;
    const offset = t * t * lean;
    trunkPts.push(new THREE.Vector3(Math.cos(dir) * offset, y, Math.sin(dir) * offset));
  }
  const curve = new THREE.CatmullRomCurve3(trunkPts);
  const tube = new THREE.TubeGeometry(curve, trunkSegments * 2, params.trunkThickness, 6, false);
  // §7 baked occlusion: the lowest 0.4 m of the trunk darkens toward #2A3A3E.
  bakeGroundShade(tube);
  const trunk = new THREE.Mesh(tube, variantMaterial(MAT.bark()));
  trunk.castShadow = true;
  tree.add(trunk);

  const top = trunkPts[trunkPts.length - 1]!;

  // Fronds: two young upright blades in the crown, then a full ring of
  // arching mature fronds that droop past horizontal. All rise no more than
  // ~1.3 m above the trunk tip so the 7-11 m silhouette band holds.
  const frondCount = Math.max(4, Math.round(params.frondCount));
  for (let i = 0; i < frondCount; i++) {
    const young = i < 2;
    const angle = (i / frondCount) * Math.PI * 2 + rng.range(-0.24, 0.24);
    const len = params.frondLength * rng.range(0.78, 1.08) * (young ? 0.5 : 1);
    const tilt = young ? rng.range(0.56, 0.78) : rng.range(1.1, 1.42);
    const droop = young ? rng.range(0.24, 0.4) : rng.range(0.36, 0.64);
    const width = params.frondWidth * (young ? 0.85 : 1.9) * rng.range(0.9, 1.08);
    const frond = curvedFrondGeometry({
      length: len,
      width,
      tilt,
      droop,
      yaw: angle,
      fold: 0.42,
      serration: young ? 0 : 0.26,
      lengthSegments: 5,
      widthSegments: 3,
    });
    frond.translate(top.x, top.y, top.z);
    const material = young ? MAT.leafLight() : i % 4 === 1 ? MAT.leafMid() : MAT.palmFrond();
    const frondMesh = new THREE.Mesh(frond, material);
    frondMesh.castShadow = true;
    tree.add(frondMesh);
  }

  // Coconuts: small clusters at the crown base.
  for (let i = 0; i < params.coconutCount; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = params.trunkThickness * 1.5;
    const c = blob(0.22, 0.9, 6);
    c.translate(top.x + Math.cos(a) * r, top.y - 0.15, top.z + Math.sin(a) * r);
    tree.add(new THREE.Mesh(c, MAT.leafDark()));
  }

  return tree;
}
