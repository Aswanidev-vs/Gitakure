import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';

// The procedural props paint face/shadow textures through a canvas, which needs
// a DOM in the browser but not in these tests.
beforeAll(() => {
  const gradient = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = new Proxy({}, {
    get: (target, prop) => (prop in target ? target[prop as string] : () => gradient),
    set: (target, prop, value) => { target[prop as string] = value; return true; },
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
});

const { TerrainSystem } = await import('@/game/world/TerrainSystem');
const {
  WildernessSystem,
  WILDERNESS_CHUNK_SIZE,
  WILDERNESS_STREAM_RADIUS,
  WILDERNESS_UNLOAD_RADIUS,
  WILDERNESS_RETIRED_CACHE_SIZE,
  WILDERNESS_BUILD_BUDGET_MS,
} = await import('@/game/world/WildernessSystem');
const { mergeGroupByCell, MERGE_CELL_SIZE } = await import('@/game/world/WorldManager');

interface BagChunk {
  cx: number;
  cz: number;
  group: THREE.Group;
  detail: THREE.Group;
  detailRing: number;
}

interface ChunkBag {
  chunks: Map<string, BagChunk>;
  retired: Map<string, BagChunk>;
  pending: unknown[];
  pendingDetail: unknown[];
}

function settled(px = 400, pz = 400) {
  const terrain = new TerrainSystem({ segments: 48 });
  const wild = new WildernessSystem(terrain);
  // Streamed chunks build within a per-frame time budget, so pump until the queue drains.
  for (let i = 0; i < 120; i++) wild.update(px, pz, i / 60);
  return { terrain, wild };
}

function countDrawCalls(group: THREE.Object3D) {
  let meshes = 0;
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes++;
  });
  return meshes;
}

function grassInstances(detail: THREE.Object3D) {
  let count = 0;
  detail.traverse((o) => {
    if (o instanceof THREE.InstancedMesh && o.name === 'wilderness-grass') count = o.count;
  });
  return count;
}

/** Total drawn detail: grass blades plus every merged prop/plant vertex. */
function detailWeight(detail: THREE.Object3D) {
  let weight = 0;
  detail.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) weight += o.count;
    else if (o instanceof THREE.Mesh) weight += o.geometry.getAttribute('position')?.count ?? 0;
  });
  return weight;
}

function worldRadius(mesh: THREE.Mesh) {
  if (mesh instanceof THREE.InstancedMesh) {
    mesh.computeBoundingSphere();
    return mesh.boundingSphere?.radius ?? 0;
  }
  const geometry = mesh.geometry;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const scale = new THREE.Vector3();
  mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
  return (geometry.boundingSphere?.radius ?? 0) * Math.max(scale.x, scale.y, scale.z);
}

function largestWorldRadius(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const radii: number[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) radii.push(worldRadius(o));
  });
  return Math.max(...radii);
}

describe('streamed wilderness submission cost', () => {
  it('merges a chunk down to a handful of draw calls instead of one per prop', () => {
    const { terrain, wild } = settled();
    const bag = wild as unknown as ChunkBag;

    expect(bag.chunks.size).toBeGreaterThan(0);
    expect(bag.pending).toHaveLength(0);

    const perChunk = [...bag.chunks.values()].map((c) => countDrawCalls(c.group));
    const worst = Math.max(...perChunk);

    // Unmerged this was 76-104 meshes per chunk; merged by material it is ~13.
    expect(worst).toBeLessThan(24);
    expect(countDrawCalls(wild.group)).toBeLessThan(600);
    expect(countDrawCalls(wild.group)).toBeGreaterThan(perChunk.length);

    // The merge must not span chunks: a whole-region merge gave every chunk mesh
    // bounds up to 181 m wide, which the camera frustum can never reject.
    const worstRadius = largestWorldRadius(wild.group);
    expect(worstRadius).toBeLessThan(WILDERNESS_CHUNK_SIZE * 1.5);
    expect(worstRadius).toBeLessThan(terrain.opts.size / 2);

    wild.dispose();
    terrain.dispose();
  });

  it('keeps the chunk contents, so nothing is lost to the merge', () => {
    const { terrain, wild } = settled();

    expect(wild.loadedChunkCount).toBeGreaterThan(0);
    // Trunk colliders are read from the same props that get merged, so they must
    // survive: an empty list would mean trees stopped being solid.
    expect(wild.trunks.length).toBeGreaterThan(0);
    for (const trunk of wild.trunks) {
      expect(Number.isFinite(trunk.x)).toBe(true);
      expect(trunk.top).toBeGreaterThan(-100);
    }

    wild.dispose();
    terrain.dispose();
  });

  it('only loads wilderness outside the authored home region', () => {
    const { terrain, wild } = settled(0, 0); // village centre
    expect(wild.loadedChunkCount).toBe(0);

    wild.dispose();
    terrain.dispose();
  });

  it('disposes chunk geometry without touching the shared grass geometry', () => {
    const { terrain, wild } = settled();
    const before = countDrawCalls(wild.group);
    expect(before).toBeGreaterThan(0);

    // Walking far away must retire the old chunks rather than accumulate them.
    for (let i = 0; i < 200; i++) wild.update(400 + WILDERNESS_CHUNK_SIZE * 6, 400, i / 60);
    const bag = wild as unknown as ChunkBag;
    const perChunk = [...bag.chunks.values()].map((c) => countDrawCalls(c.group));
    expect(Math.max(...perChunk)).toBeLessThan(24);

    wild.dispose();
    expect(wild.group.children).toHaveLength(0);
    expect(bag.retired.size).toBe(0);
    terrain.dispose();
  });
});

describe('streaming hysteresis', () => {
  it('never holds more chunks than the unload radius allows', () => {
    const { terrain, wild } = settled();
    const bag = wild as unknown as ChunkBag;
    const bound = (2 * WILDERNESS_UNLOAD_RADIUS + 1) ** 2;
    expect(bound).toBeGreaterThan((2 * WILDERNESS_STREAM_RADIUS + 1) ** 2);

    // Pace back and forth over a chunk boundary and then walk away for a while.
    for (let i = 0; i < 240; i++) {
      const drift = (i % 4 < 2 ? -1 : 1) * (i < 120 ? 8 : WILDERNESS_CHUNK_SIZE * 3);
      wild.update(400 + drift, 400, i / 60);
      expect(wild.loadedChunkCount).toBeLessThanOrEqual(bound);
    }

    wild.dispose();
    terrain.dispose();
  });

  it('re-adds a re-entered chunk from the retired cache instead of regenerating it', () => {
    const { terrain, wild } = settled();
    const bag = wild as unknown as ChunkBag;
    const home = new Map([...bag.chunks].map(([key, chunk]) => [key, chunk.group]));

    const far = 400 + WILDERNESS_CHUNK_SIZE * 10;
    for (let i = 0; i < 160; i++) wild.update(far, 400, i / 60);
    expect(bag.retired.size).toBeGreaterThan(0);
    expect(bag.retired.size).toBeLessThanOrEqual(WILDERNESS_RETIRED_CACHE_SIZE);

    for (let i = 0; i < 160; i++) wild.update(400, 400, i / 60);
    const reused = [...bag.chunks].filter(([key, chunk]) => home.get(key) === chunk.group);
    expect(reused.length).toBeGreaterThan(0);
    expect(reused.length).toBe(home.size);

    wild.dispose();
    terrain.dispose();
  });

  it('refreshes the detail ring of a chunk the player walks into, ground untouched', () => {
    const { terrain, wild } = settled();
    // A zero budget guarantees exactly one upgrade per frame, so the pacing
    // assertion below does not depend on how fast this machine builds.
    wild.buildBudgetMs = 0;
    const bag = wild as unknown as ChunkBag;
    const outerX = 400 + WILDERNESS_CHUNK_SIZE * 2;
    const outerCx = Math.floor(outerX / WILDERNESS_CHUNK_SIZE);
    const cz = Math.floor(400 / WILDERNESS_CHUNK_SIZE);
    const key = `${outerCx}:${cz}`;
    const chunk = bag.chunks.get(key);
    expect(chunk).toBeDefined();
    // Outer rings are thinner, not empty: the detail layer still carries
    // undergrowth, flowers, elephant-ear clumps and a lighter grass carpet.
    expect(chunk!.detailRing).toBe(WILDERNESS_STREAM_RADIUS);
    const outerDetailMeshes = countDrawCalls(chunk!.detail);
    const outerGrass = grassInstances(chunk!.detail);
    const outerWeight = detailWeight(chunk!.detail);
    expect(outerDetailMeshes).toBeGreaterThan(0);
    expect(outerGrass).toBeGreaterThan(0);
    const ground = chunk!.group.children.find((child) => child.name === 'wilderness-ground');
    expect(ground).toBeDefined();

    const centreX = outerCx * WILDERNESS_CHUNK_SIZE + WILDERNESS_CHUNK_SIZE / 2;
    wild.update(centreX, 400, 200);
    for (let i = 0; i < 120; i++) {
      const ringsBefore = new Map([...bag.chunks].map(([k, c]) => [k, c.detailRing]));
      wild.update(centreX, 400, 200 + i / 60);
      // With a zero budget, detail rebuilds are paced to one per frame.
      const rebuilt = [...bag.chunks].filter(([k, c]) => ringsBefore.has(k) && ringsBefore.get(k) !== c.detailRing);
      expect(rebuilt.length).toBeLessThanOrEqual(1);
    }

    const live = bag.chunks.get(key)!;
    expect(live.detailRing).toBe(0);
    // Ring 0 is denser than the outer ring: strictly more grass instances and
    // detail geometry, and never fewer merged material buckets.
    expect(countDrawCalls(live.detail)).toBeGreaterThanOrEqual(outerDetailMeshes);
    expect(grassInstances(live.detail)).toBeGreaterThan(outerGrass);
    expect(detailWeight(live.detail)).toBeGreaterThan(outerWeight);
    expect(live.group.children.find((child) => child.name === 'wilderness-ground')).toBe(ground);

    wild.dispose();
    terrain.dispose();
  });
});

describe('chunk build budget', () => {
  it('defaults to a small positive per-frame budget', () => {
    const terrain = new TerrainSystem({ segments: 48 });
    const wild = new WildernessSystem(terrain);

    expect(wild.buildBudgetMs).toBe(WILDERNESS_BUILD_BUDGET_MS);
    expect(wild.buildBudgetMs).toBeGreaterThan(0);
    expect(wild.buildBudgetMs).toBeLessThanOrEqual(16);

    wild.dispose();
    terrain.dispose();
  });

  it('with a zero budget builds exactly one stage per frame and still completes', () => {
    const terrain = new TerrainSystem({ segments: 48 });
    const wild = new WildernessSystem(terrain);
    // Zero is the deterministic floor: the first stage is guaranteed, and the
    // elapsed check (>= 0) stops every further stage in that frame. A chunk
    // is three stages (ground, trees, detail), so it lands every third frame.
    wild.buildBudgetMs = 0;
    const bag = wild as unknown as ChunkBag;

    wild.update(400, 400, 0);
    expect(wild.loadedChunkCount).toBe(0); // ground stage only
    expect(bag.pending.length).toBeGreaterThan(1);

    wild.update(400, 400, 1 / 60);
    expect(wild.loadedChunkCount).toBe(0); // trees stage
    wild.update(400, 400, 2 / 60);
    expect(wild.loadedChunkCount).toBe(1); // detail stage completes it

    // Progress is guaranteed, so pumping eventually drains the whole ring.
    for (let i = 3; i < 240 && bag.pending.length > 0; i++) wild.update(400, 400, i / 60);
    expect(bag.pending).toHaveLength(0);
    expect(wild.loadedChunkCount).toBe((2 * WILDERNESS_STREAM_RADIUS + 1) ** 2);

    wild.dispose();
    terrain.dispose();
  });

  it('keeps building within a frame while time remains in the budget', () => {
    const terrain = new TerrainSystem({ segments: 48 });
    const wild = new WildernessSystem(terrain);
    const bag = wild as unknown as ChunkBag;

    // Freeze the clock: elapsed never advances, so the whole pending ring
    // fits inside the budget and lands in the first frame. That proves the
    // pacing is time-based rather than a hard one-chunk-per-frame cap.
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    try {
      wild.update(400, 400, 0);
    } finally {
      now.mockRestore();
    }

    expect(bag.pending).toHaveLength(0);
    expect(wild.loadedChunkCount).toBe((2 * WILDERNESS_STREAM_RADIUS + 1) ** 2);

    wild.dispose();
    terrain.dispose();
  });
});

describe('home-region cell merge', () => {
  function scattered(material: THREE.Material, spread: number, step: number) {
    const group = new THREE.Group();
    for (let x = -spread / 2 + 4; x < spread / 2; x += step) {
      for (let z = -spread / 2 + 4; z < spread / 2; z += step) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
        mesh.position.set(x, 1, z);
        group.add(mesh);
      }
    }
    return group;
  }

  it('keeps every merged bounding sphere inside one cell instead of the region', () => {
    const group = scattered(new THREE.MeshStandardMaterial(), 256, 16);
    const sources = countDrawCalls(group);

    const merged = mergeGroupByCell(group);
    expect(merged).toBeGreaterThan(1);
    expect(countDrawCalls(group)).toBe(merged);
    expect(countDrawCalls(group)).toBeLessThan(sources);

    const mergedMeshes: THREE.Mesh[] = [];
    group.traverse((o) => { if (o instanceof THREE.Mesh) mergedMeshes.push(o); });
    const regionRadius = Math.hypot(256, 256) / 2;
    for (const mesh of mergedMeshes) {
      expect(mesh.geometry.boundingSphere).not.toBeNull();
      expect(mesh.geometry.boundingSphere!.radius).toBeLessThan(MERGE_CELL_SIZE);
      expect(mesh.geometry.boundingSphere!.radius).toBeLessThan(regionRadius / 4);
    }
  });

  it('buckets a boundary-straddling mesh by its centroid, never splitting it', () => {
    const material = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    for (const x of [27, 30]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 2), material);
      mesh.position.set(x, 1, 0);
      group.add(mesh);
    }

    expect(mergeGroupByCell(group)).toBe(1);
    const mesh = group.children[0] as THREE.Mesh;
    expect(mesh.geometry.boundingBox!.min.x).toBeCloseTo(23, 5);
    expect(mesh.geometry.boundingBox!.max.x).toBeCloseTo(34, 5);
    expect(mesh.castShadow).toBe(false);
  });

  it('preserves the shadow flags of its sources', () => {
    const material = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    const caster = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    caster.castShadow = true;
    const quiet = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    quiet.position.x = 1.5;
    group.add(caster, quiet);

    expect(mergeGroupByCell(group)).toBe(1);
    const mesh = group.children[0] as THREE.Mesh;
    expect(mesh.castShadow).toBe(true);
    expect(mesh.receiveShadow).toBe(false);
  });

  it('bakes into a clone, so shared geometry is neither mutated nor double-transformed', () => {
    const shared = new THREE.BoxGeometry(1, 1, 1);
    shared.computeBoundingBox();
    const original = shared.boundingBox!.clone();
    const material = new THREE.MeshStandardMaterial();
    const group = new THREE.Group();
    for (const x of [0, 10]) {
      const mesh = new THREE.Mesh(shared, material);
      mesh.position.set(x, 0, 0);
      group.add(mesh);
    }

    expect(mergeGroupByCell(group)).toBe(1);

    // The source buffer must be exactly where it was.
    expect(shared.boundingBox!.min.x).toBeCloseTo(original.min.x, 5);
    expect(shared.boundingBox!.max.x).toBeCloseTo(original.max.x, 5);
    expect(shared.boundingBox!.min.y).toBeCloseTo(original.min.y, 5);

    // Two 1 m cubes 10 m apart span 11 m: not 1 m, and not 12 m.
    const box = (group.children[0] as THREE.Mesh).geometry.boundingBox!;
    expect(box.max.x - box.min.x).toBeCloseTo(11, 5);
    expect(box.min.x).toBeCloseTo(-0.5, 5);
    expect(box.max.x).toBeCloseTo(10.5, 5);
  });
});
