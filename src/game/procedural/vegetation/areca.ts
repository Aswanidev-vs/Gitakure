import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, blob, cone, taperedCylinder } from '../geometry';

export interface ArecaParams {
  /** Overall height in metres. */
  height: number;
  frondCount: number;
  seed: number;
}

// §7: the areca is the thin palm of the understory, 5-8 m — deliberately
// shorter and far slimmer than the 7-11 m coconut so a mixed grove reads as
// three heights rather than a row of the same tree.
export const ARECA_HEIGHT_BAND = { min: 5, max: 8 } as const;

export const DEFAULT_ARECA: ArecaParams = {
  height: 6.5,
  frondCount: 8,
  seed: 11,
};

/**
 * Areca / betel palm (kavungu): a slender ringed trunk, a green crownshaft and
 * a short crown of arching fronds. Deterministic per seed.
 */
export function createAreca(p: Partial<ArecaParams> = {}): THREE.Group {
  const params = { ...DEFAULT_ARECA, ...p };
  const rng = new Rng(params.seed);
  const tree = new THREE.Group();
  tree.name = 'areca-palm';

  // The crown fronds arch ~1.3 m above the crownshaft, so the trunk is clamped
  // short of the top of the band: the plant that lands in the world is 5-8 m
  // tall, not its stem.
  // `??` because a caller spreading a Partial can pass an explicit undefined.
  const height = THREE.MathUtils.clamp(
    params.height ?? DEFAULT_ARECA.height,
    ARECA_HEIGHT_BAND.min,
    ARECA_HEIGHT_BAND.max - 1.3,
  );
  const trunkH = height * rng.range(0.74, 0.82);
  const crownH = height - trunkH;

  // Thin trunk: 9-12 cm at the base, barely tapering. The baked contact
  // darkening at the foot is what keeps it from floating on the terrain.
  const trunk = taperedCylinder(0.11 * rng.range(0.9, 1.1), 0.085, trunkH, 6);
  bakeGroundShade(trunk);
  const trunkMesh = new THREE.Mesh(trunk, variantMaterial(MAT.bark()));
  trunkMesh.castShadow = true;
  tree.add(trunkMesh);

  // Green crownshaft above the trunk: the sheath the fronds push out of.
  const shaft = new THREE.Mesh(taperedCylinder(0.09, 0.06, crownH * 0.55, 6), MAT.bananaStem());
  shaft.position.y = trunkH;
  shaft.castShadow = true;
  tree.add(shaft);

  const crownY = trunkH + crownH * 0.5;
  for (let i = 0; i < params.frondCount; i++) {
    const angle = (i / params.frondCount) * Math.PI * 2 + rng.range(-0.22, 0.22);
    const droop = rng.range(0.55, 1.05);
    const len = rng.range(1.7, 2.3);
    // Same trick as the coconut: a flattened cone angled out and drooping.
    const frond = cone(0.34, len, 4);
    frond.scale(1, 1, 0.2);
    frond.rotateX(Math.PI / 2 - droop);
    frond.rotateY(angle);
    frond.translate(Math.cos(angle) * 0.06, crownY, Math.sin(angle) * 0.06);
    const frondMesh = new THREE.Mesh(frond, MAT.palmFrond());
    frondMesh.castShadow = true;
    tree.add(frondMesh);
  }

  // Betel-nut clusters hang just under the crown.
  for (let i = 0; i < 2; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.08, 0.16);
    const nut = blob(0.09, 1.15, 5);
    nut.translate(Math.cos(a) * r, crownY - rng.range(0.15, 0.35), Math.sin(a) * r);
    tree.add(new THREE.Mesh(nut, MAT.leafAutumn()));
  }

  return tree;
}
