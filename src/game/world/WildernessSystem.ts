import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '@/utils/rng';
import { createBamboo, BAMBOO_HEIGHT } from '@/game/procedural/vegetation/bamboo';
import { createCoconutPalm, PALM_HEIGHT_BAND } from '@/game/procedural/vegetation/palm';
import { createPine } from '@/game/procedural/vegetation/pine';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createSakura } from '@/game/procedural/vegetation/sakura';
import { createMaple } from '@/game/procedural/vegetation/maple';
import { createAreca, ARECA_HEIGHT_BAND } from '@/game/procedural/vegetation/areca';
import { createBanana } from '@/game/procedural/vegetation/banana';
import { createElephantEar } from '@/game/procedural/vegetation/elephantEar';
import { createBush, createFlowerCluster, createRock } from '@/game/procedural/props';
import { cone, mergeColored, transform } from '@/game/procedural/geometry';
import { TerrainSystem } from './TerrainSystem';

/** A small, fixed set of tiles keeps the countryside continuous without
 * allocating an unbounded scene graph as the player walks. */
export const WILDERNESS_CHUNK_SIZE = 32;
export const WILDERNESS_STREAM_RADIUS = 2;
/** Retiring two rings past the load radius means pacing over a chunk boundary
 * reuses the live chunk instead of regenerating it every crossing. */
export const WILDERNESS_UNLOAD_RADIUS = WILDERNESS_STREAM_RADIUS + 2;
/** Retired chunks are kept warm so walking back does not rebuild them. */
export const WILDERNESS_RETIRED_CACHE_SIZE = 64;
/** Per-frame time slice for streaming builds. A single chunk build can still
 * spike on low-end hardware, so the first pending chunk always builds; the
 * budget only stops stacking further builds into the same frame. */
export const WILDERNESS_BUILD_BUDGET_MS = 6;
const DETAIL_SALT = 5171;
const CHUNK_SEGMENTS = 10;
/** Deepest carved river bed (~-2.8 m). Streamed low basins sit below sea
 * level but are dry, so only ground beneath the deepest channel is excluded
 * by height; the river/creek bands are rejected explicitly instead. */
const RIVER_BED_FLOOR = -2.8;
const RIVER_BANK_BUFFER = 2.2;
const CREEK_BANK_BUFFER = 4.3;
const TREE_SPACING = 2.8;

type TreeSpecies = 'ghibli' | 'sakura' | 'maple' | 'pine' | 'bamboo' | 'palm' | 'areca' | 'banana';

/** A seeded species mix for one chunk. Every template stays at or below 12
 * tree material buckets (after merging), so a chunk with the detail layer's
 * worst-case 8 merged buckets + grass + ground never reaches 24 draw calls. */
interface SpeciesTemplate {
  species: readonly TreeSpecies[];
  weights: readonly number[];
}

const MEADOW_RIVER_TEMPLATES: readonly SpeciesTemplate[] = [
  { species: ['palm', 'areca', 'banana'], weights: [0.35, 0.3, 0.35] },
  { species: ['ghibli', 'sakura', 'palm', 'areca'], weights: [0.35, 0.2, 0.25, 0.2] },
  { species: ['ghibli', 'banana', 'palm'], weights: [0.35, 0.3, 0.35] },
  { species: ['ghibli', 'maple', 'palm', 'bamboo'], weights: [0.35, 0.25, 0.25, 0.15] },
];
const MEADOW_INLAND_TEMPLATES: readonly SpeciesTemplate[] = [
  { species: ['ghibli', 'sakura', 'areca'], weights: [0.4, 0.25, 0.35] },
  { species: ['ghibli', 'maple', 'pine', 'areca'], weights: [0.35, 0.25, 0.2, 0.2] },
  { species: ['ghibli', 'banana', 'areca'], weights: [0.35, 0.3, 0.35] },
  { species: ['ghibli', 'bamboo', 'maple'], weights: [0.4, 0.25, 0.35] },
  { species: ['ghibli', 'sakura', 'maple'], weights: [0.4, 0.3, 0.3] },
  { species: ['ghibli', 'palm', 'areca'], weights: [0.35, 0.3, 0.35] },
];
const GROVE_TEMPLATES: readonly SpeciesTemplate[] = [
  { species: ['ghibli', 'pine', 'maple', 'bamboo'], weights: [0.3, 0.3, 0.25, 0.15] },
  { species: ['ghibli', 'pine', 'sakura', 'areca'], weights: [0.3, 0.3, 0.2, 0.2] },
  { species: ['ghibli', 'pine', 'bamboo', 'sakura'], weights: [0.3, 0.3, 0.2, 0.2] },
  { species: ['ghibli', 'pine', 'banana'], weights: [0.35, 0.35, 0.3] },
  { species: ['ghibli', 'pine', 'sakura', 'maple'], weights: [0.25, 0.3, 0.25, 0.2] },
];
const GROVE_RIVER_TEMPLATES: readonly SpeciesTemplate[] = [
  ...GROVE_TEMPLATES,
  { species: ['ghibli', 'pine', 'palm', 'bamboo'], weights: [0.3, 0.3, 0.25, 0.15] },
  { species: ['ghibli', 'pine', 'palm', 'areca'], weights: [0.3, 0.3, 0.2, 0.2] },
];
const TERRACE_TEMPLATES: readonly SpeciesTemplate[] = [
  { species: ['ghibli', 'bamboo', 'areca', 'pine'], weights: [0.3, 0.25, 0.25, 0.2] },
  { species: ['ghibli', 'bamboo', 'banana'], weights: [0.35, 0.3, 0.35] },
  { species: ['ghibli', 'bamboo', 'maple'], weights: [0.4, 0.25, 0.35] },
  { species: ['ghibli', 'bamboo', 'sakura', 'pine'], weights: [0.3, 0.25, 0.25, 0.2] },
];

/** Ring-scaled detail density. Every ring keeps undergrowth, flowers, grass,
 * boulders and elephant-ear clumps; density thins with distance instead of
 * vanishing, so the far wilderness never collapses to empty ground. */
interface DetailTier {
  undergrowth: number;
  flowers: number;
  grass: number;
  boulders: number;
  elephantEars: number;
}

const DETAIL_TIERS: readonly DetailTier[] = [
  { undergrowth: 12, flowers: 8, grass: 50, boulders: 2, elephantEars: 2 },
  { undergrowth: 8, flowers: 5, grass: 42, boulders: 1, elephantEars: 1 },
  { undergrowth: 5, flowers: 3, grass: 24, boulders: 1, elephantEars: 1 },
];

function buildSpeciesPlan(template: SpeciesTemplate, count: number, rng: Rng): TreeSpecies[] {
  const plan = template.species.slice(0, count);
  const totalWeight = template.weights.reduce((sum, weight) => sum + weight, 0);
  while (plan.length < count) {
    let roll = rng.next() * totalWeight;
    let chosen = template.species[template.species.length - 1]!;
    for (let i = 0; i < template.species.length; i++) {
      roll -= template.weights[i]!;
      if (roll <= 0) {
        chosen = template.species[i]!;
        break;
      }
    }
    plan.push(chosen);
  }
  // Interleave the species across the chunk's random placement order.
  for (let i = plan.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const swap = plan[i]!;
    plan[i] = plan[j]!;
    plan[j] = swap;
  }
  return plan;
}

interface StreamedChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  detail: THREE.Group;
  trunks: WildernessTrunk[];
  /** Tree footprints, so the detail layer can be rebuilt without colliding. */
  occupied: ReadonlyArray<Point & { radius: number }>;
  /** Ring the detail layer was actually built at. */
  detailRing: number;
  /** Best ring already queued for a rebuild, so one upgrade is queued once. */
  queuedRing: number;
}

interface PendingChunk {
  cx: number;
  cz: number;
  key: string;
  ring: number;
  /** Build pipeline stage: 0 ground, 1 trees, 2 detail, 3 done. Stages land
   * on separate budget slices so no single chunk build can spike a frame. */
  stage: number;
  /** Interim group, visible from the ground stage onward. */
  group?: THREE.Group;
  occupied?: Array<Point & { radius: number }>;
  trunks?: WildernessTrunk[];
}

export interface WildernessTrunk {
  x: number;
  z: number;
  radius: number;
  top: number;
}

interface Point {
  x: number;
  z: number;
}

export class WildernessSystem {
  readonly group = new THREE.Group();
  readonly trunks: WildernessTrunk[] = [];
  /** Milliseconds of chunk/detail building allowed per frame. Settable so
   * tests can pin the pacing (0 still guarantees one build per frame). */
  buildBudgetMs = WILDERNESS_BUILD_BUDGET_MS;

  /** Alias for {@link buildBudgetMs}, named after the work it paces. */
  get chunkBuildBudgetMs(): number {
    return this.buildBudgetMs;
  }

  set chunkBuildBudgetMs(value: number) {
    this.buildBudgetMs = value;
  }

  private readonly chunks = new Map<string, StreamedChunk>();
  private readonly retired = new Map<string, StreamedChunk>();
  /** Shared by every streamed tile; registered with SeasonalFoliage as ground. */
  readonly groundMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.98,
    metalness: 0,
  });
  private readonly grassGeometry: THREE.BufferGeometry;
  private readonly grassMaterial: THREE.MeshStandardMaterial;
  private readonly grassTime = { value: 0 };
  private pending: PendingChunk[] = [];
  private pendingDetail: Array<{ chunk: StreamedChunk; ring: number }> = [];
  private activeChunkX = Number.NaN;
  private activeChunkZ = Number.NaN;
  private playerX = Number.NaN;
  private playerZ = Number.NaN;

  constructor(private readonly terrain: TerrainSystem) {
    this.group.name = 'streamed-wilderness';

    const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
    const colors = [0x6f9b45, 0x86ad58, 0x587d36].map((hex) => new THREE.Color(hex));
    for (let i = 0; i < 4; i++) {
      const blade = cone(0.035, 0.24 + i * 0.04, 3);
      const angle = (i / 4) * Math.PI * 2;
      transform(blade, {
        rotZ: -0.12 + i * 0.08,
        x: Math.cos(angle) * 0.08,
        z: Math.sin(angle) * 0.08,
      });
      parts.push({ geometry: blade, color: colors[i % colors.length]! });
    }
    this.grassGeometry = mergeColored(parts);
    for (const part of parts) part.geometry.dispose();
    this.grassMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.94,
      metalness: 0,
    });
    this.grassMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.45 + instanceMatrix[3][0] * 0.18 + instanceMatrix[3][2] * 0.21) * 0.13 * position.y;
         transformed.x += sway;
         transformed.z += sway * 0.45;`,
      );
    };
    this.grassMaterial.customProgramCacheKey = () => 'wilderness-grass-wind';
  }

  /** Keep a 5×5 ring of deterministic countryside around the player, retiring
   * chunks only once they fall two rings further out. */
  update(playerX: number, playerZ: number, elapsed = 0): void {
    this.playerX = playerX;
    this.playerZ = playerZ;
    this.grassTime.value = elapsed;

    const chunkX = Math.floor(playerX / WILDERNESS_CHUNK_SIZE);
    const chunkZ = Math.floor(playerZ / WILDERNESS_CHUNK_SIZE);
    if (chunkX !== this.activeChunkX || chunkZ !== this.activeChunkZ) {
      this.activeChunkX = chunkX;
      this.activeChunkZ = chunkZ;
      this.retarget(chunkX, chunkZ);
    }

    // Builds are paced by elapsed time, not by a fixed count. Crossing a
    // boundary used to build five chunks in a single frame, and merging makes
    // each build heavier, not lighter, so builds keep landing while the
    // frame's budget lasts and stop when it runs out instead of stacking
    // into a hitch. The first build is unconditional, so a zero (or spent)
    // budget still makes progress at least one chunk per frame. Order is
    // untouched: the same sorted queue is drained, just in time slices.
    const frameStart = performance.now();
    const budgetMs = this.buildBudgetMs;
    let builtSteps = 0;
    while (this.pending.length > 0) {
      if (builtSteps > 0 && performance.now() - frameStart >= budgetMs) break;
      const head = this.pending[0]!;
      this.stepChunk(head);
      builtSteps += 1;
      if (head.stage > 2) this.pending.shift();
    }
    if (builtSteps > 0) {
      this.refreshTrunks();
      return;
    }

    // Detail upgrades follow the same budget and never share a frame with a
    // fresh build, so walking into a bald chunk does not stack two builds.
    let upgraded = 0;
    while (this.pendingDetail.length > 0) {
      if (upgraded > 0 && performance.now() - frameStart >= budgetMs) break;
      const upgrade = this.pendingDetail.shift()!;
      this.upgradeDetail(upgrade);
      upgraded += 1;
    }
  }

  private retarget(chunkX: number, chunkZ: number): void {
    const wanted = new Set<string>();
    const queued: PendingChunk[] = [];

    for (let dz = -WILDERNESS_STREAM_RADIUS; dz <= WILDERNESS_STREAM_RADIUS; dz++) {
      for (let dx = -WILDERNESS_STREAM_RADIUS; dx <= WILDERNESS_STREAM_RADIUS; dx++) {
        const cx = chunkX + dx;
        const cz = chunkZ + dz;
        if (this.isInsideHomeRegion(cx, cz)) continue;
        const key = this.key(cx, cz);
        wanted.add(key);
        if (this.chunks.has(key)) continue;
        const cached = this.retired.get(key);
        if (cached) {
          this.restore(cached);
          continue;
        }
        queued.push({ cx, cz, key, ring: Math.max(Math.abs(dx), Math.abs(dz)), stage: 0 });
      }
    }

    // Nearest first, and keyed so the queue order never depends on Map order.
    queued.sort((a, b) => a.ring - b.ring || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    // A retarget discards half-built chunks: dispose their interim geometry
    // (materials are shared and stay owned by this system).
    for (const item of this.pending) this.disposePendingGroup(item);
    this.pending = queued;

    for (const [key, chunk] of this.chunks) {
      if (wanted.has(key)) {
        chunk.group.visible = true;
        if (chunk.group.parent !== this.group) this.group.add(chunk.group);
        continue;
      }
      if (this.ringOf(chunk) <= WILDERNESS_UNLOAD_RADIUS) {
        // Keep the hysteresis cache warm, but draw only the 5×5 streamed set:
        // rings 3-4 stay hidden until the player walks back toward them, and
        // are detached so the live scene graph (and mesh total) only holds
        // the visible ring.
        chunk.group.visible = false;
        if (chunk.group.parent === this.group) this.group.remove(chunk.group);
        continue;
      }
      this.retire(chunk);
    }

    for (const chunk of this.chunks.values()) {
      const ring = this.ringOf(chunk);
      if (ring >= chunk.detailRing || ring >= chunk.queuedRing) continue;
      // A better ring supersedes the queued one: keeping both would rebuild
      // the same chunk twice (the worse entry first).
      if (Number.isFinite(chunk.queuedRing)) {
        this.pendingDetail = this.pendingDetail.filter((entry) => entry.chunk !== chunk);
      }
      chunk.queuedRing = ring;
      this.pendingDetail.push({ chunk, ring });
    }
    this.refreshTrunks();
  }

  private ringOf(chunk: { cx: number; cz: number }): number {
    return Math.max(Math.abs(chunk.cx - this.activeChunkX), Math.abs(chunk.cz - this.activeChunkZ));
  }

  get loadedChunkCount(): number {
    return this.chunks.size;
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) this.disposeChunk(chunk);
    this.chunks.clear();
    for (const chunk of this.retired.values()) this.disposeChunk(chunk);
    this.retired.clear();
    for (const item of this.pending) this.disposePendingGroup(item);
    this.pending.length = 0;
    this.pendingDetail.length = 0;
    this.trunks.length = 0;
    this.grassGeometry.dispose();
    this.grassMaterial.dispose();
    this.groundMaterial.dispose();
    this.group.clear();
  }

  /** Dispose one half-built chunk's interim group (geometry only; the
   * materials it referenced are shared and owned by this system). */
  private disposePendingGroup(item: PendingChunk): void {
    if (!item.group) return;
    item.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry?.dispose();
    });
    item.group.removeFromParent();
    item.group = undefined;
  }

  /** Advance one pending chunk by a single pipeline stage. Stages are the
   * unit the frame budget slices, so ground, trees and detail for one chunk
   * can land on three different frames instead of spiking one. */
  private stepChunk(item: PendingChunk): void {
    const { cx, cz, key } = item;
    if (item.stage === 0) {
      const group = new THREE.Group();
      group.name = `wilderness-chunk:${key}`;
      this.addGround(group, cx, cz);
      this.group.add(group);
      item.group = group;
      item.stage = 1;
      return;
    }
    if (item.stage === 1) {
      const occupied: Array<Point & { radius: number }> = [];
      item.trunks = this.addTrees(item.group!, cx, cz, occupied);
      item.occupied = occupied;
      item.stage = 2;
      return;
    }
    // Stage 2: detail layer, then the chunk registers as complete.
    const ring = this.ringOf({ cx, cz });
    const detail = this.buildDetail(cx, cz, ring, item.occupied!);
    item.group!.add(detail);
    this.chunks.set(key, {
      key,
      cx,
      cz,
      group: item.group!,
      detail,
      trunks: item.trunks!,
      occupied: item.occupied!,
      detailRing: ring,
      queuedRing: Number.POSITIVE_INFINITY,
    });
    item.stage = 3;
  }

  private addGround(parent: THREE.Group, cx: number, cz: number): void {
    const geometry = new THREE.PlaneGeometry(
      WILDERNESS_CHUNK_SIZE,
      WILDERNESS_CHUNK_SIZE,
      CHUNK_SEGMENTS,
      CHUNK_SEGMENTS,
    );
    geometry.rotateX(-Math.PI / 2);

    const centerX = cx * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const centerZ = cz * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const position = geometry.attributes.position;
    const posArr = position.array as Float32Array;
    const colors = new Float32Array(position.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < position.count; i++) {
      const x = centerX + posArr[i * 3]!;
      const z = centerZ + posArr[i * 3 + 2]!;
      const y = this.terrain.heightAt(x, z);
      posArr[i * 3 + 1] = y;
      this.terrain.groundColorAt(x, z, y, color);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geometry.computeVertexNormals();
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, this.groundMaterial);
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = true;
    mesh.name = 'wilderness-ground';
    parent.add(mesh);
  }

  private addTrees(
    parent: THREE.Group,
    cx: number,
    cz: number,
    occupied: Array<Point & { radius: number }>,
  ): WildernessTrunk[] {
    const rng = new Rng(this.terrain.opts.seed + cx * 92821 + cz * 68917);
    const centerX = cx * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const centerZ = cz * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const biome = this.terrain.biomeAt(centerX, centerZ);
    // Coherent macro forest density factor so trees form natural groves and glades
    const groveNoise = Math.sin(cx * 0.55) * Math.cos(cz * 0.55) * 0.5 + 0.5;
    const trunks: WildernessTrunk[] = [];
    const baseTrees = biome === 'grove' ? 10 : biome === 'terrace' ? 7 : 8;
    const treeCount = THREE.MathUtils.clamp(Math.round(baseTrees * (0.68 + groveNoise * 0.62)), 5, 11);
    // The river nudges the species mix toward Kerala palms and banana mats.
    const riverNear =
      Math.abs(centerX - this.terrain.riverCenterAt(centerZ)) < WILDERNESS_CHUNK_SIZE * 0.82;
    const templates =
      biome === 'terrace'
        ? TERRACE_TEMPLATES
        : biome === 'grove'
          ? riverNear
            ? GROVE_RIVER_TEMPLATES
            : GROVE_TEMPLATES
          : riverNear
            ? MEADOW_RIVER_TEMPLATES
            : MEADOW_INLAND_TEMPLATES;
    const speciesPlan = buildSpeciesPlan(rng.pick(templates), treeCount, rng);
    const trees = new THREE.Group();
    trees.name = 'wilderness-trees';

    for (const species of speciesPlan) {
      const point = this.pickPoint(rng, cx, cz, occupied, TREE_SPACING);
      if (!point) continue;
      occupied.push({ ...point, radius: TREE_SPACING });

      const seed = rng.int(1, 100000);
      const rotation = rng.range(0, Math.PI * 2);
      const scale = rng.range(0.9, 1.12);
      let tree: THREE.Group;
      let trunkHeight: number;
      let trunkRadius: number;

      switch (species) {
        case 'sakura': {
          const height = rng.range(4.4, 6.2);
          const trunkThickness = rng.range(0.22, 0.34);
          const canopyRadius = rng.range(1.05, 1.45);
          tree = createSakura({
            height,
            trunkThickness,
            canopyClusters: rng.int(8, 12),
            canopyRadius,
            seed,
          });
          trunkHeight = height * 0.9 + 0.5 + canopyRadius;
          trunkRadius = trunkThickness;
          break;
        }
        case 'maple': {
          const height = rng.range(3.6, 5.2);
          const trunkThickness = rng.range(0.2, 0.3);
          const canopyRadius = rng.range(0.95, 1.3);
          tree = createMaple({
            height,
            trunkThickness,
            canopyClusters: rng.int(10, 13),
            canopyRadius,
            seed,
          });
          trunkHeight = height * 0.88 + 0.6 + canopyRadius * 0.7;
          trunkRadius = trunkThickness;
          break;
        }
        case 'pine': {
          const height = rng.range(5.4, 7.8);
          const trunkThickness = rng.range(0.26, 0.36);
          tree = createPine({
            height,
            trunkThickness,
            layerCount: rng.int(4, 5),
            layerRadius: rng.range(1.35, 1.9),
            seed,
          });
          trunkHeight = height * 1.04;
          trunkRadius = trunkThickness;
          break;
        }
        case 'palm': {
          const requestedHeight = rng.range(7.2, 9.2);
          const trunkThickness = rng.range(0.27, 0.35);
          tree = createCoconutPalm({
            height: requestedHeight,
            trunkThickness,
            curvature: rng.range(0.15, 0.85),
            frondCount: rng.int(8, 10),
            seed,
          });
          // createCoconutPalm clamps the trunk into the 7-11 m silhouette band;
          // the collider reads the same clamped height, plus the crown rise.
          const actualHeight = THREE.MathUtils.clamp(
            requestedHeight,
            PALM_HEIGHT_BAND.min,
            PALM_HEIGHT_BAND.max - 1.7,
          );
          trunkHeight = actualHeight + 1.4;
          trunkRadius = trunkThickness;
          break;
        }
        case 'areca': {
          const requestedHeight = rng.range(5.2, 6.6);
          tree = createAreca({
            height: requestedHeight,
            frondCount: rng.int(7, 9),
            seed,
          });
          const actualHeight = THREE.MathUtils.clamp(
            requestedHeight,
            ARECA_HEIGHT_BAND.min,
            ARECA_HEIGHT_BAND.max - 1.3,
          );
          trunkHeight = actualHeight + 0.7;
          trunkRadius = 0.12;
          break;
        }
        case 'bamboo': {
          const stalkHeight = THREE.MathUtils.clamp(
            rng.range(8.2, 11.4),
            BAMBOO_HEIGHT.min,
            BAMBOO_HEIGHT.max,
          );
          const spread = rng.range(0.75, 1.25);
          const stalkRadius = rng.range(0.1, 0.14);
          tree = createBamboo({
            stalkHeight,
            stalkCount: rng.int(5, 7),
            spread,
            stalkRadius,
            seed,
          });
          trunkHeight = stalkHeight;
          // One collider covers the whole run's culm footprint.
          trunkRadius = spread + stalkRadius;
          break;
        }
        case 'banana': {
          const height = rng.range(2.6, 4.0);
          tree = createBanana({
            height,
            leafCount: rng.int(7, 9),
            suckers: rng.int(1, 3),
            seed,
          });
          trunkHeight = height;
          // Mother pseudostem plus the pup ring of the mat.
          trunkRadius = 0.23 * (height / 3) + 0.25;
          break;
        }
        case 'ghibli':
        default: {
          const height = rng.range(3.6, 5.6);
          const canopy = rng.range(1.35, 2.1);
          tree = createGhibliTree({ height, canopy, seed });
          trunkHeight = height * 0.45 + canopy * 1.35;
          trunkRadius = 0.28;
          break;
        }
      }

      tree.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      tree.rotation.y = rotation;
      tree.scale.setScalar(scale);
      trunks.push({
        x: point.x,
        z: point.z,
        radius: trunkRadius * scale,
        top: tree.position.y + trunkHeight * scale,
      });
      trees.add(tree);
    }
    parent.add(trees);
    this.mergeInto(trees);
    return trunks;
  }

  /**
   * The ring-scaled detail layer (undergrowth, flowers, grass). It is kept apart
   * from the trees and ground so a chunk that the player walks into can have its
   * detail rebuilt without regenerating the ground it stands on.
   */
  private buildDetail(
    cx: number,
    cz: number,
    ring: number,
    treeOccupied: ReadonlyArray<Point & { radius: number }>,
  ): THREE.Group {
    const detail = new THREE.Group();
    detail.name = 'wilderness-detail';
    // Detail draws from its own stream so rebuilding it never depends on how
    // many random values the tree pass happened to consume.
    const rng = new Rng(this.terrain.opts.seed + cx * 92821 + cz * 68917 + DETAIL_SALT);
    const occupied: Array<Point & { radius: number }> = treeOccupied.map((point) => ({ ...point }));
    const centerX = cx * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const centerZ = cz * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const biome = this.terrain.biomeAt(centerX, centerZ);
    const meadow = biome === 'meadow';
    const tier = DETAIL_TIERS[Math.min(Math.max(ring, 0), DETAIL_TIERS.length - 1)]!;
    const undergrowthCount = tier.undergrowth + (meadow && ring <= 0 ? 1 : 0);
    const flowerCount = tier.flowers + (meadow && ring <= 0 ? 1 : 0);
    // Ring 0 grass keeps the home valley's meadow lushness; outer rings thin
    // to a lighter carpet rather than disappearing.
    const grassCount =
      ring <= 0 ? (meadow ? 64 : biome === 'terrace' ? 54 : 50) : tier.grass;

    const undergrowth = new THREE.Group();
    undergrowth.name = 'wilderness-undergrowth';
    // One bush accent and one rock tint per chunk: every chunk varies from its
    // neighbours, while its props still collapse into a few material buckets.
    const bushSecondary = rng.chance(0.5) ? 'leafDark' : 'leafLight';
    const rockColor = rng.chance(0.35) ? 'stoneDark' : 'stone';
    let bushIndex = 0;
    for (let i = 0; i < undergrowthCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 1.25);
      if (!point) continue;
      occupied.push({ ...point, radius: 1.25 });
      const isBush = i === 0 || rng.chance(0.64);
      let prop: THREE.Object3D;
      if (isBush) {
        const color = bushIndex % 2 === 0 ? 'leafMid' : bushSecondary;
        bushIndex += 1;
        prop = createBush({
          radius: rng.range(0.45, 0.9),
          color,
          seed: rng.int(1, 100000),
        });
      } else {
        prop = createRock({
          radius: rng.range(0.28, 0.58),
          color: rockColor,
          seed: rng.int(1, 100000),
        });
      }
      prop.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      prop.rotation.y = rng.range(0, Math.PI * 2);
      undergrowth.add(prop);
    }

    // Kerala understory: broad-leaf elephant-ear clumps, no trunk collider.
    for (let i = 0; i < tier.elephantEars; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 1.2);
      if (!point) continue;
      occupied.push({ ...point, radius: 1.2 });
      const ear = createElephantEar({
        leafLength: rng.range(1.6, 1.9),
        leafCount: rng.int(4, 6),
        seed: rng.int(1, 100000),
      });
      ear.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      ear.rotation.y = rng.range(0, Math.PI * 2);
      const s = rng.range(0.85, 1.12);
      ear.scale.setScalar(s);
      undergrowth.add(ear);
    }

    // Two seeded flower colours per chunk; meadow patches get extra clusters.
    const flowerPalette = ['flowerPink', 'flowerYellow', 'flowerWhite'] as const;
    const firstFlower = rng.int(0, flowerPalette.length - 1);
    const secondFlower = (firstFlower + rng.int(1, flowerPalette.length - 1)) % flowerPalette.length;
    for (let i = 0; i < flowerCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 0.8);
      if (!point) continue;
      const flowers = createFlowerCluster({
        count: rng.int(4, 7),
        color: flowerPalette[i % 2 === 0 ? firstFlower : secondFlower]!,
        seed: rng.int(1, 100000),
      });
      flowers.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      undergrowth.add(flowers);
    }

    // Boulders only sit on slopes (the point picker rejects flat ground here).
    for (let i = 0; i < tier.boulders; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 1.2, 0.18);
      if (!point) continue;
      occupied.push({ ...point, radius: 1.2 });
      const rock = createRock({
        radius: rng.range(0.55, 1.05),
        color: rockColor,
        seed: rng.int(1, 100000),
      });
      rock.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      rock.rotation.y = rng.range(0, Math.PI * 2);
      undergrowth.add(rock);
    }
    detail.add(undergrowth);

    // Keep outer wilderness lush and consistent with the home valley's meadow density
    const grassPoints: Point[] = [];
    for (let i = 0; i < grassCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 0.45);
      if (!point) continue;
      grassPoints.push(point);
    }
    if (grassPoints.length > 0) {
      const grass = new THREE.InstancedMesh(this.grassGeometry, this.grassMaterial, grassPoints.length);
      grass.name = 'wilderness-grass';
      grass.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < grassPoints.length; i++) {
        const point = grassPoints[i]!;
        dummy.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
        dummy.rotation.y = rng.range(0, Math.PI * 2);
        const scale = rng.range(0.75, 1.25);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        grass.setMatrixAt(i, dummy.matrix);
      }
      grass.instanceMatrix.needsUpdate = true;
      grass.computeBoundingSphere();
      detail.add(grass);
    }
    this.mergeInto(detail);
    return detail;
  }

  /**
   * Collapse a chunk sub-group into one mesh per (material, attribute layout).
   * A measured 25-chunk ring was 2,250 draw calls for 77k triangles, so the cost
   * was submission rather than geometry; merging removes it without changing
   * what the chunk contains.
   */
  private mergeInto(parent: THREE.Group): void {
    parent.updateMatrixWorld(true);

    interface Bucket {
      material: THREE.Material;
      sources: THREE.Mesh[];
      baked: THREE.BufferGeometry[];
    }
    const buckets = new Map<string, Bucket>();
    const meshes: THREE.Mesh[] = [];
    parent.traverse((object) => {
      if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh)) meshes.push(object);
    });

    for (const mesh of meshes) {
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!material) continue;
      // Baking into the source instead of a clone would accumulate every
      // transform onto a geometry that another prop may share.
      const baked = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      // mergeGeometries requires matching attribute names and index presence,
      // so geometry that cannot merge stays in its own bucket rather than
      // failing the whole chunk.
      const signature = `${material.uuid}|${baked.index ? 'i' : 'n'}|${Object.keys(baked.attributes).sort().join(',')}`;
      const bucket = buckets.get(signature);
      if (bucket) {
        bucket.sources.push(mesh);
        bucket.baked.push(baked);
      } else {
        buckets.set(signature, { material, sources: [mesh], baked: [baked] });
      }
    }

    for (const bucket of buckets.values()) {
      if (bucket.baked.length < 2) {
        for (const geometry of bucket.baked) geometry.dispose();
        continue;
      }

      const merged = BufferGeometryUtils.mergeGeometries(bucket.baked, false);
      for (const geometry of bucket.baked) geometry.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();

      for (const source of bucket.sources) {
        // Sources sit inside the trees/undergrowth subgroups, so removing them
        // from `parent` directly would silently do nothing and leave duplicates.
        source.removeFromParent();
      }
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.name = 'wilderness-merged';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  private pickPoint(
    rng: Rng,
    cx: number,
    cz: number,
    occupied: ReadonlyArray<Point & { radius: number }>,
    radius: number,
    minSlope = 0,
  ): Point | null {
    const minX = cx * WILDERNESS_CHUNK_SIZE + 2.5;
    const minZ = cz * WILDERNESS_CHUNK_SIZE + 2.5;
    const maxX = (cx + 1) * WILDERNESS_CHUNK_SIZE - 2.5;
    const maxZ = (cz + 1) * WILDERNESS_CHUNK_SIZE - 2.5;

    for (let attempt = 0; attempt < 28; attempt++) {
      const x = rng.range(minX, maxX);
      const z = rng.range(minZ, maxZ);
      // Preserve a quiet walking envelope around the camera. This prevents a
      // newly streamed tree from materialising directly in the player's face
      // while leaving enough nearby detail for the landscape to feel alive.
      if (radius >= 2.5 && Number.isFinite(this.playerX) && Math.hypot(x - this.playerX, z - this.playerZ) < 9) continue;
      const y = this.terrain.heightAt(x, z);
      if (y <= RIVER_BED_FLOOR) continue;
      const slope = this.terrain.slopeAt(x, z);
      if (slope > 0.7 || slope < minSlope) continue;
      if (this.terrain.roadWeightAt(x, z) < 0.78) continue;
      if (Math.abs(x - this.terrain.riverCenterAt(z)) < this.terrain.opts.riverHalfWidth + RIVER_BANK_BUFFER) continue;
      if (z > -26 && z < 22 && Math.abs(x - this.terrain.creekCenterAt(z)) < CREEK_BANK_BUFFER) continue;
      if (occupied.some((other) => Math.hypot(x - other.x, z - other.z) < radius + other.radius)) continue;
      return { x, z };
    }
    return null;
  }

  private isInsideHomeRegion(cx: number, cz: number): boolean {
    const half = this.terrain.opts.size / 2;
    const minX = cx * WILDERNESS_CHUNK_SIZE;
    const maxX = minX + WILDERNESS_CHUNK_SIZE;
    const minZ = cz * WILDERNESS_CHUNK_SIZE;
    const maxZ = minZ + WILDERNESS_CHUNK_SIZE;
    return minX >= -half && maxX <= half && minZ >= -half && maxZ <= half;
  }

  private key(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  private refreshTrunks(): void {
    this.trunks.length = 0;
    for (const chunk of this.chunks.values()) this.trunks.push(...chunk.trunks);
  }

  private restore(chunk: StreamedChunk): void {
    this.retired.delete(chunk.key);
    this.chunks.set(chunk.key, chunk);
    chunk.group.visible = true;
    this.group.add(chunk.group);
  }

  private retire(chunk: StreamedChunk): void {
    this.chunks.delete(chunk.key);
    chunk.group.removeFromParent();
    // A rebuild queued for this chunk dies with it; the claim is dropped so a
    // later restore can queue the upgrade again.
    chunk.queuedRing = Number.POSITIVE_INFINITY;
    this.retired.set(chunk.key, chunk);
    while (this.retired.size > WILDERNESS_RETIRED_CACHE_SIZE) {
      const oldestKey = this.retired.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.retired.get(oldestKey);
      this.retired.delete(oldestKey);
      if (oldest) this.disposeChunk(oldest);
    }
  }

  private upgradeDetail(entry: { chunk: StreamedChunk; ring: number }): void {
    const { chunk, ring } = entry;
    if (this.chunks.get(chunk.key) !== chunk) return;
    // A nearer upgrade may already have rebuilt this chunk while the stale
    // entry sat in the queue; never rebuild at the same or a worse ring.
    if (ring >= chunk.detailRing) {
      if (chunk.queuedRing === ring) chunk.queuedRing = Number.POSITIVE_INFINITY;
      return;
    }
    chunk.detail.removeFromParent();
    this.disposeGeometry(chunk.detail);
    chunk.detail = this.buildDetail(chunk.cx, chunk.cz, ring, chunk.occupied);
    chunk.detailRing = ring;
    chunk.queuedRing = Number.POSITIVE_INFINITY;
    chunk.group.add(chunk.detail);
  }

  private disposeGeometry(root: THREE.Object3D): void {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      // InstancedMesh.dispose() frees its instance matrix buffer; the shared
      // wilderness grass geometry is owned by the system and disposed once.
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object.geometry !== this.grassGeometry) object.geometry.dispose();
    });
  }

  private disposeChunk(chunk: StreamedChunk): void {
    this.disposeGeometry(chunk.group);
    this.group.remove(chunk.group);
  }
}
