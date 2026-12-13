import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '../types';
import {
  MAX_STAGE,
  MIN_WATER,
  PLOT_COUNT,
  advancePlot,
  canHarvest,
  canTill,
  canWater,
  cropName,
  createPlots,
  harvestPlot,
  parsePlots,
  plantPlot,
  plotCenter,
  plotHint,
  plotId,
  plotLabel,
  plotView,
  SEED_CROPS,
  serializePlots,
  tillPlot,
  waterPlot,
  type FarmingUiState,
  type Plot,
} from './plotLogic';

// Six terrace beds on the paddy slopes: the world-side half of farming.
//
// All rules live in ./plotLogic.ts. This class builds the beds, keeps one
// interactable per bed in sync with its state, feeds world hours into the growth
// function, and publishes a serializable slice for FarmingPanel.vue.

const SOIL_W = 2.0;
const SOIL_D = 1.8;
const SOIL_H = 0.18;
const TURF_H = 0.22;
const INTERACT_RADIUS = 1.8;
/**
 * A paused game, a save reload or a clock jump can report a whole day at once.
 * Growth is capped here so nothing leaps from seed to ripe in a single frame.
 */
const MAX_STEP_HOURS = 4;

const STEM_LAYOUT: readonly (readonly [number, number, number][])[] = [
  [[-0.5, -0.35, 0.06], [0.05, 0.15, -0.05], [0.55, -0.25, 0.04]],
  [[-0.6, -0.4, 0.05], [-0.15, 0.3, -0.06], [0.25, -0.3, 0.05], [0.65, 0.25, -0.04]],
  [[-0.65, -0.4, 0.04], [-0.25, 0.3, -0.05], [0.15, -0.35, 0.03], [0.55, 0.25, -0.06], [-0.05, 0.05, 0.05]],
  [[-0.65, -0.4, 0.04], [-0.25, 0.3, -0.05], [0.15, -0.35, 0.03], [0.55, 0.25, -0.06], [-0.05, 0.05, 0.05]],
];
const STEM_HEIGHT = [0.16, 0.34, 0.58, 0.72];
const LEAF_LAYOUT: readonly (readonly [number, number, number])[] = [
  [-0.45, 0.1, 0.6],
  [0.35, -0.1, -0.7],
  [0, -0.35, 1.2],
];
const FRUIT_LAYOUT: readonly (readonly [number, number])[] = [
  [-0.3, 0.1],
  [0.3, -0.1],
];

export class FarmingSystem implements GameplayModule {
  readonly id = 'farming';

  private ctx: GameplayContext | null = null;
  private readonly root = new THREE.Group();
  private plots: Plot[] = createPlots();

  // Scene graph handles, one entry per plot, in plot order.
  private readonly turfMeshes: THREE.Mesh[] = [];
  private readonly soilMeshes: THREE.Mesh[] = [];
  private readonly stageGroups: THREE.Group[][] = [];
  private readonly fruitMeshes: THREE.Mesh[][] = [];

  // Owned resources: the geometry set is shared by all six beds and the
  // materials are per-system clones of the palette, so disposal here can never
  // pull a material out from under another module.
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private matSoil!: THREE.MeshToonMaterial;
  private matTurf!: THREE.MeshToonMaterial;
  private matSprout!: THREE.MeshToonMaterial;
  private matPlant!: THREE.MeshToonMaterial;
  private matFruit: Record<string, THREE.MeshToonMaterial> = {};
  private geoSoil!: THREE.BoxGeometry;
  private geoTurf!: THREE.BoxGeometry;
  private stemGeometries: THREE.BufferGeometry[] = [];
  private geoLeaf!: THREE.BoxGeometry;
  private geoFruit!: THREE.BoxGeometry;
  private built = false;

  private open = false;
  private selected = 0;
  private lastAbsoluteHours = 0;
  private hasHoe = false;
  private hasCan = false;
  private seeds: Record<string, number> = { seed_rice: 0, seed_banana: 0, seed_chili: 0 };

  // --- Lifecycle ----------------------------------------------------------

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    if (!this.built) {
      this.buildResources();
      for (let i = 0; i < PLOT_COUNT; i++) this.buildPlot(i, ctx);
      this.built = true;
    }
    ctx.scene.add(this.root);
    this.lastAbsoluteHours = this.absoluteHours(ctx);
    this.refreshTools(ctx);
    this.refreshAll(ctx);
  }

  dispose(): void {
    if (this.ctx) {
      for (let i = 0; i < PLOT_COUNT; i++) this.ctx.removeInteractable(plotId(i));
    }
    this.root.removeFromParent();
    this.root.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.turfMeshes.length = 0;
    this.soilMeshes.length = 0;
    this.stageGroups.length = 0;
    this.fruitMeshes.length = 0;
    this.stemGeometries = [];
    this.built = false;
    this.ctx = null;
  }

  // --- Tick ---------------------------------------------------------------

  update(_dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    this.refreshTools(ctx);

    const absolute = this.absoluteHours(ctx);
    const elapsed = absolute - this.lastAbsoluteHours;
    this.lastAbsoluteHours = absolute;
    // A reloaded save or a shifted clock can move time backwards; only forward
    // movement grows anything.
    const hours = Math.min(Math.max(elapsed, 0), MAX_STEP_HOURS);
    if (hours <= 0) return;

    for (let i = 0; i < this.plots.length; i++) {
      const plot = this.plots[i]!;
      const result = advancePlot(plot, hours, ctx.clock().season);
      if (!result.staged && !result.ripened) continue;
      this.refreshPlot(i, ctx);
      if (result.ripened) {
        ctx.toast(`${cropName(plot.cropId)} is ready to cut.`, 'success');
        // Growth is continuous, so the 4 Hz publish is enough for it; a crop
        // finishing is a discrete event worth showing at once.
        ctx.refreshUi();
      }
    }
  }

  // --- Commands -----------------------------------------------------------

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    this.ctx = ctx;
    this.refreshTools(ctx);
    switch (command) {
      case 'open':
        this.open = true;
        ctx.refreshUi();
        return true;
      case 'close':
        this.open = false;
        ctx.refreshUi();
        return true;
      case 'select-plot': {
        const index = this.indexOf(payload);
        if (index === null) return false;
        this.selected = index;
        ctx.refreshUi();
        return true;
      }
      case 'till':
        return this.till(ctx, this.indexOf(payload) ?? this.selected);
      case 'plant':
        return this.plant(ctx, payload, this.selected);
      case 'water':
        return this.water(ctx, this.indexOf(payload) ?? this.selected);
      case 'harvest':
        return this.harvest(ctx, this.indexOf(payload) ?? this.selected);
      default:
        return false;
    }
  }

  private till(ctx: GameplayContext, index: number): boolean {
    const plot = this.plots[index]!;
    if (!canTill(plot)) {
      ctx.toast('That bed is already broken.', 'info');
      return true;
    }
    if (!ctx.inventory.has('hoe')) {
      ctx.toast('You need a garden hoe for that.', 'warn');
      return true;
    }
    this.selected = index;
    tillPlot(plot);
    this.refreshPlot(index, ctx);
    ctx.setAnim('farm_till', 1.1);
    ctx.feedback?.play('till');
    ctx.toast('The turf breaks into a seed bed.', 'success');
    ctx.refreshUi();
    return true;
  }

  private plant(ctx: GameplayContext, payload: unknown, fallback: number): boolean {
    const index = this.indexOf(payload) ?? fallback;
    const plot = this.plots[index]!;
    const seedId = typeof payload === 'string' ? payload : 'seed_rice';
    if (!SEED_CROPS[seedId]) {
      ctx.toast('That is not seed you can sow.', 'warn');
      return true;
    }
    if (plot.state !== 'tilled') {
      ctx.toast('Till the bed before sowing.', 'warn');
      return true;
    }
    if (!ctx.inventory.has(seedId)) {
      ctx.toast('You have none of that seed left.', 'warn');
      return true;
    }
    if (!ctx.inventory.remove(seedId, 1)) return true;
    this.selected = index;
    plantPlot(plot, seedId);
    this.refreshPlot(index, ctx);
    ctx.toast(`${cropName(plot.cropId)} sown.`, 'success');
    ctx.refreshUi();
    return true;
  }

  private water(ctx: GameplayContext, index: number): boolean {
    const plot = this.plots[index]!;
    if (!canWater(plot)) {
      ctx.toast('Nothing on that bed needs water.', 'info');
      return true;
    }
    if (!ctx.inventory.has('watering_can')) {
      ctx.toast('You need the watering can for that.', 'warn');
      return true;
    }
    this.selected = index;
    waterPlot(plot);
    this.refreshPlot(index, ctx);
    ctx.setAnim('farm_water');
    ctx.feedback?.play('water');
    ctx.refreshUi();
    return true;
  }

  private harvest(ctx: GameplayContext, index: number): boolean {
    const plot = this.plots[index]!;
    if (!canHarvest(plot)) {
      ctx.toast('Nothing on that bed is ready yet.', 'info');
      return true;
    }
    const result = harvestPlot(plot, () => ctx.rng.next());
    if (!result) return true;
    this.selected = index;
    ctx.inventory.add(result.cropId, result.cropCount);
    ctx.inventory.add(result.seedId, result.seedCount);
    ctx.setAnim('farm_till', 1.1);
    ctx.feedback?.play('gather');
    this.refreshPlot(index, ctx);
    const seeds = result.seedCount === 1 ? 'seed' : 'seeds';
    ctx.toast(`Harvested ${cropName(result.cropId).toLowerCase()}. ${result.seedCount} ${seeds} kept back.`, 'success');
    ctx.refreshUi();
    return true;
  }

  /** E on a bed: do the obvious thing, or open the panel when a choice is due. */
  private interact(index: number, ctx: GameplayContext): void {
    const plot = this.plots[index]!;
    this.selected = index;
    switch (plot.state) {
      case 'wild':
      case 'harvested':
        this.till(ctx, index);
        return;
      case 'tilled':
        this.open = true;
        ctx.toast('Choose a seed to sow.', 'info');
        ctx.refreshUi();
        return;
      case 'planted':
        if (plot.water <= MIN_WATER) this.water(ctx, index);
        else {
          this.open = true;
          ctx.refreshUi();
        }
        return;
      case 'ripe':
        this.harvest(ctx, index);
        return;
    }
  }

  // --- UI -----------------------------------------------------------------

  ui(): FarmingUiState {
    const selected = this.plots[this.selected] ?? this.plots[0]!;
    return {
      open: this.open,
      selected: selected.index,
      plots: this.plots.map(plotView),
      seeds: { ...this.seeds },
      hasHoe: this.hasHoe,
      hasCan: this.hasCan,
      hint: plotHint(selected, this.hasHoe, this.hasCan),
    };
  }

  serialize(): { plots: Plot[] } {
    return { plots: serializePlots(this.plots) };
  }

  load(saved: unknown): void {
    this.plots = parsePlots(saved);
    this.selected = Math.max(0, Math.min(PLOT_COUNT - 1, this.selected));
    if (this.built && this.ctx) {
      // Loaded beds may be at any state; redraw before the next frame.
      for (let i = 0; i < PLOT_COUNT; i++) this.refreshPlot(i, this.ctx);
      this.ctx.refreshUi();
    }
  }

  // --- Scene --------------------------------------------------------------

  private buildResources(): void {
    this.matSoil = this.ownMaterial(MAT.dirt());
    this.matTurf = this.ownMaterial(MAT.groundGrass());
    this.matSprout = this.ownMaterial(MAT.leafLight());
    this.matPlant = this.ownMaterial(MAT.leafMid());
    this.matFruit = {
      rice: this.ownMaterial(MAT.rope()),
      banana: this.ownMaterial(MAT.bamboo()),
      chili: this.ownMaterial(MAT.vermillion()),
    };

    this.stemGeometries = STEM_HEIGHT.map((height) => this.ownGeometry(new THREE.BoxGeometry(0.09, height, 0.09)));
    this.geoSoil = this.ownGeometry(new THREE.BoxGeometry(SOIL_W, SOIL_H, SOIL_D));
    this.geoTurf = this.ownGeometry(new THREE.BoxGeometry(SOIL_W, TURF_H, SOIL_D));
    this.geoLeaf = this.ownGeometry(new THREE.BoxGeometry(0.3, 0.02, 0.14));
    this.geoFruit = this.ownGeometry(new THREE.BoxGeometry(0.1, 0.16, 0.1));
  }

  private buildPlot(index: number, ctx: GameplayContext): void {
    const group = new THREE.Group();
    const center = plotCenter(index);
    // Seat the bed a hair into the ground so a sloping terrace corner cannot
    // show daylight under the box edge.
    group.position.set(center.x, ctx.heightAt(center.x, center.z) - 0.06, center.z);
    this.root.add(group);

    const turf = new THREE.Mesh(this.geoTurf, this.matTurf);
    turf.position.y = TURF_H / 2;
    group.add(turf);
    this.turfMeshes[index] = turf;

    const soil = new THREE.Mesh(this.geoSoil, this.matSoil);
    soil.position.y = SOIL_H / 2;
    group.add(soil);
    this.soilMeshes[index] = soil;

    const stages: THREE.Group[] = [];
    const fruits: THREE.Mesh[] = [];
    for (let stage = 0; stage <= MAX_STAGE; stage++) {
      const stageGroup = this.buildStage(stage, fruits);
      stageGroup.visible = false;
      group.add(stageGroup);
      stages.push(stageGroup);
    }
    this.stageGroups[index] = stages;
    this.fruitMeshes[index] = fruits;

    ctx.addInteractable({
      id: plotId(index),
      label: plotLabel(this.plots[index]!),
      position: new THREE.Vector3(center.x, group.position.y, center.z),
      radius: INTERACT_RADIUS,
      onInteract: () => {
        if (this.ctx) this.interact(index, this.ctx);
      },
    });
  }

  /** One crop silhouette per growth step, all sharing the bed's geometry set. */
  private buildStage(stage: number, fruits: THREE.Mesh[]): THREE.Group {
    const group = new THREE.Group();
    const layout = STEM_LAYOUT[stage] ?? STEM_LAYOUT[0]!;
    const geometry = this.stemGeometries[stage] ?? this.stemGeometries[0]!;
    const height = STEM_HEIGHT[stage] ?? STEM_HEIGHT[0]!;
    const material = stage === 0 ? this.matSprout : this.matPlant;

    for (const [x, z, tilt] of layout) {
      const stem = new THREE.Mesh(geometry, material);
      stem.position.set(x, SOIL_H + height / 2, z);
      stem.rotation.z = tilt;
      group.add(stem);
    }

    if (stage >= 2) {
      for (const [x, z, spin] of LEAF_LAYOUT) {
        const leaf = new THREE.Mesh(this.geoLeaf, this.matPlant);
        leaf.position.set(x, SOIL_H + height * 0.45, z);
        leaf.rotation.y = spin;
        group.add(leaf);
      }
    }

    if (stage === MAX_STAGE) {
      for (const [x, z] of FRUIT_LAYOUT) {
        const fruit = new THREE.Mesh(this.geoFruit, this.matPlant);
        fruit.position.set(x, SOIL_H + height * 0.7, z);
        group.add(fruit);
        fruits.push(fruit);
      }
    }
    return group;
  }

  private refreshAll(ctx: GameplayContext): void {
    for (let i = 0; i < this.plots.length; i++) this.refreshPlot(i, ctx);
  }

  private refreshPlot(index: number, ctx: GameplayContext): void {
    const plot = this.plots[index];
    if (!plot) return;
    const stages = this.stageGroups[index];
    if (stages) {
      const showCrop = plot.state === 'planted' || plot.state === 'ripe';
      for (let stage = 0; stage <= MAX_STAGE; stage++) {
        stages[stage]!.visible = showCrop && plot.stage === stage;
      }
      if (showCrop) {
        const fruitMaterial = (plot.cropId && this.matFruit[plot.cropId]) || this.matPlant;
        for (const fruit of this.fruitMeshes[index] ?? []) fruit.material = fruitMaterial;
      }
    }
    const turf = this.turfMeshes[index];
    if (turf) turf.visible = plot.state === 'wild';
    const soil = this.soilMeshes[index];
    if (soil) soil.visible = plot.state !== 'wild';
    ctx.interactions.setLabel(plotId(index), plotLabel(plot));
  }

  // --- Helpers ------------------------------------------------------------

  private absoluteHours(ctx: GameplayContext): number {
    const clock = ctx.clock();
    return clock.day * 24 + clock.timeOfDay * 24;
  }

  private refreshTools(ctx: GameplayContext): void {
    this.hasHoe = ctx.inventory.has('hoe');
    this.hasCan = ctx.inventory.has('watering_can');
    this.seeds = {
      seed_rice: ctx.inventory.count('seed_rice'),
      seed_banana: ctx.inventory.count('seed_banana'),
      seed_chili: ctx.inventory.count('seed_chili'),
    };
  }

  /** Payload may be a plot index or a seed id; only an index selects a bed. */
  private indexOf(payload: unknown): number | null {
    if (typeof payload === 'number' && Number.isInteger(payload) && payload >= 0 && payload < PLOT_COUNT) {
      return payload;
    }
    if (typeof payload === 'object' && payload !== null) {
      const index = (payload as { index?: unknown }).index;
      if (typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < PLOT_COUNT) return index;
    }
    return null;
  }

  private ownMaterial(base: THREE.Material): THREE.MeshToonMaterial {
    const clone = base.clone() as THREE.MeshToonMaterial;
    this.materials.push(clone);
    return clone;
  }

  private ownGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }
}
