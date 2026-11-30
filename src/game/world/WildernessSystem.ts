import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '@/utils/rng';
import { createBamboo } from '@/game/procedural/vegetation/bamboo';
import { createCoconutPalm } from '@/game/procedural/vegetation/palm';
import { createPine } from '@/game/procedural/vegetation/pine';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createBush, createFlowerCluster, createRock } from '@/game/procedural/props';
import { cone, mergeColored, transform } from '@/game/procedural/geometry';
import { TerrainSystem } from './TerrainSystem';

/** A small, fixed set of tiles keeps the countryside continuous without
 * allocating an unbounded scene graph as the player walks. */
export const WILDERNESS_CHUNK_SIZE = 32;
export const WILDERNESS_STREAM_RADIUS = 2;
const CHUNK_SEGMENTS = 10;
const WATER_LINE = -0.35;

interface StreamedChunk {
  key: string;
  group: THREE.Group;
  trunks: WildernessTrunk[];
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

  private readonly chunks = new Map<string, StreamedChunk>();
  private readonly groundMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.98,
    metalness: 0,
  });
  private readonly grassGeometry: THREE.BufferGeometry;
  private readonly grassMaterial: THREE.MeshStandardMaterial;
  private readonly grassTime = { value: 0 };
  private pending: Array<{ cx: number; cz: number; key: string }> = [];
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

  /** Keep a 5×5 ring of deterministic countryside around the player. */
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

    // One chunk per frame. Crossing a boundary used to build five in a single
    // frame, and merging makes each build heavier, not lighter, so the work is
    // spread instead of landing as a hitch.
    const next = this.pending.shift();
    if (!next) return;
    this.addChunk(next.cx, next.cz, next.key);
    this.refreshTrunks();
  }

  private retarget(chunkX: number, chunkZ: number): void {
    const wanted = new Set<string>();
    this.pending.length = 0;

    for (let dz = -WILDERNESS_STREAM_RADIUS; dz <= WILDERNESS_STREAM_RADIUS; dz++) {
      for (let dx = -WILDERNESS_STREAM_RADIUS; dx <= WILDERNESS_STREAM_RADIUS; dx++) {
        const cx = chunkX + dx;
        const cz = chunkZ + dz;
        if (this.isInsideHomeRegion(cx, cz)) continue;
        const key = this.key(cx, cz);
        wanted.add(key);
        if (!this.chunks.has(key)) this.pending.push({ cx, cz, key });
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (wanted.has(key)) continue;
      this.disposeChunk(chunk);
      this.chunks.delete(key);
    }
    this.refreshTrunks();
  }

  get loadedChunkCount(): number {
    return this.chunks.size;
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) this.disposeChunk(chunk);
    this.chunks.clear();
    this.pending.length = 0;
    this.trunks.length = 0;
    this.grassGeometry.dispose();
    this.grassMaterial.dispose();
    this.groundMaterial.dispose();
    this.group.clear();
  }

  private addChunk(cx: number, cz: number, key: string): void {
    const chunk = new THREE.Group();
    chunk.name = `wilderness-chunk:${key}`;
    this.addGround(chunk, cx, cz);
    const trunks = this.addVegetation(chunk, cx, cz);
    this.mergeChunkVegetation(chunk);
    this.group.add(chunk);
    this.chunks.set(key, { key, group: chunk, trunks });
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
    const colors = new Float32Array(position.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < position.count; i++) {
      const x = centerX + position.getX(i);
      const z = centerZ + position.getZ(i);
      const y = this.terrain.heightAt(x, z);
      position.setY(i, y);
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

  private addVegetation(parent: THREE.Group, cx: number, cz: number): WildernessTrunk[] {
    const rng = new Rng(this.terrain.opts.seed + cx * 92821 + cz * 68917);
    const centerX = cx * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const centerZ = cz * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    const biome = this.terrain.biomeAt(centerX, centerZ);
    // Coherent macro forest density factor so trees form natural groves and glades
    const groveNoise = Math.sin(cx * 0.55) * Math.cos(cz * 0.55) * 0.5 + 0.5;
    const occupied: Array<Point & { radius: number }> = [];
    const trunks: WildernessTrunk[] = [];
    const baseTrees = biome === 'grove' ? 7 : biome === 'terrace' ? 5 : 4;
    const treeCount = Math.min(baseTrees + 1, Math.max(3, Math.round(baseTrees * (0.75 + groveNoise * 0.65))));
    const trees = new THREE.Group();
    trees.name = 'wilderness-trees';

    for (let i = 0; i < treeCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 2.8);
      if (!point) continue;
      occupied.push({ ...point, radius: 2.8 });

      const roll = rng.next();
      let tree: THREE.Group;
      let trunkHeight: number;
      let trunkRadius = 0.24;
      if (biome === 'terrace' && roll < 0.46) {
        trunkHeight = rng.range(4.8, 6.7);
        trunkRadius = 0.48;
        tree = createBamboo({ stalkHeight: trunkHeight, seed: rng.int(1, 100000) });
      } else if (biome === 'grove' && roll < 0.52) {
        trunkHeight = rng.range(4.8, 6.8);
        trunkRadius = 0.28;
        tree = createPine({ height: trunkHeight, layerRadius: rng.range(1.3, 1.9), seed: rng.int(1, 100000) });
      } else if (biome === 'meadow' && roll < 0.14) {
        trunkHeight = rng.range(5.2, 7.4);
        trunkRadius = 0.28;
        tree = createCoconutPalm({ height: trunkHeight, seed: rng.int(1, 100000) });
      } else {
        trunkHeight = rng.range(3.2, 5.6);
        trunkRadius = 0.28;
        tree = createGhibliTree({ height: trunkHeight, canopy: rng.range(1.35, 2.1), seed: rng.int(1, 100000) });
      }

      tree.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      tree.rotation.y = rng.range(0, Math.PI * 2);
      const scale = rng.range(0.9, 1.12);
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

    const ring = Math.max(Math.abs(cx - this.activeChunkX), Math.abs(cz - this.activeChunkZ));
    const undergrowthCount = ring >= 2 ? 0 : ring >= 1 ? 4 : biome === 'meadow' ? 8 : 6;
    const undergrowth = new THREE.Group();
    undergrowth.name = 'wilderness-undergrowth';
    for (let i = 0; i < undergrowthCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 1.25);
      if (!point) continue;
      occupied.push({ ...point, radius: 1.25 });
      const prop = rng.chance(0.62)
        ? createBush({ radius: rng.range(0.45, 0.85), seed: rng.int(1, 100000) })
        : createRock({ radius: rng.range(0.28, 0.58), color: rng.chance(0.35) ? 'stoneDark' : 'stone', seed: rng.int(1, 100000) });
      prop.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      prop.rotation.y = rng.range(0, Math.PI * 2);
      undergrowth.add(prop);
    }

const flowerCount = ring >= 2 ? 0 : ring >= 1 ? 2 : biome === 'meadow' ? 4 : 2;
    for (let i = 0; i < flowerCount; i++) {
      const point = this.pickPoint(rng, cx, cz, occupied, 0.8);
      if (!point) continue;
      const flowers = createFlowerCluster({
        count: rng.int(4, 7),
        color: rng.pick(['flowerPink', 'flowerYellow', 'flowerWhite'] as const),
        seed: rng.int(1, 100000),
      });
      flowers.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
      undergrowth.add(flowers);
    }
    parent.add(undergrowth);

    // Keep outer wilderness lush and consistent with the home valley's meadow density
    const grassCount = ring >= 2 ? 0 : ring >= 1 ? 18 : biome === 'meadow' ? 36 : biome === 'terrace' ? 28 : 24;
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
      parent.add(grass);
    }
    return trunks;
  }

  /**
   * Collapse the chunk's foliage into one mesh per (material, attribute layout).
   * A measured 25-chunk ring was 2,250 draw calls for 77k triangles, so the cost
   * was submission rather than geometry; merging removes it without changing
   * what the chunk contains.
   */
  private mergeChunkVegetation(parent: THREE.Group): void {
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
      if (mesh.name === 'wilderness-ground') continue;
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!material) continue;
      // These geometries are built fresh per prop and never shared, so the
      // world matrix is baked straight in rather than into a clone.
      mesh.geometry.applyMatrix4(mesh.matrixWorld);
      const baked = mesh.geometry;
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
      if (bucket.baked.length < 2) continue;

      const merged = BufferGeometryUtils.mergeGeometries(bucket.baked, false);
      for (const geometry of bucket.baked) geometry.dispose();
      if (!merged) continue;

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
      if (y <= WATER_LINE) continue;
      if (this.terrain.slopeAt(x, z) > 0.7) continue;
      if (this.terrain.roadWeightAt(x, z) < 0.78) continue;
      if (Math.abs(x - this.terrain.riverCenterAt(z)) < this.terrain.opts.riverHalfWidth + 2.2) continue;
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

  private disposeChunk(chunk: StreamedChunk): void {
    chunk.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.geometry !== this.grassGeometry) object.geometry.dispose();
    });
    this.group.remove(chunk.group);
  }
}
