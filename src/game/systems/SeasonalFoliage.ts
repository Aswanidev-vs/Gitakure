import * as THREE from 'three';
import type { SeasonSystem } from '@/game/systems/SeasonSystem';

export type FoliageKind = 'sakura' | 'broadleaf' | 'foliage' | 'grass' | 'ground';

const KIND_WEIGHT: Record<FoliageKind, number> = {
  sakura: 0.55,
  broadleaf: 0.45,
  foliage: 0.35,
  grass: 0.22,
  ground: 0.8,
};

/**
 * Ground tints are multipliers over vertex colours, so channels may exceed 1:
 * winter frost brightens (values >1), monsoon wet earth darkens and cools.
 */
const GROUND_TINT: Record<string, [number, number, number]> = {
  spring: [1.03, 1.0, 0.96],
  summer: [1.0, 1.0, 1.0],
  monsoon: [0.82, 0.95, 0.92],
  autumn: [1.08, 0.98, 0.8],
  winter: [1.12, 1.18, 1.28],
};

const EASE_RATE = 1.6;

type FoliageMaterial = THREE.MeshToonMaterial | THREE.MeshStandardMaterial;

interface Entry {
  material: FoliageMaterial;
  kind: FoliageKind;
  baseColor: THREE.Color;
  target: THREE.Color;
  weight: number;
}

/**
 * Registering a shared `MAT.*` singleton tints every object using it, which is
 * what the world wants for canopy. Anything that must NOT follow the seasons
 * (crop shoots, keepsake saplings) has to pass its own `.clone()`.
 */
export class SeasonalFoliage {
  private readonly seasons: SeasonSystem;
  private readonly entries = new Map<string, Entry>();
  private readonly tint = new THREE.Color();
  private readonly groundTint = new THREE.Color(1, 1, 1);
  private readonly onSeason: () => void;
  private disposed = false;

  constructor(seasons: SeasonSystem) {
    this.seasons = seasons;
    this.onSeason = () => {
      if (this.disposed) return;
      this.refreshTargets();
    };
    this.seasons.onSeasonChange(this.onSeason);
  }

  register(material: FoliageMaterial, kind: FoliageKind, opts?: { strength?: number }): void {
    if (this.entries.has(material.uuid)) return;
    const strength = Math.max(0, opts?.strength ?? 1);
    const entry: Entry = {
      material,
      kind,
      baseColor: material.color.clone(),
      target: material.color.clone(),
      weight: Math.min(1, strength * KIND_WEIGHT[kind]),
    };
    this.entries.set(material.uuid, entry);
    this.refreshTint();
    this.retarget(entry);
  }

  apply(immediate: boolean): void {
    this.refreshTargets();
    if (!immediate) return;
    for (const entry of this.entries.values()) {
      entry.material.color.copy(entry.target);
    }
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * EASE_RATE);
    for (const entry of this.entries.values()) {
      entry.material.color.lerp(entry.target, k);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.seasons.offSeasonChange(this.onSeason);
    for (const entry of this.entries.values()) {
      entry.material.color.copy(entry.baseColor);
    }
    this.entries.clear();
  }

  private refreshTargets(): void {
    this.refreshTint();
    for (const entry of this.entries.values()) this.retarget(entry);
  }

  private refreshTint(): void {
    this.tint.copy(this.seasons.foliageTint());
    const g = GROUND_TINT[this.seasons.season] ?? [1, 1, 1];
    this.groundTint.setRGB(g[0]!, g[1]!, g[2]!);
  }

  private retarget(entry: Entry): void {
    entry.target.copy(entry.baseColor).lerp(entry.kind === 'ground' ? this.groundTint : this.tint, entry.weight);
  }
}
