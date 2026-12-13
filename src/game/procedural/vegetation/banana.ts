import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from '../materials';
import { cone, taperedCylinder, blob } from '../geometry';

export interface BananaParams {
  /** Overall plant height in metres (leaf tips reach roughly this). */
  height: number;
  leafCount: number;
  /** Suckers (pups) clumping at the base — a Kerala homestead mat habit. */
  suckers: number;
  seed: number;
}

export const DEFAULT_BANANA: BananaParams = {
  height: 3,
  leafCount: 8,
  suckers: 2,
  seed: 5,
};

/**
 * Banana plant (vazha): a soft pseudostem of wrapped leaf sheaths, a crown
 * of broad drooping paddles, a dry-leaf skirt, and sometimes a hanging
 * fruit bunch. Deterministic per seed.
 */
export function createBanana(p: Partial<BananaParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BANANA, ...p };
  const rng = new Rng(params.seed);
  const plant = new THREE.Group();

  const buildShoot = (baseX: number, baseZ: number, h: number, leaves: number): void => {
    const stemH = h * 0.55;
    const stem = taperedCylinder(0.17 * (h / 3), 0.1 * (h / 3), stemH, 6);
    stem.translate(baseX, 0, baseZ);
    const stemMesh = new THREE.Mesh(stem, MAT.bananaStem());
    stemMesh.castShadow = true;
    plant.add(stemMesh);

    // Dry skirt: inverted brown cone of spent leaves under the crown.
    const skirt = cone(0.3 * (h / 3), stemH * 0.5, 6);
    skirt.rotateX(Math.PI);
    skirt.translate(baseX, stemH * 0.82, baseZ);
    plant.add(new THREE.Mesh(skirt, MAT.bananaDry()));

    for (let i = 0; i < leaves; i++) {
      const angle = (i / leaves) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const droop = rng.range(0.35, 0.85);
      const len = h * rng.range(0.55, 0.8);
      const leaf = cone(0.3 * (h / 3), len, 4);
      leaf.scale(1.35, 1, 0.2);
      leaf.rotateX(Math.PI / 2 - droop);
      leaf.rotateY(angle);
      leaf.translate(baseX, stemH + 0.05, baseZ);
      const leafMesh = new THREE.Mesh(leaf, i % 2 ? MAT.bananaLeafLight() : MAT.bananaLeaf());
      leafMesh.castShadow = true;
      plant.add(leafMesh);
    }
  };

  buildShoot(0, 0, params.height, params.leafCount);

  // Pups ring the mother stem.
  for (let i = 0; i < params.suckers; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.35, 0.55);
    buildShoot(Math.cos(a) * r, Math.sin(a) * r, params.height * rng.range(0.45, 0.65), 4);
  }

  // Fruit bunch: a small hand of bananas hanging off the crown.
  if (rng.chance(0.55)) {
    const a = rng.range(0, Math.PI * 2);
    const bx = Math.cos(a) * 0.28;
    const bz = Math.sin(a) * 0.28;
    const by = params.height * 0.48;
    for (let i = 0; i < 5; i++) {
      const f = cone(0.045, 0.26, 5);
      f.rotateX(Math.PI);
      f.translate(bx + rng.range(-0.06, 0.06), by - i * 0.03, bz + rng.range(-0.06, 0.06));
      plant.add(new THREE.Mesh(f, MAT.bananaFruit()));
    }
    const heart = blob(0.09, 1.1, 5);
    heart.translate(bx, by + 0.1, bz);
    plant.add(new THREE.Mesh(heart, MAT.bananaDry()));
  }

  return plant;
}
