import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder } from '../geometry';

export interface ElephantEarParams {
  /** Leaf blade length in metres; §7 asks for broad 1.8 m paddles. */
  leafLength: number;
  leafCount: number;
  seed: number;
}

// §7 understory signature: broad 1.8 m leaves in #3E7F5E. The clump is the
// plant — never a single leaf — so a 20 m radius always reads one as a clump.
export const ELEPHANT_EAR_LEAF_LENGTH = 1.8;

export const DEFAULT_ELEPHANT_EAR: ElephantEarParams = {
  leafLength: ELEPHANT_EAR_LEAF_LENGTH,
  leafCount: 5,
  seed: 17,
};

/**
 * One elephant-ear paddle: a cordate blade widest in its lower third, cupped
 * down from the midrib with the tip arcing over. Baked vertex colours paint a
 * pale midrib, soft lateral vein stripes, deep margins and a translucent tip
 * so the broad leaf reads lush rather than a flat cut-out.
 */
function earGeometry(len: number, width: number, droop: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, len, 4, 5);
  geo.translate(0, len / 2, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const halfW = width / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / len;
    const profile = Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.52);
    const nx = x * profile;
    let nz = Math.abs(nx) * 0.3;
    nz += len * droop * t * t * 0.42;
    const ny = y * (1 - 0.24 * droop * t * t);
    pos.setXYZ(i, nx, ny, nz);

    const edge = Math.min(1, Math.abs(x) / Math.max(1e-4, halfW));
    const rib = Math.exp(-edge * edge * 20);
    const vein = Math.pow(Math.abs(Math.sin((t * 5.2 + edge * 1.5) * Math.PI)), 9) * (1 - edge * 0.4);
    const shade = 0.8 + 0.15 * t + rib * 0.3 + vein * 0.14 + (1 - edge) * 0.04;
    colors[i * 3] = shade * 1.0;
    colors[i * 3 + 1] = shade * 1.04;
    colors[i * 3 + 2] = shade * 0.9;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Elephant ear / taro clump (kerai): a few tall petioles carrying broad
 * #3E7F5E paddles above the paddy edge. Deterministic per seed.
 */
export function createElephantEar(p: Partial<ElephantEarParams> = {}): THREE.Group {
  const params = { ...DEFAULT_ELEPHANT_EAR, ...p };
  const rng = new Rng(params.seed);
  const clump = new THREE.Group();
  clump.name = 'elephant-ear';

  const stemMat = variantMaterial(MAT.bananaStem());
  const bladeMat = variantMaterial(MAT.elephantEar());
  const bladeLightMat = variantMaterial(MAT.elephantEarLight());

  for (let i = 0; i < params.leafCount; i++) {
    const yaw = (i / params.leafCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const r = rng.range(0.06, 0.3);
    const bx = Math.cos(yaw) * r;
    const bz = Math.sin(yaw) * r;
    const petioleH = rng.range(0.55, 1.15);

    const petiole = taperedCylinder(0.048, 0.03, petioleH, 4);
    petiole.translate(bx, 0, bz);
    bakeGroundShade(petiole, 0.2);
    const petioleMesh = new THREE.Mesh(petiole, stemMat);
    petioleMesh.castShadow = true;
    clump.add(petioleMesh);

    // Outer leaves lean out and droop further than the young inner ones.
    const outer = params.leafCount > 1 ? i / (params.leafCount - 1) : 0;
    const tilt = 0.35 + outer * 0.55 + rng.range(-0.08, 0.08);
    const droop = 0.6 + outer * 0.5 + rng.range(-0.1, 0.1);
    const len = params.leafLength * rng.range(0.82, 1.06);
    const width = len * rng.range(0.66, 0.8);
    const blade = earGeometry(len, width, Math.max(0.25, droop));
    blade.rotateX(tilt);
    blade.rotateY(yaw);
    blade.translate(bx, petioleH, bz);
    const bladeMesh = new THREE.Mesh(blade, i % 2 ? bladeLightMat : bladeMat);
    bladeMesh.castShadow = true;
    clump.add(bladeMesh);
  }

  return clump;
}
