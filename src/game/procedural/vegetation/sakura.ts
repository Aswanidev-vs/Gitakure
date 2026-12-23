import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, blob } from '../geometry';
import {
  addMerged,
  createLeafClusterCards,
  leafCardMaterial,
  orientOutward,
  paintSolidColor,
  type LeafClusterSpec,
} from './foliage';

export interface SakuraParams {
  height: number;
  trunkThickness: number;
  canopyClusters: number;
  canopyRadius: number;
  seed: number;
  /**
   * Radial segments for canopy lobes. Undefined keeps the legacy low-poly
   * counts (base 6, lobes 5, flecks 4) for background/wilderness trees;
   * hero/village trees pass ~10–12 for a fuller, rounder silhouette.
   * Positions never depend on this value, so a seed scatters identically.
   */
  detailSegments?: number;
  /** Crossed leaf-puff cards merged onto the canopy surface. 0/undefined = none (background). */
  leafClusters?: number;
}

export const DEFAULT_SAKURA: SakuraParams = {
  height: 5.5,
  trunkThickness: 0.4,
  canopyClusters: 10,
  canopyRadius: 1.1,
  seed: 3,
};

const WHITE = new THREE.Color(1, 1, 1);
const PINK_DEEP = new THREE.Color(0xb84a62);
const PINK_MID = new THREE.Color(0xe87a90);
const PINK_LIGHT = new THREE.Color(0xffb7c5);

/**
 * Sakura (cherry blossom) tree: a flared bark-shaded trunk splitting into
 * visible dark limbs under a layered painterly canopy (deep rose underside,
 * mid pink body, pale sunlit crown and blossom flecks). Deterministic per seed.
 * Parts merge by material (bark 1 mesh, canopy 3 meshes by colour pass, hero
 * leaf cards 1 mesh), so a background sakura is 4 draws before cell merging.
 */
export function createSakura(p: Partial<SakuraParams> = {}): THREE.Group {
  const params = { ...DEFAULT_SAKURA, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'sakura';

  const detail = params.detailSegments === undefined ? undefined : THREE.MathUtils.clamp(Math.round(params.detailSegments), 4, 14);
  const segMain = detail ?? 6;
  const segLobe = detail === undefined ? 5 : Math.max(5, detail - 1);
  const segFleck = detail === undefined ? 4 : Math.max(4, detail - 3);

  const R = params.canopyRadius;
  const trunkH = params.height * 0.74;
  const barkMat = variantMaterial(MAT.barkDark());

  // Trunk with a flared foot. The lower 0.55 m carries the §7 baked ground
  // darkening; trunk, flare, limbs and twigs merge into one bark mesh.
  const barkGeos: THREE.BufferGeometry[] = [];
  barkGeos.push(
    bakeGroundShade(
      taperedCylinder(params.trunkThickness, params.trunkThickness * 0.48, trunkH, 7),
      Math.min(0.55, Math.max(0.3, trunkH * 0.14)),
    ),
  );

  const flareH = Math.min(0.65, Math.max(0.35, params.height * 0.09));
  barkGeos.push(
    bakeGroundShade(
      taperedCylinder(params.trunkThickness * 1.62, params.trunkThickness * 1.04, flareH, 7),
      flareH,
    ),
  );

  // Main limbs fan out in every direction and climb into the canopy.
  const limbCount = 5;
  for (let i = 0; i < limbCount; i++) {
    const azimuth = (i / limbCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const tilt = rng.range(0.55, 0.98);
    const attachY = trunkH * rng.range(0.64, 0.94);
    const len = R * rng.range(0.72, 1.12) + params.height * 0.1;
    const rBase = params.trunkThickness * rng.range(0.32, 0.44);
    const limb = taperedCylinder(rBase, rBase * 0.3, len, 5);
    orientOutward(limb, tilt, azimuth);
    limb.translate(0, attachY, 0);
    paintSolidColor(limb, WHITE);
    barkGeos.push(limb);
  }

  // Secondary twigs spread through the lower canopy so branches read through
  // gaps in the blossom mass.
  const twigCount = Math.max(4, Math.round(limbCount * 0.9));
  for (let i = 0; i < twigCount; i++) {
    const azimuth = (i / twigCount) * Math.PI * 2 + 0.6 + rng.range(-0.5, 0.5);
    const tilt = rng.range(0.72, 1.2);
    const attachY = trunkH * rng.range(0.78, 1.04);
    const len = R * rng.range(0.42, 0.72);
    const rBase = params.trunkThickness * rng.range(0.16, 0.24);
    const twig = taperedCylinder(rBase, rBase * 0.34, len, 4);
    orientOutward(twig, tilt, azimuth);
    const reach = R * rng.range(0.16, 0.34);
    twig.translate(Math.cos(azimuth) * reach, attachY, Math.sin(azimuth) * reach);
    paintSolidColor(twig, WHITE);
    barkGeos.push(twig);
  }
  addMerged(tree, barkGeos, barkMat);

  // Canopy: central mid-pink mass + layered rings of deep/mid/light lobes,
  // merged per colour pass (base joins the mid-pink pass, flecks the light).
  const crownY = params.height * 0.86;
  const deepGeos: THREE.BufferGeometry[] = [];
  const midGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];

  const base = blob(R * 1.12, 0.72, segMain);
  base.translate(0, crownY + 0.08, 0);
  midGeos.push(base);

  const clusters = Math.max(4, Math.round(params.canopyClusters));

  // Deep rose underside lobes droop slightly below the main mass.
  const deepCount = Math.max(5, Math.round(clusters * 0.5));
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.55, 0.55);
    const r = R * rng.range(0.38, 1.05);
    const dy = rng.range(-0.85, -0.14);
    const lobe = blob(R * rng.range(0.46, 0.74), 0.7, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    deepGeos.push(lobe);
  }

  // Mid-pink body lobes fill out the silhouette.
  const midCount = Math.max(6, Math.round(clusters * 0.65));
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.24, 1.16);
    const dy = rng.range(-0.28, 0.56);
    const lobe = blob(R * rng.range(0.5, 0.84), 0.72, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    midGeos.push(lobe);
  }

  // Pale sun-facing crown lobes sit high on the outer rim.
  const lightCount = Math.max(4, Math.round(clusters * 0.45));
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.7 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.16, 0.96);
    const dy = rng.range(0.44, 0.94);
    const lobe = blob(R * rng.range(0.32, 0.56), 0.63, segLobe);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    lightGeos.push(lobe);
  }

  // Small blossom flecks break up the canopy rim like painted highlights.
  const flecks = Math.max(4, Math.round(clusters * 0.35));
  for (let i = 0; i < flecks; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = R * rng.range(0.42, 1.2);
    const dy = rng.range(0.5, 1.04);
    const fleck = blob(R * rng.range(0.15, 0.25), 0.55, segFleck);
    fleck.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    lightGeos.push(fleck);
  }

  addMerged(tree, deepGeos, MAT.leafSakuraDeep());
  addMerged(tree, midGeos, MAT.leafSakura());
  addMerged(tree, lightGeos, MAT.leafSakuraLight());

  // Hero detail: crossed leaf-puff cards on the canopy surface, one merged
  // mesh. Cards sit inside the lobe silhouette (max reach 1.18R + half size,
  // vs mid lobes reaching ~2R) so bounds/heights are unchanged.
  const leafClusters = Math.max(0, Math.round(params.leafClusters ?? 0));
  if (leafClusters > 0) {
    const specs: LeafClusterSpec[] = [];
    for (let i = 0; i < leafClusters; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = R * rng.range(0.55, 1.18);
      const dy = rng.range(-0.35, 0.85);
      const size = R * rng.range(0.34, 0.52);
      const base = dy < -0.1 ? PINK_DEEP : dy > 0.45 ? PINK_LIGHT : PINK_MID;
      specs.push({
        x: Math.cos(a) * r,
        y: crownY + dy,
        z: Math.sin(a) * r,
        size,
        yaw: rng.range(0, Math.PI * 2),
        tilt: rng.range(-0.28, 0.28),
        color: base.clone().multiplyScalar(rng.range(0.9, 1.1)),
      });
    }
    const cards = createLeafClusterCards(specs);
    if (cards) {
      const mesh = new THREE.Mesh(cards, leafCardMaterial());
      mesh.name = 'sakura-leaf-cards';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      tree.add(mesh);
    }
  }

  return tree;
}
