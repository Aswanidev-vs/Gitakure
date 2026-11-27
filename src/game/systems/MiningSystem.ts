// Small quarry loop: a handful of rock nodes that yield stone/ore when struck,
// then slowly regenerate. Pure logic with serializable node state.

export interface QuarryNode {
  id: string;
  x: number;
  z: number;
  /** Seconds of world time until this node regrows; 0 means available. */
  cooldown: number;
}

const RESPAWN_SECONDS = 25;

export class MiningSystem {
  readonly nodes: QuarryNode[] = [
    { id: 'quarry-1', x: 24, z: 10, cooldown: 0 },
    { id: 'quarry-2', x: 26, z: 16, cooldown: 0 },
    { id: 'quarry-3', x: 21, z: 19, cooldown: 0 },
  ];

  /** Strike a node. Returns its reward id, or null if depleted. */
  mine(id: string, luck = 0.5): string | null {
    const node = this.nodes.find((n) => n.id === id);
    if (!node || node.cooldown > 0) return null;
    node.cooldown = RESPAWN_SECONDS;
    return luck > 0.65 ? 'ore' : 'stone';
  }

  update(dt: number): void {
    for (const node of this.nodes) node.cooldown = Math.max(0, node.cooldown - dt);
  }

  isAvailable(id: string): boolean {
    return this.nodes.some((n) => n.id === id && n.cooldown === 0);
  }

  serialize(): Record<string, number> {
    return Object.fromEntries(this.nodes.map((n) => [n.id, n.cooldown]));
  }

  load(saved: Record<string, number> | undefined): void {
    if (!saved) return;
    for (const node of this.nodes) {
      const value = saved[node.id];
      if (typeof value === 'number' && Number.isFinite(value)) node.cooldown = Math.max(0, value);
    }
  }
}
