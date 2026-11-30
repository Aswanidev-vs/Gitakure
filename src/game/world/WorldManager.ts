import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { WaterSystem } from './WaterSystem';
import { VegetationSystem } from './VegetationSystem';
import { VillageGenerator } from './VillageGenerator';
import { InstancedProps } from './InstancedProps';
import { SeasonalParticles } from './SeasonalParticles';
import { FireflySystem } from '@/game/rendering/FireflySystem';
import { SeasonalFoliage } from '@/game/systems/SeasonalFoliage';
import type { SeasonSystem } from '@/game/systems/SeasonSystem';
import type { WalkableArch } from '@/game/systems/MovementSystem';
import { MAT } from '@/game/procedural/materials';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { WildernessSystem } from './WildernessSystem';

// Coordinates the procedural world: terrain, river water, vegetation, the
// instanced GLB prop layer, and the village. Owns the height sampler used by
// the player and camera.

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
  private riverLanterns: Array<{ group: THREE.Group; phase: number; age: number }> = [];

  constructor(seed = 1) {
    this.group.name = 'world';
    this.terrain = new TerrainSystem({ seed });
    this.group.add(this.terrain.mesh);

    // Main river water following terrain meander channel.
    this.water = new WaterSystem(16, 520, -0.55, 0.045, 7.5);
    this.group.add(this.water.mesh);

    // Eastern village creek water passing right beneath the village bridge (18, -2).
    this.creekWater = new WaterSystem(6.8, 48, -0.22, 0.08, 1.6);
    this.creekWater.mesh.position.set(18, -0.22, -2);
    this.group.add(this.creekWater.mesh);

    this.vegetation = new VegetationSystem(this.terrain);
    this.props = new InstancedProps(this.terrain);
    this.village = new VillageGenerator(this.terrain);
    this.wilderness = new WildernessSystem(this.terrain);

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
  }

  /** Build the async vegetation + instanced prop layers (they load GLB prototypes). */
  async build(): Promise<void> {
    await this.vegetation.build();
    await this.props.build();
    this.registerGrassTint();
    // The home region never streams, so its foliage and buildings can be merged
    // by material: ~3,000 draw calls collapse to ~30 without changing a pixel.
    this.mergeGroupByMaterial(this.village.group);
    this.mergeGroupByMaterial(this.vegetation.group);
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
    this.registerGrassTint();
    this.seasonal.apply(true);
  }

  heightAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }

  /** Spawn a glowing floating lotus paper lantern (Tōrō Nagashi / Deepam) on the stream. */
  spawnRiverLantern(x: number, z: number): void {
    const lantern = new THREE.Group();
    lantern.name = 'floating-river-lantern';
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.07, 8), MAT.woodPlank());
    lantern.add(base);
    const shade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), MAT.shojiGlow());
    shade.position.y = 0.18;
    lantern.add(shade);
    const light = new THREE.PointLight(0xff9b35, 3.8, 6.5, 2);
    light.position.y = 0.22;
    lantern.add(light);

    const startX = this.terrain.riverCenterAt(z);
    lantern.position.set(Math.abs(x - startX) < 5 ? x : startX, -0.52, z);
    this.group.add(lantern);
    this.riverLanterns.push({ group: lantern, phase: Math.random() * Math.PI * 2, age: 0 });
    // Cap active floating lanterns at 16 so PointLights stay within frame budget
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

  update(elapsed: number, dt: number, playerX = 0, playerZ = 0): void {
    this.wilderness.update(playerX, playerZ, elapsed);
    this.water.update(elapsed);
    this.creekWater.update(elapsed);
    this.vegetation.update(elapsed); // grass sway
    this.props.update(elapsed); // instanced plant sway
    this.fireflies.update(elapsed); // ambient golden fireflies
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

  /**
   * Collapse every non-instanced mesh in a group into one mesh per (material,
   * attribute layout). The home region never streams, so this is a pure
   * submission win with no downside. InstancedMeshes are left alone (they are
   * already one draw call per prototype).
   */
  private mergeGroupByMaterial(group: THREE.Group): void {
    group.updateMatrixWorld(true);

    interface Bucket {
      material: THREE.Material;
      sources: THREE.Mesh[];
      baked: THREE.BufferGeometry[];
    }
    const buckets = new Map<string, Bucket>();
    const meshes: THREE.Mesh[] = [];
    group.traverse((object) => {
      if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh)) meshes.push(object);
    });

    for (const mesh of meshes) {
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!material) continue;
      // Per-mesh geometries are built fresh and never shared, so the matrix is
      // baked straight in rather than into a clone.
      mesh.geometry.applyMatrix4(mesh.matrixWorld);
      const baked = mesh.geometry;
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
      if (bucket.baked.length < 2) continue;
      const merged = BufferGeometryUtils.mergeGeometries(bucket.baked, false);
      for (const geometry of bucket.baked) geometry.dispose();
      if (!merged) continue;

      for (const source of bucket.sources) source.removeFromParent();
      const mergedMesh = new THREE.Mesh(merged, bucket.material);
      mergedMesh.name = 'merged';
      mergedMesh.castShadow = true;
      mergedMesh.receiveShadow = true;
      group.add(mergedMesh);
    }
  }

  dispose(): void {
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
    this.fireflies.dispose();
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
