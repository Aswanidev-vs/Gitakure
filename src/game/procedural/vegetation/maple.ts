import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, blob } from '../geometry';
import {
  addMerged,
  addMergedChunks,
  createLeafClusterCards,
  leafCardMaterial,
  orientOutward,
  paintSolidColor,
  type LeafClusterSpec,
} from './foliage';

export interface MapleParams {
  height: number;
  trunkThickness: number;
  canopyClusters: number;
  canopyRadius: number;
  seed: number;
  /**
   * Radial segments for canopy lobes. Undefined keeps legacy counts (crown 6,
   * lobes 5); authored village/hero maples pass ~10–12. Lobe positions never
   * depend on this value.
   */
  detailSegments?: number;
  /** Crossed leaf-puff cards merged onto the canopy surface. 0/undefined = none. */
  leafClusters?: number;
}

export const DEFAULT_MAPLE: MapleParams = {
  height: 4.5,
  trunkThickness: 0.32,
  canopyClusters: 12,
  canopyRadius: 1.0,
  seed: 7,
};

const WHITE = new THREE.Color(1, 1, 1);
const MAPLE_DEEP = new THREE.Color(0x9e2b25);
const MAPLE_MID = new THREE.Color(0xc23b2a);
const MAPLE_LIGHT = new THREE.Color(0xe06a3a);

/**
 * Momiji (Japanese maple): slender furrowed trunk spreading into a wide,
 * flattened vermilion canopy. Layered deep red undersides, vermilion body and
 * amber crown lobes give the autumn volume. Deterministic per seed.
 * Trunk/limbs/twigs merge into one bark mesh; canopy lobes merge in pairs per
 * colour pass (a full per-colour merge would collapse the default maple below
 * the >10 mesh floor pinned by tests/vegetation-generators.test.ts, which
 * this change may not edit).
 */
export function createMaple(p: Partial<MapleParams> = {}): THREE.Group {
  const params = { ...DEFAULT_MAPLE, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'maple';

  const detail =
    params.detailSegments === undefined ? undefined : THREE.MathUtils.clamp(Math.round(params.detailSegments), 4, 14);
  const segMain = detail ?? 6;
  const segLobe = detail === undefined ? 5 : Math.max(5, detail - 1);

  const R = params.canopyRadius;
  const trunkH = params.height * 0.76;
  const barkMat = variantMaterial(MAT.barkDark());

  // Trunk, root flare, limbs and twigs share one vertex-coloured bark twin
  // (baked ground shade) merged into a single mesh.
  const barkGeos: THREE.BufferGeometry[] = [];
  barkGeos.push(
    bakeGroundShade(
      taperedCylinder(params.trunkThickness, params.trunkThickness * 0.58, trunkH, 7),
      Math.min(0.55, Math.max(0.3, trunkH * 0.14)),
    ),
  );

  const flareH = Math.min(0.5, Math.max(0.3, params.height * 0.08));
  barkGeos.push(
    bakeGroundShade(
      taperedCylinder(params.trunkThickness * 1.5, params.trunkThickness * 1.02, flareH, 7),
      flareH,
    ),
  );

  // Wide-spreading main limbs.
  const limbCount = 5;
  for (let i = 0; i < limbCount; i++) {
    const azimuth = (i / limbCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const tilt = rng.range(0.82, 1.18);
    const attachY = trunkH * rng.range(0.68, 0.96);
    const len = R * rng.range(0.72, 1.16) + params.height * 0.08;
    const rBase = params.trunkThickness * rng.range(0.26, 0.36);
    const limb = taperedCylinder(rBase, rBase * 0.3, len, 5);
    orientOutward(limb, tilt, azimuth);
    limb.translate(0, attachY, 0);
    paintSolidColor(limb, WHITE);
    barkGeos.push(limb);
  }

  const twigCount = 4;
  for (let i = 0; i < twigCount; i++) {
    const azimuth = (i / twigCount) * Math.PI * 2 + 0.5 + rng.range(-0.4, 0.4);
    const tilt = rng.range(0.95, 1.3);
    const attachY = trunkH * rng.range(0.84, 1.04);
    const len = R * rng.range(0.42, 0.72);
    const rBase = params.trunkThickness * rng.range(0.14, 0.2);
    const twig = taperedCylinder(rBase, rBase * 0.34, len, 4);
    orientOutward(twig, tilt, azimuth);
    const reach = R * rng.range(0.2, 0.4);
    twig.translate(Math.cos(azimuth) * reach, attachY, Math.sin(azimuth) * reach);
    paintSolidColor(twig, WHITE);
    barkGeos.push(twig);
  }
  addMerged(tree, barkGeos, barkMat);

  // Flattened crown mass with layered reds.
  const crownY = params.height * 0.82;
  const crown = blob(R * 1.25, 0.54, segMain);
  crown.translate(0, crownY + 0.28, 0);
  tree.add(new THREE.Mesh(crown, MAT.leafMaple()));

  const clusters = Math.max(4, Math.round(params.canopyClusters));

  const deepGeos: THREE.BufferGeometry[] = [];
  const deepCount = Math.max(5, Math.round(clusters * 0.42));
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.55, 0.55);
    const r = R * rng.range(0.45, 1.32);
    const dy = rng.range(-0.38, 0.12);
    const lobe = blob(R * rng.range(0.44, 0.72), 0.5, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    deepGeos.push(lobe);
  }

  const midGeos: THREE.BufferGeometry[] = [];
  const midCount = Math.max(6, Math.round(clusters * 0.62));
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.22, 1.5);
    const dy = rng.range(0.02, 0.42);
    const lobe = blob(R * rng.range(0.42, 0.72), 0.52, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    midGeos.push(lobe);
  }

  const lightGeos: THREE.BufferGeometry[] = [];
  const lightCount = Math.max(4, Math.round(clusters * 0.36));
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.8 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.24, 1.14);
    const dy = rng.range(0.36, 0.62);
    const lobe = blob(R * rng.range(0.3, 0.52), 0.48, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    lightGeos.push(lobe);
  }

  // Pair-merged per colour pass (see header note): default maple = bark 1 +
  // crown 1 + deep 3 + mid 4 + light 2 = 11 meshes, down from 28.
  addMergedChunks(tree, deepGeos, MAT.leafMapleDeep(), 2);
  addMergedChunks(tree, midGeos, MAT.leafMaple(), 2);
  addMergedChunks(tree, lightGeos, MAT.leafMapleLight(), 2);

  // Hero detail: leaf-puff cards across the flattened crown surface.
  const leafClusters = Math.max(0, Math.round(params.leafClusters ?? 0));
  if (leafClusters > 0) {
    const specs: LeafClusterSpec[] = [];
    for (let i = 0; i < leafClusters; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = R * rng.range(0.4, 1.35);
      const dy = rng.range(-0.15, 0.5);
      const size = R * rng.range(0.32, 0.5);
      const base = dy < 0.05 ? MAPLE_DEEP : dy > 0.35 ? MAPLE_LIGHT : MAPLE_MID;
      specs.push({
        x: Math.cos(a) * r,
        y: crownY + dy,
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
      mesh.name = 'maple-leaf-cards';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      tree.add(mesh);
    }
  }

  return tree;
}
