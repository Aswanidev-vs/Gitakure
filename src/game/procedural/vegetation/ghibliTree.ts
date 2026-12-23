import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, blob, taperedCylinder } from '../geometry';
import { orientOutward } from './foliage';

export interface GhibliTreeParams {
  height?: number;
  canopy?: number;
  seed?: number;
}

/**
 * Studio Ghibli broadleaf: a rooted, bark-shaded trunk carrying visible limbs
 * under a full, layered crown (deep green underside, mid green body, sunlit
 * top lobes). Deterministic per seed; sits exactly on the terrain plane (y=0).
 */
export function createGhibliTree(p: Partial<GhibliTreeParams> = {}): THREE.Group {
  const params: GhibliTreeParams = { height: 3.2, canopy: 1.6, seed: 1, ...p };
  const height = params.height ?? 3.2;
  const canopy = params.canopy ?? 1.6;
  const rng = new Rng(params.seed ?? 1);
  const g = new THREE.Group();
  g.name = 'ghibli-tree';

  const trunkH = height * 0.45;
  const trunkGeo = bakeGroundShade(taperedCylinder(0.19, 0.105, trunkH, 7));
  const trunk = new THREE.Mesh(trunkGeo, variantMaterial(MAT.bark()));
  trunk.castShadow = true;
  g.add(trunk);

  // Root flare pinned at y=0 so the tree never floats on sloped ground.
  const flare = new THREE.Mesh(taperedCylinder(0.3, 0.19, 0.28, 7), MAT.barkDark());
  flare.castShadow = true;
  g.add(flare);

  // Spreading limbs under the canopy.
  const limbCount = 4;
  for (let i = 0; i < limbCount; i++) {
    const azimuth = (i / limbCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const tilt = rng.range(0.62, 1.02);
    const attachY = trunkH * rng.range(0.7, 0.95);
    const len = canopy * rng.range(0.5, 0.78);
    const limb = taperedCylinder(0.085, 0.03, len, 5);
    orientOutward(limb, tilt, azimuth);
    limb.translate(0, attachY, 0);
    const limbMesh = new THREE.Mesh(limb, MAT.barkDark());
    limbMesh.castShadow = true;
    g.add(limbMesh);
  }

  const R = canopy;
  // Central mid-green body mass; its crown tops out near trunkH + 1.35 R,
  // matching the wilderness collider height.
  const main = new THREE.Mesh(blob(R, 0.82, 6), MAT.leafMid());
  main.position.y = trunkH + R * 0.55;
  main.castShadow = true;
  g.add(main);

  // Deep underside lobes around the lower rim.
  const deepCount = 4;
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.45, 0.45);
    const r = R * rng.range(0.55, 0.92);
    const sub = new THREE.Mesh(blob(R * rng.range(0.46, 0.66), 0.78, 5), MAT.leafDark());
    sub.position.set(Math.cos(a) * r, trunkH + R * rng.range(0.38, 0.58), Math.sin(a) * r);
    sub.castShadow = true;
    g.add(sub);
  }

  // Mid ring lobes widen the silhouette.
  const midCount = 4;
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.35, 0.35);
    const r = R * rng.range(0.45, 0.9);
    const sub = new THREE.Mesh(blob(R * rng.range(0.42, 0.62), 0.82, 5), MAT.leafMid());
    sub.position.set(Math.cos(a) * r, trunkH + R * rng.range(0.55, 0.82), Math.sin(a) * r);
    sub.castShadow = true;
    g.add(sub);
  }

  // Sunlit top lobes.
  const lightCount = 4;
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.8 + rng.range(-0.35, 0.35);
    const r = R * rng.range(0.18, 0.7);
    const sub = new THREE.Mesh(blob(R * rng.range(0.32, 0.48), 0.78, 5), MAT.leafLight());
    sub.position.set(Math.cos(a) * r, trunkH + R * rng.range(0.84, 0.98), Math.sin(a) * r);
    sub.castShadow = true;
    g.add(sub);
  }

  return g;
}
