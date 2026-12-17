import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, cone, blob } from '../geometry';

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
  frondCount: 9,
  frondLength: 3.2,
  frondWidth: 0.6,
  coconutCount: 3,
  curvature: 0.45,
  seed: 1,
};

/**
 * Coconut palm: curved/leaning trunk, radial fronds (tapered cones), optional
 * coconuts. Deterministic per seed. `height` and `curvature` are requests for a
 * site, so they are clamped into the §7 band rather than honoured exactly.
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
  const tube = new THREE.TubeGeometry(curve, trunkSegments * 2, params.trunkThickness, 5, false);
  // §7 baked occlusion: the lowest 0.4 m of the trunk darkens toward #2A3A3E.
  bakeGroundShade(tube);
  const trunk = new THREE.Mesh(tube, variantMaterial(MAT.bark()));
  trunk.castShadow = true;
  tree.add(trunk);

  const top = trunkPts[trunkPts.length - 1]!;

  // Fronds: curved tapered leaves radiating from the crown.
  for (let i = 0; i < params.frondCount; i++) {
    const angle = (i / params.frondCount) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const droop = rng.range(0.15, 0.5);
    const len = params.frondLength * rng.range(0.8, 1.1);
    // A frond is a stretched, flattened cone angled outward and drooping.
    const frond = cone(params.frondWidth, len, 4);
    frond.scale(1, 1, 0.25);
    frond.rotateX(Math.PI / 2 - droop); // tilt down
    frond.rotateY(angle);
    frond.translate(top.x, top.y, top.z);
    const frondMesh = new THREE.Mesh(frond, MAT.palmFrond());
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