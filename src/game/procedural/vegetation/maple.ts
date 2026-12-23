import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, blob } from '../geometry';
import { orientOutward, paintSolidColor } from './foliage';

export interface MapleParams {
  height: number;
  trunkThickness: number;
  canopyClusters: number;
  canopyRadius: number;
  seed: number;
}

export const DEFAULT_MAPLE: MapleParams = {
  height: 4.5,
  trunkThickness: 0.32,
  canopyClusters: 12,
  canopyRadius: 1.0,
  seed: 7,
};

const WHITE = new THREE.Color(1, 1, 1);

/**
 * Momiji (Japanese maple): slender furrowed trunk spreading into a wide,
 * flattened vermilion canopy. Layered deep red undersides, vermilion body and
 * amber crown lobes give the autumn volume. Deterministic per seed.
 */
export function createMaple(p: Partial<MapleParams> = {}): THREE.Group {
  const params = { ...DEFAULT_MAPLE, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'maple';

  const R = params.canopyRadius;
  const trunkH = params.height * 0.76;
  const barkMat = variantMaterial(MAT.barkDark());

  // Trunk and root flare share a vertex-coloured bark twin (baked ground shade).
  const trunk = bakeGroundShade(
    taperedCylinder(params.trunkThickness, params.trunkThickness * 0.58, trunkH, 7),
    Math.min(0.55, Math.max(0.3, trunkH * 0.14)),
  );
  tree.add(new THREE.Mesh(trunk, barkMat));

  const flareH = Math.min(0.5, Math.max(0.3, params.height * 0.08));
  const flare = bakeGroundShade(
    taperedCylinder(params.trunkThickness * 1.5, params.trunkThickness * 1.02, flareH, 7),
    flareH,
  );
  tree.add(new THREE.Mesh(flare, barkMat));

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
    tree.add(new THREE.Mesh(limb, barkMat));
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
    tree.add(new THREE.Mesh(twig, barkMat));
  }

  // Flattened crown mass with layered reds.
  const crownY = params.height * 0.82;
  const crown = blob(R * 1.25, 0.54, 6);
  crown.translate(0, crownY + 0.28, 0);
  tree.add(new THREE.Mesh(crown, MAT.leafMaple()));

  const clusters = Math.max(4, Math.round(params.canopyClusters));

  const deepCount = Math.max(5, Math.round(clusters * 0.42));
  for (let i = 0; i < deepCount; i++) {
    const a = (i / deepCount) * Math.PI * 2 + rng.range(-0.55, 0.55);
    const r = R * rng.range(0.45, 1.32);
    const dy = rng.range(-0.38, 0.12);
    const lobe = blob(R * rng.range(0.44, 0.72), 0.5, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafMapleDeep()));
  }

  const midCount = Math.max(6, Math.round(clusters * 0.62));
  for (let i = 0; i < midCount; i++) {
    const a = i * 2.399 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.22, 1.5);
    const dy = rng.range(0.02, 0.42);
    const lobe = blob(R * rng.range(0.42, 0.72), 0.52, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafMaple()));
  }

  const lightCount = Math.max(4, Math.round(clusters * 0.36));
  for (let i = 0; i < lightCount; i++) {
    const a = i * 2.399 + 0.8 + rng.range(-0.3, 0.3);
    const r = R * rng.range(0.24, 1.14);
    const dy = rng.range(0.36, 0.62);
    const lobe = blob(R * rng.range(0.3, 0.52), 0.48, 5);
    lobe.translate(Math.cos(a) * r, crownY + dy, Math.sin(a) * r);
    tree.add(new THREE.Mesh(lobe, MAT.leafMapleLight()));
  }

  return tree;
}
