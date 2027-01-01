export type MemoryKind = 'rest' | 'repair' | 'offering' | 'discovery' | 'kindness' | 'photo';

export interface WorldMemoryEntry {
  kind: MemoryKind;
  text: string;
  at: number;
  x: number;
  z: number;
}

export interface WorldMemorySnapshot {
  entries: WorldMemoryEntry[];
}

/**
 * Records small player deeds and surfaces them as ambient "the world remembers" lines.
 * Pure state - no Three.js dependency.
 */
export class WorldMemory {
  private entries: WorldMemoryEntry[] = [];
  private readonly max = 40;

  record(kind: MemoryKind, text: string, at: number, x = 0, z = 0): void {
    this.entries.push({ kind, text, at, x, z });
    if (this.entries.length > this.max) this.entries.splice(0, this.entries.length - this.max);
  }

  recent(count = 5): WorldMemoryEntry[] {
    return this.entries.slice(-count).reverse();
  }

  count(kind?: MemoryKind): number {
    if (!kind) return this.entries.length;
    return this.entries.filter((e) => e.kind === kind).length;
  }

  has(kind: MemoryKind): boolean {
    return this.entries.some((e) => e.kind === kind);
  }

  /** A gentle ambient line for HUD/toast, or null. */
  ambientLine(now: number): string | null {
    if (this.entries.length === 0) return null;
    // deterministic-ish pick based on time bucket
    const bucket = Math.floor(now / 45);
    const idx = bucket % this.entries.length;
    const e = this.entries[idx]!;
    const ago = Math.max(0, now - e.at);
    const when = ago < 120 ? 'just now' : ago < 600 ? 'earlier' : 'some time ago';
    return `The valley remembers: ${e.text} (${when}).`;
  }

  serialize(): WorldMemorySnapshot {
    return { entries: [...this.entries] };
  }

  load(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const d = data as { entries?: unknown };
    if (!Array.isArray(d.entries)) return;
    this.entries = [];
    for (const raw of d.entries) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as Record<string, unknown>;
      if (typeof e.kind !== 'string' || typeof e.text !== 'string') continue;
      this.entries.push({
        kind: e.kind as MemoryKind,
        text: e.text,
        at: typeof e.at === 'number' ? e.at : 0,
        x: typeof e.x === 'number' ? e.x : 0,
        z: typeof e.z === 'number' ? e.z : 0,
      });
    }
    if (this.entries.length > this.max) this.entries.splice(0, this.entries.length - this.max);
  }
}
