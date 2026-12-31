import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { Rng, hashSeed } from '@/utils/rng';
import { createCoconutPalm } from '@/game/procedural/vegetation/palm';
import { createAreca } from '@/game/procedural/vegetation/areca';
import { createBamboo } from '@/game/procedural/vegetation/bamboo';
import { createSakura } from '@/game/procedural/vegetation/sakura';
import { createPine } from '@/game/procedural/vegetation/pine';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createBanana } from '@/game/procedural/vegetation/banana';
import { createMaple } from '@/game/procedural/vegetation/maple';
import {
  GROVE_THREE,
  INTERLEAVE_FOUR,
  createPlant,
  type PlantSpecies,
} from '@/game/procedural/vegetation/planting';
import { createReedClumpGeometry } from '@/game/procedural/vegetation/reed';
import { createLilyPadGeometry } from '@/game/procedural/vegetation/lily';
import {
  createFernClumpGeometry,
  createFloweringShrubGeometry,
  createMossyRockGeometry,
  createPetalGeometry,
  createTallGrassClumpGeometry,
} from '@/game/procedural/vegetation/understory';
import { openCone } from '@/game/procedural/vegetation/foliage';
import { createBush, createRock } from '@/game/procedural/props';
import { transform, mergeColored, vertexColorMaterial, blob } from '@/game/procedural/geometry';
import { loadModel, instantiate } from '@/game/assets/AssetManager';
import { HOUSE_PADS } from './InstancedProps';

// Overhauled vegetation layer for lush Studio Ghibli landscape:
// Uses GPU InstancedMesh for thousands of grass blades and wildflower meadows
// in 2 draw calls, plus multi-tiered hero trees (Sakura, Ghibli broadleaf,
// Kerala palms, Bamboo groves, Mountain pines, River reeds).

export interface VegetationResult {
  group: THREE.Group;
  instanceCount: number;
}

export interface TrunkCollider {
  x: number;
  z: number;
  radius: number;
  top: number;
  /** Species label for trees added by the interleave or outer-ring layers. */
  species?: string;
  /** Additive layer that registered the trunk; untagged trunks are hand-placed. */
  layer?: 'interleave' | 'outer';
  /** True for lone sentinel trees placed in the clearings between outer groves. */
  sentinel?: boolean;
}

// §7 interleave layer: a 20 m lattice per species, one hashed anchor per cell
// inside a 6 m sub-cell centred on the cell centre. A 20 m square lattice has
// a 14.14 m covering radius, so before exclusions any 20 m radius holds at
// least one point of every species lattice. The per-species, per-cell hashes
// shift each species' lattice independently so the four never line up in rows.
// Cells are centred at -50, -30, -10, 10, 30, 50 m (6×6 = 36 cells) and
// clipped to the ±45 m core with 1 m of boundary tolerance: enough plants for
// the 20 m promise without the overgrown 10 m-cell fill the first pass had.
export const INTERLEAVE_SPACING = 20;
export const INTERLEAVE_SUBCELL = 6;
export const INTERLEAVE_CELL_MIN = -3;
export const INTERLEAVE_CELL_MAX = 2;
export const INTERLEAVE_CORE_HALF = 46;
/** Hashed probes inside the 6 m anchor sub-cell before falling back to the cell. */
export const INTERLEAVE_SUBCELL_PROBES = 6;
/** Fallback probes inside the inner 18 m box of the cell (1 m inset from its edges). */
export const INTERLEAVE_CELL_PROBES = 64;
/** Only every Nth cell of a grove tree's lattice is planted, so groves stay a handful. */
export const INTERLEAVE_GROVE_STRIDE = 5;
/** Coverage repair after the lattice pass: circle centres sampled on a 3 m grid over ±42 m. */
export const INTERLEAVE_COVERAGE_STEP = 3;
export const INTERLEAVE_COVERAGE_HALF = 42;
/** Hashed gap-fill probes near a missing circle centre, inside a 16 m radius. */
export const INTERLEAVE_COVERAGE_PROBES = 32;
export const INTERLEAVE_COVERAGE_RADIUS = 16;
/** Hard ceiling on plants added by the interleave layer (four species + groves). */
export const INTERLEAVE_MAX_PLANTS = 130;

/** Bench and campfire vista: keep tall planting off the seated foreground. */
export const VISTA_KEEP_OUT: ReadonlyArray<{ x: number; z: number }> = [
  { x: 8.5, z: -1 },
  { x: 6, z: -2 },
];
/** No palm, areca, banana, bamboo, sakura or momiji inside this radius of the vista points. */
export const VISTA_TREE_RADIUS = 12;
/** Elephant-ear clumps may edge closer to the vista, but no closer than this. */
export const VISTA_ELEPHANT_EAR_RADIUS = 7;
/** Road corridor: woody species need grass weight > 0.92 (≈4 m off the compacted lane). */
export const ROAD_WEIGHT_TREE = 0.92;
/** Elephant-ears only need to stay off the compacted dirt itself. */
export const ROAD_WEIGHT_ELEPHANT_EAR = 0.65;
export const HOUSE_MARGIN_UNDERSTORY = 2.0;
export const HOUSE_MARGIN_GROVE = 3.0;
/** Minimum distance from any registered trunk to another woody plant. */
export const MIN_TRUNK_SPACING = 2.4;
/** Elephant-ears carry no trunk collider, so they only keep a soft 1.5 m gap. */
export const MIN_ELEPHANT_EAR_SPACING = 1.5;

// Outer ring: the home terrain is 256 m × 256 m (±128 m) but the village
// layers stop around 64 m. Seeded outer groves, ground cover and wild props
// keep the ring from ~64 m to ~124 m lush and alive.
export const OUTER_RING_INNER = 64;
export const OUTER_RING_OUTER = 124;
/** Ground cover starts just inside the ring so there is no bare seam at 64 m. */
export const OUTER_SCATTER_INNER = 62;
export const OUTER_SCATTER_OUTER = 124;
/** Trees keep ≥ 9 m inside the ±128 m home terrain edge (|x|, |z| < 119, also < 124). */
export const OUTER_TREE_EDGE = 119;
/** Props and ground cover stay clear of the outermost 4 m of the terrain. */
export const OUTER_PROP_EDGE = 124;
/** Minimum distance between outer-ring trunks (and from trunk centres to props). */
export const OUTER_TRUNK_SPACING = 2.2;
export const OUTER_SLOPE_TREE = 0.75;
export const OUTER_SLOPE_COVER = 0.55;
export const OUTER_GRASS_TARGET = 10000;
export const OUTER_FLOWER_TARGET = 960;
export const OUTER_FLOWER_PATCHES = 20;
export const OUTER_BUSH_TARGET = 55;
export const OUTER_ROCK_TARGET = 45;
/** Lone sentinel trees dropped into clearings between the outer groves. */
export const OUTER_SENTINEL_TARGET = 8;

/** Inner-village grass tufts appended inside the 60 m core (outer ring adds 10k more). */
export const INNER_GRASS_TARGET = 4800;
/** Extra inner understory (ferns, tall grass, shrubs, petals) stays inside this radius. */
export const INNER_UNDERSTORY_RADIUS = 58;

/** Cheap deterministic 0..1 hash used for per-instance colour/every-frame-free variation. */
function fract01(n: number): number {
  return n - Math.floor(n);
}

function scatterHash(x: number, z: number, salt = 0): number {
  return fract01(Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453);
}

export type OuterTreeSpecies =
  | 'ghibli'
  | 'sakura'
  | 'momiji'
  | 'bamboo'
  | 'pine'
  | 'palm'
  | 'banana'
  | 'areca';
type OuterGroveKind = 'kerala' | 'sakura' | 'momiji' | 'bamboo' | 'pine' | 'ghibli';

export interface PlantCandidate {
  x: number;
  z: number;
}

/** True when (x,z) falls inside an authored house pad plus `margin` metres. */
export function inHousePadAt(x: number, z: number, margin = 0.6): boolean {
  return HOUSE_PADS.some(
    (pad) => Math.abs(x - pad.x) < pad.rx + margin && Math.abs(z - pad.z) < pad.rz + margin,
  );
}

/** True inside the carved main river or the village creek channel. */
export function inWaterAt(terrain: TerrainSystem, x: number, z: number): boolean {
  if (Math.abs(x - terrain.riverCenterAt(z)) < terrain.opts.riverHalfWidth + 0.5) return true;
  return z > -26 && z < 22 && Math.abs(x - terrain.creekCenterAt(z)) < 3.8 + 0.5;
}

/** Lowest terrain height treated as dry land: below the deepest carved river bed. */
export const DRY_LAND_FLOOR = -2.8;

/**
 * Water-proximity dry-land gate for vegetation scatter. Low-lying basins and
 * the western meadow (height −0.5 to −2.4 m) are dry land with no water body
 * over them, so an absolute height floor above −0.05 wrongly leaves them bare.
 * Land is plantable when it is above the deepest river bed (`DRY_LAND_FLOOR`)
 * and outside the water bodies:
 *  - main river: `riverHalfWidth + 1.0` — the 8 m half-width of the rendered
 *    river plane, a small margin over the carved channel so nothing roots in
 *    the visible water edge on low basins;
 *  - village creek: 4.3 m, matching `inWaterAt` (for z in (−26, 22)).
 */
export function isDryLandAt(
  terrain: TerrainSystem,
  x: number,
  z: number,
  y = terrain.heightAt(x, z),
): boolean {
  if (!(y > DRY_LAND_FLOOR)) return false;
  if (Math.abs(x - terrain.riverCenterAt(z)) < terrain.opts.riverHalfWidth + 1.0) return false;
  if (z > -26 && z < 22 && Math.abs(x - terrain.creekCenterAt(z)) < 4.3) return false;
  return true;
}

/** True for the three grove species that are mixed into the understory four. */
export function isGroveSpecies(species: PlantSpecies): boolean {
  return (GROVE_THREE as readonly PlantSpecies[]).includes(species);
}

/**
 * True inside the protected bench/campfire vista: 12 m for palms, areca,
 * banana, bamboo, sakura and momiji; 7 m for the low elephant-ear clumps.
 */
export function inVistaKeepOutAt(x: number, z: number, species: PlantSpecies): boolean {
  const radius = species === 'elephantEar' ? VISTA_ELEPHANT_EAR_RADIUS : VISTA_TREE_RADIUS;
  const r2 = radius * radius;
  return VISTA_KEEP_OUT.some((c) => {
    const dx = x - c.x;
    const dz = z - c.z;
    return dx * dx + dz * dz <= r2;
  });
}

/**
 * Shared placement gate for the interleave layer. Pure and DOM-free so both
 * the world builder and tests run the exact same exclusion rules:
 *  - inside the ±45 m core (+1 m tolerance);
 *  - dry ground (height > -0.05), out of the river/creek, off house pads
 *    (2.0 m understory margin, 3.0 m grove margin);
 *  - off the compacted lane (roadWeight > 0.92 for woody species, > 0.65 for
 *    elephant-ears);
 *  - outside the vista keep-out (12 m trees, 7 m elephant-ears);
 *  - clear of every trunk already registered (2.4 m for woody species, 1.5 m
 *    for elephant-ears) and 1.5 m from every elephant-ear clump.
 */
export function canPlantAt(
  terrain: TerrainSystem,
  species: PlantSpecies,
  x: number,
  z: number,
  trunks: ReadonlyArray<{ x: number; z: number }>,
  softPoints: ReadonlyArray<{ x: number; z: number }> = [],
): boolean {
  if (Math.abs(x) > INTERLEAVE_CORE_HALF || Math.abs(z) > INTERLEAVE_CORE_HALF) return false;
  if (!(terrain.heightAt(x, z) > -0.05)) return false;
  if (inWaterAt(terrain, x, z)) return false;
  const soft = species === 'elephantEar';
  const grove = isGroveSpecies(species);
  if (inHousePadAt(x, z, grove ? HOUSE_MARGIN_GROVE : HOUSE_MARGIN_UNDERSTORY)) return false;
  if (inVistaKeepOutAt(x, z, species)) return false;
  // Road sampling is pricier than the vista test above, so it runs after it;
  // squared distances keep the trunk-spacing scans sqrt-free (same verdicts).
  if (terrain.roadWeightAt(x, z) <= (soft ? ROAD_WEIGHT_ELEPHANT_EAR : ROAD_WEIGHT_TREE)) return false;
  const trunkGap = soft ? MIN_ELEPHANT_EAR_SPACING : MIN_TRUNK_SPACING;
  const trunkGap2 = trunkGap * trunkGap;
  for (const t of trunks) {
    const dx = x - t.x;
    const dz = z - t.z;
    if (dx * dx + dz * dz <= trunkGap2) return false;
  }
  const softGap2 = MIN_ELEPHANT_EAR_SPACING * MIN_ELEPHANT_EAR_SPACING;
  for (const s of softPoints) {
    const dx = x - s.x;
    const dz = z - s.z;
    if (dx * dx + dz * dz <= softGap2) return false;
  }
  return true;
}

/** Interleave lattice cells (6×6 = 36, centres from -50 m to 50 m), nearest to origin first. */
export function interleaveCellOrder(): Array<{ cx: number; cz: number }> {
  const cells: Array<{ cx: number; cz: number }> = [];
  for (let cx = INTERLEAVE_CELL_MIN; cx <= INTERLEAVE_CELL_MAX; cx++) {
    for (let cz = INTERLEAVE_CELL_MIN; cz <= INTERLEAVE_CELL_MAX; cz++) cells.push({ cx, cz });
  }
  const dist = (c: { cx: number; cz: number }) => (c.cx + 0.5) ** 2 + (c.cz + 0.5) ** 2;
  cells.sort((a, b) => dist(a) - dist(b) || a.cz - b.cz || a.cx - b.cx);
  return cells;
}

/**
 * Deterministic candidate points for one species' 20 m lattice cell (cx, cz).
 * Element 0 is the lattice anchor: the cell centre (cx*20 + 10, cz*20 + 10)
 * plus a hashed offset inside a 6 m sub-cell, keyed on world seed + species +
 * cell so every species' lattice shifts independently. The next five probes
 * stay inside that sub-cell; the rest fall back to the inner 18 m box of the
 * cell (1 m inset from each edge) so a slot can route around water, roads,
 * houses, the vista clearing and existing trunks. Deterministic for a world
 * seed + species + cell.
 */
export function interleaveLatticeCandidates(
  worldSeed: number,
  species: PlantSpecies,
  cx: number,
  cz: number,
): PlantCandidate[] {
  const rng = new Rng(hashSeed(`${worldSeed}|interleave-lattice|${species}|${cx}|${cz}`));
  const centerX = cx * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2;
  const centerZ = cz * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2;
  const out: PlantCandidate[] = [];

  // Probe 0 is the lattice anchor (hashed inside the 6 m sub-cell); the next
  // five probes stay inside that same 6 m sub-cell around the cell centre.
  out.push({
    x: centerX + rng.range(-INTERLEAVE_SUBCELL / 2, INTERLEAVE_SUBCELL / 2),
    z: centerZ + rng.range(-INTERLEAVE_SUBCELL / 2, INTERLEAVE_SUBCELL / 2),
  });
  for (let i = 1; i < INTERLEAVE_SUBCELL_PROBES; i++) {
    out.push({
      x: centerX + rng.range(-INTERLEAVE_SUBCELL / 2, INTERLEAVE_SUBCELL / 2),
      z: centerZ + rng.range(-INTERLEAVE_SUBCELL / 2, INTERLEAVE_SUBCELL / 2),
    });
  }

  const inset = 1; // m inside the 20 m cell edge (the inner 18 m box)
  const side = INTERLEAVE_SPACING - inset * 2;
  for (let i = 0; i < INTERLEAVE_CELL_PROBES; i++) {
    out.push({
      x: cx * INTERLEAVE_SPACING + inset + rng.next() * side,
      z: cz * INTERLEAVE_SPACING + inset + rng.next() * side,
    });
  }
  return out;
}

/** Grove trees only claim every Nth cell of their own 20 m lattice. */
export function isInterleaveGroveCell(
  worldSeed: number,
  species: PlantSpecies,
  cx: number,
  cz: number,
): boolean {
  return hashSeed(`${worldSeed}|interleave-grove|${species}|${cx}|${cz}`) % INTERLEAVE_GROVE_STRIDE === 0;
}

export interface InterleavePlacement {
  species: PlantSpecies;
  cx: number;
  cz: number;
  x: number;
  z: number;
  /** 'lattice' = a species' 20 m lattice cell; 'coverage' = gap top-up after exclusions. */
  source: 'lattice' | 'coverage';
}

/**
 * Pure placement plan for the §7 interleave layer: given the terrain, the
 * trunks already standing in the world and the world seed, returns the
 * deterministic list of plants to add (species + position, in planting order).
 * No meshes are built here, so tests can audit the exact wiring cheaply.
 *
 * Each species walks its own 20 m lattice; the four understory species claim a
 * plant in every lattice cell that passes `canPlantAt`, then each grove tree
 * claims the sparse cells selected by `isInterleaveGroveCell`. A final
 * coverage-repair pass tops up the few circles exclusions left without one of
 * the four. Plants are added on top of the existing hand-placed trees, never
 * replacing them.
 */
export function planInterleavePlacements(
  terrain: TerrainSystem,
  existingTrunks: ReadonlyArray<{ x: number; z: number }>,
  worldSeed = terrain.opts.seed,
  maxPlants = INTERLEAVE_MAX_PLANTS,
): InterleavePlacement[] {
  const cells = interleaveCellOrder();
  const trunks: Array<{ x: number; z: number }> = existingTrunks.map((t) => ({ x: t.x, z: t.z }));
  // Elephant-ears add no trunk collider, so they keep a soft spacing list of their own.
  const softPoints: PlantCandidate[] = [];
  const out: InterleavePlacement[] = [];
  const speciesOrder: readonly PlantSpecies[] = [...INTERLEAVE_FOUR, ...GROVE_THREE];

  for (const species of speciesOrder) {
    const grove = isGroveSpecies(species);
    for (const cell of cells) {
      if (out.length >= maxPlants) return out;
      if (grove && !isInterleaveGroveCell(worldSeed, species, cell.cx, cell.cz)) continue;
      const spot = interleaveLatticeCandidates(worldSeed, species, cell.cx, cell.cz).find((p) =>
        canPlantAt(terrain, species, p.x, p.z, trunks, softPoints),
      );
      if (!spot) continue;
      out.push({ species, cx: cell.cx, cz: cell.cz, x: spot.x, z: spot.z, source: 'lattice' });
      if (species === 'elephantEar') softPoints.push(spot);
      else trunks.push(spot);
    }
  }

  // Coverage repair: exclusions can remove a lattice node or push it to a cell
  // edge. Walk a 3 m grid of circle centres over the core; wherever a dry
  // circle outside the protected vista is missing one of the interleave four,
  // probe hashed points near that centre (still through `canPlantAt`) and add
  // the missing species. This keeps "any ~20 m radius" true around rivers,
  // roads, house pads and existing trunks.
  for (let gx = -INTERLEAVE_COVERAGE_HALF; gx <= INTERLEAVE_COVERAGE_HALF; gx += INTERLEAVE_COVERAGE_STEP) {
    for (let gz = -INTERLEAVE_COVERAGE_HALF; gz <= INTERLEAVE_COVERAGE_HALF; gz += INTERLEAVE_COVERAGE_STEP) {
      if (inWaterAt(terrain, gx, gz)) continue;
      for (const species of INTERLEAVE_FOUR) {
        if (out.length >= maxPlants) return out;
        if (inVistaKeepOutAt(gx, gz, species)) continue;
        if (
          out.some((p) => {
            if (p.species !== species) return false;
            const dx = p.x - gx;
            const dz = p.z - gz;
            return dx * dx + dz * dz <= 400;
          })
        )
          continue;
        const rng = new Rng(hashSeed(`${worldSeed}|interleave-coverage|${species}|${gx}|${gz}`));
        for (let i = 0; i < INTERLEAVE_COVERAGE_PROBES; i++) {
          const a = rng.range(0, Math.PI * 2);
          const r = INTERLEAVE_COVERAGE_RADIUS * Math.sqrt(rng.next());
          const x = gx + Math.cos(a) * r;
          const z = gz + Math.sin(a) * r;
          if (!canPlantAt(terrain, species, x, z, trunks, softPoints)) continue;
          out.push({
            species,
            cx: Math.floor(x / INTERLEAVE_SPACING),
            cz: Math.floor(z / INTERLEAVE_SPACING),
            x,
            z,
            source: 'coverage',
          });
          if (species === 'elephantEar') softPoints.push({ x, z });
          else trunks.push({ x, z });
          break;
        }
      }
    }
  }
  return out;
}

// Waterline heights authored by WorldManager's WaterSystem and the rendered
// creek plane (6.8 m wide, centred on creekCenterAt).
const RIVER_SURFACE_Y = -0.55;
const CREEK_SURFACE_Y = -0.22;
const CREEK_WATER_HALF = 3.4;

export class VegetationSystem {
  readonly group = new THREE.Group();
  private loaded = 0;
  private instancedMeshes: THREE.InstancedMesh[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private grassTime = { value: 0 };
  private guidingWind = { value: new THREE.Vector2(0, 0) };
  private grassSwayMaterial: THREE.MeshStandardMaterial | null = null;
  private daylight = 1;
  private butterflies: Array<{
    group: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    center: THREE.Vector3;
    phase: number;
    radius: number;
    speed: number;
  }> = [];
  private glbGroup = new THREE.Group();
  /** Upright trunk colliders, handed to MovementSystem so trees are solid. */
  readonly trunks: TrunkCollider[] = [];
  /** Cached outer-ring grove centres, shared by outer trees and grass clumps. */
  private outerGroveCentreCache: Array<{ x: number; z: number; kind: OuterGroveKind }> | null = null;
  /** Accumulated fallen-petal placements, built into one InstancedMesh at the end of build(). */
  private petalSpots: Array<{ x: number; y: number; z: number; yaw: number; scale: number; tint: number; warm: number }> = [];
  /** Sakura trunks that shed petals onto the ground beneath them. */
  private sakuraCentres: Array<{ x: number; z: number; radius: number }> = [];

  constructor(private terrain: TerrainSystem) {
    this.group.name = 'vegetation';
    this.glbGroup.name = 'glb-scatter';
    this.group.add(this.glbGroup);
  }

  /** Build the full vegetation layer. */
  async build(): Promise<VegetationResult> {
    const rng = new Rng(this.terrain.opts.seed + 999);

    // 1. DENSE INSTANCED MEADOW GRASS (1 draw call)
    this.buildInstancedGrass(rng, 4200);

    // 2. DENSE INSTANCED WILDFLOWERS (1 draw call)
    this.buildInstancedFlowers(rng, 360);

    // 3. HERO SAKURA BLOSSOMS (Japanese village & riverside vista)
    // Iconic large riverside sakura framing the village street — the grand
    // painterly canopy of the spawn/menu vista.
    const heroSakura = createSakura({ height: 7.8, canopyRadius: 1.9, canopyClusters: 14, seed: 101, detailSegments: 12, leafClusters: 18 });
    const hsX = -13;
    const hsZ = -4;
    const hsY = this.terrain.heightAt(hsX, hsZ);
    heroSakura.position.set(hsX, hsY, hsZ);
    this.group.add(heroSakura);
    this.trunks.push({ x: hsX, z: hsZ, radius: 0.26, top: hsY + 8.2 });
    this.sakuraCentres.push({ x: hsX, z: hsZ, radius: 4.4 });
    this.buildSakuraPetalCarpet(rng, hsX, hsZ, 28);

    // Spec §7.3 hero trees: tall, wide-canopied anchors at the exact map spots.
    const docHeroSakura = [
      { x: 22, z: -10, y: 0.2, h: 8.4 },
      { x: -18, z: -26, y: 0.3, h: 8.8 },
      { x: 16, z: -32, y: 0.2, h: 7.6 },
    ];
    for (let i = 0; i < docHeroSakura.length; i++) {
      const spot = docHeroSakura[i]!;
      const tree = createSakura({
        height: spot.h,
        canopyRadius: 2.25,
        canopyClusters: 16,
        seed: 700 + i,
        detailSegments: 11,
        leafClusters: 16,
      });
      const ty = Math.max(spot.y, this.terrain.heightAt(spot.x, spot.z));
      tree.position.set(spot.x, ty, spot.z);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.24, top: ty + spot.h });
      this.sakuraCentres.push({ x: spot.x, z: spot.z, radius: 4.2 });
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 12);
    }

    // Village entrance sakura grove
    const villageSakuras = [
      { x: 7, z: -14, s: 1.05 },
      { x: 23, z: 5, s: 1.1 },
      { x: 14, z: 13, s: 0.9 },
      { x: 3, z: -16, s: 0.9 },
    ];
    for (const spot of villageSakuras) {
      const s = createSakura({ height: 5.4 * spot.s, canopyClusters: 14, seed: (spot.x * 19 + spot.z) | 0, detailSegments: 10, leafClusters: 12 });
      const sy = this.terrain.heightAt(spot.x, spot.z);
      s.position.set(spot.x, sy, spot.z);
      this.group.add(s);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.2, top: sy + 5.4 * spot.s });
      this.sakuraCentres.push({ x: spot.x, z: spot.z, radius: 3.2 });
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 12);
    }

    // 4. LUSH GHIBLI BROADLEAF TREES (fluffy round green canopies)
    const ghibliTreeSpots = [
      { x: 24, z: -6, h: 4.2 },
      { x: 28, z: -12, h: 4.8 },
      { x: 14, z: -26, h: 3.8 },
      { x: -16, z: -18, h: 4.5 },
    ];
    for (let i = 0; i < ghibliTreeSpots.length; i++) {
      const spot = ghibliTreeSpots[i]!;
      const tree = createGhibliTree({ height: spot.h, canopy: spot.h * 0.45, seed: 200 + i, detailSegments: 10, leafClusters: 14 });
      const ty = this.terrain.heightAt(spot.x, spot.z);
      tree.position.set(spot.x, ty, spot.z);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.28, top: ty + spot.h });
    }

    // 5. KERALA TROPICAL PALMS (along the winding riverbanks)
    // Palms belong on the ~9 m bank band, which uniform disc scatter almost
    // never hits, so walk the centreline and step out to either bank.
    for (let i = 0; i < 12; i++) {
      const pz = rng.range(-64, 64);
      const side = rng.chance(0.5) ? 1 : -1;
      const px = this.terrain.riverCenterAt(pz) + side * (this.terrain.opts.riverHalfWidth + rng.range(0.5, 2.5));
      const py = this.terrain.heightAt(px, pz);
      if (py < -0.2) continue; // still in the wet channel
      // Favor riverside planting, but keep the bench vista clear of trunks.
      if (Math.abs(px - this.terrain.riverCenterAt(pz)) > 9) continue;
      if (px > -6 && px < 14 && pz > -18 && pz < 9) continue;
      const curvature = rng.range(0.15, 0.45);
      const scale = 0.85 + rng.next() * 0.35;
      const palm = createCoconutPalm({ seed: (px * 7) | 0, curvature });
      palm.position.set(px, py, pz);
      palm.scale.setScalar(scale);
      this.group.add(palm);
      this.trunks.push({ x: px, z: pz, radius: 0.22, top: py + 4.5 * scale });
    }

    // 6. BAMBOO GROVES (dense clumping near village margins)
    const bambooClusterCenters = [
      { cx: -14, cz: -12 },
      { cx: 22, cz: 16 },
    ];
    for (const cluster of bambooClusterCenters) {
      for (let i = 0; i < 4; i++) {
        let bx = 0;
        let bz = 0;
        let by = 0;
        let placed = false;
        for (let attempt = 0; attempt < 12 && !placed; attempt++) {
          bx = cluster.cx + rng.range(-2.5, 2.5);
          bz = cluster.cz + rng.range(-2.5, 2.5);
          by = this.terrain.heightAt(bx, bz);
          // Never root a grove in a house or in the creek/river bed.
          placed = by > -0.2 && !this.inHousePad(bx, bz) && !this.inWater(bx, bz);
        }
        if (!placed) continue;
        const b = createBamboo({ seed: (bx * 13 + bz) | 0 });
        b.position.set(bx, by, bz);
        b.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(b);
        this.trunks.push({ x: bx, z: bz, radius: 0.36, top: by + 4.8 });
      }
    }

    // 7. MOUNTAIN PINES (ridge elevations and valley fringes)
    const pinePts = this.terrain.scatter(rng, 13, 20, 66);
    for (const p of pinePts) {
      // Village-spawn pines (r <= 66 m, regularly on screen): hero detail.
      const pine = createPine({ seed: (p.x * 3 + p.z) | 0, detailSegments: 10 });
      pine.position.set(p.x, p.y, p.z);
      const pineScale = 0.9 + rng.next() * 0.4;
      pine.scale.setScalar(pineScale);
      this.group.add(pine);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.26, top: p.y + 5 * pineScale });
    }

    // 8. ROCKS & RIVERBANK BOULDERS
    const rockPts = this.terrain.scatter(rng, 18, 4, 64, false);
    for (const p of rockPts) {
      // Keep the menu vista (bench + campfire clearing) free of large boulders
      // that would block the seated character and the view down the valley.
      if (Math.hypot(p.x - 8.5, p.z + 1) < 4.2) continue;
      if (Math.hypot(p.x - 6, p.z + 2) < 3.2) continue;
      const r = createRock({ seed: (p.x * 13 + p.z) | 0, radius: 0.25 + rng.next() * 0.5 });
      r.position.set(p.x, p.y + 0.08, p.z);
      r.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(r);
    }

    // 9. LUSH FLOWERING BUSHES
    const bushPts = this.terrain.scatter(rng, 28, 5, 60);
    for (const p of bushPts) {
      const b = createBush({ seed: (p.z * 17 + p.x) | 0 });
      b.position.set(p.x, p.y, p.z);
      this.group.add(b);
    }
    // Foundation shrubs tucked against the house pads, like planted borders.
    for (const pad of HOUSE_PADS) {
      for (const side of [-1, 1]) {
        const bx = pad.x + side * (pad.rx + rng.range(0.7, 1.4));
        const bz = pad.z + rng.range(-pad.rz * 0.5, pad.rz * 0.5);
        const by = this.terrain.heightAt(bx, bz);
        if (by <= -0.2 || this.inWater(bx, bz)) continue;
        const b = createBush({ seed: (bx * 7 + bz) | 0 });
        b.position.set(bx, by, bz);
        b.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(b);
      }
    }

    // 10. BUTTERFLIES drifting over the flower patches (daylight only).
    this.buildButterflies(rng);

    // 11. KERALA BANANA MATS at the homesteads and moist field margins.
    // Homestead mats ring each house pad; probe outward until dry ground is
    // found (the river's 7 m half-width swallows several fixed guesses).
    const placeBanana = (x: number, z: number, hMin = 2.8, hMax = 5.2): boolean => {
      const y = this.terrain.heightAt(x, z);
      if (!isDryLandAt(this.terrain, x, z, y) || this.inHousePad(x, z)) return false;
      if (this.terrain.roadWeightAt(x, z) < 0.45) return false;
      // Skewed short: most plants stay low, a few shoot tall (t² of uniform).
      const t = rng.next();
      const h = hMin + (hMax - hMin) * t * t;
      const plant = createBanana({ height: h, seed: (x * 11 + z) | 0 });
      plant.position.set(x, y, z);
      plant.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(plant);
      this.trunks.push({ x, z, radius: 0.3, top: y + h * 0.7 });
      return true;
    };
    for (const pad of HOUSE_PADS) {
      let placed = 0;
      for (let attempt = 0; attempt < 16 && placed < 2; attempt++) {
        const a = rng.range(0, Math.PI * 2);
        const x = pad.x + Math.cos(a) * (pad.rx + rng.range(0.8, 2.8));
        const z = pad.z + Math.sin(a) * (pad.rz + rng.range(0.8, 2.8));
        // First plant of the mat is the tall mother; the second stays low.
        const ok = placed === 0 ? placeBanana(x, z, 4.0, 5.2) : placeBanana(x, z, 2.8, 3.6);
        if (ok) placed += 1;
      }
    }
    for (const spot of [{ x: -8, z: 26 }, { x: -10.5, z: 30 }, { x: 20, z: 22 }]) {
      placeBanana(spot.x, spot.z);
    }
    // One loose cluster in the southern fields beyond the pads.
    for (const p of this.terrain.scatter(rng, 6, 14, 48, true)) {
      if (!isDryLandAt(this.terrain, p.x, p.z, p.y) || this.inHousePad(p.x, p.z)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) < 0.5) continue;
      if (p.z < 10) continue; // keep the north village street Japanese in feel
      const t = rng.next();
      const h = 2.8 + 2.4 * t * t;
      const plant = createBanana({ height: h, seed: (p.x * 5 + p.z) | 0 });
      plant.position.set(p.x, p.y, p.z);
      plant.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(plant);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.3, top: p.y + h * 0.7 });
    }

    // 12. JAPAN MOMIJI MAPLES flanking the torii approach, plus colour
    // accents where the sakura grove turns north.
    const mapleSpots: Array<{ x: number; z: number; h: number }> = [
      { x: -16, z: -38, h: 4.8 },
      { x: 3.2, z: -40.5, h: 4.4 },
      { x: 5, z: -46, h: 5.2 },
      { x: -16, z: -20, h: 4.6 },
    ];
    for (const spot of mapleSpots) {
      const y = this.terrain.heightAt(spot.x, spot.z);
      if (y <= -0.2 || this.inWater(spot.x, spot.z)) continue;
      const tree = createMaple({ height: spot.h, seed: (spot.x * 17 + spot.z) | 0, detailSegments: 11, leafClusters: 12 });
      tree.position.set(spot.x, y, spot.z);
      tree.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.22, top: y + spot.h * 0.85 });
    }
    for (const p of this.terrain.scatter(rng, 16, 14, 52, true)) {
      if (!isDryLandAt(this.terrain, p.x, p.z, p.y) || this.inHousePad(p.x, p.z)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) < 0.55) continue;
      if (p.z > 8) continue; // maples belong to the north/street side
      const h = rng.range(3.8, 5.2);
      const tree = createMaple({ height: h, seed: (p.x * 7 + p.z) | 0 });
      tree.position.set(p.x, p.y, p.z);
      tree.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(tree);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.22, top: p.y + h * 0.85 });
    }

    // §9: a tasteful handful of the shipped GLB props near roads/banks/foundations.
    await this.buildGlbScatter(rng);

    // 13. §7 INTERLEAVED LATTICE (additive; own seeded stream so the
    // hand-placed hero trees above are unchanged).
    this.plantInterleavedGroves();

    // 14. §9 WATER-EDGE FLORA: instanced riverbank reeds + floating lily pads.
    this.buildWaterEdgeFlora();

    // 15. OUTER RING (radius ~64–124 m): seeded groves, wild props, and the
    // outer ground cover appended in steps 1–2 / outer water flora in step 14.
    this.buildOuterRing();

    // 16. LUSH UNDERSTORY (own seeded streams; never touches trunk colliders
    // or the rng stream the placements above depend on): instanced ferns, tall
    // grass clumps, flowering shrubs, mossy rocks, extra elephant-ear/banana
    // accents, then one merged fallen-petal InstancedMesh along sakura & paths.
    this.buildLushUnderstory();
    this.finalizeSakuraPetals();

    let instancedTotal = 0;
    for (const mesh of this.instancedMeshes) instancedTotal += mesh.count;
    this.loaded = this.group.children.length + instancedTotal;
    return { group: this.group, instanceCount: this.loaded };
  }

  /**
   * §7: interleave planting, never cluster it. Each species walks its own
   * 20 m lattice (hashed anchors inside a 6 m sub-cell, keyed on world seed +
   * species + cell) over the ±45 m core, so a return visit rebuilds the same
   * grove and any 20 m radius holds all four understory species without the
   * dense per-10 m-cell fill. Every candidate passes `canPlantAt` and is added
   * on top of the existing hand-placed hero trees, sakura, banana mats,
   * maples, palms, bamboo and pines.
   */
  private plantInterleavedGroves(): void {
    const worldSeed = this.terrain.opts.seed;
    for (const p of planInterleavePlacements(this.terrain, this.trunks, worldSeed)) {
      this.addInterleavedPlant(p.species, worldSeed, p.cx, p.cz, p.x, p.z);
    }
  }

  /** Build, seat and (where solid) register one plant from the interleave plan. */
  private addInterleavedPlant(
    species: PlantSpecies,
    worldSeed: number,
    cx: number,
    cz: number,
    x: number,
    z: number,
  ): void {
    const plantRng = new Rng(hashSeed(`${worldSeed}|interleave-plant|${species}|${cx}|${cz}`));
    const y = this.terrain.heightAt(x, z);
    let height: number | undefined;
    let trunkRadius = 0;
    let trunkFraction = 0;
    switch (species) {
      case 'palm':
        height = plantRng.range(8.2, 10.4); // clamped into the 7–11 m band, 4–9° lean by seed
        trunkRadius = 0.24;
        trunkFraction = 0.86;
        break;
      case 'areca':
        height = plantRng.range(6.0, 7.6); // thin 5–8 m understory palm
        trunkRadius = 0.2;
        trunkFraction = 0.75;
        break;
      case 'banana':
        height = plantRng.range(2.8, 4.2);
        trunkRadius = 0.24;
        trunkFraction = 0.65;
        break;
      case 'elephantEar':
        // A soft leaf clump, not a trunk: no collider so paths/footholds stay open.
        break;
      case 'sakura':
        height = plantRng.range(5.6, 6.6);
        trunkRadius = 0.26;
        trunkFraction = 0.86;
        break;
      case 'momiji':
        height = plantRng.range(4.2, 5.2);
        trunkRadius = 0.22;
        trunkFraction = 0.8;
        break;
      case 'bamboo':
        height = plantRng.range(9.0, 12.0); // createBamboo clamps to 8–14 m, 5–9 culms
        trunkRadius = 0.28;
        trunkFraction = 0.8;
        break;
    }

    // Interleave sakura/momiji stand inside the ±46 m core where the camera
    // reads them up close: mid hero detail (9 segments + leaf cards). Outer
    // ring and wilderness trees keep the cheap background generators.
    const heroDetail =
      species === 'sakura'
        ? { detailSegments: 9, leafClusters: 10 }
        : species === 'momiji'
          ? { detailSegments: 9, leafClusters: 8 }
          : {};
    const plant = createPlant(species, { worldSeed, x, z, height, ...heroDetail });
    plant.position.set(x, y, z);
    plant.rotation.y = plantRng.range(0, Math.PI * 2);
    plant.userData.interleaveSpecies = species;
    plant.userData.worldSeed = worldSeed;
    plant.userData.interleaveCell = [cx, cz];
    this.group.add(plant);
    if (species === 'sakura') this.sakuraCentres.push({ x, z, radius: 3.4 });

    if (trunkRadius > 0) {
      this.trunks.push({
        x,
        z,
        radius: trunkRadius,
        top: y + (height ?? 0) * trunkFraction,
        species,
        layer: 'interleave',
      });
    }
  }

  /**
   * Lush outer ring of the home region (radius ~64–124 m). Uses its own seeded
   * Rng derived from the world seed alone, so every existing placement above
   * stays exactly where it was. Ground cover is appended to the instanced
   * grass/flower meshes in steps 1–2 and river reeds/lilies extend in step 14;
   * this method adds the outer groves/trees, elephant-ear clumps, bushes and
   * rocks.
   */
  private buildOuterRing(): void {
    const worldSeed = this.terrain.opts.seed;
    const rng = new Rng(hashSeed(`${worldSeed}|outer-ring`));
    this.buildOuterGroves(rng.fork(1), worldSeed);
    this.buildOuterProps(rng.fork(2));
  }

  /** True when (x,z) is in the outer tree ring, dry, gentle and clear of every trunk. */
  private canPlaceOuterTree(x: number, z: number): boolean {
    if (Math.abs(x) >= OUTER_TREE_EDGE || Math.abs(z) >= OUTER_TREE_EDGE) return false;
    const r = Math.hypot(x, z);
    if (r < OUTER_RING_INNER || r > OUTER_RING_OUTER) return false;
    if (!isDryLandAt(this.terrain, x, z)) return false;
    if (this.terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) return false;
    for (const t of this.trunks) {
      if (Math.hypot(x - t.x, z - t.z) < OUTER_TRUNK_SPACING) return false;
    }
    return true;
  }

  /**
   * Deterministic outer grove centres (24 groves), shared by the tree builder
   * and the grass clumper so ground cover thickens around every stand. The
   * template guarantees four near-river Kerala stands (palms, bananas,
   * arecas), four sakura stands, four momiji ridge stands, two bamboo-run
   * stands, four pine copses and six broadleaf (ghibli) groves. Pine and
   * momiji centres pick the highest of several valid candidates so they read
   * as ridge stands; centres keep ≥ 17 m apart so clearings remain between
   * groves.
   */
  private outerGroveCentres(): Array<{ x: number; z: number; kind: OuterGroveKind }> {
    if (this.outerGroveCentreCache) return this.outerGroveCentreCache;
    const worldSeed = this.terrain.opts.seed;
    const rng = new Rng(hashSeed(`${worldSeed}|outer-ring-centres`));
    const template: readonly OuterGroveKind[] = [
      'kerala', 'sakura', 'pine', 'momiji', 'ghibli', 'bamboo',
      'ghibli', 'sakura', 'kerala', 'momiji', 'pine', 'ghibli',
      'sakura', 'ghibli', 'bamboo', 'momiji', 'ghibli', 'pine',
      'kerala', 'sakura', 'momiji', 'pine', 'ghibli', 'kerala',
    ];
    const centres: Array<{ x: number; z: number; kind: OuterGroveKind }> = [];
    const centreOk = (x: number, z: number): boolean => {
      // 108 + 9 m grove radius stays inside the ring and ≥ 9 m from the edge.
      if (Math.abs(x) > 108 || Math.abs(z) > 108) return false;
      const r = Math.hypot(x, z);
      if (r < OUTER_RING_INNER + 10 || r > OUTER_RING_OUTER - 10) return false;
      const y = this.terrain.heightAt(x, z);
      if (!isDryLandAt(this.terrain, x, z, y)) return false;
      if (this.terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) return false;
      for (const c of centres) if (Math.hypot(x - c.x, z - c.z) < 17) return false;
      return true;
    };
    const pickCentre = (): { x: number; z: number } | null => {
      for (let attempt = 0; attempt < 160; attempt++) {
        const angle = rng.range(0, Math.PI * 2);
        const radius = rng.range(OUTER_RING_INNER + 12, OUTER_RING_OUTER - 12);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        if (centreOk(x, z)) return { x, z };
      }
      return null;
    };
    const pickRidgeCentre = (): { x: number; z: number } | null => {
      let best: { x: number; z: number } | null = null;
      let bestY = -Infinity;
      for (let i = 0; i < 8; i++) {
        const c = pickCentre();
        if (!c) continue;
        const y = this.terrain.heightAt(c.x, c.z);
        if (y > bestY) {
          bestY = y;
          best = c;
        }
      }
      return best;
    };

    let keralaSign = rng.chance(0.5) ? 1 : -1;
    for (const kind of template) {
      let centre: { x: number; z: number } | null = null;
      if (kind === 'kerala') {
        // Near-river stand: step out from the bank into the ring, alternating north then south.
        for (let attempt = 0; attempt < 140 && !centre; attempt++) {
          const z = keralaSign * rng.range(70, 103);
          const side = rng.chance(0.5) ? 1 : -1;
          const x = this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + rng.range(6, 11));
          if (centreOk(x, z)) centre = { x, z };
        }
        keralaSign = -keralaSign;
      } else if (kind === 'pine' || kind === 'momiji') {
        centre = pickRidgeCentre();
      } else {
        centre = pickCentre();
      }
      if (centre) centres.push({ ...centre, kind });
    }
    this.outerGroveCentreCache = centres;
    return centres;
  }

  /**
   * Outer groves: ~24 seeded grove centres (6–11 trees each, 3–9 m around
   * the centre) plus a handful of lone sentinel trees in the clearings
   * between groves. Every tree passes `canPlaceOuterTree` (ring 64–124 m,
   * ≥ 9 m from the terrain edge, dry, slope < 0.75, ≥ 2.2 m from every
   * registered trunk).
   */
  private buildOuterGroves(rng: Rng, worldSeed: number): void {
    const centres = this.outerGroveCentres();
    const outerEars: Array<{ x: number; z: number }> = [];
    for (const grove of centres) {
      let count: number;
      let fill: OuterTreeSpecies | null = null;
      let keralaPlan: OuterTreeSpecies[] = [];
      switch (grove.kind) {
        case 'kerala':
          keralaPlan = ['palm', 'palm', 'palm', 'banana', 'banana', 'areca', 'areca'];
          count = keralaPlan.length;
          break;
        case 'bamboo':
          count = rng.int(5, 6);
          fill = 'bamboo';
          break;
        case 'sakura':
          count = rng.int(7, 10);
          fill = 'sakura';
          break;
        case 'momiji':
          count = rng.int(7, 10);
          fill = 'momiji';
          break;
        case 'pine':
          count = rng.int(7, 10);
          fill = 'pine';
          break;
        case 'ghibli':
          count = rng.int(7, 10);
          fill = 'ghibli';
          break;
      }

      const baseAngle = rng.range(0, Math.PI * 2);
      for (let i = 0; i < count; i++) {
        const species = keralaPlan.length > 0 ? keralaPlan[i]! : fill!;
        for (let attempt = 0; attempt < 48; attempt++) {
          const angle =
            baseAngle +
            (i / count) * Math.PI * 2 +
            (attempt === 0 ? 0 : attempt * 0.9 + rng.range(-0.5, 0.5));
          const radius = rng.range(3, 9);
          const x = grove.x + Math.cos(angle) * radius;
          const z = grove.z + Math.sin(angle) * radius;
          if (!this.canPlaceOuterTree(x, z)) continue;
          // Kerala species stay in the wet band along the riverbank.
          if (
            grove.kind === 'kerala' &&
            Math.abs(x - this.terrain.riverCenterAt(z)) > this.terrain.opts.riverHalfWidth + 23
          ) {
            continue;
          }
          this.addOuterTree(species, x, z, rng);
          break;
        }
      }

      if (grove.kind === 'kerala') {
        const ears = rng.int(4, 6);
        for (let i = 0; i < ears; i++) {
          for (let attempt = 0; attempt < 70; attempt++) {
            const angle = rng.range(0, Math.PI * 2);
            const radius = rng.range(2.5, 10);
            const x = grove.x + Math.cos(angle) * radius;
            const z = grove.z + Math.sin(angle) * radius;
            if (Math.abs(x) >= OUTER_TREE_EDGE || Math.abs(z) >= OUTER_TREE_EDGE) continue;
            const r = Math.hypot(x, z);
            if (r < OUTER_RING_INNER || r > OUTER_RING_OUTER) continue;
            const y = this.terrain.heightAt(x, z);
            if (!isDryLandAt(this.terrain, x, z, y)) continue;
            if (this.terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) continue;
            if (this.trunks.some((t) => Math.hypot(x - t.x, z - t.z) < 2.0)) continue;
            if (outerEars.some((e) => Math.hypot(x - e.x, z - e.z) < 1.5)) continue;
            const clump = createPlant('elephantEar', { worldSeed, x, z });
            clump.position.set(x, y, z);
            clump.rotation.y = rng.range(0, Math.PI * 2);
            clump.userData.outerProp = 'elephantEar';
            this.group.add(clump);
            outerEars.push({ x, z });
            break;
          }
        }
      }
    }

    // Lone sentinel trees in the clearings between groves: seeded positions at
    // least 11 m from every trunk so they read as gap markers rather than grove
    // fill, while still passing every ring, terrain and spacing gate.
    const sentinelSpecies: readonly OuterTreeSpecies[] = ['ghibli', 'pine', 'sakura', 'momiji'];
    let sentinels = 0;
    for (let attempt = 0; attempt < 500 && sentinels < OUTER_SENTINEL_TARGET; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(OUTER_RING_INNER + 6, OUTER_RING_OUTER - 8);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!this.canPlaceOuterTree(x, z)) continue;
      let inGrove = false;
      for (const t of this.trunks) {
        if (Math.hypot(x - t.x, z - t.z) < 11) {
          inGrove = true;
          break;
        }
      }
      if (inGrove) continue;
      this.addOuterTree(rng.pick(sentinelSpecies), x, z, rng, true);
      sentinels++;
    }
  }

  /** Build, seat and register the trunk collider for one outer-ring tree. */
  private addOuterTree(species: OuterTreeSpecies, x: number, z: number, rng: Rng, sentinel = false): void {
    const y = this.terrain.heightAt(x, z);
    const seed = Math.floor(rng.next() * 1_000_000_000);
    let tree: THREE.Group;
    let height: number;
    let radius: number;
    let topFraction: number;
    switch (species) {
      case 'sakura':
        height = rng.range(7.0, 8.4);
        tree = createSakura({ height, canopyRadius: rng.range(1.45, 1.85), seed });
        radius = 0.24;
        topFraction = 1;
        break;
      case 'momiji':
        height = rng.range(4.0, 5.0);
        tree = createMaple({ height, seed });
        radius = 0.22;
        topFraction = 0.85;
        break;
      case 'ghibli':
        height = rng.range(3.8, 5.0);
        tree = createGhibliTree({ height, canopy: height * 0.45, seed });
        radius = 0.26;
        topFraction = 1;
        break;
      case 'pine':
        height = rng.range(7.0, 8.6);
        tree = createPine({ height, layerRadius: height * 0.26, seed });
        radius = 0.24;
        topFraction = 1;
        break;
      case 'palm':
        height = rng.range(8.2, 10.4); // generator clamps into the 7–11 m band
        tree = createCoconutPalm({ height, curvature: rng.range(0.15, 0.85), seed });
        radius = 0.24;
        topFraction = 0.86;
        break;
      case 'areca':
        height = rng.range(6.0, 7.6);
        tree = createAreca({ height, seed });
        radius = 0.2;
        topFraction = 0.75;
        break;
      case 'banana':
        height = rng.range(2.8, 4.2);
        tree = createBanana({ height, seed });
        radius = 0.24;
        topFraction = 0.65;
        break;
      case 'bamboo':
        height = rng.range(9.0, 12.5); // createBamboo clamps to 8–14 m, 5–9 culms
        tree = createBamboo({ stalkHeight: height, seed });
        radius = 0.3;
        topFraction = 0.85;
        break;
    }
    tree.position.set(x, y, z);
    tree.rotation.y = rng.range(0, Math.PI * 2);
    tree.userData.outerRingSpecies = species;
    if (sentinel) tree.userData.outerSentinel = true;
    this.group.add(tree);
    if (species === 'sakura') this.sakuraCentres.push({ x, z, radius: 3.6 });
    this.trunks.push({
      x,
      z,
      radius,
      top: y + height * topFraction,
      species,
      layer: 'outer',
      ...(sentinel ? { sentinel: true } : {}),
    });
  }

  /** ~55 outer bushes and ~45 outer rocks scattered across the ring, clear of trunks. */
  private buildOuterProps(rng: Rng): void {
    const clearOfTrunks = (x: number, z: number): boolean => {
      for (const t of this.trunks) {
        if (Math.hypot(x - t.x, z - t.z) < OUTER_TRUNK_SPACING) return false;
      }
      return true;
    };
    const sample = (): { x: number; z: number; y: number } | null => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const angle = rng.range(0, Math.PI * 2);
        const radius = rng.range(OUTER_SCATTER_INNER, 122);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = this.terrain.heightAt(x, z);
        if (!isDryLandAt(this.terrain, x, z, y)) continue;
        if (this.terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) continue;
        return { x, z, y };
      }
      return null;
    };

    const bushSpots: Array<{ x: number; z: number }> = [];
    const bushColors = ['leafMid', 'leafDark', 'leafLight'] as const;
    for (let attempt = 0; attempt < OUTER_BUSH_TARGET * 8 && bushSpots.length < OUTER_BUSH_TARGET; attempt++) {
      const spot = sample();
      if (!spot || !clearOfTrunks(spot.x, spot.z)) continue;
      if (bushSpots.some((b) => Math.hypot(spot.x - b.x, spot.z - b.z) < 2.2)) continue;
      const bush = createBush({
        seed: Math.floor(rng.next() * 1_000_000_000),
        radius: rng.range(0.55, 0.95),
        color: rng.pick(bushColors),
      });
      bush.position.set(spot.x, spot.y, spot.z);
      bush.rotation.y = rng.range(0, Math.PI * 2);
      bush.userData.outerProp = 'bush';
      this.group.add(bush);
      bushSpots.push({ x: spot.x, z: spot.z });
    }

    const rockSpots: Array<{ x: number; z: number }> = [];
    for (let attempt = 0; attempt < OUTER_ROCK_TARGET * 8 && rockSpots.length < OUTER_ROCK_TARGET; attempt++) {
      const spot = sample();
      if (!spot || !clearOfTrunks(spot.x, spot.z)) continue;
      if (rockSpots.some((r) => Math.hypot(spot.x - r.x, spot.z - r.z) < 1.4)) continue;
      if (bushSpots.some((b) => Math.hypot(spot.x - b.x, spot.z - b.z) < 1.2)) continue;
      const rock = createRock({
        seed: Math.floor(rng.next() * 1_000_000_000),
        radius: rng.range(0.3, 0.85),
      });
      rock.position.set(spot.x, spot.y + 0.08, spot.z);
      rock.rotation.y = rng.range(0, Math.PI * 2);
      rock.userData.outerProp = 'rock';
      this.group.add(rock);
      rockSpots.push({ x: spot.x, z: spot.z });
    }
  }

  /** True near the creek bridge (18,-2), the dock/boat at z=6 or the south river bridge (z=28). */
  private nearBridgeOrDock(x: number, z: number, radius: number): boolean {
    // Village arch bridge over the creek.
    if (Math.hypot(x - 18, z + 2) < radius) return true;
    // Dock on the east riverbank at z=6 and the boat moored beside it.
    const dockZ = 6;
    const riverX = this.terrain.riverCenterAt(dockZ);
    const dockX = riverX + this.terrain.opts.riverHalfWidth + 0.5;
    if (Math.hypot(x - dockX, z - dockZ) < radius + 0.8) return true;
    if (Math.hypot(x - (riverX + 1.5), z - (dockZ + 0.5)) < radius) return true;
    // South river crossing at z=28.
    const southZ = 28;
    if (Math.hypot(x - this.terrain.riverCenterAt(southZ), z - southZ) < radius + 1.1) return true;
    return false;
  }

  /**
   * §9 water-edge flora: one InstancedMesh of riverbank reed clumps and one of
   * floating lily pads (2 draw calls total), hugging the main river and the
   * village creek. Reeds sway on the shared grass-time uniform; lilies sit on
   * the authored waterline heights, clear of the bridge, dock and boat.
   */
  private buildWaterEdgeFlora(): void {
    const worldSeed = this.terrain.opts.seed;
    const rng = new Rng(hashSeed(`${worldSeed}|water-edge-flora`));
    const half = this.terrain.opts.riverHalfWidth;

    type ReedSpot = { x: number; y: number; z: number; scale: number; yaw: number; tint: number };
    type LilySpot = { x: number; y: number; z: number; scale: number; yaw: number; flower: boolean; tint: number };
    const reeds: ReedSpot[] = [];
    const lilies: LilySpot[] = [];

    const addReed = (x: number, z: number, waterY: number, fr: Rng = rng): void => {
      if (this.nearBridgeOrDock(x, z, 3.4)) return;
      if (inHousePadAt(x, z, 0.2)) return;
      const h = this.terrain.heightAt(x, z);
      if (h > waterY + 0.9) return; // too far up the bank to read as a waterline reed
      // Root on the terrain, never sunk deeper than the shallows.
      const y = Math.max(h, waterY - 0.15);
      reeds.push({
        x,
        y,
        z,
        scale: fr.range(0.74, 1.3),
        yaw: fr.range(0, Math.PI * 2),
        tint: fr.range(0.86, 1.06),
      });
    };

    // Main river banks: broken stands along both sides of the playable stretch.
    for (let z = -42; z <= 64; z += 1.05) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.22) continue;
        const clumps = rng.next() < 0.45 ? 2 : 1;
        for (let k = 0; k < clumps; k++) {
          const zz = z + rng.range(-0.4, 0.4);
          const d = half - 0.3 + rng.next() * 1.1; // halfWidth - 0.3 .. + 0.8
          addReed(this.terrain.riverCenterAt(zz) + side * d, zz, RIVER_SURFACE_Y);
        }
      }
    }
    // Village creek edges: tighter, shorter runs hugging the rendered water plane.
    for (let z = -24.5; z <= 20.5; z += 0.8) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.32) continue;
        const zz = z + rng.range(-0.3, 0.3);
        const d = CREEK_WATER_HALF - 0.35 + rng.next() * 1.05; // 3.05 .. 4.10
        addReed(this.terrain.creekCenterAt(zz) + side * d, zz, CREEK_SURFACE_Y);
      }
    }

    const addLily = (x: number, z: number, waterY: number, flowerChance: number, fr: Rng = rng): void => {
      if (this.nearBridgeOrDock(x, z, 3.6)) return;
      lilies.push({
        x,
        y: waterY + 0.07, // pad rides just above the surface; flipped blooms hang below it
        z,
        scale: fr.range(0.72, 1.28),
        yaw: fr.range(0, Math.PI * 2),
        flower: fr.next() < flowerChance,
        tint: fr.range(0.88, 1.05),
      });
    };

    // Main river: loose rafts in the calm band between the deep channel centre
    // and the bank reed line (1.8–5.6 m off the centreline).
    for (let z = -42; z <= 62; z += 1.7) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.52) continue;
        const pads = rng.next() < 0.35 ? 2 : 1;
        const baseD = rng.range(2.1, 5.1);
        const baseZ = z + rng.range(-0.7, 0.7);
        for (let k = 0; k < pads; k++) {
          const zz = baseZ + rng.range(-0.8, 0.8);
          const d = THREE.MathUtils.clamp(baseD + rng.range(-0.5, 0.5), 1.8, 5.6);
          addLily(this.terrain.riverCenterAt(zz) + side * d, zz, RIVER_SURFACE_Y, 0.3);
        }
      }
    }
    // Village creek: a few pads tucked off-centre, clear of the bridge zone.
    for (let z = -22.5; z <= 18.5; z += 1.9) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.5) continue;
        const zz = z + rng.range(-0.6, 0.6);
        const d = rng.range(0.8, 2.4);
        addLily(this.terrain.creekCenterAt(zz) + side * d, zz, CREEK_SURFACE_Y, 0.35);
      }
    }

    // Outer ring river stretches: same broken reed stands and calm-water lily
    // rafts from just beyond the inner reach out to the ±122 m region edge.
    // Appended after the inner loops so every existing reed/lily stays put.
    for (const [zStart, zEnd] of [[-121, -46], [66, 121]] as const) {
      for (let z = zStart; z <= zEnd; z += 1.05) {
        for (const side of [-1, 1]) {
          if (rng.next() < 0.22) continue;
          const clumps = rng.next() < 0.45 ? 2 : 1;
          for (let k = 0; k < clumps; k++) {
            const zz = z + rng.range(-0.4, 0.4);
            const d = half - 0.3 + rng.next() * 1.1; // halfWidth - 0.3 .. + 0.8
            addReed(this.terrain.riverCenterAt(zz) + side * d, zz, RIVER_SURFACE_Y);
          }
        }
      }
    }
    for (const [zStart, zEnd] of [[-121, -45], [65, 121]] as const) {
      for (let z = zStart; z <= zEnd; z += 1.7) {
        for (const side of [-1, 1]) {
          if (rng.next() < 0.52) continue;
          const pads = rng.next() < 0.35 ? 2 : 1;
          const baseD = rng.range(2.1, 5.1);
          const baseZ = z + rng.range(-0.7, 0.7);
          for (let k = 0; k < pads; k++) {
            const zz = baseZ + rng.range(-0.8, 0.8);
            const d = THREE.MathUtils.clamp(baseD + rng.range(-0.5, 0.5), 1.8, 5.6);
            const x = this.terrain.riverCenterAt(zz) + side * d;
            // In the hills the carved channel narrows: only float a pad where the
            // bed is actually below the river surface.
            if (this.terrain.heightAt(x, zz) > RIVER_SURFACE_Y - 0.05) continue;
            addLily(x, zz, RIVER_SURFACE_Y, 0.3);
          }
        }
      }
    }

    // Denser inner water-edge flora, appended after the outer stretches so all
    // existing (and outer-ring tested) placements stay put. Every added reed and
    // lily still lands inside the tested bank band and clear of bridge/dock.
    const extraRng = new Rng(hashSeed(`${worldSeed}|water-edge-extra`));
    // Main river bank reeds in the playable inner reach (z −42..64).
    for (let z = -41.8; z <= 63.2; z += 0.52) {
      for (const side of [-1, 1]) {
        if (extraRng.next() < 0.42) continue;
        const clumps = extraRng.next() < 0.5 ? 2 : 1;
        for (let k = 0; k < clumps; k++) {
          const zz = z + extraRng.range(-0.22, 0.22);
          const d = half - 0.28 + extraRng.next() * 1.0; // half−0.28 .. half+0.72
          addReed(this.terrain.riverCenterAt(zz) + side * d, zz, RIVER_SURFACE_Y, extraRng);
        }
      }
    }
    // Creek edges in the village (kept strictly inside the tested z/d bands).
    for (let z = -24.2; z <= 20.2; z += 0.42) {
      for (const side of [-1, 1]) {
        if (extraRng.next() < 0.48) continue;
        const zz = z + extraRng.range(-0.25, 0.25);
        if (zz < -24.5 || zz > 20.5) continue;
        const d = 3.07 + extraRng.next() * 1.0; // 3.07 .. 4.07
        addReed(this.terrain.creekCenterAt(zz) + side * d, zz, CREEK_SURFACE_Y, extraRng);
      }
    }
    // Main river lily rafts, denser between the bank reeds and the deep channel.
    for (let z = -41; z <= 61; z += 0.95) {
      for (const side of [-1, 1]) {
        if (extraRng.next() < 0.42) continue;
        const pads = extraRng.next() < 0.4 ? 2 : 1;
        const baseD = extraRng.range(2.0, 5.2);
        const baseZ = z + extraRng.range(-0.45, 0.45);
        for (let k = 0; k < pads; k++) {
          const zz = baseZ + extraRng.range(-0.45, 0.45);
          const d = THREE.MathUtils.clamp(baseD + extraRng.range(-0.45, 0.45), 1.8, 5.6);
          addLily(this.terrain.riverCenterAt(zz) + side * d, zz, RIVER_SURFACE_Y, 0.34, extraRng);
        }
      }
    }
    // Village creek lily pads, clumped in the quiet corners.
    for (let z = -21.8; z <= 17.8; z += 0.9) {
      for (const side of [-1, 1]) {
        if (extraRng.next() < 0.45) continue;
        const zz = z + extraRng.range(-0.4, 0.4);
        if (zz < -23.5 || zz > 19.5) continue;
        const d = 0.84 + extraRng.next() * 1.52; // 0.84 .. 2.36
        addLily(this.terrain.creekCenterAt(zz) + side * d, zz, CREEK_SURFACE_Y, 0.34, extraRng);
      }
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (reeds.length > 0) {
      const reedMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.9,
        metalness: 0,
      });
      // Same wind-injection pattern as the grass material (spec §8.4), sharing
      // the grassTime uniform advanced in update(). Own cache key so the shader
      // never collides with the meadow grass.
      reedMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.grassTime;
        shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float reedSway = sin(uTime * 1.5 + instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 0.6) * 0.1 * position.y;
           transformed.x += reedSway;
           transformed.z += reedSway * 0.45;`,
        );
      };
      reedMat.customProgramCacheKey = () => 'reed-wind';
      this.ownedMaterials.push(reedMat);

      const reedMesh = new THREE.InstancedMesh(createReedClumpGeometry(worldSeed + 31), reedMat, reeds.length);
      reedMesh.name = 'instanced-reeds';
      reedMesh.castShadow = true;
      for (let i = 0; i < reeds.length; i++) {
        const r = reeds[i]!;
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, r.yaw, 0);
        dummy.scale.set(r.scale * 0.95, r.scale, r.scale * 0.95);
        dummy.updateMatrix();
        reedMesh.setMatrixAt(i, dummy.matrix);
        color.setScalar(r.tint);
        reedMesh.setColorAt(i, color);
      }
      reedMesh.instanceMatrix.needsUpdate = true;
      if (reedMesh.instanceColor) reedMesh.instanceColor.needsUpdate = true;
      this.instancedMeshes.push(reedMesh);
      this.group.add(reedMesh);
    }

    if (lilies.length > 0) {
      const lilyMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.72,
        metalness: 0,
        // Flowerless pads are flipped upside down (see below), so both faces render.
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.push(lilyMat);

      const lilyMesh = new THREE.InstancedMesh(createLilyPadGeometry(worldSeed + 53), lilyMat, lilies.length);
      lilyMesh.name = 'instanced-lily-pads';
      lilyMesh.receiveShadow = true;
      for (let i = 0; i < lilies.length; i++) {
        const l = lilies[i]!;
        dummy.position.set(l.x, l.y, l.z);
        // A "few" pads bloom: flowerless pads are rotated π about X, which keeps
        // the flat disc facing the sky (DoubleSide) and swings the bloom under
        // the opaque pad and below the waterline — both variants in one draw.
        dummy.rotation.set(l.flower ? 0 : Math.PI, l.flower ? l.yaw : 0, 0);
        dummy.scale.set(l.scale, l.scale, l.scale);
        dummy.updateMatrix();
        lilyMesh.setMatrixAt(i, dummy.matrix);
        color.setScalar(l.tint);
        lilyMesh.setColorAt(i, color);
      }
      lilyMesh.instanceMatrix.needsUpdate = true;
      if (lilyMesh.instanceColor) lilyMesh.instanceColor.needsUpdate = true;
      this.instancedMeshes.push(lilyMesh);
      this.group.add(lilyMesh);
    }
  }

  /** Efficient GPU Instanced grass clusters across meadows */
  private buildInstancedGrass(rng: Rng, count: number): void {
    // 5-blade grass cluster geometry with vertex coloring
    const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
    const colors = [new THREE.Color(0x6b8e3d), new THREE.Color(0x789b46), new THREE.Color(0x587a30)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const r = 0.08 + rng.next() * 0.08;
      const h = 0.22 + rng.next() * 0.22;
      // Open-ended 3-sided cones: 3 triangles per blade (15 tris per tuft),
      // half the cost of the old closed cones so 6800 inner tufts stay cheap.
      const blade = openCone(0.028, h, 3);
      transform(blade, { rotZ: rng.range(-0.35, 0.35), x: Math.cos(a) * r, z: Math.sin(a) * r });
      parts.push({ geometry: blade, color: colors[i % colors.length]! });
    }
    const tuftGeo = mergeColored(parts);

    // Dedicated material so the wind injection never touches the shared
    // vertex-color material used by flowers/other props (spec §8.4).
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassTime;
      shader.uniforms.uGuidingWind = this.guidingWind;
      shader.vertexShader = `uniform float uTime;\nuniform vec2 uGuidingWind;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.8 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.5) * 0.2 * position.y;
         transformed.x += sway + uGuidingWind.x * position.y * 0.35;
         transformed.z += sway * 0.5 + uGuidingWind.y * position.y * 0.35;`,
      );
    };
    mat.customProgramCacheKey = () => 'grass-wind';
    this.ownedMaterials.push(mat);
    this.grassSwayMaterial = mat;

    // Only plant where the terrain splat says "grass" and above water —
    // never on the dirt road or in the stream (spec §8.4).
    const candidates = this.terrain.scatter(rng, Math.round(count * 1.6), 3, 58, true);
    const points = candidates
      .filter((p) => isDryLandAt(this.terrain, p.x, p.z, p.y) && this.terrain.roadWeightAt(p.x, p.z) > 0.65)
      .slice(0, count);
    const basePointCount = points.length;

    // Outer ring ground cover: append ~10000 extra tufts into the same
    // InstancedMesh: general ring coverage, denser clumps around every outer
    // grove centre, and a thick fringe along the outer river banks. Its own
    // Rng keeps the inner grass, the main rng stream and later placements
    // untouched. Every candidate stays dry, out of water and on slope < 0.55.
    const worldSeed = this.terrain.opts.seed;
    const outerRng = new Rng(hashSeed(`${worldSeed}|outer-grass`));
    const outerGrassOk = (p: { x: number; y: number; z: number }): boolean => {
      if (Math.abs(p.x) >= OUTER_PROP_EDGE || Math.abs(p.z) >= OUTER_PROP_EDGE) return false;
      const r = Math.hypot(p.x, p.z);
      if (r < OUTER_SCATTER_INNER || r > OUTER_SCATTER_OUTER) return false;
      if (!isDryLandAt(this.terrain, p.x, p.z, p.y)) return false;
      return this.terrain.slopeAt(p.x, p.z) < OUTER_SLOPE_COVER;
    };
    let outerGrass = 0;

    // 1) General ring coverage (~60%).
    const generalTarget = Math.round(OUTER_GRASS_TARGET * 0.6);
    const generalCandidates = this.terrain.scatter(
      outerRng,
      generalTarget * 2,
      OUTER_SCATTER_INNER,
      OUTER_SCATTER_OUTER,
      true,
    );
    for (const p of generalCandidates) {
      if (outerGrass >= generalTarget) break;
      if (!outerGrassOk(p)) continue;
      points.push(p);
      outerGrass++;
    }

    // 2) Lush clumps around the outer grove centres (~26%), dense near the centre.
    const groveTarget = Math.round(OUTER_GRASS_TARGET * 0.26);
    const centres = this.outerGroveCentres();
    if (centres.length > 0) {
      const perGrove = Math.ceil(groveTarget / centres.length);
      const groveEnd = generalTarget + groveTarget;
      for (const centre of centres) {
        let placedHere = 0;
        for (let attempt = 0; attempt < perGrove * 5 && placedHere < perGrove && outerGrass < groveEnd; attempt++) {
          const angle = outerRng.range(0, Math.PI * 2);
          const radius = 14 * Math.sqrt(outerRng.next()); // dense at centre, up to 14 m
          const x = centre.x + Math.cos(angle) * radius;
          const z = centre.z + Math.sin(angle) * radius;
          const p = { x, y: this.terrain.heightAt(x, z), z };
          if (!outerGrassOk(p)) continue;
          points.push(p);
          outerGrass++;
          placedHere++;
        }
      }
    }

    // 3) Riverbank fringe: thick grass on both banks of the outer river (~14%
    // plus any shortfall from the grove clumps).
    for (let attempt = 0; attempt < 12000 && outerGrass < OUTER_GRASS_TARGET; attempt++) {
      const z = (outerRng.chance(0.5) ? 1 : -1) * outerRng.range(64, 121);
      const side = outerRng.chance(0.5) ? 1 : -1;
      const x = this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + outerRng.range(0.8, 6.5));
      const p = { x, y: this.terrain.heightAt(x, z), z };
      if (!outerGrassOk(p)) continue;
      points.push(p);
      outerGrass++;
    }
    if (outerGrass < OUTER_GRASS_TARGET) {
      const rest = OUTER_GRASS_TARGET - outerGrass;
      const topUp = this.terrain.scatter(outerRng, rest * 3 + 80, OUTER_SCATTER_INNER, OUTER_SCATTER_OUTER, true);
      for (const p of topUp) {
        if (outerGrass >= OUTER_GRASS_TARGET) break;
        if (!outerGrassOk(p)) continue;
        points.push(p);
        outerGrass++;
      }
    }

    // Denser inner meadow: append extra tufts (up to INNER_GRASS_TARGET) from
    // their own seeded stream, strictly inside r < 58 m so the tested outer-ring
    // count (r >= 60) stays exactly OUTER_GRASS_TARGET. Concentrated on meadow,
    // inner river banks, path verges, house edges and the vista framing ring.
    const extraStart = points.length;
    const extraRng = new Rng(hashSeed(`${worldSeed}|inner-grass-dense`));
    const extraTarget = Math.max(0, INNER_GRASS_TARGET - basePointCount);
    const innerOk = (x: number, z: number, y: number): boolean => {
      if (Math.hypot(x, z) >= INNER_UNDERSTORY_RADIUS) return false;
      if (!isDryLandAt(this.terrain, x, z, y)) return false;
      if (this.terrain.roadWeightAt(x, z) <= 0.65) return false;
      if (inHousePadAt(x, z, 0.25)) return false;
      if (this.terrain.slopeAt(x, z) >= 0.6) return false;
      if (this.inVistaClearing(x, z, 2.4)) return false;
      return true;
    };
    let extraGrass = 0;

    // 1) General inner meadow (~50%).
    const generalExtraTarget = Math.round(extraTarget * 0.5);
    for (const p of this.terrain.scatter(extraRng, generalExtraTarget * 2 + 80, 3, 57.5, true)) {
      if (extraGrass >= generalExtraTarget) break;
      if (!innerOk(p.x, p.z, p.y)) continue;
      points.push(p);
      extraGrass++;
    }

    // 2) Inner riverbank fringe (~22%).
    const riverExtraTarget = Math.round(extraTarget * 0.22);
    const riverStart = extraGrass;
    for (let attempt = 0; attempt < 6000 && extraGrass - riverStart < riverExtraTarget; attempt++) {
      const z = extraRng.range(-48, 50);
      const side = extraRng.chance(0.5) ? 1 : -1;
      const x = this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + extraRng.range(0.8, 6.5));
      const y = this.terrain.heightAt(x, z);
      if (!innerOk(x, z, y)) continue;
      points.push({ x, y, z });
      extraGrass++;
    }

    // 3) Path verges, house borders and the vista framing ring (~18% + top-up).
    const edgeExtraTarget = Math.round(extraTarget * 0.18);
    const edgeStart = extraGrass;
    for (const p of this.roadEdgePoints(extraRng, 240, 1.4, 4.5)) {
      if (extraGrass - edgeStart >= edgeExtraTarget) break;
      if (!innerOk(p.x, p.z, p.y)) continue;
      points.push(p);
      extraGrass++;
    }
    for (const pad of HOUSE_PADS) {
      if (extraGrass - edgeStart >= edgeExtraTarget) break;
      for (let k = 0; k < 5 && extraGrass - edgeStart < edgeExtraTarget; k++) {
        const a = extraRng.range(0, Math.PI * 2);
        const px = pad.x + Math.cos(a) * (pad.rx + extraRng.range(0.4, 1.9));
        const pz = pad.z + Math.sin(a) * (pad.rz + extraRng.range(0.4, 1.9));
        const py = this.terrain.heightAt(px, pz);
        if (!innerOk(px, pz, py)) continue;
        points.push({ x: px, y: py, z: pz });
        extraGrass++;
      }
    }
    // Framing tufts around the bench/campfire vista (outside the 2.4 m clearing).
    for (let i = 0; i < 90 && extraGrass - edgeStart < edgeExtraTarget; i++) {
      const c = extraRng.chance(0.5) ? { x: 8.5, z: -1 } : { x: 6, z: -2 };
      const a = extraRng.range(0, Math.PI * 2);
      const r = extraRng.range(2.9, 8.5);
      const px = c.x + Math.cos(a) * r;
      const pz = c.z + Math.sin(a) * r;
      const py = this.terrain.heightAt(px, pz);
      if (!innerOk(px, pz, py)) continue;
      points.push({ x: px, y: py, z: pz });
      extraGrass++;
    }
    // 4) Top-up to the inner target.
    if (extraGrass < extraTarget) {
      const topUp = this.terrain.scatter(extraRng, (extraTarget - extraGrass) * 3 + 120, 3, 57.5, true);
      for (const p of topUp) {
        if (extraGrass >= extraTarget) break;
        if (!innerOk(p.x, p.z, p.y)) continue;
        points.push(p);
        extraGrass++;
      }
    }

    const instancedGrass = new THREE.InstancedMesh(tuftGeo, mat, points.length);
    instancedGrass.name = 'instanced-grass';
    instancedGrass.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const outerEnd = extraStart;
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      // Inner base tufts keep the main rng draws, outer tufts draw from
      // outerRng, and the dense inner extra tufts draw from extraRng.
      const isExtra = i >= outerEnd;
      const pr = i < basePointCount ? rng : isExtra ? extraRng : outerRng;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = pr.range(0, Math.PI * 2);
      if (isExtra) {
        const s = 0.62 + pr.next() * 0.62;
        dummy.scale.set(s, s * (0.76 + pr.next() * 0.58), s);
      } else {
        const s = 0.65 + pr.next() * 0.45;
        dummy.scale.set(s, s * (0.8 + pr.next() * 0.4), s);
      }
      dummy.updateMatrix();
      instancedGrass.setMatrixAt(i, dummy.matrix);
      // Deterministic per-instance tint: sunlit olive to cool deep green.
      const h1 = scatterHash(p.x, p.z, 11);
      const h2 = scatterHash(p.x, p.z, 23);
      tint.setRGB(0.86 + h1 * 0.26, 0.88 + h2 * 0.22, 0.82 + h1 * 0.16);
      instancedGrass.setColorAt(i, tint);
    }
    instancedGrass.instanceMatrix.needsUpdate = true;
    if (instancedGrass.instanceColor) instancedGrass.instanceColor.needsUpdate = true;
    this.instancedMeshes.push(instancedGrass);
    this.group.add(instancedGrass);

    // Verge tufts along the road edges: the ragged grass/dirt boundary is
    // where a lane reads as trodden rather than painted.
    const vergePoints = this.roadEdgePoints(rng, 220, 2.1, 3.3).filter(
      (p) => isDryLandAt(this.terrain, p.x, p.z, p.y) && !this.inHousePad(p.x, p.z)
        && this.terrain.roadWeightAt(p.x, p.z) > 0.12,
    );
    const vergeGrass = new THREE.InstancedMesh(tuftGeo, mat, vergePoints.length);
    vergeGrass.name = 'instanced-grass-verge';
    vergeGrass.receiveShadow = true;
    for (let i = 0; i < vergePoints.length; i++) {
      const p = vergePoints[i]!;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      const s = 0.55 + rng.next() * 0.45;
      dummy.scale.set(s, s * (0.8 + rng.next() * 0.4), s);
      dummy.updateMatrix();
      vergeGrass.setMatrixAt(i, dummy.matrix);
    }
    vergeGrass.instanceMatrix.needsUpdate = true;
    this.instancedMeshes.push(vergeGrass);
    this.group.add(vergeGrass);

    // Stepping stones edging the lanes, instanced in one draw.
    this.buildPathStones(rng);
  }

  /** Points offset perpendicular from both road curves, seated on the terrain. */
  private roadEdgePoints(rng: Rng, samplesPerCurve: number, offsetMin: number, offsetMax: number) {
    const points: Array<{ x: number; y: number; z: number }> = [];
    const p = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    for (const curve of [this.terrain.mainRoad, this.terrain.branchRoad]) {
      for (let i = 0; i <= samplesPerCurve; i++) {
        const t = i / samplesPerCurve;
        curve.getPoint(t, p);
        curve.getPoint(Math.min(1, t + 0.01), ahead);
        let dx = ahead.x - p.x;
        let dz = ahead.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const off = rng.range(offsetMin, offsetMax) * (rng.chance(0.5) ? 1 : -1);
        const x = p.x - dz * off;
        const z = p.z + dx * off;
        points.push({ x, y: this.terrain.heightAt(x, z), z });
      }
    }
    return points;
  }

  /** Flattened stones scattered along the road edges (one InstancedMesh). */
  private buildPathStones(rng: Rng): void {
    const points = this.roadEdgePoints(rng, 300, 2.5, 3.0).filter(
      (p) => rng.next() > 0.3 && isDryLandAt(this.terrain, p.x, p.z, p.y) && !this.inHousePad(p.x, p.z),
    );
    const geo = blob(0.3, 0.65, 5);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
    this.ownedMaterials.push(mat);
    const stones = new THREE.InstancedMesh(geo, mat, points.length);
    stones.name = 'path-stones';
    stones.receiveShadow = true;
    stones.castShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const s = rng.range(0.5, 1.1);
      dummy.position.set(p.x, p.y + 0.3 * 0.65 * s * 0.55, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      dummy.scale.set(s, s * 0.55, s * rng.range(0.7, 1.2));
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.09, rng.range(0.04, 0.12), rng.range(0.28, 0.45));
      stones.setColorAt(i, color);
    }
    stones.instanceMatrix.needsUpdate = true;
    if (stones.instanceColor) stones.instanceColor.needsUpdate = true;
    this.instancedMeshes.push(stones);
    this.group.add(stones);
  }

  /** Efficient GPU Instanced wildflowers across countryside */
  private buildInstancedFlowers(rng: Rng, count: number): void {
    // 4-flower cluster geometry: pink, sun-yellow, cream and lavender heads on
    // open-cone stems (3 tris per stem) for a fuller, more varied flower bed.
    const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
    const stemColor = new THREE.Color(0x568c3a);
    const petalColors = [
      new THREE.Color(0xf2a0c0),
      new THREE.Color(0xf6db58),
      new THREE.Color(0xffffff),
      new THREE.Color(0xc7a6e8),
    ];
    const geoRng = new Rng(0x51a7e5);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + geoRng.range(-0.25, 0.25);
      const r = 0.08 + geoRng.range(0, 0.06);
      const h = 0.15 + i * 0.03 + geoRng.range(-0.012, 0.02);
      const stem = openCone(0.016, h, 3);
      transform(stem, { x: Math.cos(a) * r, z: Math.sin(a) * r });
      parts.push({ geometry: stem, color: stemColor });

      const flowerHead = blob(0.048 + geoRng.range(-0.006, 0.008), 0.62, 4);
      transform(flowerHead, { x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
      parts.push({ geometry: flowerHead, color: petalColors[i]! });
    }
    const flowerGeo = mergeColored(parts);
    const mat = vertexColorMaterial();

    // Scatter across the meadows (never on dirt roads, water beds, or bridges),
    // then reinforce planted verge borders around village paths.
    const rawScatter = this.terrain.scatter(rng, Math.round(count * 0.9), 4, 52, true);
    const points = rawScatter
      .filter((p) => isDryLandAt(this.terrain, p.x, p.z, p.y) && this.terrain.roadWeightAt(p.x, p.z) > 0.65)
      .slice(0, Math.round(count * 0.55));
    const patches = [
      { x: 8.5, z: -1 },
      { x: 13, z: -6 },
      { x: 23.5, z: -10 },
      { x: 12, z: -16 },
      { x: 18, z: 6 },
      // Roadside beds along the bridge -> village thoroughfare.
      { x: 3.5, z: 3.6 },
      { x: 6.5, z: 5.6 },
      { x: 9.5, z: 8.2 },
      { x: 13, z: 8.0 },
      { x: 14.5, z: 4.4 },
      { x: 14.5, z: -6.5 },
      { x: 11.5, z: -12 },
      { x: 10.5, z: 2.5 },
      { x: 5.5, z: -4 },
    ];
    const perPatch = Math.round((count * 0.45) / patches.length);
    for (const patch of patches) {
      for (let i = 0; i < perPatch; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(0.6, 2.4);
        const px = patch.x + Math.cos(a) * r;
        const pz = patch.z + Math.sin(a) * r;
        const py = this.terrain.heightAt(px, pz);
        if (isDryLandAt(this.terrain, px, pz, py) && this.terrain.roadWeightAt(px, pz) > 0.48 && Math.hypot(px - 18, pz + 2) > 4.2) {
          points.push({ x: px, y: py, z: pz });
        }
      }
    }
    const baseFlowerCount = points.length;

    // Outer ring wildflowers: ~20 seeded meadow-patch centres in the ring,
    // clustered around each, topped up by a general ring scatter to ~960 extra
    // blooms in the same InstancedMesh. Forked Rng: inner flowers stay put.
    const outerRng = new Rng(hashSeed(`${this.terrain.opts.seed}|outer-flowers`));
    const outerPatches: Array<{ x: number; z: number }> = [];
    for (let attempt = 0; attempt < 420 && outerPatches.length < OUTER_FLOWER_PATCHES; attempt++) {
      const a = outerRng.range(0, Math.PI * 2);
      const r = outerRng.range(OUTER_RING_INNER + 4, 118);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) >= OUTER_PROP_EDGE || Math.abs(z) >= OUTER_PROP_EDGE) continue;
      const y = this.terrain.heightAt(x, z);
      if (!isDryLandAt(this.terrain, x, z, y)) continue;
      if (this.terrain.slopeAt(x, z) >= OUTER_SLOPE_COVER) continue;
      if (outerPatches.some((p) => Math.hypot(x - p.x, z - p.z) < 14)) continue;
      outerPatches.push({ x, z });
    }
    const perOuterPatch = Math.floor((OUTER_FLOWER_TARGET * 0.66) / Math.max(1, outerPatches.length));
    let outerFlowers = 0;
    for (const patch of outerPatches) {
      let placedHere = 0;
      for (let attempt = 0; attempt < perOuterPatch * 6 && placedHere < perOuterPatch; attempt++) {
        const a = outerRng.range(0, Math.PI * 2);
        const r = 6 * Math.sqrt(outerRng.next()); // clustered, up to 6 m from the centre
        const px = patch.x + Math.cos(a) * r;
        const pz = patch.z + Math.sin(a) * r;
        if (Math.abs(px) >= OUTER_PROP_EDGE || Math.abs(pz) >= OUTER_PROP_EDGE) continue;
        const py = this.terrain.heightAt(px, pz);
        if (!isDryLandAt(this.terrain, px, pz, py)) continue;
        if (this.terrain.slopeAt(px, pz) >= OUTER_SLOPE_COVER) continue;
        points.push({ x: px, y: py, z: pz });
        outerFlowers++;
        placedHere++;
      }
    }
    const outerNeeded = Math.max(0, OUTER_FLOWER_TARGET - outerFlowers);
    if (outerNeeded > 0) {
      const outerScatter = this.terrain.scatter(
        outerRng,
        outerNeeded * 3 + 60,
        OUTER_SCATTER_INNER,
        OUTER_SCATTER_OUTER,
        true,
      );
      for (const p of outerScatter) {
        if (outerFlowers >= OUTER_FLOWER_TARGET) break;
        if (Math.abs(p.x) >= OUTER_PROP_EDGE || Math.abs(p.z) >= OUTER_PROP_EDGE) continue;
        if (!isDryLandAt(this.terrain, p.x, p.z, p.y)) continue;
        if (this.terrain.slopeAt(p.x, p.z) >= OUTER_SLOPE_COVER) continue;
        points.push(p);
        outerFlowers++;
      }
    }

    // Denser inner wildflower beds, appended from their own seeded stream:
    // colourful borders around every house pad, the shrine/torii approach, the
    // garden/street, the bench vista framing ring and riverbank drifts. Every
    // point stays inside r < 58 m so the tested outer-ring count stays exactly
    // OUTER_FLOWER_TARGET.
    const outerFlowerEnd = points.length;
    const extraRng = new Rng(hashSeed(`${this.terrain.opts.seed}|inner-flowers-dense`));
    const extraOk = (x: number, z: number, y: number): boolean => {
      if (Math.hypot(x, z) >= INNER_UNDERSTORY_RADIUS) return false;
      if (!isDryLandAt(this.terrain, x, z, y)) return false;
      if (this.terrain.roadWeightAt(x, z) <= 0.48) return false;
      if (inHousePadAt(x, z, 0.25)) return false;
      if (Math.hypot(x - 18, z + 2) <= 4.2) return false;
      if (this.terrain.slopeAt(x, z) >= 0.58) return false;
      if (this.inVistaClearing(x, z, 2.1)) return false;
      return true;
    };
    const pushExtraFlower = (x: number, z: number): boolean => {
      const y = this.terrain.heightAt(x, z);
      if (!extraOk(x, z, y)) return false;
      points.push({ x, y, z });
      return true;
    };
    const bedSites: Array<{ x: number; z: number; r: number; n: number }> = [];
    const addBed = (x: number, z: number, r: number, n: number): void => {
      bedSites.push({ x, z, r, n });
    };
    for (const pad of HOUSE_PADS) {
      addBed(pad.x + pad.rx + 1.1, pad.z, 1.6, 8);
      addBed(pad.x - pad.rx - 1.1, pad.z, 1.6, 8);
      addBed(pad.x, pad.z + pad.rz + 1.0, 1.5, 7);
      addBed(pad.x, pad.z - pad.rz - 1.0, 1.5, 7);
    }
    // Shrine garden and torii approach.
    addBed(-2, -41, 2.6, 12);
    addBed(-4, -38, 2.0, 9);
    addBed(2, -38, 2.0, 9);
    addBed(-15, -36, 2.2, 9);
    addBed(4, -44, 2.2, 9);
    // Garden, village street and bridge thoroughfare.
    addBed(8.5, 2.4, 1.8, 8);
    addBed(8.5, -4.2, 1.8, 8);
    addBed(12, -1, 1.7, 8);
    addBed(16, -9, 1.8, 8);
    addBed(5.5, 8.5, 1.8, 8);
    // Foreground framing beds around the bench/campfire vista.
    addBed(4.2, -5.2, 2.0, 9);
    addBed(12.4, -4.4, 2.0, 9);
    addBed(13.2, 1.6, 1.8, 8);
    addBed(2.2, 2.8, 1.9, 8);
    addBed(9.6, -8.6, 2.0, 9);
    addBed(0.4, -2.2, 1.8, 8);
    // Riverbank drifts along the playable inner stretch.
    for (let z = -40; z <= 56; z += 10) {
      for (const side of [-1, 1]) {
        const cx = this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + 2.6);
        addBed(cx, z, 2.2, 5);
      }
    }
    for (const site of bedSites) {
      for (let i = 0; i < site.n; i++) {
        const a = extraRng.range(0, Math.PI * 2);
        const rr = site.r * Math.sqrt(extraRng.next());
        pushExtraFlower(site.x + Math.cos(a) * rr, site.z + Math.sin(a) * rr);
      }
    }
    for (const p of this.terrain.scatter(extraRng, 260, 3, 57.5, true)) {
      if (points.length - outerFlowerEnd >= 380) break;
      if (!extraOk(p.x, p.z, p.y)) continue;
      points.push(p);
    }

    const instancedFlowers = new THREE.InstancedMesh(flowerGeo, mat, points.length);
    instancedFlowers.name = 'instanced-flowers';
    instancedFlowers.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      // Inner base flowers keep the main rng draws, outer flowers draw from
      // outerRng, dense inner extra flowers draw from extraRng.
      const isExtra = i >= outerFlowerEnd;
      const pr = i < baseFlowerCount ? rng : isExtra ? extraRng : outerRng;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = pr.range(0, Math.PI * 2);
      const s = isExtra ? 0.72 + pr.next() * 0.5 : 0.7 + pr.next() * 0.35;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      instancedFlowers.setMatrixAt(i, dummy.matrix);
      const h1 = scatterHash(p.x, p.z, 41);
      const h2 = scatterHash(p.x, p.z, 67);
      tint.setRGB(0.9 + h1 * 0.18, 0.9 + h2 * 0.16, 0.9 + (1 - h1) * 0.14);
      instancedFlowers.setColorAt(i, tint);
    }
    instancedFlowers.instanceMatrix.needsUpdate = true;
    if (instancedFlowers.instanceColor) instancedFlowers.instanceColor.needsUpdate = true;
    this.instancedMeshes.push(instancedFlowers);
    this.group.add(instancedFlowers);
  }

  /** Scatter fallen sakura petals on the grass beneath cherry trees */
  private buildSakuraPetalCarpet(rng: Rng, cx: number, cz: number, count: number): void {
    // Keeps the original three rng draws per petal so every later placement in
    // build() stays identical; placements are accumulated into one instanced mesh.
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.4, 3.8);
      const px = cx + Math.cos(a) * r;
      const pz = cz + Math.sin(a) * r;
      const yaw = rng.range(0, Math.PI * 2);
      this.pushPetalSpot(px, pz, yaw, 0.75 + scatterHash(px, pz, 3) * 0.7);
    }
  }

  /** Record one fallen petal if the ground is dry land (no rng draws). */
  private pushPetalSpot(px: number, pz: number, yaw: number, scale: number): void {
    if (!isDryLandAt(this.terrain, px, pz) || inHousePadAt(px, pz, 0.15)) return;
    this.petalSpots.push({
      x: px,
      y: this.terrain.heightAt(px, pz) + 0.015,
      z: pz,
      yaw,
      scale,
      tint: scatterHash(px, pz, 3),
      warm: scatterHash(px, pz, 19),
    });
  }

  /**
   * One InstancedMesh of fallen petals: dense drifts under every sakura, extra
   * scatter along the village lanes and riverbank paths. Own seeded stream.
   */
  private finalizeSakuraPetals(): void {
    const worldSeed = this.terrain.opts.seed;
    const half = this.terrain.opts.riverHalfWidth;
    const rng = new Rng(hashSeed(`${worldSeed}|petal-carpet-extra`));

    // Extra drifts beneath every registered sakura canopy.
    for (const c of this.sakuraCentres) {
      const n = c.radius > 3.5 ? 10 : 6;
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, Math.PI * 2);
        const rr = c.radius * Math.sqrt(rng.next());
        this.pushPetalSpot(
          c.x + Math.cos(a) * rr,
          c.z + Math.sin(a) * rr,
          rng.range(0, Math.PI * 2),
          0.76 + rng.next() * 0.68,
        );
      }
    }

    // Petals blown along the village lanes (centre and verges).
    const p = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    for (const curve of [this.terrain.mainRoad, this.terrain.branchRoad]) {
      for (let i = 0; i <= 70; i++) {
        const t = i / 150;
        curve.getPoint(t, p);
        curve.getPoint(Math.min(1, t + 0.01), ahead);
        let dx = ahead.x - p.x;
        let dz = ahead.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        for (let k = 0; k < 1; k++) {
          const off = rng.range(-2.8, 2.8);
          const along = rng.range(-0.8, 0.8);
          const x = p.x - dz * off + dx * along;
          const z = p.z + dx * off + dz * along;
          if (Math.hypot(x, z) > INNER_UNDERSTORY_RADIUS) continue;
          this.pushPetalSpot(x, z, rng.range(0, Math.PI * 2), 0.72 + rng.next() * 0.6);
        }
      }
    }

    // Wind-blown drifts on the dry shelf along the inner riverbank.
    for (let z = -40; z <= 52; z += 5.0) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.55) continue;
        const x = this.terrain.riverCenterAt(z) + side * (half + rng.range(0.7, 4.2));
        this.pushPetalSpot(x, z + rng.range(-1.2, 1.2), rng.range(0, Math.PI * 2), 0.7 + rng.next() * 0.6);
      }
    }

    if (this.petalSpots.length === 0) return;
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(petalMat);

    const mesh = new THREE.InstancedMesh(createPetalGeometry(), petalMat, this.petalSpots.length);
    mesh.name = 'instanced-petals';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < this.petalSpots.length; i++) {
      const s = this.petalSpots[i]!;
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set((s.tint - 0.5) * 0.3, s.yaw, (s.warm - 0.5) * 0.3);
      dummy.scale.set(s.scale, 1, s.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // Pink → cream blossom variation rides instanceColor.
      color.setHSL(0.94 + s.warm * 0.045, 0.4 + s.tint * 0.28, 0.8 + s.warm * 0.12);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.instancedMeshes.push(mesh);
    this.group.add(mesh);
  }

  /**
   * Dense low understory drawn from its own seeded stream so every placement
   * above (and every trunk collider) stays untouched: instanced ferns, tall
   * grass clumps, flowering shrubs, mossy rocks, plus extra elephant-ear and
   * banana accents along riverbanks and house edges.
   */
  private buildLushUnderstory(): void {
    const worldSeed = this.terrain.opts.seed;
    const rng = new Rng(hashSeed(`${worldSeed}|lush-understory`));
    const half = this.terrain.opts.riverHalfWidth;
    const R = INNER_UNDERSTORY_RADIUS;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    const dry = (x: number, z: number, y: number): boolean =>
      Math.hypot(x, z) < R &&
      isDryLandAt(this.terrain, x, z, y) &&
      !inHousePadAt(x, z, 0.25) &&
      !this.nearBridgeOrDock(x, z, 4.0) &&
      this.terrain.slopeAt(x, z) < 0.58;

    const clearOfTrunks = (x: number, z: number, gap: number): boolean => {
      for (const t of this.trunks) {
        if (Math.hypot(x - t.x, z - t.z) < gap) return false;
      }
      return true;
    };

    type Spot = { x: number; y: number; z: number; scale: number; yaw: number };
    const buildInstanced = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      spots: Spot[],
      opts: { castShadow?: boolean; tintSalt?: number } = {},
    ): void => {
      if (spots.length === 0) {
        geometry.dispose();
        return;
      }
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      mesh.name = name;
      mesh.castShadow = opts.castShadow ?? false;
      mesh.receiveShadow = true;
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i]!;
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(s.scale, s.scale, s.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (opts.tintSalt !== undefined) {
          const h1 = scatterHash(s.x, s.z, opts.tintSalt);
          const h2 = scatterHash(s.x, s.z, opts.tintSalt + 13);
          tint.setRGB(0.86 + h1 * 0.24, 0.9 + h2 * 0.18, 0.84 + h1 * 0.16);
          mesh.setColorAt(i, tint);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.instancedMeshes.push(mesh);
      this.group.add(mesh);
    };

    // --- Ferns: shady riverbanks, house borders, path verges and meadow edges.
    const fernSpots: Spot[] = [];
    const fernOk = (x: number, z: number, y: number): boolean =>
      dry(x, z, y) && this.terrain.roadWeightAt(x, z) > 0.56 && !this.inVistaClearing(x, z, 2.6);
    const addFern = (x: number, z: number): void => {
      if (fernSpots.length >= 120) return;
      const y = this.terrain.heightAt(x, z);
      if (!fernOk(x, z, y)) return;
      fernSpots.push({ x, y, z, scale: rng.range(0.72, 1.3), yaw: rng.range(0, Math.PI * 2) });
    };
    for (let z = -46; z <= 54; z += 1.5) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.35) continue;
        addFern(
          this.terrain.riverCenterAt(z) + side * (half + rng.range(0.7, 6.0)),
          z + rng.range(-0.5, 0.5),
        );
      }
    }
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 6; k++) {
        const a = rng.range(0, Math.PI * 2);
        addFern(
          pad.x + Math.cos(a) * (pad.rx + rng.range(0.7, 2.2)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(0.7, 2.2)),
        );
      }
    }
    for (const p of this.roadEdgePoints(rng, 150, 1.3, 4.0)) {
      if (rng.next() < 0.25) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) <= 0.56) continue;
      if (!fernOk(p.x, p.z, p.y)) continue;
      if (fernSpots.length >= 120) break;
      fernSpots.push({ x: p.x, y: p.y, z: p.z, scale: rng.range(0.72, 1.25), yaw: rng.range(0, Math.PI * 2) });
    }
    for (const p of this.terrain.scatter(rng, 260, 4, 57, true)) {
      if (rng.next() < 0.5) continue;
      if (!fernOk(p.x, p.z, p.y)) continue;
      if (fernSpots.length >= 120) break;
      fernSpots.push({ x: p.x, y: p.y, z: p.z, scale: rng.range(0.7, 1.25), yaw: rng.range(0, Math.PI * 2) });
    }

    // --- Tall grass clumps: river fringes, verges, house edges, vista frame.
    const tallSpots: Spot[] = [];
    const tallOk = (x: number, z: number, y: number): boolean =>
      dry(x, z, y) && this.terrain.roadWeightAt(x, z) > 0.52 && !this.inVistaClearing(x, z, 2.6);
    const addTall = (x: number, z: number): void => {
      if (tallSpots.length >= 160) return;
      const y = this.terrain.heightAt(x, z);
      if (!tallOk(x, z, y)) return;
      tallSpots.push({ x, y, z, scale: rng.range(0.85, 1.38), yaw: rng.range(0, Math.PI * 2) });
    };
    for (let z = -48; z <= 56; z += 0.9) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.5) continue;
        addTall(
          this.terrain.riverCenterAt(z) + side * (half + rng.range(0.5, 5.8)),
          z + rng.range(-0.4, 0.4),
        );
      }
    }
    for (const p of this.roadEdgePoints(rng, 190, 1.0, 5.0)) {
      if (rng.next() < 0.2) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) <= 0.52) continue;
      if (!tallOk(p.x, p.z, p.y)) continue;
      if (tallSpots.length >= 160) break;
      tallSpots.push({ x: p.x, y: p.y, z: p.z, scale: rng.range(0.85, 1.35), yaw: rng.range(0, Math.PI * 2) });
    }
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 8; k++) {
        const a = rng.range(0, Math.PI * 2);
        addTall(
          pad.x + Math.cos(a) * (pad.rx + rng.range(0.4, 2.0)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(0.4, 2.0)),
        );
      }
    }
    // Foreground framing around the bench/campfire vista (just outside clearing).
    for (let i = 0; i < 80; i++) {
      const c = rng.chance(0.5) ? { x: 8.5, z: -1 } : { x: 6, z: -2 };
      const a = rng.range(0, Math.PI * 2);
      const rr = rng.range(2.9, 9.0);
      addTall(c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr);
    }
    for (const p of this.terrain.scatter(rng, 160, 5, 57, true)) {
      if (rng.next() < 0.35) continue;
      if (!tallOk(p.x, p.z, p.y)) continue;
      if (tallSpots.length >= 160) break;
      tallSpots.push({ x: p.x, y: p.y, z: p.z, scale: rng.range(0.82, 1.3), yaw: rng.range(0, Math.PI * 2) });
    }

    // --- Flowering shrubs: house borders, riverbank, vista frame, meadow.
    const shrubSpots: Spot[] = [];
    const shrubOk = (x: number, z: number, y: number): boolean =>
      dry(x, z, y) &&
      this.terrain.roadWeightAt(x, z) > 0.58 &&
      !this.inVistaClearing(x, z, 7.6) &&
      clearOfTrunks(x, z, 1.7);
    const addShrub = (x: number, z: number): void => {
      if (shrubSpots.length >= 45) return;
      const y = this.terrain.heightAt(x, z);
      if (!shrubOk(x, z, y)) return;
      if (shrubSpots.some((s) => Math.hypot(x - s.x, z - s.z) < 1.8)) return;
      shrubSpots.push({ x, y, z, scale: rng.range(0.78, 1.32), yaw: rng.range(0, Math.PI * 2) });
    };
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 8; k++) {
        const a = rng.range(0, Math.PI * 2);
        addShrub(
          pad.x + Math.cos(a) * (pad.rx + rng.range(1.0, 2.6)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(1.0, 2.6)),
        );
      }
    }
    for (let z = -44; z <= 56; z += 2.6) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.45) continue;
        addShrub(
          this.terrain.riverCenterAt(z) + side * (half + rng.range(1.0, 5.8)),
          z + rng.range(-0.8, 0.8),
        );
      }
    }
    // Framing shrubs partway up the vista sightlines (outside the 7.6 m core).
    for (const c of [{ x: 8.5, z: -1 }, { x: 6, z: -2 }]) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + rng.range(-0.25, 0.25);
        const rr = rng.range(8.2, 11.0);
        addShrub(c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr);
      }
    }
    for (const p of this.terrain.scatter(rng, 160, 5, 57, true)) {
      if (rng.next() < 0.6) continue;
      addShrub(p.x, p.z);
    }

    // --- Mossy river/path stones.
    const rockSpots: Spot[] = [];
    const rockOk = (x: number, z: number, y: number): boolean =>
      dry(x, z, y) &&
      this.terrain.roadWeightAt(x, z) > 0.4 &&
      !this.inVistaClearing(x, z, 3.0) &&
      clearOfTrunks(x, z, 0.9);
    const addRock = (x: number, z: number): void => {
      if (rockSpots.length >= 25) return;
      const groundY = this.terrain.heightAt(x, z);
      if (!rockOk(x, z, groundY)) return;
      if (rockSpots.some((s) => Math.hypot(x - s.x, z - s.z) < 0.9)) return;
      rockSpots.push({
        x,
        y: groundY + 0.02,
        z,
        scale: rng.range(0.55, 1.25),
        yaw: rng.range(0, Math.PI * 2),
      });
    };
    for (let z = -44; z <= 54; z += 3.0) {
      for (const side of [-1, 1]) {
        if (rng.next() < 0.5) continue;
        addRock(
          this.terrain.riverCenterAt(z) + side * (half + rng.range(0.4, 3.2)),
          z + rng.range(-1, 1),
        );
      }
    }
    for (const p of this.roadEdgePoints(rng, 110, 1.5, 3.8)) {
      if (rng.next() < 0.65) continue;
      addRock(p.x, p.z);
    }
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 3; k++) {
        const a = rng.range(0, Math.PI * 2);
        addRock(
          pad.x + Math.cos(a) * (pad.rx + rng.range(0.8, 2.4)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(0.8, 2.4)),
        );
      }
    }
    for (const p of this.terrain.scatter(rng, 80, 5, 56, true)) {
      if (rng.next() < 0.55) continue;
      addRock(p.x, p.z);
    }

    // --- Extra elephant-ear clumps (soft, no collider) along banks & houses.
    const extraEars: Array<{ x: number; z: number }> = [];
    const earOk = (x: number, z: number, y: number): boolean => {
      if (Math.hypot(x, z) >= R) return false;
      if (!isDryLandAt(this.terrain, x, z, y)) return false;
      if (inHousePadAt(x, z, 0.5)) return false;
      if (this.terrain.roadWeightAt(x, z) <= 0.45) return false;
      if (this.nearBridgeOrDock(x, z, 4.2)) return false;
      if (this.inVistaClearing(x, z, 7.8)) return false;
      if (this.terrain.slopeAt(x, z) >= 0.58) return false;
      if (extraEars.some((e) => Math.hypot(x - e.x, z - e.z) < 1.5)) return false;
      if (!clearOfTrunks(x, z, 1.2)) return false;
      return true;
    };
    const addEar = (x: number, z: number): boolean => {
      if (extraEars.length >= 46) return false;
      const y = this.terrain.heightAt(x, z);
      if (!earOk(x, z, y)) return false;
      const clump = createPlant('elephantEar', { seed: rng.int(1, 1_000_000_000) });
      clump.position.set(x, y, z);
      clump.rotation.y = rng.range(0, Math.PI * 2);
      clump.scale.setScalar(rng.range(0.82, 1.22));
      this.group.add(clump);
      extraEars.push({ x, z });
      return true;
    };
    for (let z = -46; z <= 58; z += 1.6) {
      for (const side of [-1, 1]) {
        if (extraEars.length >= 46) break;
        if (rng.next() < 0.42) continue;
        const d = half + rng.range(0.7, 4.8);
        addEar(this.terrain.riverCenterAt(z) + side * d, z + rng.range(-0.6, 0.6));
      }
    }
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 4; k++) {
        if (extraEars.length >= 46) break;
        const a = rng.range(0, Math.PI * 2);
        addEar(
          pad.x + Math.cos(a) * (pad.rx + rng.range(0.8, 2.3)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(0.8, 2.3)),
        );
      }
    }
    for (const p of this.terrain.scatter(rng, 120, 6, 56, true)) {
      if (extraEars.length >= 46) break;
      if (rng.next() < 0.55) continue;
      addEar(p.x, p.z);
    }

    // --- Extra banana accents near house edges / moist riverbank gardens.
    // Soft decorative accents: no trunk collider is registered (placement above
    // is frozen by the interleave/outer tests), and they stay off lanes/pads.
    const extraBananas: Array<{ x: number; z: number }> = [];
    const bananaOk = (x: number, z: number, y: number): boolean =>
      Math.hypot(x, z) < R &&
      isDryLandAt(this.terrain, x, z, y) &&
      !inHousePadAt(x, z, 0.7) &&
      this.terrain.roadWeightAt(x, z) > 0.66 &&
      !this.nearBridgeOrDock(x, z, 4.5) &&
      !this.inVistaClearing(x, z, 8.5) &&
      this.terrain.slopeAt(x, z) < 0.55 &&
      clearOfTrunks(x, z, 1.8) &&
      !extraEars.some((e) => Math.hypot(x - e.x, z - e.z) < 1.2) &&
      !extraBananas.some((b) => Math.hypot(x - b.x, z - b.z) < 2.2);
    const addBanana = (x: number, z: number): boolean => {
      if (extraBananas.length >= 9) return false;
      const y = this.terrain.heightAt(x, z);
      if (!bananaOk(x, z, y)) return false;
      const h = rng.range(2.5, 3.8);
      const plant = createPlant('banana', { seed: rng.int(1, 1_000_000_000), height: h });
      plant.position.set(x, y, z);
      plant.rotation.y = rng.range(0, Math.PI * 2);
      plant.scale.setScalar(rng.range(0.85, 1.1));
      this.group.add(plant);
      extraBananas.push({ x, z });
      return true;
    };
    for (const pad of HOUSE_PADS) {
      for (let k = 0; k < 4; k++) {
        if (extraBananas.length >= 9) break;
        const a = rng.range(0, Math.PI * 2);
        addBanana(
          pad.x + Math.cos(a) * (pad.rx + rng.range(1.0, 2.6)),
          pad.z + Math.sin(a) * (pad.rz + rng.range(1.0, 2.6)),
        );
      }
    }
    for (let z = -42; z <= 54; z += 4.5) {
      for (const side of [-1, 1]) {
        if (extraBananas.length >= 9) break;
        if (rng.next() < 0.55) continue;
        const d = half + rng.range(1.0, 4.2);
        addBanana(this.terrain.riverCenterAt(z) + side * d, z + rng.range(-1.2, 1.2));
      }
    }

    buildInstanced('instanced-ferns', createFernClumpGeometry(worldSeed + 11), this.grassSwayMaterial!, fernSpots, {
      tintSalt: 71,
    });
    buildInstanced(
      'instanced-tall-grass',
      createTallGrassClumpGeometry(worldSeed + 23),
      this.grassSwayMaterial!,
      tallSpots,
      { tintSalt: 83 },
    );
    buildInstanced(
      'instanced-flowering-shrubs',
      createFloweringShrubGeometry(worldSeed + 37),
      vertexColorMaterial(),
      shrubSpots,
      { tintSalt: 97 },
    );
    buildInstanced(
      'instanced-mossy-rocks',
      createMossyRockGeometry(worldSeed + 53),
      vertexColorMaterial(),
      rockSpots,
      { tintSalt: 109, castShadow: true },
    );
  }

  /** §9: sprinkle a few shipped GLB props near banks, road edges and foundations. */
  private async buildGlbScatter(rng: Rng): Promise<void> {
    type Spot = { x: number; z: number; height?: number; yOffset?: number };
    const bank = (z: number, side: number): Spot => ({
      x: this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + 0.6),
      z,
    });
    // Only the prototypes InstancedProps does not cover live here; pebbles,
    // pines and the tree species are instanced by that system instead.
    const specs: Array<{ url: string; height: number; spots: Spot[] }> = [
      {
        url: '/glb/Rock%20Medium.glb',
        height: 0.8,
        spots: [bank(14, 1), bank(6, -1), bank(-2, 1), bank(-12, -1), bank(-24, 1)],
      },
      {
        url: '/glb/Bush%20with%20Flowers.glb',
        height: 0.6,
        spots: [
          { x: -13, z: 5 }, { x: 12, z: 14 }, { x: -16, z: -12 }, { x: 13, z: -20 },
        ],
      },
      {
        url: '/glb/Flower%20Group.glb',
        height: 0.45,
        spots: [
          { x: -2.5, z: -35 }, { x: 3, z: -35 }, { x: 20, z: -2 }, { x: 16.5, z: -4 },
        ],
      },
    ];

    // Fire all prototype loads at once so the handful of GLBs does not add
    // five serial round-trips to the world build.
    await Promise.all(specs.map(async (spec) => {
      try {
        const model = await loadModel(spec.url);
        const unit = Math.max(0.001, model.size.y);
        for (const spot of spec.spots) {
          const clone = instantiate(model);
          const s = spec.height / unit;
          clone.scale.setScalar(s);
          clone.position.set(
            spot.x,
            this.terrain.heightAt(spot.x, spot.z) - model.bounds.min.y * s + (spot.yOffset ?? 0),
            spot.z,
          );
          clone.rotation.y = rng.range(0, Math.PI * 2);
          this.glbGroup.add(clone);
        }
      } catch {
        // GLB props are optional set dressing; a missing/failed load must
        // never break the procedural world build.
      }
    }));
  }

  /** Daylight share (0 night, 1 noon) from the atmosphere clock; drives butterflies. */
  setDaylight(v: number): void {
    this.daylight = THREE.MathUtils.clamp(v, 0, 1);
  }

  /** Advance the grass-wind shader (called from WorldManager.update). */
  setGuidingWind(x: number, z: number): void {
    this.guidingWind.value.set(x, z);
  }

  update(elapsed: number): void {
    this.grassTime.value = elapsed;
    const visible = this.daylight > 0.06;
    for (const b of this.butterflies) {
      b.group.visible = visible;
      if (!visible) continue;
      const t = elapsed * b.speed + b.phase;
      const x = b.center.x + Math.cos(t) * b.radius;
      const z = b.center.z + Math.sin(t * 0.8) * b.radius;
      const y = b.center.y + 0.75 + Math.sin(elapsed * 0.9 + b.phase) * 0.3;
      // Face along the (analytic) direction of travel.
      const dx = -Math.sin(t) * b.radius;
      const dz = Math.cos(t * 0.8) * 0.8 * b.radius;
      b.group.position.set(x, y, z);
      b.group.rotation.y = Math.atan2(dx, dz);
      const flap = 0.25 + Math.abs(Math.sin(elapsed * 14 + b.phase)) * 0.95;
      b.wingR.rotation.z = flap;
      b.wingL.rotation.z = -flap;
      b.material.opacity = 0.9 * this.daylight;
    }
  }

  /** A few two-winged butterflies wandering the flower beds and clearing. */
  private buildButterflies(rng: Rng): void {
    const centers = [
      { x: 8.5, z: -1 }, { x: 13, z: -6 }, { x: 12, z: -16 },
      { x: 3.5, z: 3.6 }, { x: 6.5, z: 5.6 }, { x: 10.5, z: 2.5 },
      { x: 18, z: 6 }, { x: 5.5, z: -4 }, { x: -2, z: 10 }, { x: 23.5, z: -10 },
    ];
    const wingColors = [0xf2a65a, 0xf6db58, 0xffffff, 0x8fb8dd, 0xf2a0c0];
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x2b211a });
    this.ownedMaterials.push(bodyMat);
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i]!;
      const group = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({
        color: wingColors[i % wingColors.length]!,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      this.ownedMaterials.push(material);

      const wingGeoR = new THREE.PlaneGeometry(0.11, 0.09);
      wingGeoR.rotateX(-Math.PI / 2);
      wingGeoR.translate(0.055, 0, 0);
      const wingR = new THREE.Mesh(wingGeoR, material);
      const wingGeoL = new THREE.PlaneGeometry(0.11, 0.09);
      wingGeoL.rotateX(-Math.PI / 2);
      wingGeoL.translate(-0.055, 0, 0);
      const wingL = new THREE.Mesh(wingGeoL, material);
      group.add(wingR, wingL);

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.07), bodyMat);
      group.add(body);

      const centerY = this.terrain.heightAt(c.x, c.z);
      group.position.set(c.x, centerY + 0.75, c.z);
      this.group.add(group);
      this.butterflies.push({
        group,
        wingL,
        wingR,
        material,
        center: new THREE.Vector3(c.x, centerY, c.z),
        phase: rng.range(0, Math.PI * 2),
        radius: rng.range(1.2, 2.6),
        speed: rng.range(0.25, 0.45),
      });
    }
  }

  /** The instanced grass material, so the seasonal tint can register against it. */
  get grassMaterial(): THREE.MeshStandardMaterial | null {
    return this.grassSwayMaterial;
  }

  get count(): number {
    return this.loaded;
  }

  /** True when (x,z) falls inside one of the authored house pads. */
  private inHousePad(x: number, z: number): boolean {
    return inHousePadAt(x, z, 0.6);
  }

  /** True within `radius` of the bench or campfire clearing centre. */
  private inVistaClearing(x: number, z: number, radius: number): boolean {
    return Math.hypot(x - 8.5, z + 1) < radius || Math.hypot(x - 6, z + 2) < radius;
  }

  /** True inside the carved main river or the village creek channel. */
  private inWater(x: number, z: number): boolean {
    return inWaterAt(this.terrain, x, z);
  }

  dispose(): void {
    // GLB clones share geometry/materials owned by the AssetManager cache.
    this.group.remove(this.glbGroup);
    this.glbGroup.clear();

    for (const m of this.ownedMaterials) m.dispose();
    this.ownedMaterials = [];

    for (const mesh of this.instancedMeshes) {
      // InstancedMesh.dispose() releases the instance matrix buffer; geometry
      // is disposed by the traversal below.
      mesh.dispose();
    }
    this.instancedMeshes = [];
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
      }
    });
    this.group.clear();
  }
}
