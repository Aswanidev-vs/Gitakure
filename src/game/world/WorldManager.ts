import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { WaterSystem } from './WaterSystem';
import { VegetationSystem } from './VegetationSystem';
import { VillageGenerator } from './VillageGenerator';
import { InstancedProps } from './InstancedProps';
import { SeasonalParticles } from './SeasonalParticles';
import { FireflySystem } from '@/game/rendering/FireflySystem';
import { WorldFxSystem, type FxKind } from './WorldFxSystem';
import { WildlifeFx, type WildlifeCenter } from './WildlifeFx';
import { SeasonalFoliage } from '@/game/systems/SeasonalFoliage';
import type { SeasonSystem } from '@/game/systems/SeasonSystem';
import type { WalkableArch } from '@/game/systems/MovementSystem';
import { MAT } from '@/game/procedural/materials';
import { getGroundDetailTextures } from '@/game/procedural/textures';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { WildernessSystem, WILDERNESS_CHUNK_SIZE } from './WildernessSystem';
import { WorldPropPlacer } from './WorldPropPlacer';

// Coordinates the procedural world: terrain, river water, vegetation, the
// instanced GLB prop layer, and the village. Owns the height sampler used by
// the player and camera.

/** Cell size of the streamed wilderness merge. */
export const MERGE_CELL_SIZE = WILDERNESS_CHUNK_SIZE;
/** Single origin-centred cell covering the whole home valley (radius 128 m). */
const HOME_MERGE_CELL_SIZE = 256;

export class WorldManager {
  readonly group = new THREE.Group();
  readonly terrain: TerrainSystem;
  readonly water: WaterSystem;
  readonly creekWater: WaterSystem;
  readonly vegetation: VegetationSystem;
  readonly props: InstancedProps;
  readonly village: VillageGenerator;
  readonly wilderness: WildernessSystem;
  readonly campfirePosition: THREE.Vector3;
  readonly benchPosition: THREE.Vector3;
  readonly colliders: Array<{ min: THREE.Vector3; max: THREE.Vector3 }>;
  readonly walkableArches: WalkableArch[];

  private seasons: SeasonSystem | null = null;
  private seasonal: SeasonalFoliage | null = null;
  private particles: SeasonalParticles | null = null;
  private fireflies: FireflySystem;
  private readonly worldFx = new WorldFxSystem();
  private readonly wildlife: WildlifeFx;
  private riverLanterns: Array<{ group: THREE.Group; phase: number; age: number }> = [];
  /** Durable quest consequences: planted beds, keyed so they never duplicate. */
  private readonly plantedBeds = new Map<string, THREE.Group>();
  private readonly glbProps: WorldPropPlacer;

  constructor(seed = 1) {
    this.group.name = 'world';
    this.terrain = new TerrainSystem({ seed });
    this.group.add(this.terrain.mesh);

    // Main river water following terrain meander channel.
    this.water = new WaterSystem(16, 520, -0.55, 0.045, 7.5);
    this.group.add(this.water.mesh);
    this.group.add(this.water.group);

    // Eastern village creek water passing right beneath the village bridge (18, -2).
    this.creekWater = new WaterSystem(6.8, 48, -0.22, 0.08, 1.6);
    this.creekWater.mesh.position.set(18, -0.22, -2);
    this.group.add(this.creekWater.mesh);
    this.group.add(this.creekWater.group);

    this.vegetation = new VegetationSystem(this.terrain);
    this.props = new InstancedProps(this.terrain);
    this.village = new VillageGenerator(this.terrain);
    this.wilderness = new WildernessSystem(this.terrain);
    this.applyWildernessGroundDetail();

    this.group.add(this.wilderness.group);
    this.group.add(this.vegetation.group);
    this.group.add(this.props.group);
    this.group.add(this.village.group);

    const village = this.village.build();
    this.campfirePosition = village.campfirePosition;
    this.benchPosition = village.benchPosition;
    this.colliders = village.colliders;
    this.walkableArches = village.walkableArches;

    this.fireflies = new FireflySystem(220, 96, seed + 404);
    this.group.add(this.fireflies.points);
    this.group.add(this.worldFx.points);

    // Daylight butterflies in the flower beds / shrine garden and dragonflies
    // along the riverbank; one instanced draw call, hidden at night and in rain.
    const halfWidth = this.terrain.opts.riverHalfWidth;
    const wildlifeCenters: WildlifeCenter[] = [
      { x: 8, z: 4, kind: 'butterfly' },
      { x: -2, z: -41, kind: 'butterfly' },
      { x: 3, z: 2, kind: 'butterfly' },
      { x: 14, z: -12, kind: 'butterfly' },
      ...[-34, -20, -6, 8, 22, 38, 54].map((z) => ({
        x: this.terrain.riverCenterAt(z) + halfWidth + 2.5,
        z,
        kind: 'dragonfly' as const,
      })),
    ];
    this.wildlife = new WildlifeFx(this.terrain, wildlifeCenters, seed + 707);
    this.group.add(this.wildlife.mesh);

    this.glbProps = new WorldPropPlacer((x, z) => this.heightAt(x, z));
    this.group.add(this.glbProps.group);
  }

  emitFx(kind: FxKind, x: number, y: number, z: number, scale = 1): void {
    this.worldFx.emit(kind, x, y, z, scale);
  }

  setReducedMotion(value: boolean): void {
    this.worldFx.setReducedMotion(value);
    this.fireflies.setReducedMotion(value);
    this.wildlife.setReducedMotion(value);
  }

  /** Build the async vegetation + instanced prop layers (they load GLB prototypes).
   * `onPhase` fires before each named step so the loader can show real progress
   * and yield between the heavy synchronous chunks. */
  async build(onPhase?: (phase: 'plants' | 'props' | 'village') => void | Promise<void>): Promise<void> {
    await onPhase?.('plants');
    await this.vegetation.build();
    await onPhase?.('props');
    await this.props.build();
    await this.glbProps.loadAll();
    this.registerGrassTint();
    await onPhase?.('village');
    // The home region never streams, so its foliage and buildings can be merged
    // once at load. Home cells are origin-centered and large enough to cover the
    // valley (256 m), which collapses the 600+ vegetation and 270+ village draw
    // calls to one merged mesh per shared material — draw calls, not triangles,
    // are the frame bottleneck on integrated GPUs. Far wilderness chunks keep
    // their own cell merge so streaming culling stays per chunk.
    mergeGroupByCell(this.village.group, HOME_MERGE_CELL_SIZE, true);
    mergeGroupByCell(this.vegetation.group, HOME_MERGE_CELL_SIZE, true);
  }

  /**
   * Hand the world its season clock. Separate from the constructor because
   * SeasonSystem is created after the world by the caller.
   */
  attachSeasons(seasons: SeasonSystem): void {
    if (this.seasons) return;
    this.seasons = seasons;

    this.particles = new SeasonalParticles(this.terrain, seasons);
    this.particles.build();
    this.group.add(this.particles.group);

    this.seasonal = new SeasonalFoliage(seasons);
    this.seasonal.register(MAT.leafSakura(), 'sakura');
    this.seasonal.register(MAT.leafSakuraLight(), 'sakura');
    this.seasonal.register(MAT.leafSakuraDeep(), 'sakura');
    this.seasonal.register(MAT.leafMid(), 'broadleaf');
    this.seasonal.register(MAT.leafLight(), 'broadleaf');
    this.seasonal.register(MAT.leafDark(), 'broadleaf');
    this.seasonal.register(MAT.palmFrond(), 'foliage');
    this.seasonal.register(MAT.bamboo(), 'foliage');
    this.seasonal.register(MAT.bambooNode(), 'foliage');
    // The land itself follows the season too: frost-bright in winter, warm
    // straw in autumn, darkened wet earth in the monsoon. Both ground
    // materials (home terrain + streamed tiles) share the ground kind.
    this.seasonal.register(this.terrain.mesh.material as THREE.MeshStandardMaterial, 'ground');
    this.seasonal.register(this.wilderness.groundMaterial, 'ground');
    this.registerGrassTint();
    this.seasonal.apply(true);
  }

  /**
   * Streamed wilderness ground shares the home terrain's painterly detail
   * map: chunk UVs span 0..1 over one 32 m chunk and the shared texture pair
   * repeats 8 times per chunk, matching the terrain's world-aligned UVs at
   * ~4 m per tile so the seam is invisible.
   */
  private applyWildernessGroundDetail(): void {
    const detail = getGroundDetailTextures();
    if (!detail) return;
    const mat = this.wilderness.groundMaterial;
    mat.map = detail.map;
    mat.bumpMap = detail.bumpMap;
    mat.bumpScale = 0.035;
    mat.needsUpdate = true;
  }

  heightAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }

  /** Point both water bodies at the sky they reflect. */
  setWaterMood(horizon: THREE.Color, sun: THREE.Color, sunDir: THREE.Vector3): void {
    this.water.setMood(horizon, sun, sunDir);
    this.creekWater.setMood(horizon, sun, sunDir);
  }

  /**
   * Quality gate for the planar water reflection passes (both river and creek).
   * Enabled by default (high preset); medium/low switch them off and use the
   * water shader's live-sky reflection instead. `size` is the reflection target
   * edge in pixels (default 256). Changing the size rebuilds each water body's
   * Reflector target, disposing the old one, and is a no-op when unchanged.
   */
  setWaterReflection(enabled: boolean, size = 256): void {
    this.water.setReflectionResolution(size);
    this.creekWater.setReflectionResolution(size);
    this.water.setReflectionEnabled(enabled);
    this.creekWater.setReflectionEnabled(enabled);
  }

  /** Make a request's consequence visible: three seeded beds by the paddy.
   * Idempotent so a reload or a second delivery cannot stack beds. */
  plantSeedBed(id: string, x: number, z: number): void {
    if (this.plantedBeds.has(id)) return;
    const group = new THREE.Group();
    group.name = `planted-bed-${id}`;
    for (let col = -1; col <= 1; col++) {
      const soil = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 2.1), MAT.dirt());
      soil.position.set(col * 1.5, 0.08, 0);
      soil.receiveShadow = true;
      group.add(soil);
      for (let row = -1; row <= 1; row++) {
        const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 5), MAT.leafLight());
        sprout.position.set(col * 1.5, 0.36, row * 0.6);
        group.add(sprout);
      }
    }
    group.position.set(x, this.heightAt(x, z), z);
    this.group.add(group);
    this.plantedBeds.set(id, group);
  }

  /** Remove every planted bed (New Journey: the beds were never sown). */
  clearPlantedBeds(): void {
    for (const bed of this.plantedBeds.values()) {
      bed.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry?.dispose();
      });
      bed.removeFromParent();
    }
    this.plantedBeds.clear();
  }

  /** Expanding ring on whichever water body is nearest the event. */
  addWaterRipple(x: number, z: number, strength = 1): void {
    this.water.addRipple(x, z, strength);
    this.creekWater.addRipple(x, z, strength * 0.8);
  }

  /** Spawn a glowing floating lotus paper lantern (Tōrō Nagashi / Deepam) on the stream. */
  spawnRiverLantern(x: number, z: number): void {
    const lantern = new THREE.Group();
    lantern.name = 'floating-river-lantern';
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.07, 8), MAT.woodPlank());
    lantern.add(base);
    // Emissive shade only: adding a PointLight per lantern recompiled every
    // material whenever a lantern spawned or drifted out of range.
    const shade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), MAT.shojiGlow());
    shade.position.y = 0.18;
    lantern.add(shade);

    const startX = this.terrain.riverCenterAt(z);
    lantern.position.set(Math.abs(x - startX) < 5 ? x : startX, -0.52, z);
    this.group.add(lantern);
    this.riverLanterns.push({ group: lantern, phase: Math.random() * Math.PI * 2, age: 0 });
    // Cap active floating lanterns so the per-frame drift and churn stay bounded.
    if (this.riverLanterns.length > 16) {
      const oldest = this.riverLanterns.shift();
      if (oldest) {
        oldest.group.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry?.dispose();
        });
        oldest.group.removeFromParent();
      }
    }
  }

  setGuidingWind(x: number, z: number): void {
    this.vegetation.setGuidingWind(x, z);
  }

  update(
    elapsed: number,
    dt: number,
    playerX = 0,
    playerZ = 0,
    sunStrength = 1,
    raining = false,
  ): void {
    this.wilderness.update(playerX, playerZ, elapsed);
    this.water.update(elapsed, dt);
    this.creekWater.update(elapsed, dt);
    this.vegetation.update(elapsed); // grass sway
    this.props.update(elapsed); // instanced plant sway
    this.fireflies.update(elapsed, sunStrength, raining); // pollen motes by day, fireflies at dusk/night
    this.wildlife.update(elapsed, dt, sunStrength, raining); // daylight butterflies & dragonflies
    this.worldFx.update(dt);
    for (let i = this.riverLanterns.length - 1; i >= 0; i--) {
      const l = this.riverLanterns[i]!;
      l.age += dt;
      const nz = l.group.position.z + dt * 0.55;
      const targetX = this.terrain.riverCenterAt(nz);
      l.group.position.z = nz;
      l.group.position.x += (targetX - l.group.position.x) * Math.min(1, dt * 0.4);
      l.group.position.y = -0.51 + Math.sin(elapsed * 2 + l.phase) * 0.03;
      l.group.rotation.y += dt * 0.15;
      if (l.age > 90 || Math.abs(nz) > 75) {
        l.group.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry?.dispose();
        });
        l.group.removeFromParent();
        this.riverLanterns.splice(i, 1);
      }
    }
    this.particles?.update(elapsed); // season-driven blossom/leaf/snow drift
    this.seasonal?.update(dt); // foliage colour easing
  }

  dispose(): void {
    this.glbProps.dispose();
    this.particles?.dispose();
    this.particles = null;
    this.seasonal?.dispose();
    this.seasonal = null;
    this.seasons = null;

    for (const l of this.riverLanterns) {
      l.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry?.dispose();
      });
    }
    this.riverLanterns = [];
    for (const bed of this.plantedBeds.values()) {
      bed.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry?.dispose();
      });
      bed.removeFromParent();
    }
    this.plantedBeds.clear();
    this.fireflies.dispose();
    this.wildlife.dispose();
    this.worldFx.dispose();
    this.terrain.dispose();
    this.water.dispose();
    this.creekWater.dispose();
    this.vegetation.dispose();
    this.props.dispose();
    this.village.dispose();
    this.wilderness.dispose();
    this.group.clear();
  }

  // The instanced grass material only exists once VegetationSystem has built, so
  // it can be registered later than the MAT palette entries.
  private registerGrassTint(): void {
    if (!this.seasonal) return;
    const grass = this.vegetation.grassMaterial;
    if (grass) this.seasonal.register(grass, 'grass');
  }
}

interface CellBucket {
  material: THREE.Material;
  sources: THREE.Mesh[];
}

/**
 * Collapse every non-instanced mesh in a group into one mesh per
 * (cell, material, attribute layout). Bucketing per cell instead of per
 * material keeps each merged bounding sphere inside one cell, so the frustum
 * and the shadow pass can still reject the parts of the region they do not see.
 * A mesh joins the cell containing its world centroid, so a building that
 * straddles a boundary is never split. InstancedMeshes are left alone (they are
 * already one draw call per prototype).
 *
 * @returns how many merged meshes were produced.
 */
function prepareMerged(mesh: THREE.Mesh, material: THREE.Material): THREE.BufferGeometry {
  const source = mesh.geometry;
  // Clone (or de-index, which already returns a fresh buffer) before baking so
  // shared source geometry is never mutated.
  const out = source.index ? source.toNonIndexed() : source.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      out.deleteAttribute(name);
    }
  }
  if (!out.getAttribute('uv')) {
    const count = out.getAttribute('position').count;
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  const wantsColor = (material as THREE.Material & { vertexColors?: boolean }).vertexColors === true;
  if (wantsColor) {
    if (!out.getAttribute('color')) {
      const count = out.getAttribute('position').count;
      out.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    }
  } else if (out.getAttribute('color')) {
    out.deleteAttribute('color');
  }
  out.applyMatrix4(mesh.matrixWorld);
  return out;
}

export function mergeGroupByCell(group: THREE.Group, cellSize = MERGE_CELL_SIZE, originCentered = false): number {
  group.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  group.traverse((object) => {
    if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh)) meshes.push(object);
  });

  const buckets = new Map<string, CellBucket>();
  const centroid = new THREE.Vector3();
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!material) continue;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (!box) continue;
    centroid.copy(box.getCenter(new THREE.Vector3())).applyMatrix4(mesh.matrixWorld);
    // Attributes are normalised in prepareMerged (de-indexed, position/normal/
    // uv + optional vertex colour), so one (cell, material) bucket is always
    // mergeable. With `originCentered` the cell grid is centred on (0,0), so a
    // large cell can cover the whole valley without splitting it into four
    // quadrants at the origin.
    const cellX = originCentered ? Math.round(centroid.x / cellSize) : Math.floor(centroid.x / cellSize);
    const cellZ = originCentered ? Math.round(centroid.z / cellSize) : Math.floor(centroid.z / cellSize);
    const signature = `${cellX}:${cellZ}|${material.uuid}`;
    const bucket = buckets.get(signature);
    if (bucket) bucket.sources.push(mesh);
    else buckets.set(signature, { material, sources: [mesh] });
  }

  let merged = 0;
  for (const bucket of buckets.values()) {
    if (bucket.sources.length < 2) continue;

    const baked = bucket.sources.map((source) => prepareMerged(source, bucket.material));
    const geometry = BufferGeometryUtils.mergeGeometries(baked, false);
    for (const part of baked) part.dispose();
    if (!geometry) continue;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    for (const source of bucket.sources) source.removeFromParent();
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.name = 'merged';
    mesh.castShadow = bucket.sources.some((source) => source.castShadow);
    mesh.receiveShadow = bucket.sources.some((source) => source.receiveShadow);
    group.add(mesh);
    merged++;
  }
  return merged;
}
