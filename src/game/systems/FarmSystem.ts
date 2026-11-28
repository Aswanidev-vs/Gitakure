import * as THREE from 'three';
import { cone, blob } from '@/game/procedural/geometry';
import { MAT } from '@/game/procedural/materials';

// A small, Stardew-inspired farming loop: plant seeds in the village plot,
// crops grow as world time advances, then harvest them for food. All state is
// serializable so it can be saved with the rest of the game.

const GROW_TIME = 0.16; // fraction of a day from seed to harvest in spring
export const GROWTH_BY_SEASON: Record<string, number> = {
  spring: 1, summer: 1.25, monsoon: 1.1, autumn: 0.8, winter: 0.3,
};

export interface FarmSave {
  plantedAt: number | null; // absolute time (day + fraction) when planted
  crop: string;
}

export class FarmSystem {
  readonly group = new THREE.Group();
  private plantedAt: number | null = null;
  private crop = 'flower';
  private shoot: THREE.Mesh;
  private bud: THREE.Mesh;

  constructor(x: number, y: number, z: number) {
    this.group.name = 'farm-plot';
    this.group.position.set(x, y, z);

    // Tilled soil patch.
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), MAT.dirt());
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.02;
    soil.receiveShadow = true;
    this.group.add(soil);
    for (let i = 0; i < 3; i++) {
      const furrow = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 0.08), MAT.woodDark());
      furrow.position.set(0, 0.05, -0.8 + i * 0.8);
      this.group.add(furrow);
    }

    // Owned clone: the shared MAT.leafMid() is season-tinted as canopy, and a
    // crop shoot should read by growth stage, not by season.
    this.shoot = new THREE.Mesh(cone(0.07, 0.3, 6), MAT.leafMid().clone());
    this.shoot.position.y = 0.05;
    this.bud = new THREE.Mesh(blob(0.12, 0.9, 7), MAT.flowerPink());
    this.bud.position.y = 0.34;
    this.shoot.visible = this.bud.visible = false;
    this.group.add(this.shoot, this.bud);
  }

  get isPlanted(): boolean {
    return this.plantedAt !== null;
  }

  ready = false;
  progressValue = 0;

  /** Current prompt label for the plot. */
  get label(): string {
    if (!this.isPlanted) return 'Plant sakura seeds';
    return this.ready ? 'Harvest the crop' : 'Water the sprouts';
  }

  plant(absoluteTime: number): boolean {
    if (this.isPlanted) return false;
    this.plantedAt = absoluteTime;
    this.ready = false;
    this.shoot.visible = true;
    this.bud.visible = false;
    this.shoot.scale.setScalar(0.3);
    return true;
  }

  /** Returns the harvested crop id, or null if not ready. */
  harvest(): string | null {
    if (!this.ready) return null;
    const crop = this.crop;
    this.plantedAt = null;
    this.ready = false;
    this.shoot.visible = this.bud.visible = false;
    return crop;
  }

  update(absoluteTime: number, season: string = 'spring'): void {
    if (this.plantedAt === null) return;
    // Crops grow fastest in summer and lie nearly dormant in winter.
    const rate = GROWTH_BY_SEASON[season] ?? 1;
    const progress = Math.min(1, Math.max(0, ((absoluteTime - this.plantedAt) / GROW_TIME) * rate));
    this.progressValue = progress;
    this.shoot.scale.setScalar(0.3 + progress * 0.7);
    this.bud.visible = progress > 0.6;
    this.ready = progress >= 1;
  }

  serialize(): FarmSave {
    return { plantedAt: this.plantedAt, crop: this.crop };
  }

  load(save: FarmSave | undefined): void {
    if (!save) return;
    this.plantedAt = save.plantedAt;
    this.crop = save.crop || 'flower';
    this.shoot.visible = this.plantedAt !== null;
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
}
