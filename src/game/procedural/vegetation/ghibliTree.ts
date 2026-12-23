import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, blob, taperedCylinder } from '../geometry';
import {
  addMerged,
  createLeafClusterCards,
  leafCardMaterial,
  orientOutward,
  paintSolidColor,
  type LeafClusterSpec,
} from './foliage';

export interface GhibliTreeParams {
  height?: number;
  canopy?: number;
  seed?: number;
  /**
   * Radial segments for canopy lobes. Undefined keeps legacy counts (main 6,
   * lobes 5) for background/wilderness trees; village/hero trees pass ~10.
   * Lobe positions never depend on this value.
   */
  detailSegments?: number;
  /** Crossed leaf-puff cards merged onto the canopy surface. 0/undefined = none. */
  leafClusters?: number;
}

const GREEN_DEEP = new THREE.Color(0x3a6b3a);
const GREEN_MID = new THREE.Color(0x4f8f4f);
const GREEN_LIGHT = new THREE.Color(0x6fb56a);
const WHITE = new THREE.Color(1, 1, 1);

/**
 * Studio Ghibli broadleaf: a rooted, bark-shaded trunk carrying visible limbs
 * under a full, layered crown (deep green underside, mid green body, sunlit
 * top lobes). Deterministic per seed; sits exactly on the terrain plane (y=0).
 * Parts merge by material (dark bark 1 mesh, canopy 3 meshes by colour pass,
 * hero leaf cards 1 mesh) preserving the original cast-shadow flags.
 */
export function createGhibliTree(p: Partial<GhibliTreeParams> = {}): THREE.Group {
  const params: GhibliTreeParams = { height: 3.2, canopy: 1.6, seed: 1, ...p };
  const height = params.height ?? 3.2;
  const canopy = params.canopy ?? 1.6;
  const rng = new Rng(params.seed ?? 1);
  const g = new THREE.Group();
  g.name = 'ghibli-tree';

  const detail =
    params.detailSegments === undefined ? undefined : THREE.MathUtils.clamp(Math.round(params.detailSegments), 4, 14);
  const trunkSeg = detail === undefined ? 7 : Math.max(7, Math.min(12, detail - 2));
  const limbSeg = detail === undefined ? 5 : Math.max(5, Math.min(9, detail - 4));
  const segMain = detail ?? 6;
  const segLobe = detail === undefined ? 5 : Math.max(5, detail - 1);

  const trunkH = height * 0.45;
  const trunkGeo = bakeGroundShade(taperedCylinder(0.19, 0.105, trunkH, trunkSeg));
  const trunk = new THREE.Mesh(trunkGeo, variantMaterial(MAT.bark()));
  trunk.castShadow = true;
  g.add(trunk);

  // Root flare pinned at y=0 so the tree never floats on sloped ground.
  // Flare + limbs share the dark-bark variant (white vertex paint keeps the
  // original barkDark colour) and merge into one mesh.
  const darkBarkGeos: THREE.BufferGeometry[] = [];
  const flareGeo = taperedCylinder(0.3, 0.19, 0.28, trunkSeg);
  paintSolidColor(flareGeo, WHITE);
  darkBarkGeos.push(flareGeo);

  // Spreading limbs under the canopy.
  const limbCount = 4;
  for (let i = 0; i < limbCount; i++) {
    const azimuth = (i / limbCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const tilt = rng.range(0.62, 1.02);
    const attachY = trunkH * rng.range(0.7, 0.95);
    const len = canopy * rng.range(0.5, 0.78);
    const limb = taperedCylinder(0.085, 0.03, len, limbSeg);
    orientOutward(limb, tilt, azimuth);
    limb.translate(0, attachY, 0);
    paintSolidColor(limb, WHITE);
    darkBarkGeos.push(limb);
  }
  addMerged(g, darkBarkGeos, variantMaterial(MAT.barkDark()), { castShadow: true });

  const R = canopy;
  const deepGeos: THREE.BufferGeometry[] = [];
  const midGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];

  // Central mid-green body mass; its crown tops out near trunkH + 1.35 R,
  // matching the wilderness collider height.
  const main = blob(R, 0.82, segMain);
  main.translate(0, trunkH + R * 0.55, 0);
  midGeos.push(main);

  // Deep underside lobes around the lower rim.
  const deepCount = 4;
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.45, 0.45);
    const r = R * rng.range(0.55, 0.92);
    const sub = blob(R * rng.range(0.46, 0.66), 0.78, segLobe);
    sub.translate(Math.cos(a) * r, trunkH + R * rng.range(0.38, 0.58), Math.sin(a) * r);
    deepGeos.push(sub);
  }

  // Mid ring lobes widen the silhouette.
  const midCount = 4;
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.35, 0.35);
    const r = R * rng.range(0.45, 0.9);
    const sub = blob(R * rng.range(0.42, 0.62), 0.82, segLobe);
    sub.translate(Math.cos(a) * r, trunkH + R * rng.range(0.55, 0.82), Math.sin(a) * r);
    midGeos.push(sub);
  }

  // Sunlit top lobes.
  const lightCount = 4;
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.8 + rng.range(-0.35, 0.35);
    const r = R * rng.range(0.18, 0.7);
    const sub = blob(R * rng.range(0.32, 0.48), 0.78, segLobe);
    sub.translate(Math.cos(a) * r, trunkH + R * rng.range(0.84, 0.98), Math.sin(a) * r);
    lightGeos.push(sub);
  }

  addMerged(g, deepGeos, MAT.leafDark(), { castShadow: true });
  addMerged(g, midGeos, MAT.leafMid(), { castShadow: true });
  addMerged(g, lightGeos, MAT.leafLight(), { castShadow: true });

  // Hero detail: leaf-puff cards on the crown surface, one merged mesh.
  // Top reach stays below the main blob crown (trunkH + 1.37R) so the
  // documented collider height keeps matching the silhouette.
  const leafClusters = Math.max(0, Math.round(params.leafClusters ?? 0));
  if (leafClusters > 0) {
    const specs: LeafClusterSpec[] = [];
    for (let i = 0; i < leafClusters; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = R * rng.range(0.5, 1.05);
      const yT = rng.range(0.35, 1.05);
      const size = R * rng.range(0.36, 0.55);
      const base = yT < 0.55 ? GREEN_DEEP : yT > 0.82 ? GREEN_LIGHT : GREEN_MID;
      specs.push({
        x: Math.cos(a) * r,
        y: trunkH + R * yT,
        z: Math.sin(a) * r,
        size,
        yaw: rng.range(0, Math.PI * 2),
        tilt: rng.range(-0.28, 0.28),
        color: base.clone().multiplyScalar(rng.range(0.9, 1.12)),
      });
    }
    const cards = createLeafClusterCards(specs);
    if (cards) {
      const mesh = new THREE.Mesh(cards, leafCardMaterial());
      mesh.name = 'ghibli-leaf-cards';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      g.add(mesh);
    }
  }

  return g;
}
