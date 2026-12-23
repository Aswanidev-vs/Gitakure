import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from './materials';
import { box, icoRock, blob, transform, cone, mergeColored, vertexColorMaterial, contactPatchMesh, footprintPatchRadius } from './geometry';
import { mergeParts, type Part } from './buildings/mergeParts';
import { roofKit, roofKindForBuilding } from './buildings/roofGrammar';

export interface RockParams {
  radius: number;
  detail: number;
  color: 'stone' | 'stoneDark';
  seed: number;
}

export function createRock(p: Partial<RockParams> = {}): THREE.Mesh {
  const params: RockParams = { radius: 0.6, detail: 0, color: 'stone', seed: 5, ...p };
  const rng = new Rng(params.seed);
  const g = icoRock(params.radius, params.detail);
  // Random per-vertex jitter for an irregular, natural silhouette.
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const j = 0.85 + rng.next() * 0.3;
    pos.setXYZ(i, pos.getX(i) * j, pos.getY(i) * (0.7 + rng.next() * 0.5), pos.getZ(i) * j);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, params.color === 'stone' ? MAT.stone() : MAT.stoneDark());
  m.castShadow = true;
  return m;
}

export interface GrassTuftParams {
  blades: number;
  height: number;
  color: 'leafMid' | 'leafLight';
  seed: number;
}

export function createGrassTuft(p: Partial<GrassTuftParams> = {}): THREE.Group {
  const params: GrassTuftParams = { blades: 7, height: 0.5, color: 'leafMid', seed: 6, ...p };
  const rng = new Rng(params.seed);
  const g = new THREE.Group();
  const color = MAT[params.color]().color;
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
  for (let i = 0; i < params.blades; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0, 0.15);
    const h = params.height * rng.range(0.6, 1.2);
    const blade = cone(0.04, h, 3);
    transform(blade, { rotZ: rng.range(-0.3, 0.3), x: Math.cos(a) * r, z: Math.sin(a) * r });
    parts.push({ geometry: blade, color });
  }
  // Merge all blades into a single vertex-colored mesh (1 draw call).
  const merged = mergeColored(parts);
  const mesh = new THREE.Mesh(merged, vertexColorMaterial());
  g.add(mesh);
  return g;
}

export interface FlowerClusterParams {
  count: number;
  color: 'flowerPink' | 'flowerYellow' | 'flowerWhite';
  seed: number;
}

export function createFlowerCluster(p: Partial<FlowerClusterParams> = {}): THREE.Group {
  const params: FlowerClusterParams = { count: 5, color: 'flowerPink', seed: 7, ...p };
  const rng = new Rng(params.seed);
  const g = new THREE.Group();
  const stemMat = MAT.leafMid();
  const headMat = MAT[params.color]();
  const parts: Part[] = [];
  for (let i = 0; i < params.count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0, 0.3);
    const h = rng.range(0.2, 0.5);
    const stem = cone(0.02, h, 3);
    transform(stem, { x: Math.cos(a) * r, z: Math.sin(a) * r });
    parts.push({ geometry: stem, material: stemMat });
    const head = blob(0.07, 0.6, 5);
    transform(head, { x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
    parts.push({ geometry: head, material: headMat });
  }
  for (const mesh of mergeParts(parts, 'flower-cluster')) {
    // Flowers were never in the shadow pass; merged buckets must not start casting.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  return g;
}

export interface BushParams {
  radius: number;
  color: 'leafMid' | 'leafDark' | 'leafLight';
  seed: number;
}

export function createBush(p: Partial<BushParams> = {}): THREE.Group {
  const params: BushParams = { radius: 0.7, color: 'leafMid', seed: 8, ...p };
  const rng = new Rng(params.seed);
  const g = new THREE.Group();
  const leaf = MAT[params.color]();
  const parts: Part[] = [];
  const lobes = 3;
  for (let i = 0; i < lobes; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0, params.radius * 0.5);
    const b = blob(params.radius * rng.range(0.6, 1.0), 0.8, 6);
    transform(b, { x: Math.cos(a) * r, y: rng.range(0.1, 0.3), z: Math.sin(a) * r });
    parts.push({ geometry: b, material: leaf });
  }
  for (const mesh of mergeParts(parts, 'bush')) {
    // Bushes were never in the shadow pass; merged buckets must not start casting.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  return g;
}

export interface StoneLanternParams {
  withLight?: boolean;
  /** 'hero' adds close-range masonry bands, chamber mullions and a brass
   *  collar inside the same 1.66 m envelope. Default 'standard'. */
  detail?: 'standard' | 'hero';
}

export function createStoneLantern(p: StoneLanternParams = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'stone-lantern';
  const stoneMat = MAT.stone();
  const hero = p.detail === 'hero';

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // Base (chamfered top edges, §7) — geometry.box() is bottom-anchored, so the
  // y values below are the underside of each course.
  at(box(0.6, 0.15, 0.6), stoneMat, 0, 0, 0);
  at(box(0.46, 0.12, 0.46), stoneMat, 0, 0.15, 0);

  // Post / column
  at(box(0.24, 0.6, 0.24), stoneMat, 0, 0.27, 0);
  if (hero) {
    // Carved neck ring and mid-post collar (masonry articulation).
    at(new THREE.CylinderGeometry(0.27, 0.3, 0.05, 12), MAT.stoneDark(), 0, 0.27, 0);
    at(new THREE.CylinderGeometry(0.28, 0.3, 0.045, 12), MAT.stoneDark(), 0, 0.825, 0);
  }

  // Platform (chudai)
  at(box(0.55, 0.1, 0.55), stoneMat, 0, 0.87, 0);

  // Light chamber (hibukuro) - warm amber paper core (spec §4.1/§5.3).
  at(box(0.34, 0.32, 0.34), MAT.shojiGlow(), 0, 0.97, 0);
  if (hero) {
    // Corner mullions and head rails framing the glowing chamber.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        at(box(0.026, 0.34, 0.026), MAT.stoneDark(), sx * 0.165, 0.96, sz * 0.165);
      }
    }
    for (const sz of [-1, 1]) {
      at(box(0.36, 0.026, 0.026), MAT.stoneDark(), 0, 1.28, sz * 0.165);
    }
  }

  // Roof (kasa) - 4-sided flared pagoda roof
  at(new THREE.ConeGeometry(0.52, 0.25, 4), stoneMat, 0, 1.41, 0, [0, Math.PI / 4, 0]);
  if (hero) {
    // Eave drip band under the roof and a brass collar below the finial.
    at(box(0.62, 0.03, 0.62), MAT.stoneDark(), 0, 1.29, 0);
    at(new THREE.TorusGeometry(0.085, 0.02, 6, 12), MAT.brassWorn(), 0, 1.515, 0, [Math.PI / 2, 0, 0]);
  }

  // Finial (hoju)
  at(new THREE.SphereGeometry(0.08, hero ? 12 : 6, hero ? 10 : 6), hero ? MAT.brassWorn() : stoneMat, 0, 1.58, 0);

  if (p.withLight !== false) {
    const light = new THREE.PointLight(0xff8822, 4.5, 7, 2);
    light.position.set(0, 1.13, 0);
    g.add(light);
  }

  for (const mesh of mergeParts(parts, 'lantern')) {
    // The lantern cast but never received.
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(0.6, 0.6, 1.2)));
  return g;
}

export interface PagodaParams {
  tiers?: number;
  height?: number;
  seed?: number;
  regionKey?: string;
  hamletKey?: string;
}

/**
 * Distant multi-tiered pagoda silhouette (spec §4.3/§7.3). Deliberately
 * low-poly and unlit: it reads as a misty skyline anchor behind the torii,
 * so no per-tier detail or shadow casting is needed.
 */
export function createPagoda(p: Partial<PagodaParams> = {}): THREE.Group {
  const tiers = Math.max(2, Math.round(p.tiers ?? 4));
  const height = p.height ?? 14;
  const g = new THREE.Group();
  g.name = 'pagoda';

  const timber = MAT.woodDark();
  // Even the skyline anchor wears the hamlet's roof grammar: the choice is a
  // seeded hash, never hand-assigned.
  const kit = roofKit(roofKindForBuilding(p.regionKey ?? 'pagoda', p.hamletKey ?? 'gitakure'));
  const roof = kit.deck;
  const rim = kit.ridge;
  const plinthMat = MAT.stoneDark();
  const glow = MAT.shojiGlow();
  const brass = MAT.brass();
  const bodyH = height / (tiers * 1.8);

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // Stone plinth.
  at(box(3.2, 0.6, 3.2), plinthMat, 0, 0, 0);

  let y = 0.6;
  for (let i = 0; i < tiers; i++) {
    const scale = 1 - i * (0.62 / tiers);
    const w = 3.0 * scale;
    const tierH = bodyH;

    // Timber story body. geometry.box() starts at its own base, so each course
    // is placed at the underside it stands on.
    at(box(w, tierH, w), timber, 0, y, 0);

    // Flared kawara roof: a thin slab plus an upturned rim beam.
    const roofW = w * 1.5;
    at(box(roofW, 0.24, roofW), roof, 0, y + tierH, 0);
    at(box(roofW + 0.25, 0.12, roofW + 0.25), rim, 0, y + tierH + 0.2, 0);

    // Upturned corner eaves — the shared curve of kawara and Kerala clay roofs.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        at(
          box(0.4, 0.13, 0.4),
          rim,
          sx * (roofW / 2 + 0.1),
          y + tierH + 0.275,
          sz * (roofW / 2 + 0.1),
          [-sz * 0.32, 0, sx * 0.32],
        );
      }
    }

    // Warm slit windows give the distant shrine a lived-in glow.
    for (const sx of [-1, 1]) {
      at(box(0.12, tierH * 0.34, 0.05), glow, sx * (w / 2 + 0.03), y + tierH * 0.6 - tierH * 0.17, 0);
    }

    y += tierH + 0.42;
  }

  // Finial spire.
  at(new THREE.CylinderGeometry(0.04, 0.12, 1.6, 6), rim, 0, y + 0.8, 0);
  for (let i = 0; i < 3; i++) {
    at(new THREE.TorusGeometry(0.16 + i * 0.07, 0.025, 4, 10), brass, 0, y + 0.5 + i * 0.3, 0, [Math.PI / 2, 0, 0]);
  }

  for (const mesh of mergeParts(parts, 'pagoda')) {
    // Distant silhouette: deliberately outside the shadow pass.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(3.2, 3.2, 1.05)));
  return g;
}

export interface PaddyPlotParams {
  columns?: number;
  rows?: number;
  width?: number;
  depth?: number;
  seed?: number;
}

export function createPaddyPlot(p: Partial<PaddyPlotParams> = {}): THREE.Group {
  const params: PaddyPlotParams = { columns: 2, rows: 2, width: 4, depth: 4, seed: 1, ...p };
  const cols = Math.max(1, Math.round(params.columns ?? 2));
  const rows = Math.max(1, Math.round(params.rows ?? 2));
  const width = Math.max(0.1, params.width ?? 4);
  const depth = Math.max(0.1, params.depth ?? 4);
  const rng = new Rng(params.seed ?? 1);
  const g = new THREE.Group();
  g.name = 'paddy-plot';

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  const waterMat = MAT.water();
  const seedlingMat = MAT.leafLight();
  const postMat = MAT.woodDark();
  const markerMat = MAT.stone();

  const cellW = width / cols;
  const cellD = depth / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c - (cols - 1) / 2) * cellW;
      const cz = (r - (rows - 1) / 2) * cellD;
      at(new THREE.PlaneGeometry(cellW * 0.92, cellD * 0.92), waterMat, cx, 0.02, cz, [-Math.PI / 2, 0, 0]);
      for (let i = 0; i < 4; i++) {
        const sx = cx + rng.range(-cellW * 0.35, cellW * 0.35);
        const sz = cz + rng.range(-cellD * 0.35, cellD * 0.35);
        at(new THREE.ConeGeometry(0.05, 0.18, 4), seedlingMat, sx, 0.09, sz);
      }
    }
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    at(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 5), postMat, sx * width * 0.52, 0.175, sz * depth * 0.52);
  }
  for (let i = 0; i < 2; i++) {
    at(new THREE.BoxGeometry(0.08, 0.08, 0.08), markerMat, (i === 0 ? -1 : 1) * width * 0.55, 0.04, 0);
  }

  for (const mesh of mergeParts(parts, 'paddy')) {
    // Paddies were never in the shadow pass; merged buckets must not start casting.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  return g;
}

export interface RiverBoatParams {
  length?: number;
  width?: number;
  seed?: number;
}

export function createRiverBoat(p: Partial<RiverBoatParams> = {}): THREE.Group {
  const params: RiverBoatParams = { length: 2.4, width: 0.9, seed: 1, ...p };
  const length = Math.max(0.1, params.length ?? 2.4);
  const width = Math.max(0.1, params.width ?? 0.9);
  const g = new THREE.Group();
  g.name = 'river-boat';

  const hullMat = MAT.boatHull();
  const timberMat = MAT.woodDark();
  const sailMat = MAT.clothWhite();
  const trimMat = MAT.fascia();

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // §7 country boat: #4A4036 hull with a #8E3F2F trim rail, kasavu-white sail.
  at(box(length, 0.25, width, { groundShade: true }), hullMat, 0, 0, 0);
  for (const sz of [-1, 1]) {
    at(box(length * 1.01, 0.06, 0.07), trimMat, 0, 0.22, sz * (width / 2));
  }
  at(box(length * 0.35, 0.3, width * 0.7), timberMat, -length * 0.15, 0.25, 0);
  at(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), timberMat, 0, 0.8, 0);
  at(new THREE.PlaneGeometry(length * 0.45, 0.9), sailMat, 0, 0.95, 0, [0, Math.PI / 2, 0]);

  for (const mesh of mergeParts(parts, 'river-boat')) {
    // The boat was never in the shadow pass; merged buckets must not start casting.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  return g;
}

function buildMerged(parts: Part[], label: string, shadow = true): THREE.Group {
  const g = new THREE.Group();
  g.name = label;
  for (const mesh of mergeParts(parts, label)) {
    if (!shadow) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
    g.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();
  return g;
}

/** Clay kalash: #A55B3E pot with an #EDE7D6 mouth, the threshold offering pot. */
export function createKalash(p: { seed?: number } = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });
  const h = rng.range(0.26, 0.34);
  at(new THREE.CylinderGeometry(0.11, 0.16, h, 8), MAT.clayPot(), 0, 0, 0);
  at(new THREE.CylinderGeometry(0.14, 0.11, 0.07, 8), MAT.clayPot(), 0, h - 0.02, 0);
  at(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8), MAT.clothWhite(), 0, h + 0.04, 0);
  // A sprig of tulsi tucked into the mouth.
  at(cone(0.09, 0.26, 5), MAT.leafLight(), 0, h + 0.05, 0);
  return buildMerged(parts, 'kalash');
}

/** Brass lamp: #D9A441 struck from inside at 0.2 emissive. */
export function createBrassLamp(p: { seed?: number } = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 2);
  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });
  const stemH = rng.range(0.22, 0.32);
  at(new THREE.CylinderGeometry(0.07, 0.09, 0.04, 8), MAT.brassWorn(), 0, 0, 0);
  at(new THREE.CylinderGeometry(0.02, 0.025, stemH, 6), MAT.brassLamp(), 0, 0.03, 0);
  at(new THREE.CylinderGeometry(0.09, 0.045, 0.06, 8), MAT.brassLamp(), 0, 0.03 + stemH, 0);
  at(blob(0.045, 1.2, 5), MAT.flame(), 0, 0.11 + stemH, 0);
  return buildMerged(parts, 'brass-lamp');
}

/** Coir rope coil: #C0A574, stacked loose rings rather than one torus. */
export function createCoirCoil(p: { seed?: number } = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 3);
  const parts: Part[] = [];
  const rings = 2 + (rng.chance(0.5) ? 1 : 0);
  for (let i = 0; i < rings; i++) {
    const r = 0.14 + rng.range(-0.012, 0.012);
    const ring = new THREE.TorusGeometry(r, 0.035, 4, 10);
    ring.rotateX(Math.PI / 2);
    parts.push({
      geometry: ring,
      material: MAT.coir(),
      position: [rng.range(-0.03, 0.03), 0.035 + i * 0.062, rng.range(-0.03, 0.03)],
      rotation: [0, rng.range(0, Math.PI), 0],
    });
  }
  return buildMerged(parts, 'coir-coil');
}

export interface ThresholdClusterParams {
  seed?: number;
}

/**
 * §7 "props, dressed not scattered": the dressing unit is a cluster of three at
 * a threshold — a kalash, a brass lamp and a dropped coil of coir, set off
 * each other at a hashed angle so no two thresholds repeat and none of it is
 * spaced evenly. Position the group at the door; the props stand on y = 0.
 */
export function createThresholdCluster(p: ThresholdClusterParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 5);
  const g = new THREE.Group();
  g.name = 'threshold-cluster';

  const start = rng.range(0, Math.PI * 2);
  const near = rng.range(0.18, 0.3);
  const far = rng.range(0.34, 0.52);

  const kalash = createKalash({ seed: (p.seed ?? 5) + 1 });
  kalash.position.set(Math.cos(start) * near, 0, Math.sin(start) * near);

  const lamp = createBrassLamp({ seed: (p.seed ?? 5) + 2 });
  lamp.position.set(Math.cos(start + 2.2) * far, 0, Math.sin(start + 2.2) * far);

  const coil = createCoirCoil({ seed: (p.seed ?? 5) + 3 });
  coil.position.set(Math.cos(start + 4.3) * far * 0.72, 0, Math.sin(start + 4.3) * far * 0.72);

  g.add(kalash, lamp, coil);
  return g;
}

// ---------------------------------------------------------------------------
// Dense village dressing props (low-poly, shared materials, merged per material).
// ---------------------------------------------------------------------------

export interface StoneWallSegmentParams {
  length?: number;
  height?: number;
  seed?: number;
}

export function createStoneWallSegment(p: Partial<StoneWallSegmentParams> = {}): THREE.Group {
  const params: StoneWallSegmentParams = { length: 2.4, height: 0.45, seed: 1, ...p };
  const rng = new Rng(params.seed ?? 1);
  const length = Math.max(0.6, params.length ?? 2.4);
  const height = Math.max(0.2, params.height ?? 0.45);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) =>
    parts.push({ geometry, material, position: [x, y, z] });
  const courses = Math.max(1, Math.round(height / 0.18));
  for (let c = 0; c < courses; c++) {
    const y = c * 0.18;
    const inset = c % 2 === 0 ? 0 : 0.06;
    const mat = c % 2 === 0 ? MAT.stone() : MAT.stoneDark();
    at(box(length - inset, 0.16, 0.34, { chamfer: 0.02 }), mat, 0, y, 0);
    // Irregular cap stones along the top course.
    if (c === courses - 1) {
      for (let i = 0; i < Math.max(2, Math.round(length / 0.6)); i++) {
        const sx = -length / 2 + (i + 0.5) * (length / Math.max(2, Math.round(length / 0.6)));
        at(box(0.42 + rng.range(-0.08, 0.08), 0.12, 0.3, { chamfer: 0.02 }), rng.chance(0.5) ? MAT.stone() : MAT.stoneDark(), sx, y + 0.16, rng.range(-0.03, 0.03));
      }
    }
  }
  const g = buildMerged(parts, 'stone-retaining-wall');
  g.add(contactPatchMesh(footprintPatchRadius(length, 0.4, 1.02)));
  return g;
}

export interface WoodenFenceSegmentParams {
  length?: number;
  height?: number;
}

export function createWoodenFenceSegment(p: Partial<WoodenFenceSegmentParams> = {}): THREE.Group {
  const length = Math.max(0.8, p.length ?? 2.4);
  const height = Math.max(0.6, p.height ?? 0.85);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) =>
    parts.push({ geometry, material, position: [x, y, z] });
  at(box(length, 0.07, 0.06, { chamfer: 0.015 }), MAT.woodDark(), 0, height - 0.12, 0);
  at(box(length, 0.07, 0.06, { chamfer: 0.015 }), MAT.woodDark(), 0, height * 0.45, 0);
  const posts = Math.max(2, Math.round(length / 1.3));
  for (let i = 0; i <= posts; i++) {
    at(box(0.09, height, 0.09, { chamfer: 0.015 }), MAT.woodDark(), -length / 2 + (i / posts) * length, 0, 0);
  }
  const g = buildMerged(parts, 'wooden-fence');
  return g;
}

export interface WoodenGateParams {
  width?: number;
  height?: number;
  seed?: number;
}

export function createWoodenGate(p: Partial<WoodenGateParams> = {}): THREE.Group {
  const width = Math.max(1.2, p.width ?? 1.6);
  const height = Math.max(1.4, p.height ?? 1.9);
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  for (const sx of [-1, 1]) {
    at(box(0.14, height, 0.14, { chamfer: 0.02 }), MAT.woodDark(), sx * (width / 2 + 0.05), 0, 0);
  }
  at(box(width + 0.35, 0.14, 0.16, { chamfer: 0.02 }), MAT.woodDark(), 0, height - 0.05, 0);
  // Gate leaf.
  at(box(width * 0.92, height * 0.78, 0.06, { chamfer: 0.015 }), MAT.woodPlank(), rng.range(-0.05, 0.05), 0.05, 0);
  at(box(width * 0.92, 0.06, 0.08, { chamfer: 0.01 }), MAT.woodDark(), 0, height * 0.45, 0.04);
  at(box(0.06, height * 0.78, 0.08, { chamfer: 0.01 }), MAT.woodDark(), -width * 0.3, 0.05, 0.04);
  const g = buildMerged(parts, 'wooden-gate');
  return g;
}

export interface SteppingStonesParams {
  count?: number;
  span?: number;
  seed?: number;
}

export function createSteppingStones(p: Partial<SteppingStonesParams> = {}): THREE.Group {
  const count = Math.max(3, Math.round(p.count ?? 5));
  const span = Math.max(1, p.span ?? 2.8);
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = (t - 0.5) * span + rng.range(-0.08, 0.08);
    const z = rng.range(-0.18, 0.18);
    const mat = rng.chance(0.4) ? MAT.stoneDark() : MAT.stone();
    const w = 0.34 + rng.range(-0.06, 0.08);
    const d = 0.28 + rng.range(-0.05, 0.07);
    parts.push({ geometry: box(w, 0.08, d, { chamfer: 0.02 }), material: mat, position: [x, 0, z], rotation: [0, rng.range(-0.4, 0.4), 0] });
  }
  const g = buildMerged(parts, 'stepping-stones');
  return g;
}

export interface FlowerPlanterParams {
  seed?: number;
}

export function createFlowerPlanter(p: FlowerPlanterParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) =>
    parts.push({ geometry, material, position: [x, y, z] });
  // Clay pot.
  at(new THREE.CylinderGeometry(0.18, 0.24, 0.26, 8), MAT.clayPot(), 0, 0, 0);
  at(new THREE.CylinderGeometry(0.22, 0.18, 0.06, 8), MAT.clayPot(), 0, 0.26, 0);
  at(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 8), MAT.dirt(), 0, 0.29, 0);
  // Flowers.
  const flowerMat = rng.chance(0.33) ? MAT.flowerYellow() : rng.chance(0.5) ? MAT.flowerPink() : MAT.flowerWhite();
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0, 0.12);
    const h = rng.range(0.18, 0.32);
    at(cone(0.015, h, 3), MAT.leafMid(), Math.cos(a) * r, 0.31, Math.sin(a) * r);
    at(blob(0.05, 0.7, 5), flowerMat, Math.cos(a) * r, 0.31 + h, Math.sin(a) * r);
  }
  const g = buildMerged(parts, 'flower-planter');
  g.add(contactPatchMesh(footprintPatchRadius(0.5, 0.5, 1.05)));
  return g;
}

export interface FlowerPotClusterParams {
  count?: number;
  seed?: number;
}

export function createFlowerPotCluster(p: Partial<FlowerPotClusterParams> = {}): THREE.Group {
  const count = Math.max(2, Math.round(p.count ?? 3));
  const rng = new Rng(p.seed ?? 1);
  const g = new THREE.Group();
  g.name = 'flower-pot-cluster';
  for (let i = 0; i < count; i++) {
    const pot = createFlowerPlanter({ seed: (p.seed ?? 1) + i * 13 });
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.25, 0.55);
    pot.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    pot.rotation.y = rng.range(0, Math.PI * 2);
    g.add(pot);
  }
  return g;
}

export interface WovenBasketParams {
  seed?: number;
}

export function createWovenBasket(p: WovenBasketParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  // Basket body (coir) as stacked torus rings.
  for (let i = 0; i < 4; i++) {
    const r = 0.18 + i * 0.015;
    const ring = new THREE.TorusGeometry(r, 0.04, 4, 12);
    ring.rotateX(Math.PI / 2);
    at(ring, MAT.coir(), 0, 0.04 + i * 0.07, 0);
  }
  // Base disc.
  at(new THREE.CylinderGeometry(0.2, 0.18, 0.04, 8), MAT.coir(), 0, 0.02, 0);
  // Cloth liner / contents.
  at(blob(0.16, 0.6, 6), rng.chance(0.5) ? MAT.clothWhite() : MAT.tarp(), 0, 0.18, 0);
  if (rng.chance(0.6)) {
    at(new THREE.SphereGeometry(0.06, 5, 5), MAT.flowerYellow(), rng.range(-0.08, 0.08), 0.26, rng.range(-0.08, 0.08));
  }
  const g = buildMerged(parts, 'woven-basket');
  return g;
}

export interface FirewoodStackParams {
  seed?: number;
}

export function createFirewoodStack(p: FirewoodStackParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  // Two layers of logs.
  for (let layer = 0; layer < 2; layer++) {
    const count = 3 + (layer % 2);
    for (let i = 0; i < count; i++) {
      const log = new THREE.CylinderGeometry(0.055, 0.065, 0.7, 5);
      log.rotateZ(Math.PI / 2);
      at(log, layer % 2 === 0 ? MAT.woodDark() : MAT.woodPlank(), (i - (count - 1) / 2) * 0.13, 0.065 + layer * 0.13, rng.range(-0.04, 0.04), [0, 0, rng.range(-0.05, 0.05)]);
    }
  }
  // Twine.
  at(new THREE.TorusGeometry(0.16, 0.012, 4, 8), MAT.coir(), 0, 0.13, 0, [Math.PI / 2, 0, 0]);
  const g = buildMerged(parts, 'firewood-stack');
  return g;
}

export interface DryingRackParams {
  seed?: number;
}

export function createDryingRack(p: DryingRackParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  const w = 1.6;
  const h = 1.5;
  for (const sx of [-1, 1]) {
    at(box(0.08, h, 0.08, { chamfer: 0.015 }), MAT.woodDark(), sx * (w / 2), 0, 0);
    at(box(0.08, 0.08, 0.06, { chamfer: 0.01 }), MAT.woodDark(), sx * (w / 2), h, 0);
  }
  at(box(w, 0.06, 0.06, { chamfer: 0.01 }), MAT.woodDark(), 0, h - 0.05, 0);
  // Hanging cloth items.
  for (let i = 0; i < 4; i++) {
    const x = -w / 2 + 0.25 + i * 0.35;
    const clothMat = rng.chance(0.5) ? MAT.clothWhite() : MAT.noren();
    at(box(0.22, 0.45 + rng.range(-0.08, 0.12), 0.02, { plain: true }), clothMat, x, h - 0.3, 0);
  }
  const g = buildMerged(parts, 'drying-rack');
  return g;
}

export interface SignpostParams {
  seed?: number;
}

export function createSignpost(p: SignpostParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  at(box(0.08, 1.5, 0.08, { chamfer: 0.015 }), MAT.woodDark(), 0, 0, 0);
  at(box(0.55, 0.22, 0.04, { chamfer: 0.015 }), MAT.clothWhite(), 0.12, 1.25, 0, [0, rng.range(-0.15, 0.15), 0]);
  at(box(0.12, 0.06, 0.04, { plain: true }), MAT.woodDark(), 0.38, 1.32, 0);
  const g = buildMerged(parts, 'signpost');
  return g;
}

export interface MarketStallDressingParams {
  seed?: number;
}

export function createMarketStallDressing(p: MarketStallDressingParams = {}): THREE.Group {
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  // Crates.
  for (let i = 0; i < 3; i++) {
    const s = 0.3 + rng.range(0, 0.12);
    at(box(s, s, s, { chamfer: 0.02 }), MAT.woodPlank(), (i - 1) * 0.45, 0, rng.range(-0.1, 0.1));
  }
  // Awning (cloth plane).
  at(new THREE.PlaneGeometry(1.6, 0.9), MAT.tarp(), 0, 0.95, 0.2, [-Math.PI / 3, 0, 0]);
  // Produce piles.
  for (let i = 0; i < 4; i++) {
    at(blob(0.08 + rng.range(0, 0.04), 0.8, 5), rng.chance(0.5) ? MAT.flowerYellow() : MAT.flowerPink(), (i - 1.5) * 0.3, 0.32, -0.15 + rng.range(-0.05, 0.05));
  }
  // Hanging noren strip.
  at(box(0.04, 0.5, 0.02, { plain: true }), MAT.noren(), -0.7, 0.7, 0.1);
  const g = buildMerged(parts, 'market-stall-dressing');
  return g;
}

export interface SmallStoneShrineParams {
  seed?: number;
}

export function createSmallStoneShrine(p: SmallStoneShrineParams = {}): THREE.Group {
  void p;
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  // Base.
  at(box(1.4, 0.18, 1.2, { chamfer: 0.025 }), MAT.stone(), 0, 0, 0);
  at(box(1.0, 0.12, 0.9, { chamfer: 0.02 }), MAT.stoneDark(), 0, 0.18, 0);
  // Pillars.
  for (const sx of [-1, 1]) {
    at(box(0.18, 1.1, 0.18, { chamfer: 0.02 }), MAT.stone(), sx * 0.32, 0.3, 0.15);
  }
  // Roof slab.
  at(box(1.6, 0.12, 1.35, { chamfer: 0.025 }), MAT.stoneDark(), 0, 1.4, 0);
  // Chamber (glow).
  at(box(0.4, 0.35, 0.35, { chamfer: 0.02 }), MAT.shojiGlow(), 0, 0.6, 0.05);
  const g = buildMerged(parts, 'small-stone-shrine');
  g.add(contactPatchMesh(footprintPatchRadius(1.6, 1.4, 1.05)));
  return g;
}

export interface ClothLineParams {
  length?: number;
  seed?: number;
}

export function createClothLine(p: Partial<ClothLineParams> = {}): THREE.Group {
  const length = Math.max(2, p.length ?? 3.6);
  const rng = new Rng(p.seed ?? 1);
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  for (const sx of [-1, 1]) {
    at(box(0.08, 1.6, 0.08, { chamfer: 0.015 }), MAT.woodDark(), sx * (length / 2), 0, 0);
  }
  at(box(length, 0.03, 0.03, { plain: true }), MAT.coir(), 0, 1.5, 0);
  const panels = Math.max(2, Math.round(length / 0.9));
  for (let i = 0; i < panels; i++) {
    const x = -length / 2 + 0.45 + i * (length / panels);
    const mat = rng.chance(0.5) ? MAT.clothWhite() : MAT.noren();
    at(box(0.5, 0.55 + rng.range(-0.08, 0.12), 0.02, { plain: true }), mat, x, 1.15, rng.range(-0.05, 0.05));
  }
  const g = buildMerged(parts, 'cloth-line');
  return g;
}

export interface PaperLanternParams {
  hanging?: boolean;
  seed?: number;
}

export function createPaperLantern(p: PaperLanternParams = {}): THREE.Group {
  void p;
  const parts: Part[] = [];
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation?: readonly [number, number, number]) =>
    parts.push({ geometry, material, position: [x, y, z], rotation });
  if (p.hanging) {
    at(box(0.02, 0.6, 0.02, { plain: true }), MAT.coir(), 0, 1.0, 0);
  } else {
    at(box(0.04, 1.0, 0.04, { chamfer: 0.01 }), MAT.woodDark(), 0, 0, 0);
  }
  const baseY = p.hanging ? 0.4 : 1.05;
  // Shade (paper) - warm glow.
  at(new THREE.CylinderGeometry(0.16, 0.12, 0.32, 8), MAT.shojiGlow(), 0, baseY, 0);
  at(new THREE.CylinderGeometry(0.13, 0.16, 0.06, 8), MAT.shojiGlow(), 0, baseY + 0.19, 0);
  at(new THREE.CylinderGeometry(0.13, 0.16, 0.06, 8), MAT.shojiGlow(), 0, baseY - 0.19, 0);
  // Cap.
  at(new THREE.ConeGeometry(0.18, 0.08, 6), MAT.woodDark(), 0, baseY + 0.28, 0);
  const g = buildMerged(parts, 'paper-lantern');
  return g;
}
