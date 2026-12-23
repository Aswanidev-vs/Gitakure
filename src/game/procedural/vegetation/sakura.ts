import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, blob } from '../geometry';
import { orientOutward, paintSolidColor } from './foliage';

export interface SakuraParams {
  height: number;
  trunkThickness: number;
  canopyClusters: number;
  canopyRadius: number;
  seed: number;
}

export const DEFAULT_SAKURA: SakuraParams = {
  height: 5.5,
  trunkThickness: 0.4,
  canopyClusters: 10,
  canopyRadius: 1.1,
  seed: 3,
};

const WHITE = new THREE.Color(1, 1, 1);

/**
 * Sakura (cherry blossom) tree: a flared bark-shaded trunk splitting into
 * visible dark limbs under a layered painterly canopy (deep rose underside,
 * mid pink body, pale sunlit crown and blossom flecks). Deterministic per seed.
 */
export function createSakura(p: Partial<SakuraParams> = {}): THREE.Group {
  const params = { ...DEFAULT_SAKURA, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'sakura';

  const R = params.canopyRadius;
  const trunkH = params.height * 0.74;
  const barkMat = variantMaterial(MAT.barkDark());

  // Trunk with a flared foot. The lower 0.55 m carries the §7 baked ground
  // darkening; the flare and trunk share one vertex-coloured bark twin so a
  // whole sakura grove merges to a single bark draw per cell.
  const trunk = bakeGroundShade(
    taperedCylinder(params.trunkThickness, params.trunkThickness * 0.48, trunkH, 7),
    Math.min(0.55, Math.max(0.3, trunkH * 0.14)),
  );
  tree.add(new THREE.Mesh(trunk, barkMat));

  const flareH = Math.min(0.65, Math.max(0.35, params.height * 0.09));
  const flare = bakeGroundShade(
    taperedCylinder(params.trunkThickness * 1.62, params.trunkThickness * 1.04, flareH, 7),
    flareH,
  );
  tree.add(new THREE.Mesh(flare, barkMat));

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
    tree.add(new THREE.Mesh(limb, barkMat));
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
    tree.add(new THREE.Mesh(twig, barkMat));
  }

  // Canopy: central mid-pink mass + layered rings of deep/mid/light lobes.
  const crownY = params.height * 0.86;
  const base = blob(R * 1.12, 0.72, 6);
  base.translate(0, crownY + 0.08, 0);
  tree.add(new THREE.Mesh(base, MAT.leafSakura()));

  const clusters = Math.max(4, Math.round(params.canopyClusters));

  // Deep rose underside lobes droop slightly below the main mass.
  const deepCount = Math.max(5, Math.round(clusters * 0.5));
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.55, 0.55);
    const r = R * rng.range(0.38, 1.05);
    const dy = rng.range(-0.85, -0.14);
    const lobe = blob(R * rng.range(0.46, 0.74), 0.7, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafSakuraDeep()));
  }

  // Mid-pink body lobes fill out the silhouette.
  const midCount = Math.max(6, Math.round(clusters * 0.65));
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.24, 1.16);
    const dy = rng.range(-0.28, 0.56);
    const lobe = blob(R * rng.range(0.5, 0.84), 0.72, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafSakura()));
  }

  // Pale sun-facing crown lobes sit high on the outer rim.
  const lightCount = Math.max(4, Math.round(clusters * 0.45));
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.7 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.16, 0.96);
    const dy = rng.range(0.44, 0.94);
    const lobe = blob(R * rng.range(0.32, 0.56), 0.63, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafSakuraLight()));
  }

  // Small blossom flecks break up the canopy rim like painted highlights.
  const flecks = Math.max(4, Math.round(clusters * 0.35));
  for (let i = 0; i < flecks; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = R * rng.range(0.42, 1.2);
    const dy = rng.range(0.5, 1.04);
    const fleck = blob(R * rng.range(0.15, 0.25), 0.55, 4);
    fleck.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(fleck, MAT.leafSakuraLight()));
  }

  return tree;
}
