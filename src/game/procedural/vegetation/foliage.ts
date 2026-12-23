import * as THREE from 'three';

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
