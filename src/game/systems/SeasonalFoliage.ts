import * as THREE from 'three';
import type { SeasonSystem } from '@/game/systems/SeasonSystem';

export type FoliageKind = 'sakura' | 'broadleaf' | 'foliage' | 'grass';

const KIND_WEIGHT: Record<FoliageKind, number> = {
  sakura: 0.55,
  broadleaf: 0.45,
  foliage: 0.35,
  grass: 0.22,
};

const EASE_RATE = 1.6;

type FoliageMaterial = THREE.MeshToonMaterial | THREE.MeshStandardMaterial;

interface Entry {
  material: FoliageMaterial;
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
  }

  private retarget(entry: Entry): void {
    entry.target.copy(entry.baseColor).lerp(this.tint, entry.weight);
  }
}
