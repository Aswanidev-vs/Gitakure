import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BASIN_SIZE,
  BasinSystem,
  CULTURE_IDS,
  CULTURES,
  basinInfoAt,
  cellHash,
} from '@/game/world/BasinSystem';
import { DeltaStore, HOME_CELL, migrateLegacySaves, type DeltaBackend, type WorldDelta } from '@/game/world/DeltaStore';
import { TerrainSystem } from '@/game/world/TerrainSystem';

function fakeBackend(): DeltaBackend & { rows: Map<string, WorldDelta> } {
  const rows = new Map<string, WorldDelta>();
  return {
    rows,
    all: async () => [...rows.values()],
    put: async (delta) => { rows.set(delta.cell, delta); },
  };
}

describe('infinite basins and five cultures', () => {
  it('gives the origin basin the Surali home identity and deterministic names everywhere', () => {
    const home = basinInfoAt(0, 0, 1);
    expect(home.key).toBe('0:0');
    expect(home.culture).toBe('surali');
    expect(home.climate).toBe('backwater-reeds');
    expect(home.name.length).toBeGreaterThan(3);

    for (const [x, z] of [[800, -600], [-1200, 900], [512, 512]]) {
      const a = basinInfoAt(x, z, 7);
      const b = basinInfoAt(x, z, 7);
      expect(a).toEqual(b);
      expect(CULTURES[a.culture]).toBeDefined();
    }
    expect(cellHash(1, 3, 4)).not.toBe(cellHash(1, 4, 3));
  });

  it('has five divine, singable cultures with distinct names', () => {
    expect(CULTURE_IDS).toEqual(['surali', 'vayara', 'niruna', 'arvale', 'elyra']);
    expect(new Set(CULTURE_IDS.map((id) => CULTURES[id].name)).size).toBe(5);
    for (const id of CULTURE_IDS) {
      expect(CULTURES[id].epithet.length).toBeGreaterThan(3);
      expect(CULTURES[id].name.length).toBeLessThanOrEqual(7);
    }
  });

  it('streams a bounded ring of cultural landmarks and restores lit hearths', () => {
    const terrain = new TerrainSystem({ segments: 32 });
    const basins = new BasinSystem(1, terrain);
    for (let i = 0; i < 24; i++) basins.update(0, 0);

    expect(basins.loadedLandmarkCount).toBeGreaterThan(0);
    expect(basins.loadedLandmarkCount).toBeLessThanOrEqual(9);
    let meshes = 0;
    basins.group.traverse((o) => { if (o instanceof THREE.Mesh) meshes++; });
    // At most three merged draws per landmark keeps the budget predictable.
    expect(meshes).toBeLessThanOrEqual(basins.loadedLandmarkCount * 3);

    const hearth = basins.hearths[0] ?? null;
    if (hearth) {
      basins.setHearthLit(hearth.key, true);
      expect(basins.isHearthLit(hearth.key)).toBe(true);
      basins.restoreLitHearths([hearth.key]);
      expect(basins.hearths.find((h) => h.key === hearth.key)?.lit).toBe(true);
    }

    // Walking far away retires old landmarks rather than growing the graph.
    for (let i = 0; i < 200; i++) basins.update(BASIN_SIZE * 4 + i, BASIN_SIZE * 3);
    expect(basins.loadedLandmarkCount).toBeLessThanOrEqual(9);
    basins.dispose();
    expect(basins.loadedLandmarkCount).toBe(0);
  });
});

describe('delta store and legacy save migration', () => {
  it('records edits idempotently and flushes only dirty cells', async () => {
    const backend = fakeBackend();
    const store = new DeltaStore(backend);
    expect(store.record(HOME_CELL, { id: 'h1', kind: 'hearth', x: 2, z: 3 })).toBe(true);
    expect(store.record(HOME_CELL, { id: 'h1', kind: 'hearth', x: 2, z: 3 })).toBe(false);
    store.setFlag(HOME_CELL, 'homeWoken', true);
    expect(store.pendingCount).toBe(1);
    await store.flush();
    expect(store.pendingCount).toBe(0);
    expect(backend.rows.get(HOME_CELL)?.edits).toHaveLength(1);

    const reloaded = new DeltaStore(backend);
    await reloaded.load();
    expect(reloaded.hasFlag(HOME_CELL, 'homeWoken')).toBe(true);
    expect(reloaded.editsFor(HOME_CELL)[0]?.id).toBe('h1');
  });

  it('migrates an existing cozy save into the origin hearth without touching the save', async () => {
    const saves = [{
      id: 1,
      player: { position: [7, 0, 3] as [number, number, number], rotation: 0 },
      world: { time: 0.72, day: 4, season: 'summon' as never, weather: 'clear' as never },
      updatedAt: 100,
    }];
    const deltas = new Map<string, WorldDelta>();
    const db = {
      gameState: { toArray: async () => saves },
      deltas: {
        get: async (cell: string) => deltas.get(cell),
        put: async (delta: WorldDelta) => { deltas.set(delta.cell, delta); },
      },
    } as unknown as Parameters<typeof migrateLegacySaves>[0];

    expect(await migrateLegacySaves(db)).toBe(1);
    expect(await migrateLegacySaves(db)).toBe(0);
    expect(saves[0]!.player.position).toEqual([7, 0, 3]);
    const cell = deltas.get(HOME_CELL)!;
    expect(cell.flags.legacyMigrated).toBe(true);
    expect(cell.flags.homeWoken).toBe(true);
    expect(cell.edits[0]?.x).toBe(7);
    expect(cell.edits).toHaveLength(1);
  });
});
