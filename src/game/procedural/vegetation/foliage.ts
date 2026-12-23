import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { TOON_GRADIENT_MAP } from '../materials';

// Shared low-poly foliage helpers for the tree generators. Everything here is
// allocation-only-at-build-time and keeps vertex colours riding the shared
// `variantMaterial()` twins so a whole cell of trees still merges by material.

/** Open-ended cone: 3 triangles for seg=3 instead of 6 (no base cap). */
export function openCone(r: number, height: number, seg = 3): THREE.ConeGeometry {
  const g = new THREE.ConeGeometry(r, height, seg, 1, true);
  g.translate(0, height / 2, 0);
  return g;
}

/**
 * Tilt a +Y-aligned geometry outward along an azimuth (radians from +X toward
 * +Z). Unlike rotateZ-then-rotateY on a Y axis, this actually fans branches in
 * every direction instead of stacking them on one side.
 */
export function orientOutward(
  g: THREE.BufferGeometry,
  tilt: number,
  azimuth: number,
): THREE.BufferGeometry {
  g.rotateZ(tilt);
  g.rotateY(Math.PI - azimuth);
  return g;
}

/** Write a flat colour attribute (float RGB, may exceed 1 for highlight tints). */
export function paintSolidColor(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

const WHITE_PAINT = new THREE.Color(1, 1, 1);

export interface MergeMeshOpts {
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
}

/**
 * Merge same-material geometries (already in final local space) into one mesh
 * via `mergeGeometries`, normalising attribute layouts first: vertex-coloured
 * materials get a white `color` where a part has none (baked ground shade on
 * the parts that carry it survives untouched), plain materials have any stray
 * `color` stripped, and mixed index presence is unified by de-indexing.
 * Returns null when the merge fails so callers can fall back to part meshes.
 * Source geometries are disposed after a successful multi-source merge.
 */
export function mergedMesh(
  geometries: THREE.BufferGeometry[],
  material: THREE.Material,
  opts: MergeMeshOpts = {},
): THREE.Mesh | null {
  if (geometries.length === 0) return null;
  const vertexColors = (material as THREE.MeshToonMaterial).vertexColors === true;
  const anyIndexed = geometries.some((g) => g.index !== null);
  const anyPlain = geometries.some((g) => g.index === null);
  const prepared = geometries.map((g) => {
    let out = g;
    if (anyIndexed && anyPlain && out.index) out = out.toNonIndexed();
    if (vertexColors) {
      if (!out.getAttribute('color')) paintSolidColor(out, WHITE_PAINT);
    } else if (out.getAttribute('color')) {
      out.deleteAttribute('color');
    }
    return out;
  });
  let merged: THREE.BufferGeometry | null;
  if (prepared.length === 1) {
    merged = prepared[0]!;
  } else {
    merged = BufferGeometryUtils.mergeGeometries(prepared, false);
    if (!merged) return null;
    for (const g of prepared) g.dispose();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
  }
  const mesh = new THREE.Mesh(merged, material);
  if (opts.name) mesh.name = opts.name;
  mesh.castShadow = opts.castShadow ?? false;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  return mesh;
}

/** Add `mergedMesh(...)` to the group, or the raw parts when merging fails. */
export function addMerged(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  material: THREE.Material,
  opts: MergeMeshOpts = {},
): void {
  const mesh = mergedMesh(geometries, material, opts);
  if (mesh) {
    group.add(mesh);
    return;
  }
  for (const g of geometries) {
    const m = new THREE.Mesh(g, material);
    if (opts.name) m.name = opts.name;
    m.castShadow = opts.castShadow ?? false;
    m.receiveShadow = opts.receiveShadow ?? false;
    group.add(m);
  }
}

/**
 * Add same-material geometries merged in fixed-size chunks (used where a full
 * per-material merge would collapse a tree below a pinned mesh-count floor).
 */
export function addMergedChunks(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  material: THREE.Material,
  chunkSize: number,
  opts: MergeMeshOpts = {},
): void {
  const size = Math.max(1, Math.round(chunkSize));
  for (let i = 0; i < geometries.length; i += size) {
    addMerged(group, geometries.slice(i, i + size), material, opts);
  }
}

let leafCardMat: THREE.MeshToonMaterial | null = null;

/**
 * Shared double-sided vertex-coloured toon material for leaf-cluster cards.
 * Cards carry their own pink/green shading in vertex colours (bright centre,
 * darker rim), so the material colour stays white and one singleton serves
 * every hero tree — no per-tree material allocation.
 */
export function leafCardMaterial(): THREE.MeshToonMaterial {
  if (!leafCardMat) {
    leafCardMat = new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: TOON_GRADIENT_MAP,
      side: THREE.DoubleSide,
    });
  }
  return leafCardMat;
}

export interface LeafClusterSpec {
  x: number;
  y: number;
  z: number;
  /** Card diameter in metres; the card is squashed to 78% vertically. */
  size: number;
  /** Yaw of the crossing planes (radians). */
  yaw: number;
  /** Lean of the planes from vertical (radians, small). */
  tilt: number;
  /** Edge tint; the centre vertex is lightened from it. */
  color: THREE.Color;
}

/**
 * Hero-tree leaf detail: crossed octagonal "puff" cards (3 planes at 60°) on
 * canopy surfaces, merged into a single geometry per tree. The octagon fan
 * silhouette plus centre-to-rim vertex-colour gradient reads as a painterly
 * leaf cluster at ~6 m camera distance without any texture or alphaTest.
 * Centres of the fans sit on the sampled canopy surface so cards stay inside
 * the lobe silhouette and bounds.
 */
export function createLeafClusterCards(specs: readonly LeafClusterSpec[]): THREE.BufferGeometry | null {
  if (specs.length === 0) return null;
  const geos: THREE.BufferGeometry[] = [];
  for (const spec of specs) {
    for (let p = 0; p < 3; p++) {
      const g = new THREE.CircleGeometry(spec.size * 0.5, 8);
      g.scale(1, 0.78, 1);
      // Vertex colours: vertex 0 is the fan centre (sunlit), rim verts shaded.
      const pos = g.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);
      const c = spec.color;
      for (let i = 0; i < pos.count; i++) {
        const f = i === 0 ? 1.22 : 0.82 + 0.1 * Math.sin(i * 2.4);
        colors[i * 3] = c.r * f;
        colors[i * 3 + 1] = c.g * f;
        colors[i * 3 + 2] = c.b * f;
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.rotateX(spec.tilt);
      g.rotateY(spec.yaw + (p * Math.PI) / 3);
      g.translate(spec.x, spec.y, spec.z);
      geos.push(g);
    }
  }
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  if (!merged) {
    for (const g of geos) g.dispose();
    return null;
  }
  for (const g of geos) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export interface ColoredPart {
  geometry: THREE.BufferGeometry;
  /** Multiplied into any existing vertex colour on the part. */
  color: THREE.Color;
}

/**
 * Merge parts into one non-indexed geometry while preserving their smooth
 * normals (geometry.ts `mergeColored` recomputes flat normals, which is great
 * for grass but faceted on culms and curved leaf blades). Existing per-vertex
 * colour attributes are multiplied by the part colour so a gradient leaf or a
 * ground-shaded stalk composes cleanly.
 */
export function mergeColoredSmooth(parts: ColoredPart[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  let hasUv = true;
  let hasNormal = true;

  const prepared: Array<{
    geometry: THREE.BufferGeometry;
    color: THREE.Color;
  }> = [];

  for (const part of parts) {
    const src = part.geometry;
    let g = src;
    if (src.index) {
      g = src.toNonIndexed();
    }
    if (!g.getAttribute('normal')) {
      hasNormal = false;
    }
    if (!g.getAttribute('uv')) hasUv = false;
    prepared.push({ geometry: g, color: part.color });
  }

  if (!hasNormal) {
    for (const p of prepared) p.geometry.computeVertexNormals();
  }

  const white = new THREE.Color(1, 1, 1);
  for (const part of prepared) {
    const g = part.geometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const uv = g.getAttribute('uv');
    const c = part.color;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      const cr = col ? col.getX(i) * c.r : c.r * white.r;
      const cg = col ? col.getY(i) * c.g : c.g * white.g;
      const cb = col ? col.getZ(i) * c.b : c.b * white.b;
      colors.push(cr, cg, cb);
      if (hasUv && uv) uvs.push(uv.getX(i), uv.getY(i));
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (hasNormal) out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else out.computeVertexNormals();
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (hasUv && uvs.length > 0) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export interface FrondOptions {
  /** Frond length along its curve in metres. */
  length: number;
  /** Widest full blade width in metres. */
  width: number;
  /** Tilt of the whole frond from vertical (radians); π/2 is horizontal. */
  tilt: number;
  /** Extra downward arc of the tip (0..1). */
  droop: number;
  /** Yaw around Y after tilt (radians). */
  yaw: number;
  /** How strongly the blade edges fold below the midrib. */
  fold?: number;
  /** Leaflet notch strength (0 = smooth, 0.35 = serrated). */
  serration?: number;
  lengthSegments?: number;
  widthSegments?: number;
}

/**
 * Curved, tapered palm/areca frond: narrow petiole at the base, broad mid-blade
 * with a midrib fold, optional leaflet serration, and a tip that arcs down.
 * Extends outward from the origin along the yaw direction. Smooth normals.
 */
export function curvedFrondGeometry(opts: FrondOptions): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(opts.width, opts.length, opts.widthSegments ?? 4, opts.lengthSegments ?? 6);
  geo.translate(0, opts.length / 2, 0);
  const pos = geo.getAttribute('position');
  const len = opts.length;
  const fold = opts.fold ?? 0.34;
  const serration = opts.serration ?? 0;
  const halfW = opts.width / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / len, 0, 1);
    // Petiole -> broad blade -> pointed tip.
    let profile = Math.pow(Math.sin(Math.PI * (0.08 + 0.9 * t)), 0.7) * (1 - Math.pow(t, 4));
    profile *= 0.34 + 0.66 * Math.min(1, t * 3);
    if (serration > 0) {
      profile *= 1 - serration * Math.pow(Math.abs(Math.sin(t * Math.PI * 5)), 3);
    }
    const nx = (x / Math.max(1e-4, halfW)) * (opts.width * 0.5) * profile;
    let nz = Math.abs(nx) * fold;
    nz += len * opts.droop * t * t * 0.5;
    const ny = y * (1 - 0.22 * opts.droop * t * t);
    pos.setXYZ(i, nx, ny, nz);
  }
  geo.rotateX(opts.tilt);
  geo.rotateY(opts.yaw);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth colour gradient for curved leaves; factors around 1 keep the dye lot hue. */
export const LEAF_TINT = {
  greenShade: new THREE.Color(0.78, 0.86, 0.76),
  greenMid: new THREE.Color(1, 1, 1),
  greenLight: new THREE.Color(1.12, 1.14, 0.92),
  vein: new THREE.Color(1.32, 1.3, 1.02),
  rib: new THREE.Color(1.24, 1.22, 0.94),
  white: new THREE.Color(1, 1, 1),
} as const;
