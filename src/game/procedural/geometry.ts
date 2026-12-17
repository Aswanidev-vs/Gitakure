import * as THREE from 'three';
import { MAT } from './materials';

// Low-poly geometry helpers. Everything returns plain BufferGeometry so the
// caller can merge/instance as needed.

/** A tapered cylinder along +Y from y=0 to y=height, base radius r1, top r2. */
export function taperedCylinder(r1: number, r2: number, height: number, seg = 6): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(r2, r1, height, seg, 1);
  g.translate(0, height / 2, 0);
  return g;
}

// §7 chamfer width. Above 4 cm the edge reads as a moulding; below 3 cm it
// disappears at third-person distance.
const CHAMFER = 0.03;
// §7 baked occlusion: the lower 0.4 m of every wall and trunk base darkens
// toward #2A3A3E. Kept as a multiplier biased teal so it composes with the
// instance colour factor on the same `color` attribute.
const GROUND_SHADE_HEIGHT = 0.4;
const SHADE_FACTOR = { r: 0.55, g: 0.62, b: 0.66 } as const;

export interface BoxOptions {
  /** 45° chamfer on the top edges only. Defaults to 0.03 m, scaled down for thin stock. */
  chamfer?: number;
  /** Bake the #2A3A3E ground darkening into the lower 0.4 m. */
  groundShade?: boolean;
  /** Skip the chamfer entirely — decals and stock thinner than 5 cm. */
  plain?: boolean;
}

/**
 * A box from (0,0,0) to (w,h,d) with a 45° chamfer on its top edges. This is the
 * box the world is built from: the chamfer catches the hemisphere light on the
 * top edge and reads as a planed beam rather than a cube, while the top face
 * stays well inside the original bounds so authored heights do not move.
 */
export function box(w: number, h: number, d: number, opts: BoxOptions = {}): THREE.BufferGeometry {
  const hx = w / 2;
  const hz = d / 2;
  const bevel = opts.plain ? 0 : Math.min(opts.chamfer ?? CHAMFER, hx * 0.45, hz * 0.45, h * 0.45);
  const geometry = bevel < 0.004 ? plainBox(w, h, d) : chamferBox(hx, hz, h, bevel, opts.groundShade ? GROUND_SHADE_HEIGHT : null);
  if (opts.groundShade) bakeGroundShade(geometry);
  return geometry;
}

function plainBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return g;
}

/** One horizontal ring of four corners, inset by `inset` from the full half-extents. */
function ring(y: number, hx: number, hz: number, inset: number): THREE.Vector3[] {
  const x = hx - inset;
  const z = hz - inset;
  return [
    new THREE.Vector3(-x, y, -z),
    new THREE.Vector3(x, y, -z),
    new THREE.Vector3(x, y, z),
    new THREE.Vector3(-x, y, z),
  ];
}

function chamferBox(hx: number, hz: number, h: number, bevel: number, shadeHeight: number | null): THREE.BufferGeometry {
  // Rings bottom-up: the wall, an optional loop at the top of the ground band so
  // the darkening has somewhere to land, the shoulder and the chamfered top.
  const rings: THREE.Vector3[][] = [ring(0, hx, hz, 0)];
  if (shadeHeight !== null && shadeHeight < h - bevel) rings.push(ring(shadeHeight, hx, hz, 0));
  rings.push(ring(h - bevel, hx, hz, 0));
  rings.push(ring(h, hx, hz, bevel));

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const addQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const push = (v: THREE.Vector3, u: number, w: number): void => {
      positions.push(v.x, v.y, v.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(u, w);
    };
    push(a, 0, 0);
    push(b, 1, 0);
    push(c, 1, 1);
    push(a, 0, 0);
    push(c, 1, 1);
    push(d, 0, 1);
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const lower = rings[i]!;
    const upper = rings[i + 1]!;
    const [la, lb, lc, ld] = lower as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const [ua, ub, uc, ud] = upper as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    addQuad(ld, lc, uc, ud); // +z face
    addQuad(lb, la, ua, ub); // -z face
    addQuad(lc, lb, ub, uc); // +x face
    addQuad(la, ld, ud, ua); // -x face
  }

  const bottom = rings[0]! as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  addQuad(bottom[0], bottom[1], bottom[2], bottom[3]);
  const top = rings[rings.length - 1]! as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  addQuad(top[3], top[2], top[1], top[0]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * Multiply the baked ground occlusion into a geometry's `color` attribute: the
 * vertices at y = 0 are shaded toward #2A3A3E and everything at or above 0.4 m
 * keeps its full local colour. Composes with an instance tint already baked in,
 * and leaves the geometry alone when no vertex falls inside the band.
 */
export function bakeGroundShade(geometry: THREE.BufferGeometry, height = GROUND_SHADE_HEIGHT): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  if (!position) return geometry;
  const existing = geometry.getAttribute('color');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp(position.getY(i) / height, 0, 1);
    const r = SHADE_FACTOR.r + (1 - SHADE_FACTOR.r) * t;
    const g = SHADE_FACTOR.g + (1 - SHADE_FACTOR.g) * t;
    const b = SHADE_FACTOR.b + (1 - SHADE_FACTOR.b) * t;
    colors[i * 3] = existing ? existing.getX(i) * r : r;
    colors[i * 3 + 1] = existing ? existing.getY(i) * g : g;
    colors[i * 3 + 2] = existing ? existing.getZ(i) * b : b;
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** A flat contact patch lying on the ground plane — the AO disc under a trunk or prop. */
export function contactDisc(radius: number, segments = 10): THREE.CircleGeometry {
  const g = new THREE.CircleGeometry(radius, segments);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.006, 0);
  return g;
}

/**
 * The finished §7 contact patch: a #26363A disc at 0.06 opacity that sits under
 * a footprint. Kept out of mergeParts on purpose — the merged buckets all cast
 * shadows, and a 6%-opacity decal must never do that.
 */
export function contactPatchMesh(radius: number): THREE.Mesh {
  const m = new THREE.Mesh(contactDisc(radius), MAT.contactPatch());
  m.name = 'contact-patch';
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/**
 * The radius that puts a contact disc just outside a rectangular footprint, so
 * the halo reads as ground darkening rather than hiding under the walls.
 */
export function footprintPatchRadius(width: number, depth: number, margin = 1.06): number {
  return Math.hypot(width / 2, depth / 2) * margin;
}

/** A low-poly icosphere (subdivisions=0 is a 20-face icosahedron). */
export function icoRock(radius: number, detail = 0): THREE.IcosahedronGeometry {
  return new THREE.IcosahedronGeometry(radius, detail);
}

/** A cone along +Y from y=0 to y=height, base radius r. */
export function cone(r: number, height: number, seg = 6): THREE.ConeGeometry {
  const g = new THREE.ConeGeometry(r, height, seg, 1);
  g.translate(0, height / 2, 0);
  return g;
}

/** A flattened sphere (leaf / frond blob). */
export function blob(r: number, flatten = 0.35, seg = 6): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(r, seg, Math.max(3, Math.round(seg * 0.6)));
  g.scale(1, flatten, 1);
  return g;
}

/** Apply a matrix to a geometry (rotation + translation) and return it. */
export function transform(
  g: THREE.BufferGeometry,
  opts: { rotY?: number; rotX?: number; rotZ?: number; x?: number; y?: number; z?: number; s?: number },
): THREE.BufferGeometry {
  if (opts.s !== undefined) g.scale(opts.s, opts.s, opts.s);
  if (opts.rotX) g.rotateX(opts.rotX);
  if (opts.rotY) g.rotateY(opts.rotY);
  if (opts.rotZ) g.rotateZ(opts.rotZ);
  if (opts.x || opts.y || opts.z) g.translate(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  return g;
}

/** Build a flat-shaded mesh from a geometry with a material. */
export function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const out = new THREE.Mesh(g, m);
  out.castShadow = true;
  out.receiveShadow = false;
  return out;
}

/** Build a group of meshes sharing the material lookup pattern. */
export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

/**
 * Merge a list of geometries (each optionally with a per-part color via a
 * material array) into a single geometry with vertex colors. Returns a
 * geometry usable with a single MeshStandardMaterial({ vertexColors: true }).
 */
export function mergeColored(parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }>): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const c = part.color;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length === positions.length) out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  out.computeVertexNormals();
  return out;
}

/** Shared vertex-color material (one draw call for many merged parts). */
let vertexColorMat: THREE.MeshStandardMaterial | null = null;
export function vertexColorMaterial(): THREE.MeshStandardMaterial {
  if (!vertexColorMat) {
    vertexColorMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.9,
      metalness: 0,
    });
  }
  return vertexColorMat;
}
