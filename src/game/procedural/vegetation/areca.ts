import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, blob, taperedCylinder } from '../geometry';
import { curvedFrondGeometry } from './foliage';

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
  frondCount: 10,
  seed: 11,
};

/**
 * Areca / betel palm (kavungu): a slender ringed trunk, a green crownshaft and
 * a full crown of arching fronds with a pair of young upright leaves above.
 * Deterministic per seed.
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
  const trunk = taperedCylinder(0.11 * rng.range(0.9, 1.1), 0.085, trunkH, 4);
  bakeGroundShade(trunk);
  const trunkMesh = new THREE.Mesh(trunk, variantMaterial(MAT.bark()));
  trunkMesh.castShadow = true;
  tree.add(trunkMesh);

  // Green crownshaft above the trunk: the sheath the fronds push out of.
  const shaft = new THREE.Mesh(taperedCylinder(0.09, 0.06, crownH * 0.62, 4), MAT.bananaStem());
  shaft.position.y = trunkH;
  shaft.castShadow = true;
  tree.add(shaft);

  const crownY = trunkH + crownH * 0.56;
  const frondCount = Math.max(4, Math.round(params.frondCount));
  for (let i = 0; i < frondCount; i++) {
    const young = i < 2;
    const angle = (i / frondCount) * Math.PI * 2 + rng.range(-0.24, 0.24);
    const len = young ? rng.range(1.0, 1.26) : rng.range(1.58, 2.06);
    const tilt = young ? rng.range(0.45, 0.65) : rng.range(0.95, 1.28);
    const droop = young ? rng.range(0.2, 0.34) : rng.range(0.42, 0.68);
    const width = (young ? 0.48 : 0.74) * rng.range(0.88, 1.06);
    const frond = curvedFrondGeometry({
      length: len,
      width,
      tilt,
      droop,
      yaw: angle,
      fold: 0.36,
      serration: 0.28,
      lengthSegments: 5,
      widthSegments: 4,
    });
    frond.translate(Math.cos(angle) * 0.05, crownY, Math.sin(angle) * 0.05);
    const material = young ? MAT.leafLight() : i % 3 === 1 ? MAT.leafMid() : MAT.palmFrond();
    const frondMesh = new THREE.Mesh(frond, material);
    frondMesh.castShadow = true;
    tree.add(frondMesh);
  }

  // Betel-nut clusters hang just under the crown.
  for (let i = 0; i < 3; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.08, 0.17);
    const nut = blob(0.085, 1.2, 4);
    nut.translate(Math.cos(a) * r, crownY - rng.range(0.18, 0.4), Math.sin(a) * r);
    tree.add(new THREE.Mesh(nut, i === 0 ? MAT.bananaFruit() : MAT.leafAutumn()));
  }

  return tree;
}
