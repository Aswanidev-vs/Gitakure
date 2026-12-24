import { db } from '@/database/db';

/** A durable, reversible mark left by the player in one 256 m basin. */
export interface DeltaEdit {
  id: string;
  kind: 'hearth' | 'structure' | 'plantBed' | 'lantern' | 'bridge' | 'note';
  x: number;
  z: number;
  data?: Record<string, unknown>;
}

export interface WorldDelta {
  /** Basin cell key, e.g. "0:0". */
  cell: string;
  edits: DeltaEdit[];
  flags: Record<string, boolean>;
  updatedAt: number;
}

/** Minimal persistence contract so tests can run without IndexedDB. */
export interface DeltaBackend {
  all(): Promise<WorldDelta[]>;
  put(delta: WorldDelta): Promise<unknown>;
}

export const HOME_CELL = '0:0';

export function deltaBackendFromDexie(database: typeof db = db): DeltaBackend {
  return {
    all: () => database.deltas.toArray(),
    put: (delta) => database.deltas.put(delta),
  };
}

/**
 * One-time migration of an existing cozy save into the delta world.
 *
 * The original gameState row is never modified or deleted: the engine still
 * loads player position, time, inventory and relationships from it exactly as
 * before. Migration adds a single origin-basin delta so the old home becomes a
 * woken hearth and the new world knows the journey has already begun.
 * Idempotent: a second run does not duplicate the hearth.
 */
export async function migrateLegacySaves(
  database: Pick<typeof db, 'gameState' | 'deltas'>,
): Promise<number> {
  const saves = await database.gameState.toArray();
  if (saves.length === 0) return 0;
  const existing = await database.deltas.get(HOME_CELL);
  if (existing?.flags.legacyMigrated) return 0;
  const latest = saves.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  const edits = existing?.edits ?? [];
  if (!edits.some((e) => e.id === 'legacy-home-hearth')) {
    edits.push({
      id: 'legacy-home-hearth',
      kind: 'hearth',
      x: latest.player.position[0],
      z: latest.player.position[2],
      data: { day: latest.world.day, season: latest.world.season },
    });
  }
  await database.deltas.put({
    cell: HOME_CELL,
    edits,
    flags: { ...(existing?.flags ?? {}), legacyMigrated: true, homeWoken: true },
    updatedAt: Date.now(),
  });
  return 1;
}

/** In-memory cache of basin deltas, flushed through a serializable backend. */
export class DeltaStore {
  private readonly cells = new Map<string, WorldDelta>();
  private readonly dirty = new Set<string>();

  constructor(private readonly backend: DeltaBackend = deltaBackendFromDexie()) {}

  async load(): Promise<void> {
    const rows = await this.backend.all();
    this.cells.clear();
    for (const row of rows) {
      this.cells.set(row.cell, {
        cell: row.cell,
        edits: Array.isArray(row.edits) ? row.edits : [],
        flags: { ...(row.flags ?? {}) },
        updatedAt: row.updatedAt ?? 0,
      });
    }
    this.dirty.clear();
  }

  /** Record an edit by id so replay is idempotent. Returns true if new. */
  record(cell: string, edit: DeltaEdit): boolean {
    const delta = this.ensure(cell);
    if (delta.edits.some((e) => e.id === edit.id)) return false;
    delta.edits.push(edit);
    delta.updatedAt = Date.now();
    this.dirty.add(cell);
    return true;
  }

  /** Update a named status edit's payload (used for the persistent Ledger). */
  setData(cell: string, id: string, kind: DeltaEdit['kind'], data: Record<string, unknown>): void {
    const delta = this.ensure(cell);
    const existing = delta.edits.find((e) => e.id === id);
    if (existing) {
      existing.data = data;
      existing.kind = kind;
    } else {
      delta.edits.push({ id, kind, x: 0, z: 0, data });
    }
    delta.updatedAt = Date.now();
    this.dirty.add(cell);
  }

  setFlag(cell: string, flag: string, value: boolean): void {
    const delta = this.ensure(cell);
    if (delta.flags[flag] === value) return;
    delta.flags[flag] = value;
    delta.updatedAt = Date.now();
    this.dirty.add(cell);
  }

  editsFor(cell: string): readonly DeltaEdit[] {
    return this.cells.get(cell)?.edits ?? [];
  }

  flagsFor(cell: string): Readonly<Record<string, boolean>> {
    return this.cells.get(cell)?.flags ?? {};
  }

  hasFlag(cell: string, flag: string): boolean {
    return this.cells.get(cell)?.flags[flag] === true;
  }

  get pendingCount(): number {
    return this.dirty.size;
  }

  get cellCount(): number {
    return this.cells.size;
  }

  /** Persist only the cells touched since the last flush. */
  async flush(): Promise<void> {
    const cells = [...this.dirty];
    this.dirty.clear();
    for (const cell of cells) {
      const delta = this.cells.get(cell);
      if (delta) await this.backend.put({ ...delta, edits: [...delta.edits], flags: { ...delta.flags } });
    }
  }

  clear(): void {
    this.cells.clear();
    this.dirty.clear();
  }

  private ensure(cell: string): WorldDelta {
    let delta = this.cells.get(cell);
    if (!delta) {
      delta = { cell, edits: [], flags: {}, updatedAt: Date.now() };
      this.cells.set(cell, delta);
    }
    return delta;
  }
}
