import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, cone, taperedCylinder, blob } from '../geometry';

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
 * One banana leaf: a broad paddle bent along its length so the tip arcs
 * over and droops — the fountain silhouette that separates a vazha from
 * an agave/rosette. Built as a subdivided plane with a tapered width
 * profile, a rib fold, a downward arc, and baked vertex-colour shading
 * (pale midrib and lateral veins, darker margins, sunlit translucent tip).
 */
function bananaLeafGeometry(len: number, width: number, droop: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, len, 4, 8);
  geo.translate(0, len / 2, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const halfW = width / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / len;
    // Width profile: narrow petiole at the base, widest mid-blade, rounded tip.
    const profile = Math.pow(Math.sin(Math.PI * (0.12 + 0.76 * t)), 0.8);
    const nx = x * profile * (1 + 0.035 * Math.sin(t * Math.PI * 3));
    // Rib fold: edges fall away below the midrib.
    let nz = Math.abs(nx) * 0.28;
    // Arc: the tip curves over and down (+Z here becomes down-out after tilt).
    nz += len * droop * t * t * 0.5;
    const ny = y * (1 - 0.18 * droop * t * t);
    pos.setXYZ(i, nx, ny, nz);

    // Baked leaf shading: pale midrib + lateral veins over deep margins,
    // warming toward the translucent tip.
    const edge = Math.min(1, Math.abs(x) / Math.max(1e-4, halfW));
    const rib = Math.exp(-edge * edge * 16);
    const vein = Math.pow(Math.abs(Math.sin((t * 4.6 + edge * 1.3) * Math.PI)), 10) * (1 - edge * 0.45);
    const shade = 0.82 + 0.16 * t + rib * 0.26 + vein * 0.13 + (1 - edge) * 0.05;
    colors[i * 3] = shade * 1.03;
    colors[i * 3 + 1] = shade * 1.04;
    colors[i * 3 + 2] = shade * 0.88;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Banana plant (vazha): a thick pseudostem of wrapped leaf sheaths, a crown
 * of broad drooping paddles, a dry-leaf skirt tucked under the crown, and
 * sometimes a hanging fruit bunch. Deterministic per seed.
 */
export function createBanana(p: Partial<BananaParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BANANA, ...p };
  const rng = new Rng(params.seed);
  const plant = new THREE.Group();
  plant.name = 'banana';

  const stemMat = variantMaterial(MAT.bananaStem());
  const leafMat = variantMaterial(MAT.bananaLeaf());
  const leafLightMat = variantMaterial(MAT.bananaLeafLight());

  const buildShoot = (baseX: number, baseZ: number, h: number, leaves: number): void => {
    const s = h / 3;
    // Stem fraction varies per shoot so neighbouring plants don't share a silhouette.
    const stemH = h * rng.range(0.52, 0.66);
    const stem = taperedCylinder(0.23 * s, 0.15 * s, stemH, 5);
    stem.translate(baseX, 0, baseZ);
    // The foot of each pseudostem takes the §7 baked ground darkening.
    bakeGroundShade(stem, Math.min(0.4, stemH * 0.5));
    const stemMesh = new THREE.Mesh(stem, stemMat);
    stemMesh.castShadow = true;
    plant.add(stemMesh);

    // Dry skirt: spent leaves hanging just under the crown, tapering down.
    const skirt = cone(0.27 * s, stemH * 0.42, 5);
    skirt.rotateX(Math.PI);
    skirt.translate(baseX, stemH * 0.9, baseZ);
    plant.add(new THREE.Mesh(skirt, MAT.bananaDry()));

    for (let i = 0; i < leaves; i++) {
      const yaw = (i / leaves) * Math.PI * 2 + rng.range(-0.3, 0.3);
      // Inner young leaves stand upright; outer older leaves lean out past
      // horizontal and their tips droop below the crown.
      const outer = leaves > 1 ? i / (leaves - 1) : 0;
      const tilt = 0.45 + outer * 0.65 + rng.range(-0.08, 0.08);
      const droop = 0.55 + outer * 0.5 + rng.range(-0.1, 0.1);
      const len = h * rng.range(0.65, 0.85);
      const width = len * rng.range(0.38, 0.48);
      const leaf = bananaLeafGeometry(len, width, Math.max(0.2, droop));
      leaf.rotateX(tilt);
      leaf.rotateY(yaw);
      leaf.translate(baseX, stemH + 0.04, baseZ);
      const leafMesh = new THREE.Mesh(leaf, i % 2 ? leafLightMat : leafMat);
      leafMesh.castShadow = true;
      plant.add(leafMesh);
    }
  };

  buildShoot(0, 0, params.height, params.leafCount);

  // Pups ring the mother stem.
  for (let i = 0; i < params.suckers; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.32, 0.5);
    buildShoot(Math.cos(a) * r, Math.sin(a) * r, params.height * rng.range(0.38, 0.72), 5);
  }

  // Fruit bunch: a small hand of bananas hanging off the crown.
  if (rng.chance(0.55)) {
    const a = rng.range(0, Math.PI * 2);
    const bx = Math.cos(a) * 0.28;
    const bz = Math.sin(a) * 0.28;
    const by = params.height * 0.46;
    for (let i = 0; i < 5; i++) {
      const f = cone(0.045, 0.26, 4);
      f.rotateX(Math.PI);
      f.translate(bx + rng.range(-0.06, 0.06), by - i * 0.03, bz + rng.range(-0.06, 0.06));
      plant.add(new THREE.Mesh(f, MAT.bananaFruit()));
    }
    const heart = blob(0.09, 1.1, 4);
    heart.translate(bx, by + 0.1, bz);
    plant.add(new THREE.Mesh(heart, MAT.bananaDry()));
  }

  return plant;
}
