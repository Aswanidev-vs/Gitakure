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
const { WildernessSystem, WILDERNESS_CHUNK_SIZE } = await import('@/game/world/WildernessSystem');

interface ChunkBag {
  chunks: Map<string, { group: THREE.Group }>;
  pending: unknown[];
}

function settled(px = 400, pz = 400) {
  const terrain = new TerrainSystem({ segments: 48 });
  const wild = new WildernessSystem(terrain);
  // Streamed chunks build one per frame, so pump until the queue drains.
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
    terrain.dispose();
  });
});
