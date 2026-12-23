import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '../materials';
import { bakeGroundShade, taperedCylinder, transform } from '../geometry';
import { mergeColoredSmooth } from './foliage';

export interface BambooParams {
  stalkCount: number;
  stalkHeight: number;
  stalkRadius: number;
  nodeSegments: number;
  spread: number;
  seed: number;
}

// §7 silhouette: bamboo comes in runs of 5-9 culms at 8-14 m, #8FB34A with
// #6B7F3A nodes. The run is the unit of planting; a single culm never stands.
export const BAMBOO_CULMS = { min: 5, max: 9 } as const;
export const BAMBOO_HEIGHT = { min: 8, max: 14 } as const;

export const DEFAULT_BAMBOO: BambooParams = {
  stalkCount: 8,
  stalkHeight: 9,
  stalkRadius: 0.12,
  nodeSegments: 8,
  spread: 1.2,
  seed: 2,
};

const WHITE = new THREE.Color(1, 1, 1);

/**
 * A spray of small lanceolate leaves in culm-local coordinates, vertex
 * coloured in deepening/lighter bamboo greens that ride the #8FB34A culm twin.
 */
function bambooLeafGeometry(rng: Rng, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const leaves = 16;

  for (let i = 0; i < leaves; i++) {
    const t = 0.38 + (i / leaves) * 0.52 + rng.range(-0.02, 0.02);
    const angle = i * 2.399 + rng.range(-0.4, 0.4);
    const y = Math.min(0.9, t) * height;
    const radius = rng.range(0.02, 0.08);
    const bx = Math.cos(angle) * radius;
    const bz = Math.sin(angle) * radius;
    const len = rng.range(0.32, 0.62) * (1 - t * 0.35);
    const width = len * rng.range(0.16, 0.22);
    const down = rng.range(0.25, 0.62);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const sx = -dz;
    const sz = dx;
    const cosA = Math.cos(down);
    const sinA = Math.sin(down);
    const reach = len * cosA;

    const baseX = bx;
    const baseY = y;
    const baseZ = bz;
    const midX = bx + dx * reach * 0.38;
    const midY = y - sinA * len * 0.16;
    const midZ = bz + dz * reach * 0.38;
    const tipX = bx + dx * reach;
    const tipY = y - sinA * len;
    const tipZ = bz + dz * reach;
    const hw = width * 0.5;

    // Darker at the base, brightening to a sunlit tip.
    const baseC = [0.56, 0.72, 0.46];
    const midC = [0.86, 0.98, 0.6];
    const tipC = [1.02, 1.08, 0.72];
    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      ca: number[],
      cb: number[],
      cc: number[],
    ): void => {
      positions.push(...a, ...b, ...c);
      colors.push(...ca, ...cb, ...cc);
    };
    const b: [number, number, number] = [baseX, baseY, baseZ];
    const l: [number, number, number] = [midX + sx * hw, midY, midZ + sz * hw];
    const r: [number, number, number] = [midX - sx * hw, midY, midZ - sz * hw];
    const tip: [number, number, number] = [tipX, tipY, tipZ];
    // Front and back faces so the leaf reads from every angle without DoubleSide.
    pushTri(b, l, tip, baseC, midC, tipC);
    pushTri(b, tip, r, baseC, tipC, midC);
    pushTri(b, tip, l, baseC, tipC, midC);
    pushTri(b, r, tip, baseC, midC, tipC);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bamboo run: 5-9 vertical segmented culms with visible nodes, leaf sprays in
 * the upper storey, varied heights standing in the 8-14 m band and slight lean,
 * in a small spread. Nodes merge into one draw while each culm stays its own
 * mesh in the §7 #8FB34A dye lot.
 */
export function createBamboo(p: Partial<BambooParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BAMBOO, ...p };
  const rng = new Rng(params.seed);
  const cluster = new THREE.Group();
  cluster.name = 'bamboo-run';

  const culms = THREE.MathUtils.clamp(Math.round(params.stalkCount), BAMBOO_CULMS.min, BAMBOO_CULMS.max);
  const stalkHeight = THREE.MathUtils.clamp(params.stalkHeight, BAMBOO_HEIGHT.min, BAMBOO_HEIGHT.max);
  // One vertex-coloured twin for the whole run: the culm colour stays #8FB34A
  // and the lowest 0.4 m of each culm carries the baked ground darkening.
  const leafMat = variantMaterial(MAT.bamboo());
  const nodeRings: THREE.BufferGeometry[] = [];

  for (let s = 0; s < culms; s++) {
    const angle = (s / culms) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const dist = rng.range(0, params.spread);
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist;
    const h = THREE.MathUtils.clamp(stalkHeight * rng.range(0.86, 1.08), BAMBOO_HEIGHT.min, BAMBOO_HEIGHT.max);
    const lean = rng.range(0.04, 0.18);
    const leanDir = rng.range(0, Math.PI * 2);
    const rotX = Math.cos(leanDir) * lean;
    const rotZ = Math.sin(leanDir) * lean;

    // Stalk: a thin cylinder. Every culm carries the baked contact darkening
    // at its base, which is what pins a stand of bamboo to the ground.
    const stalk = taperedCylinder(params.stalkRadius, params.stalkRadius * 0.7, h, 4);
    transform(stalk, { rotX, rotZ, x: bx, z: bz });
    bakeGroundShade(stalk);

    // Leaf spray in culm-local space, leaning with the culm.
    const leaves = bambooLeafGeometry(rng, h);
    transform(leaves, { rotX, rotZ, x: bx, z: bz });

    // Merge stalk + leaves per culm so the culm count stays one mesh per culm.
    const merged = mergeColoredSmooth([
      { geometry: stalk, color: WHITE },
      { geometry: leaves, color: WHITE },
    ]);
    cluster.add(new THREE.Mesh(merged, leafMat));

    // Nodes: small ring collars along the stalk (merged for the whole run below).
    for (let n = 1; n < params.nodeSegments; n++) {
      const t = n / params.nodeSegments;
      const ring = new THREE.CylinderGeometry(
        params.stalkRadius * 1.25,
        params.stalkRadius * 1.25,
        params.stalkRadius * 0.6,
        5,
      );
      ring.translate(
        bx + Math.cos(leanDir) * lean * t * h,
        t * h,
        bz + Math.sin(leanDir) * lean * t * h,
      );
      nodeRings.push(ring);
    }
  }

  if (nodeRings.length > 0) {
    const mergedNodes = BufferGeometryUtils.mergeGeometries(nodeRings, false);
    if (mergedNodes) {
      mergedNodes.computeBoundingBox();
      mergedNodes.computeBoundingSphere();
      cluster.add(new THREE.Mesh(mergedNodes, MAT.bambooNode()));
    }
  }

  return cluster;
}
