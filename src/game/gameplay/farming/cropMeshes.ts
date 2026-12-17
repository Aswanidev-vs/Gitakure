import * as THREE from 'three';
import { TOON_GRADIENT_MAP } from '@/game/procedural/materials';

// Crop silhouettes for the terrace beds, built from the Backwater Kasavu ground
// and planting colours (DIRECTION.md §7) rather than from textures: every part
// is one flat-shaded primitive, and every bed shares one geometry set, so six
// beds of four stages never multiply the draw calls.

const PALETTE = {
  youngPaddy: 0xa8be62,
  paddyGreen: 0x7c9a45,
  elephantEar: 0x3e7f5e,
  bamboo: 0x8fb34a,
  ochre: 0xd9c49a,
  sand: 0xd6c293,
  shoji: 0xf0e6cf,
  clothWhite: 0xede7d6,
  coir: 0xc0a574,
  laterite: 0xa55b3e,
  lateriteBlock: 0x9c5f42,
  cedar: 0x8a6440,
  barkDark: 0x3e2a1c,
  vermillion: 0xc83e2b,
  sunBleached: 0xc97a50,
  olive: 0x5f6b3e,
} as const;

/** Growth step as a literal, so the per-stage tables read without assertions. */
type Stage = 0 | 1 | 2 | 3;

type Shape = 'box' | 'cone' | 'cyl';

interface Part {
  shape: Shape;
  /** box: width, height, depth. cone and cyl: radius, height, unused. */
  size: readonly [number, number, number];
  at: readonly [number, number, number];
  rot?: readonly [number, number, number];
  color: number;
}

type StageTable<T> = readonly [T, T, T, T];

function asStage(stage: number): Stage {
  if (!Number.isFinite(stage) || stage <= 0) return 0;
  if (stage < 2) return 1;
  if (stage < 3) return 2;
  return 3;
}

/** Stable pseudo-scatter inside a bed, so a silhouette never jitters. */
function scatter(seed: number, count: number, spread: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  let state = seed >>> 0;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const a = (state >>> 8) / 16777216;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const b = (state >>> 8) / 16777216;
    out.push({ x: (a - 0.5) * 2 * spread, z: (b - 0.5) * 1.7 * spread });
  }
  return out;
}

function blades(seed: number, count: number, spread: number, height: number, color: number, lean: number): Part[] {
  return scatter(seed, count, spread).map(({ x, z }, i) => ({
    shape: 'cone' as const,
    size: [0.055, height, 0] as const,
    at: [x, height / 2, z] as const,
    rot: [0, i * 0.7, i % 2 === 0 ? lean : -lean] as const,
    color,
  }));
}

function stems(seed: number, count: number, spread: number, height: number, radius: number, color: number): Part[] {
  return scatter(seed, count, spread).map(({ x, z }, i) => ({
    shape: 'cyl' as const,
    size: [radius, height, 0] as const,
    at: [x, height / 2, z] as const,
    rot: [0, 0, i % 2 === 0 ? 0.05 : -0.05] as const,
    color,
  }));
}

function leaves(
  seed: number,
  count: number,
  spread: number,
  y: number,
  width: number,
  depth: number,
  color: number,
  pitch = 0.35,
): Part[] {
  return scatter(seed, count, spread).map(({ x, z }, i) => ({
    shape: 'box' as const,
    size: [width, 0.026, depth] as const,
    at: [x, y, z] as const,
    rot: [pitch * (i % 2 === 0 ? 1 : -0.8), i * 1.1, 0] as const,
    color,
  }));
}

function pods(seed: number, count: number, spread: number, y: number, size: number, color: number): Part[] {
  return scatter(seed, count, spread).map(({ x, z }, i) => ({
    shape: 'box' as const,
    size: [size, size * 1.55, size] as const,
    at: [x, y + (i % 3) * 0.04, z] as const,
    rot: [0.2, i * 0.9, 0.15] as const,
    color,
  }));
}

// Each crop is its own silhouette at each of the four growth steps. Heights are
// measured from the soil surface, so the bed sets only the origin.
const CROPS: Record<string, (stage: Stage) => Part[]> = {
  rice: (s) => {
    const height: StageTable<number> = [0.16, 0.34, 0.52, 0.6];
    const spread: StageTable<number> = [0.5, 0.62, 0.72, 0.76];
    const count: StageTable<number> = [5, 7, 9, 10];
    const parts = blades(
      11,
      count[s],
      spread[s],
      height[s],
      s < 2 ? PALETTE.youngPaddy : PALETTE.paddyGreen,
      0.14 - s * 0.02,
    );
    if (s === 3) parts.push(...pods(23, 5, 0.5, 0.44, 0.1, PALETTE.ochre));
    return parts;
  },

  banana: (s) => {
    const trunk: StageTable<number> = [0.1, 0.3, 0.62, 0.82];
    const leaf: StageTable<number> = [0.22, 0.4, 0.66, 0.78];
    const parts: Part[] = [
      { shape: 'cyl', size: [0.05, trunk[s], 0], at: [0, trunk[s] / 2, 0], color: PALETTE.olive },
      ...leaves(31, s === 0 ? 2 : s === 1 ? 3 : 4, 0.42, trunk[s], leaf[s], leaf[s] * 0.42, PALETTE.elephantEar, 0.5),
    ];
    if (s === 3) parts.push(...pods(37, 2, 0.3, 0.5, 0.2, PALETTE.sand));
    return parts;
  },

  chili: (s) => {
    const height: StageTable<number> = [0.14, 0.3, 0.44, 0.5];
    const spread: StageTable<number> = [0.45, 0.58, 0.66, 0.7];
    const parts = stems(41, s === 0 ? 3 : s === 1 ? 4 : 5, spread[s], height[s], 0.045, PALETTE.paddyGreen);
    if (s >= 2) parts.push(...leaves(43, 3, 0.5, height[s] * 0.7, 0.2, 0.1, PALETTE.youngPaddy, 0.3));
    if (s >= 2) parts.push(...pods(47, s === 3 ? 5 : 2, 0.44, height[s] * 0.5, 0.07, s === 3 ? PALETTE.vermillion : PALETTE.shoji));
    return parts;
  },

  tapioca: (s) => {
    const height: StageTable<number> = [0.16, 0.34, 0.66, 0.86];
    const parts: Part[] = [
      ...stems(53, 3, 0.4, height[s], 0.03, PALETTE.bamboo),
      ...leaves(59, s === 0 ? 1 : 3, 0.4, height[s], 0.26, 0.12, PALETTE.elephantEar, 0.45),
    ];
    if (s === 3) parts.push(...pods(61, 3, 0.36, 0.08, 0.14, PALETTE.lateriteBlock));
    return parts;
  },

  daikon: (s) => {
    const height: StageTable<number> = [0.15, 0.3, 0.44, 0.5];
    const shoulder: StageTable<number> = [0, 0, 0.1, 0.17];
    const parts = blades(67, s === 0 ? 4 : s < 3 ? 7 : 9, 0.46, height[s], PALETTE.elephantEar, 0.18);
    if (shoulder[s] > 0) {
      parts.push({
        shape: 'cyl',
        size: [shoulder[s] * 0.6, 0.16, 0],
        at: [0, 0.08, 0],
        color: PALETTE.clothWhite,
      });
    }
    return parts;
  },

  soybean: (s) => {
    const height: StageTable<number> = [0.14, 0.28, 0.44, 0.52];
    const parts = stems(71, s === 0 ? 3 : 4, 0.44, height[s], 0.035, PALETTE.paddyGreen);
    if (s >= 2) parts.push(...leaves(73, 4, 0.46, height[s] * 0.75, 0.18, 0.09, PALETTE.youngPaddy, 0.28));
    if (s === 3) parts.push(...pods(79, 6, 0.42, 0.22, 0.075, PALETTE.coir));
    return parts;
  },

  persimmon: (s) => {
    const trunk: StageTable<number> = [0.12, 0.34, 0.68, 0.9];
    const parts: Part[] = [
      { shape: 'cyl', size: [0.045 + s * 0.012, trunk[s], 0], at: [0, trunk[s] / 2, 0], color: PALETTE.cedar },
      ...leaves(83, s === 0 ? 2 : s === 1 ? 3 : 5, 0.44, trunk[s] * 0.9, 0.3, 0.14, PALETTE.paddyGreen, 0.4),
    ];
    if (s === 3) {
      parts.push({ shape: 'cyl', size: [0.025, 0.34, 0], at: [0.16, trunk[s] - 0.14, 0.04], rot: [0, 0, -0.9], color: PALETTE.barkDark });
      parts.push(...pods(89, 4, 0.4, 0.6, 0.11, PALETTE.sunBleached));
    }
    return parts;
  },
};

/** One shared geometry + material set for every crop on every bed. */
export class CropKit {
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly materials = new Map<number, THREE.MeshToonMaterial>();
  private readonly prototypes = new Map<string, THREE.Group>();

  /** A fresh group of parts for one bed, sharing this kit's geometry and materials. */
  build(cropId: string | null, stage: number): THREE.Group {
    const key = `${cropId ?? 'rice'}:${asStage(stage)}`;
    const cached = this.prototypes.get(key);
    if (cached) return cached.clone();
    const builder = CROPS[cropId ?? 'rice'] ?? CROPS['rice']!;
    const group = new THREE.Group();
    for (const part of builder(asStage(stage))) group.add(this.partMesh(part));
    this.prototypes.set(key, group);
    return group.clone();
  }

  dispose(): void {
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.prototypes.clear();
  }

  private partMesh(part: Part): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(part), this.material(part.color));
    mesh.position.set(part.at[0], part.at[1], part.at[2]);
    if (part.rot) mesh.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
    return mesh;
  }

  private geometry(part: Part): THREE.BufferGeometry {
    const [a, b, c] = part.size;
    const key = `${part.shape}:${a}:${b}:${c}`;
    const cached = this.geometries.get(key);
    if (cached) return cached;
    let built: THREE.BufferGeometry;
    if (part.shape === 'box') {
      built = new THREE.BoxGeometry(a, b, c);
    } else {
      const smooth =
        part.shape === 'cone' ? new THREE.ConeGeometry(a, b, 4) : new THREE.CylinderGeometry(a * 0.8, a, b, 5);
      // Facet the primitive by hand: these toon materials have no flatShading
      // flag, and recomputed face normals keep a blade reading as a plane.
      built = smooth.toNonIndexed();
      smooth.dispose();
      built.computeVertexNormals();
    }
    this.geometries.set(key, built);
    return built;
  }

  private material(color: number): THREE.MeshToonMaterial {
    const cached = this.materials.get(color);
    if (cached) return cached;
    const built = new THREE.MeshToonMaterial({ color, gradientMap: TOON_GRADIENT_MAP });
    this.materials.set(color, built);
    return built;
  }
}
