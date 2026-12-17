import * as THREE from 'three';
import { TOON_GRADIENT_MAP } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '../types';
import { CropKit } from './cropMeshes';
import { cropDefForSeed, sowingLine } from './crops';
import { registerFarmItems } from './items';
import {
  CROP_LIST,
  MAX_STAGE,
  MIN_WATER,
  PLOT_COUNT,
  SEED_BASKET_ID,
  SEED_CROPS,
  advancePlot,
  applyRain,
  basketCenter,
  basketLabel,
  canHarvest,
  canTill,
  canWater,
  cropName,
  createPlots,
  fieldStatusWord,
  harvestPlot,
  parseFarm,
  plantPlot,
  plotCenter,
  plotHint,
  plotId,
  plotLabel,
  plotView,
  seedForSeason,
  serializePlots,
  tillPlot,
  waterPlot,
  type FarmingUiState,
  type Plot,
} from './plotLogic';

// Six terrace beds on the paddy slopes: the world-side half of farming.
//
// All rules live in ./plotLogic.ts and ./crops.ts. This class builds the beds
// and their crop silhouettes, keeps one interactable per bed in sync with its
// state, feeds world hours and day boundaries into the growth and rain rules,
// and publishes a serializable slice for FarmingPanel.vue.

const SOIL_W = 2.0;
const SOIL_D = 1.8;
const SOIL_H = 0.18;
const TURF_H = 0.22;
const INTERACT_RADIUS = 1.8;
const BASKET_RADIUS = 1.6;
/**
 * A paused game, a save reload or a clock jump can report a whole day at once.
 * Growth is capped here so nothing leaps from seed to ripe in a single frame.
 */
const MAX_STEP_HOURS = 4;

// Backwater Kasavu ground colours (DIRECTION.md §7), used for the beds and the
// basket only; the crops bring their own palette in ./cropMeshes.ts.
const COLOR_PADDY = 0x7c9a45;
const COLOR_DRY_EARTH = 0x9c5f42;
const COLOR_WET_EARTH = 0x6b4a32;
const COLOR_COIR = 0xc0a574;
const COLOR_SAND = 0xd6c293;
const COLOR_CLOTH = 0xede7d6;

export class FarmingSystem implements GameplayModule {
  readonly id = 'farming';

  private ctx: GameplayContext | null = null;
  private readonly root = new THREE.Group();
  private plots: Plot[] = createPlots();

  // Scene graph handles, one entry per plot, in plot order.
  private readonly bedGroups: THREE.Group[] = [];
  private readonly turfMeshes: THREE.Mesh[] = [];
  private readonly soilMeshes: THREE.Mesh[] = [];
  private cropGroups: (THREE.Group | null)[] = [];
  private cropKeys: string[] = [];

  // Owned bed resources: the geometry set is shared by all six beds and the
  // materials are this system's own, so disposal here can never pull a material
  // out from under another module.
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly cropKit = new CropKit();
  private matSoilDry!: THREE.MeshToonMaterial;
  private matSoilWet!: THREE.MeshToonMaterial;
  private matTurf!: THREE.MeshToonMaterial;
  private geoSoil!: THREE.BoxGeometry;
  private geoTurf!: THREE.BoxGeometry;
  private built = false;

  private open = false;
  private selected = 0;
  private lastAbsoluteHours = 0;
  private lastDay = 0;
  private hasHoe = false;
  private hasCan = false;
  private seeds: Record<string, number> = {};
  private basketDay = 0;

  // --- Lifecycle ----------------------------------------------------------

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    registerFarmItems();
    if (!this.built) {
      this.buildResources();
      for (let i = 0; i < PLOT_COUNT; i++) this.buildPlot(i, ctx);
      this.buildBasket(ctx);
      this.built = true;
    }
    ctx.scene.add(this.root);
    this.lastAbsoluteHours = this.absoluteHours(ctx);
    this.lastDay = ctx.clock().day;
    this.refreshTools(ctx);
    this.refreshAll(ctx);
    this.refreshBasket(ctx);
  }

  dispose(): void {
    if (this.ctx) {
      for (let i = 0; i < PLOT_COUNT; i++) this.ctx.removeInteractable(plotId(i));
      this.ctx.removeInteractable(SEED_BASKET_ID);
    }
    this.root.removeFromParent();
    this.root.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.cropKit.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.bedGroups.length = 0;
    this.turfMeshes.length = 0;
    this.soilMeshes.length = 0;
    this.cropGroups = [];
    this.cropKeys = [];
    this.built = false;
    this.ctx = null;
  }

  // --- Tick ---------------------------------------------------------------

  update(_dt: number, ctx: GameplayContext): void {
    this.ctx = ctx;
    this.refreshTools(ctx);
    this.advanceDay(ctx);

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

  /** Day boundary: the soil takes the rain, and the basket fills again. */
  private advanceDay(ctx: GameplayContext): void {
    const clock = ctx.clock();
    if (this.lastDay === 0) {
      this.lastDay = clock.day;
      return;
    }
    if (clock.day === this.lastDay) return;
    this.lastDay = clock.day;

    const rain = applyRain(this.plots, clock.season, clock.day);
    if (rain.rained) {
      ctx.toast(rain.wetted > 0 ? 'Rain over the terrace beds.' : 'Rain falls on the terraces.', 'info');
      this.refreshAll(ctx);
    }
    this.refreshBasket(ctx);
    ctx.refreshUi();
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
      case 'take-seed':
        return this.takeSeed(ctx);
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
    const seedId = this.seedOf(payload);
    const def = cropDefForSeed(seedId);
    if (!def || !SEED_CROPS[seedId]) {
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
    ctx.feedback?.play('gather');
    ctx.toast(sowingLine(def.id, ctx.clock().season), 'success');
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
    waterPlot(plot, ctx.clock().day);
    this.refreshPlot(index, ctx);
    ctx.setAnim('farm_water');
    ctx.feedback?.play('water');
    ctx.toast('The bed drinks and the soil darkens.', 'success');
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
    const seeds = result.seedCount === 1 ? 'seed packet' : 'seed packets';
    ctx.toast(
      `Cut ${result.cropCount} ${cropName(result.cropId).toLowerCase()}. ${result.seedCount} ${seeds} kept back.`,
      'success',
    );
    ctx.refreshUi();
    return true;
  }

  /** The seed basket at the head of the beds: one packet a morning, never a shop. */
  private takeSeed(ctx: GameplayContext): boolean {
    const clock = ctx.clock();
    if (this.basketDay === clock.day) {
      ctx.toast('The basket is bare until morning.', 'info');
      return true;
    }
    const seedId = seedForSeason(clock.season, clock.day);
    const def = cropDefForSeed(seedId);
    if (!def) return false;
    ctx.inventory.add(seedId, 1);
    this.basketDay = clock.day;
    this.refreshTools(ctx);
    this.refreshBasket(ctx);
    ctx.feedback?.play('gather');
    ctx.toast(`${def.seedName} from the basket.`, 'success');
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
    const clock = this.ctx ? this.ctx.clock() : { timeOfDay: 0, day: 1, season: 'spring' as const };
    const selected = this.plots[this.selected] ?? this.plots[0]!;
    return {
      open: this.open,
      selected: selected.index,
      plots: this.plots.map(plotView),
      seeds: { ...this.seeds },
      hasHoe: this.hasHoe,
      hasCan: this.hasCan,
      hint: plotHint(selected, this.hasHoe, this.hasCan, clock.season),
      statusWord: fieldStatusWord(this.plots),
      day: clock.day,
      season: clock.season,
      ripeCount: this.plots.filter(canHarvest).length,
      basketReady: this.basketDay !== clock.day,
    };
  }

  serialize(): { plots: Plot[]; basketDay: number } {
    return { plots: serializePlots(this.plots), basketDay: this.basketDay };
  }

  load(saved: unknown): void {
    const farm = parseFarm(saved);
    this.plots = farm.plots;
    this.basketDay = farm.basketDay;
    this.selected = Math.max(0, Math.min(PLOT_COUNT - 1, this.selected));
    if (this.built && this.ctx) {
      // Loaded beds may be at any state; redraw before the next frame.
      for (let i = 0; i < PLOT_COUNT; i++) this.refreshPlot(i, this.ctx);
      this.refreshBasket(this.ctx);
      this.ctx.refreshUi();
    }
  }

  // --- Scene --------------------------------------------------------------

  private buildResources(): void {
    this.matSoilDry = this.ownMaterial(COLOR_DRY_EARTH);
    this.matSoilWet = this.ownMaterial(COLOR_WET_EARTH);
    this.matTurf = this.ownMaterial(COLOR_PADDY);

    this.geoSoil = this.ownGeometry(new THREE.BoxGeometry(SOIL_W, SOIL_H, SOIL_D));
    this.geoTurf = this.ownGeometry(new THREE.BoxGeometry(SOIL_W, TURF_H, SOIL_D));
  }

  private buildPlot(index: number, ctx: GameplayContext): void {
    const group = new THREE.Group();
    const center = plotCenter(index);
    // Seat the bed a hair into the ground so a sloping terrace corner cannot
    // show daylight under the box edge.
    group.position.set(center.x, ctx.heightAt(center.x, center.z) - 0.06, center.z);
    this.root.add(group);
    this.bedGroups[index] = group;

    const turf = new THREE.Mesh(this.geoTurf, this.matTurf);
    turf.position.y = TURF_H / 2;
    group.add(turf);
    this.turfMeshes[index] = turf;

    const soil = new THREE.Mesh(this.geoSoil, this.matSoilDry);
    soil.position.y = SOIL_H / 2;
    group.add(soil);
    this.soilMeshes[index] = soil;

    this.cropGroups[index] = null;
    this.cropKeys[index] = '';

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

  private buildBasket(ctx: GameplayContext): void {
    const center = basketCenter();
    const group = new THREE.Group();
    group.position.set(center.x, ctx.heightAt(center.x, center.z), center.z);
    this.root.add(group);

    const body = new THREE.Mesh(
      this.ownGeometry(new THREE.CylinderGeometry(0.2, 0.16, 0.26, 8)),
      this.ownMaterial(COLOR_COIR),
    );
    body.position.y = 0.13;
    group.add(body);

    const rim = new THREE.Mesh(
      this.ownGeometry(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8)),
      this.ownMaterial(COLOR_SAND),
    );
    rim.position.y = 0.27;
    group.add(rim);

    const packet = new THREE.Mesh(
      this.ownGeometry(new THREE.BoxGeometry(0.16, 0.05, 0.12)),
      this.ownMaterial(COLOR_CLOTH),
    );
    packet.position.set(0.02, 0.3, -0.01);
    packet.rotation.y = 0.4;
    group.add(packet);

    ctx.addInteractable({
      id: SEED_BASKET_ID,
      label: basketLabel(true),
      position: new THREE.Vector3(center.x, group.position.y + 0.3, center.z),
      radius: BASKET_RADIUS,
      onInteract: () => {
        if (this.ctx) this.takeSeed(this.ctx);
      },
    });
  }

  private refreshAll(ctx: GameplayContext): void {
    for (let i = 0; i < this.plots.length; i++) this.refreshPlot(i, ctx);
  }

  private refreshPlot(index: number, ctx: GameplayContext): void {
    const plot = this.plots[index];
    if (!plot) return;
    this.refreshCropMesh(index, plot);

    const turf = this.turfMeshes[index];
    if (turf) turf.visible = plot.state === 'wild';
    const soil = this.soilMeshes[index];
    if (soil) {
      soil.visible = plot.state !== 'wild';
      // The soil itself says whether it holds water, in one step, on the
      // events that change it rather than every frame.
      const wanted = plot.water > MIN_WATER ? this.matSoilWet : this.matSoilDry;
      if (soil.material !== wanted) soil.material = wanted;
    }
    ctx.interactions.setLabel(plotId(index), plotLabel(plot));
  }

  /** One silhouette per bed, rebuilt only when its crop or growth step changes. */
  private refreshCropMesh(index: number, plot: Plot): void {
    const growing = (plot.state === 'planted' || plot.state === 'ripe') && plot.cropId !== null;
    const key = growing ? `${plot.cropId}:${Math.min(MAX_STAGE, plot.stage)}` : '';
    if (key === this.cropKeys[index]) return;
    this.cropKeys[index] = key;

    const previous = this.cropGroups[index];
    if (previous) previous.removeFromParent();
    this.cropGroups[index] = null;
    const bed = this.bedGroups[index];
    if (!key || !bed) return;

    const group = this.cropKit.build(plot.cropId, plot.stage);
    group.position.y = SOIL_H;
    bed.add(group);
    this.cropGroups[index] = group;
  }

  private refreshBasket(ctx: GameplayContext): void {
    const ready = this.basketDay !== ctx.clock().day;
    ctx.interactions.setLabel(SEED_BASKET_ID, basketLabel(ready));
  }

  // --- Helpers ------------------------------------------------------------

  private absoluteHours(ctx: GameplayContext): number {
    const clock = ctx.clock();
    return clock.day * 24 + clock.timeOfDay * 24;
  }

  private refreshTools(ctx: GameplayContext): void {
    this.hasHoe = ctx.inventory.has('hoe');
    this.hasCan = ctx.inventory.has('watering_can');
    const seeds: Record<string, number> = {};
    for (const def of CROP_LIST) seeds[def.seedId] = ctx.inventory.count(def.seedId);
    this.seeds = seeds;
  }

  /** Payload may be a bed index, a seed id or a `{ index, seedId }` bag. */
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

  private seedOf(payload: unknown): string {
    if (typeof payload === 'string') return payload;
    if (typeof payload === 'object' && payload !== null) {
      const seedId = (payload as { seedId?: unknown }).seedId;
      if (typeof seedId === 'string') return seedId;
    }
    return 'seed_rice';
  }

  private ownMaterial(color: number): THREE.MeshToonMaterial {
    const material = new THREE.MeshToonMaterial({ color, gradientMap: TOON_GRADIENT_MAP });
    this.materials.push(material);
    return material;
  }

  private ownGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }
}
