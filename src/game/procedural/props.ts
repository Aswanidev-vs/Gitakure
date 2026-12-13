import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from './materials';
import { icoRock, blob, transform, cone, mergeColored, vertexColorMaterial } from './geometry';
import { mergeParts, type Part } from './buildings/mergeParts';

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
}

export function createStoneLantern(p: StoneLanternParams = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'stone-lantern';
  const stoneMat = MAT.stone();

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // Base
  at(new THREE.BoxGeometry(0.6, 0.15, 0.6), stoneMat, 0, 0.075, 0);
  at(new THREE.BoxGeometry(0.46, 0.12, 0.46), stoneMat, 0, 0.21, 0);

  // Post / column
  at(new THREE.BoxGeometry(0.24, 0.6, 0.24), stoneMat, 0, 0.57, 0);

  // Platform (chudai)
  at(new THREE.BoxGeometry(0.55, 0.1, 0.55), stoneMat, 0, 0.92, 0);

  // Light chamber (hibukuro) - warm amber paper core (spec §4.1/§5.3).
  at(new THREE.BoxGeometry(0.34, 0.32, 0.34), MAT.shojiGlow(), 0, 1.13, 0);

  // Roof (kasa) - 4-sided flared pagoda roof
  at(new THREE.ConeGeometry(0.52, 0.25, 4), stoneMat, 0, 1.41, 0, [0, Math.PI / 4, 0]);

  // Finial (hoju)
  at(new THREE.SphereGeometry(0.08, 6, 6), stoneMat, 0, 1.58, 0);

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
  return g;
}

export interface PagodaParams {
  tiers?: number;
  height?: number;
  seed?: number;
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
  const roof = MAT.roofDark();
  const rim = MAT.roofTile();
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
  at(new THREE.BoxGeometry(3.2, 0.6, 3.2), plinthMat, 0, 0.3, 0);

  let y = 0.6;
  for (let i = 0; i < tiers; i++) {
    const scale = 1 - i * (0.62 / tiers);
    const w = 3.0 * scale;
    const tierH = bodyH;

    // Timber story body (BoxGeometry is centered, so raise by half its height).
    at(new THREE.BoxGeometry(w, tierH, w), timber, 0, y + tierH / 2, 0);

    // Flared kawara roof: a thin slab plus an upturned rim beam.
    const roofW = w * 1.5;
    at(new THREE.BoxGeometry(roofW, 0.24, roofW), roof, 0, y + tierH + 0.12, 0);
    at(new THREE.BoxGeometry(roofW + 0.25, 0.12, roofW + 0.25), rim, 0, y + tierH + 0.26, 0);

    // Upturned corner eaves — the shared curve of kawara and Kerala clay roofs.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        at(
          new THREE.BoxGeometry(0.4, 0.13, 0.4),
          rim,
          sx * (roofW / 2 + 0.1),
          y + tierH + 0.34,
          sz * (roofW / 2 + 0.1),
          [-sz * 0.32, 0, sx * 0.32],
        );
      }
    }

    // Warm slit windows give the distant shrine a lived-in glow.
    for (const sx of [-1, 1]) {
      at(new THREE.BoxGeometry(0.12, tierH * 0.34, 0.05), glow, sx * (w / 2 + 0.03), y + tierH * 0.6, 0);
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

  const hullMat = MAT.woodPlank();
  const timberMat = MAT.woodDark();
  const sailMat = MAT.flowerWhite();

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  at(new THREE.BoxGeometry(length, 0.25, width), hullMat, 0, 0.125, 0);
  at(new THREE.BoxGeometry(length * 0.35, 0.3, width * 0.7), timberMat, -length * 0.15, 0.3, 0);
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
