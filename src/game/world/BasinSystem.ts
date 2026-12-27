import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '@/utils/rng';
import { MAT, variantMaterial } from '@/game/procedural/materials';
import type { TerrainSystem } from './TerrainSystem';
import { WILDERNESS_CHUNK_SIZE, WILDERNESS_STREAM_RADIUS } from './WildernessSystem';

/** Side length of one named basin and one cultural reach landmark cell. */
export const BASIN_SIZE = 256;
export const REACH_SIZE = 128;
/** Budgeted streaming: at most one landmark build per frame slice. */
export const BASIN_BUILD_BUDGET_MS = 2;
const REACH_CACHE_SIZE = 16;
/** Landmarks never appear beyond the detailed wilderness ring. */
const LANDMARK_VISIBLE_RADIUS = WILDERNESS_STREAM_RADIUS * WILDERNESS_CHUNK_SIZE + 8;

export type CultureId = 'surali' | 'vayara' | 'niruna' | 'arvale' | 'elyra';

export interface CultureInfo {
  id: CultureId;
  name: string;
  epithet: string;
  philosophy: string;
  /** Accent cloth colour used for the reach banner and UI swatch. */
  accent: number;
}

export const CULTURES: Readonly<Record<CultureId, CultureInfo>> = {
  surali: { id: 'surali', name: 'Surali', epithet: 'the Undivided', philosophy: 'Advaita · dharma', accent: 0xd9a441 },
  vayara: { id: 'vayara', name: 'Vayara', epithet: 'the Unbound', philosophy: 'Existential freedom', accent: 0x5c7f8a },
  niruna: { id: 'niruna', name: 'Niruna', epithet: 'the Unowed', philosophy: 'Impermanence', accent: 0x9aa0a8 },
  arvale: { id: 'arvale', name: 'Arvale', epithet: 'the Woven', philosophy: 'Oath & guest-right', accent: 0xc83e2b },
  elyra: { id: 'elyra', name: 'Elyra', epithet: 'the Measured', philosophy: 'Polis & measure', accent: 0x7a9e6b },
};

export const CULTURE_IDS = Object.keys(CULTURES) as CultureId[];

export type ClimateId =
  | 'backwater-reeds'
  | 'laterite-terraces'
  | 'ember-groves'
  | 'cedar-mistwood'
  | 'salt-mirror-flats'
  | 'quiet-edge';

export const CLIMATES: Readonly<Record<ClimateId, string>> = {
  'backwater-reeds': 'Backwater Reeds',
  'laterite-terraces': 'Laterite Terraces',
  'ember-groves': 'Ember Groves',
  'cedar-mistwood': 'Cedar Mistwood',
  'salt-mirror-flats': 'Salt-Mirror Flats',
  'quiet-edge': 'The Quiet Edge',
};

const CLIMATE_IDS = Object.keys(CLIMATES) as ClimateId[];

const NAME_OPENINGS: Readonly<Record<CultureId, readonly string[]>> = {
  surali: ['Ira', 'Sura', 'Nala', 'Avi', 'Mira'],
  vayara: ['Kai', 'Vaya', 'Sori', 'Tala', 'Riva'],
  niruna: ['Niru', 'Sera', 'Asha', 'Luni', 'Vima'],
  arvale: ['Aru', 'Vala', 'Havi', 'Oru', 'Tori'],
  elyra: ['Ely', 'Ora', 'Lira', 'Kalo', 'Mese'],
};
const NAME_ENDINGS = ['vale', 'mala', 'sara', 'kuru', 'naya', 'lith', 'thara', 'vani'];

export interface BasinInfo {
  cx: number;
  cz: number;
  key: string;
  name: string;
  culture: CultureId;
  climate: ClimateId;
}

export interface HearthSite {
  key: string;
  basinKey: string;
  culture: CultureId;
  x: number;
  y: number;
  z: number;
  lit: boolean;
}

interface ReachLandmark {
  key: string;
  cx: number;
  cz: number;
  basinKey: string;
  culture: CultureId;
  group: THREE.Group;
  hearth: HearthSite | null;
  merged: boolean;
}

/** Deterministic 32-bit cell hash (distinct for negative coordinates). */
export function cellHash(seed: number, cx: number, cz: number, salt = 0): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (cx + 0x7f4a7c15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (cz + 0xc2b2ae35), 0x27d4eb2d) >>> 0;
  return Math.imul(h ^ salt, 0x165667b1) >>> 0;
}

export function basinKey(cx: number, cz: number): string {
  return `${cx}:${cz}`;
}

/**
 * One deterministic identity for any 256 m basin on the infinite plane.
 * Culture and climate come from coarse coherent noise rather than per-cell
 * randomness, so neighbouring basins belong to the same region and blend at
 * borders instead of changing culture every step.
 */
export function basinInfoAt(x: number, z: number, seed = 1): BasinInfo {
  const cx = Math.floor(x / BASIN_SIZE);
  const cz = Math.floor(z / BASIN_SIZE);
  const key = basinKey(cx, cz);
  const rng = new Rng(cellHash(seed, cx, cz, 11));
  const cultureWave = Math.sin(cx * 0.43 + seed * 0.13) + Math.cos(cz * 0.39 - seed * 0.07);
  const climateWave = Math.sin(cx * 0.29 - cz * 0.21 + seed * 0.11) + Math.cos(cz * 0.31 + seed * 0.05);
  // Origin basin is always Surali: the home valley the player wakes in.
  const culture: CultureId = cx === 0 && cz === 0 ? 'surali' : CULTURE_IDS[Math.floor(((cultureWave + 2) / 4) * CULTURE_IDS.length) % CULTURE_IDS.length]!;
  const climateIndex = Math.floor(((climateWave + 2) / 4) * CLIMATE_IDS.length) % CLIMATE_IDS.length;
  const climate: ClimateId = cx === 0 && cz === 0 ? 'backwater-reeds' : CLIMATE_IDS[climateIndex]!;
  const openings = NAME_OPENINGS[culture];
  const name = `${rng.pick(openings)}${rng.pick(NAME_ENDINGS)}`;
  return { cx, cz, key, name, culture, climate };
}

/**
 * Streams deterministic cultural landmarks (hearths, gates, lantern chains)
 * over the infinite terrain. Visible landmarks stay inside the detailed
 * wilderness ring, and each landmark collapses to at most three merged draws.
 */
export class BasinSystem {
  readonly group = new THREE.Group();
  /** Active cultural landmarks, keyed by reach cell. */
  readonly landmarks = new Map<string, ReachLandmark>();
  buildBudgetMs = BASIN_BUILD_BUDGET_MS;

  private readonly builds: Array<{ key: string; cx: number; cz: number; stage: number }> = [];
  private readonly retired = new Map<string, ReachLandmark>();
  private activeReachX = Number.NaN;
  private activeReachZ = Number.NaN;
  private currentBasinKey = '';
  private lastBasin: BasinInfo;
  private readonly litHearths = new Set<string>();
  private lastBasinCellX = Number.NaN;
  private lastBasinCellZ = Number.NaN;

  constructor(private readonly seed: number, private readonly terrain: TerrainSystem) {
    this.group.name = 'basin-landmarks';
    this.lastBasin = basinInfoAt(0, 0, seed);
    this.currentBasinKey = this.lastBasin.key;
    this.lastBasinCellX = 0;
    this.lastBasinCellZ = 0;
  }

  get currentBasin(): BasinInfo {
    return this.lastBasin;
  }

  /** All hearths currently within the streamed ring. */
  get hearths(): HearthSite[] {
    const out: HearthSite[] = [];
    for (const landmark of this.landmarks.values()) {
      if (landmark.hearth) out.push(landmark.hearth);
    }
    return out;
  }

  /** Nearest hearth within `maxDist` without allocating an array. */
  nearestHearth(x: number, z: number, maxDist: number): HearthSite | null {
    let best = maxDist;
    let nearest: HearthSite | null = null;
    for (const landmark of this.landmarks.values()) {
      const h = landmark.hearth;
      if (!h) continue;
      const d = Math.hypot(x - h.x, z - h.z);
      if (d < best) {
        best = d;
        nearest = h;
      }
    }
    return nearest;
  }

  litHearthCount(): number {
    let count = 0;
    for (const landmark of this.landmarks.values()) {
      if (landmark.hearth?.lit) count++;
    }
    return count;
  }

  isNearHearth(x: number, z: number, radius: number): boolean {
    for (const landmark of this.landmarks.values()) {
      const h = landmark.hearth;
      if (h?.lit && Math.hypot(x - h.x, z - h.z) < radius) return true;
    }
    return false;
  }

  setHearthLit(key: string, lit: boolean): void {
    if (lit) this.litHearths.add(key);
    else this.litHearths.delete(key);
    for (const landmark of this.landmarks.values()) {
      if (landmark.hearth?.key === key) landmark.hearth.lit = lit;
    }
  }

  isHearthLit(key: string): boolean {
    return this.litHearths.has(key);
  }

  /** Restore persisted lit-hearth flags after loading deltas. */
  restoreLitHearths(keys: Iterable<string>): void {
    this.litHearths.clear();
    for (const key of keys) this.litHearths.add(key);
    for (const landmark of this.landmarks.values()) {
      if (landmark.hearth) landmark.hearth.lit = this.litHearths.has(landmark.hearth.key);
    }
  }

  /** Called each frame with the player's world position; returns the basin when
   * the player crosses into a new named basin. */
  update(playerX: number, playerZ: number): BasinInfo | null {
    const cellX = Math.floor(playerX / BASIN_SIZE);
    const cellZ = Math.floor(playerZ / BASIN_SIZE);
    let basin = this.lastBasin;
    if (cellX !== this.lastBasinCellX || cellZ !== this.lastBasinCellZ) {
      basin = basinInfoAt(playerX, playerZ, this.seed);
      this.lastBasin = basin;
      this.lastBasinCellX = cellX;
      this.lastBasinCellZ = cellZ;
    }
    const entered = basin.key !== this.currentBasinKey ? basin : null;
    this.currentBasinKey = basin.key;

    const reachX = Math.floor(playerX / REACH_SIZE);
    const reachZ = Math.floor(playerZ / REACH_SIZE);
    if (reachX !== this.activeReachX || reachZ !== this.activeReachZ) {
      this.activeReachX = reachX;
      this.activeReachZ = reachZ;
      this.retarget(reachX, reachZ, playerX, playerZ);
    }

    const start = performance.now();
    let built = 0;
    while (this.builds.length > 0) {
      if (built > 0 && performance.now() - start >= this.buildBudgetMs) break;
      const item = this.builds[0]!;
      if (item.stage === 0) {
        this.buildLandmark(item.cx, item.cz, 0);
        item.stage = 1;
        built++;
        continue;
      }
      this.buildLandmark(item.cx, item.cz, 1);
      this.builds.shift();
      built++;
    }
    return entered;
  }

  get loadedLandmarkCount(): number {
    return this.landmarks.size;
  }

  dispose(): void {
    for (const landmark of this.landmarks.values()) this.disposeLandmark(landmark);
    this.landmarks.clear();
    for (const landmark of this.retired.values()) this.disposeLandmark(landmark);
    this.retired.clear();
    this.builds.length = 0;
    this.group.clear();
  }

  private retarget(reachX: number, reachZ: number, playerX: number, playerZ: number): void {
    const wanted = new Set<string>();
    const queued: Array<{ key: string; cx: number; cz: number; stage: number }> = [];
    // 5×5 reach cells cover 640 m; only cells within the detailed wilderness
    // ring actually get built, so running ahead simply queues what comes next.
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = reachX + dx;
        const cz = reachZ + dz;
        const key = this.key(cx, cz);
        const centerX = (cx + 0.5) * REACH_SIZE;
        const centerZ = (cz + 0.5) * REACH_SIZE;
        if (Math.hypot(centerX - playerX, centerZ - playerZ) > LANDMARK_VISIBLE_RADIUS + REACH_SIZE * 0.5) continue;
        wanted.add(key);
        if (this.landmarks.has(key) || this.retired.has(key)) continue;
        queued.push({ key, cx, cz, stage: 0 });
      }
    }
    queued.sort((a, b) => a.key.localeCompare(b.key));
    this.builds.length = 0;
    this.builds.push(...queued);

    for (const [key, landmark] of this.landmarks) {
      if (wanted.has(key)) continue;
      this.landmarks.delete(key);
      landmark.group.visible = false;
      landmark.group.removeFromParent();
      this.retired.set(key, landmark);
    }
    // Promote any retired landmark that came back into range.
    for (const key of wanted) {
      const cached = this.retired.get(key);
      if (!cached) continue;
      this.retired.delete(key);
      this.landmarks.set(key, cached);
      this.group.add(cached.group);
    }
    while (this.retired.size > REACH_CACHE_SIZE) {
      const oldestKey = this.retired.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.retired.get(oldestKey);
      this.retired.delete(oldestKey);
      if (oldest) this.disposeLandmark(oldest);
    }
  }

  private buildLandmark(cx: number, cz: number, stage: number): void {
    const key = this.key(cx, cz);
    if (stage === 0) {
      if (this.landmarks.has(key)) return;
      const rng = new Rng(cellHash(this.seed, cx, cz, 29));
    const centerX = (cx + 0.5) * REACH_SIZE;
    const centerZ = (cz + 0.5) * REACH_SIZE;
    const info = basinInfoAt(centerX, centerZ, this.seed);
    // The origin reach is the home village: never duplicate its campfire.
    const isHome = Math.abs(centerX - 32) < REACH_SIZE && Math.abs(centerZ - 32) < REACH_SIZE;
    const group = new THREE.Group();
    group.name = `basin-landmark:${key}`;

    let hx = centerX + rng.range(-26, 26);
    let hz = centerZ + rng.range(-26, 26);
    // Keep the hearth on dry, walkable ground away from the river channel.
    for (let attempt = 0; attempt < 12; attempt++) {
      const riverDist = Math.abs(hx - this.terrain.riverCenterAt(hz));
      if (riverDist > this.terrain.opts.riverHalfWidth + 4 && this.terrain.slopeAt(hx, hz) < 0.5) break;
      hx = centerX + rng.range(-26, 26);
      hz = centerZ + rng.range(-26, 26);
    }
    const hy = this.terrain.heightAt(hx, hz);
    let hearth: HearthSite | null = null;
    if (!isHome) {
      hearth = {
        key: `${info.key}/${key}`,
        basinKey: info.key,
        culture: info.culture,
        x: hx,
        y: hy,
        z: hz,
        lit: this.litHearths.has(`${info.key}/${key}`),
      };
      this.addHearth(group, hearth, info.culture);
    }
    this.addCultureGate(group, centerX, centerZ, info.culture, rng);
    this.landmarks.set(key, { key, cx, cz, basinKey: info.key, culture: info.culture, group, hearth, merged: false });
    this.group.add(group);
    return;
  }
  // Stage 1: merge into 1-2 draws (budgeted).
  const landmark = this.landmarks.get(key);
  if (!landmark || landmark.merged) return;
  mergeLandmark(landmark.group);
  landmark.merged = true;
}

  /** A stone hearth ring, brass lamp and cedar canopy — the culture's rest and
   * fast-travel anchor. Lit state is represented by the shared glow material,
   * never by adding a real PointLight (the 4-light pool owns real lights). */
  private addHearth(parent: THREE.Group, hearth: HearthSite, culture: CultureId): void {
    const base = new THREE.Group();
    base.position.set(hearth.x, hearth.y, hearth.z);
    const accent = MAT[culture === 'surali' ? 'brass' : culture === 'vayara' ? 'noren' : culture === 'niruna' ? 'limePlaster' : culture === 'arvale' ? 'vermillion' : 'clothWhite']();
    const stone = MAT.stone();

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.65, 0.24, 10), stone);
    ring.position.y = 0.12;
    base.add(ring);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.28, 8), MAT.brassLamp());
    bowl.position.y = 0.36;
    base.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 5), hearth.lit ? MAT.flame() : MAT.shojiPaper());
    flame.position.y = 0.7;
    base.add(flame);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.16), MAT.woodDark());
      post.position.set(Math.cos(a) * 1.45, 1.25, Math.sin(a) * 1.45);
      base.add(post);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 0.9, 4), MAT.roofTerracotta());
    roof.position.y = 2.9;
    roof.rotation.y = Math.PI / 4;
    base.add(roof);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.45), accent);
    banner.position.set(0, 2.1, 1.48);
    base.add(banner);
    parent.add(base);
  }

  /** A small culture-specific gateway so each region reads at a glance. */
  private addCultureGate(parent: THREE.Group, x: number, z: number, culture: CultureId, rng: Rng): void {
    const gate = new THREE.Group();
    const gx = x + rng.range(-20, 20);
    const gz = z + rng.range(-20, 20);
    gate.position.set(gx, this.terrain.heightAt(gx, gz), gz);
    gate.rotation.y = rng.range(0, Math.PI * 2);
    const wood = culture === 'niruna' ? MAT.limePlaster() : culture === 'arvale' ? MAT.woodDark() : MAT.woodPlank();
    const top = culture === 'surali' ? MAT.roofTerracotta() : culture === 'elyra' ? MAT.stone() : MAT.roofDark();

    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 0.22), wood);
      post.position.set(side * 1.35, 1.3, 0);
      gate.add(post);
    }
    // Vayara leave their doorways open to the sky: no lintel.
    if (culture !== 'vayara') {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 0.28), top);
      beam.position.y = 2.6;
      gate.add(beam);
    }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), MAT.shojiGlow());
    lamp.position.set(0, 2.05, 0);
    gate.add(lamp);
    parent.add(gate);
  }

  private key(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  private disposeLandmark(landmark: ReachLandmark): void {
    landmark.group.traverse((o) => {
      // All materials are shared MAT entries; only merged geometry is owned here.
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    landmark.group.removeFromParent();
  }
}

/** Bake a landmark into at most two meshes: one vertex-coloured toon draw for
 * everything opaque, one shared shoji-glow draw for the lamps. This keeps the
 * landmark to ≤2 draw calls instead of 12, matching the rig-flattening budget. */
function mergeLandmark(group: THREE.Group): void {
  group.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });

  const opaqueParts: THREE.BufferGeometry[] = [];
  const opaqueSources: THREE.Mesh[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const glowSources: THREE.Mesh[] = [];

  for (const mesh of meshes) {
    const material = mesh.material as THREE.Material;
    const part = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    // Bake the part's material colour into the vertex colour attribute so all
    // opaque parts can share one vertex-coloured toon material.
    const baseColor = (material as THREE.MeshToonMaterial).color ?? new THREE.Color(0xffffff);
    const count = part.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = baseColor.r;
      colors[i * 3 + 1] = baseColor.g;
      colors[i * 3 + 2] = baseColor.b;
    }
    part.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (!part.getAttribute('uv')) {
      const uv = new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2);
      part.setAttribute('uv', uv);
    }
    if (!part.getAttribute('normal')) part.computeVertexNormals();

    const isGlow = material === MAT.shojiGlow();
    if (isGlow) {
      glowParts.push(part);
      glowSources.push(mesh);
    } else {
      opaqueParts.push(part);
      opaqueSources.push(mesh);
    }
  }

  // Shared vertex-coloured toon material: one program, one draw per landmark.
  const opaqueMaterial = variantMaterial(MAT.stone());
  opaqueMaterial.vertexColors = true;

  const commit = (parts: THREE.BufferGeometry[], sources: THREE.Mesh[], material: THREE.Material, name: string): void => {
    if (parts.length < 1) return;
    const merged = parts.length === 1
      ? parts[0]!
      : BufferGeometryUtils.mergeGeometries(parts, false);
    if (!merged) return;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    for (const source of sources) source.removeFromParent();
    for (const p of parts) p.dispose();
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  commit(opaqueParts, opaqueSources, opaqueMaterial, 'basin-merged');
  commit(glowParts, glowSources, MAT.shojiGlow(), 'basin-glow');
}
