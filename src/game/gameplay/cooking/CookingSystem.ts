import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import { registerDishes } from './dishes';
import {
  COOK_ANIM_SECONDS,
  CookingSession,
  DishBuff,
  FUEL_ITEM,
  RECIPES,
  SHARE_POINTS,
  SHARE_RADIUS,
  canCook,
  dishFlavour,
  footerFor,
  hasFuel,
  hearthState,
  hintFor,
  ledgerFrom,
  ledgerToSaved,
  nearestVillager,
  plateFor,
  recipeById,
  recipeRows,
  recordCook,
  restoreFor,
  type CookedRecord,
  type CookResult,
  type Quality,
  type Recipe,
} from './recipes';
import type { CookingUiSlice } from './ui';

// The hearth at the village campfire: a stake tripod, a brass pot on a cord,
// and the dishes the player can make over the fire that is already there.
//
// The rules live in ./recipes.ts with no renderer attached; this file owns the
// meshes, the clock, the cook's own ledger of what has come off the fire, and
// the panel's command surface.

const HEARTH_ID = 'cooking-hearth';
/** The pot stands beside the fire, not on top of its rest anchor: two stations
 * at one point meant one of them could never be prompted. */
const HEARTH_OFFSET = new THREE.Vector3(3.5, 0, 0);
const HEARTH_LABEL = 'Cook a meal';
const HEARTH_RADIUS = 2.0;

/** Tripod geometry, in metres, relative to the campfire. */
const FOOT_RADIUS = 0.95;
const APEX_Y = 1.95;
const POT_Y = 1.56;
const POT_HEIGHT = 0.3;
const POT_TOP_Y = POT_Y + POT_HEIGHT / 2;
const STEAM_BASE_Y = POT_TOP_Y + 0.44;

/** Fallback republish of the countdown while a dish is simmering. */
const UI_REFRESH_SECONDS = 0.25;

// The shared ledger credits points only through `gift`, and its gift list
// holds pantry staples rather than cooked dishes. A meal offered to a villager
// is banked through the same call with a marker the ledger already knows — the
// ledger keeps points, the pack keeps the food, and neither owns the other's
// list. Same arrangement as the family module's conversation credit.
const SHARE_CREDIT_ITEM = 'tea';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class CookingSystem implements GameplayModule {
  readonly id = 'cooking';

  private ctx: GameplayContext | null = null;
  private session: CookingSession | null = null;
  private group: THREE.Group | null = null;
  private steam: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private reducedMotion = false;
  private steamRise = 0;
  private uiRefreshLeft = 0;
  private open = false;
  /** What has come off this hearth: how often, and how well. */
  private ledger = new Map<string, CookedRecord>();
  private selectedId: string = RECIPES[0].id;
  private buff: DishBuff | null = null;
  /** Last published beat state, so the panel hears about a beat the tick it opens. */
  private beatOpen = false;
  private beatMissed = false;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
    registerDishes();
    if (!this.session) this.session = new CookingSession(ctx.inventory);
    this.reducedMotion = prefersReducedMotion();
    this.build(ctx);
    ctx.addInteractable({
      id: HEARTH_ID,
      label: HEARTH_LABEL,
      position: ctx.campfirePosition.clone().add(HEARTH_OFFSET),
      radius: HEARTH_RADIUS,
      onInteract: () => this.openHearth(),
    });
    ctx.refreshUi();
  }

  update(dt: number, ctx: GameplayContext): void {
    // A meal settles slowly, whether or not anything is on the fire.
    if (this.buff && !this.buff.tick(dt, ctx.stats)) this.buff = null;

    const session = this.session;
    if (!session?.busy) {
      if (this.steam?.visible) this.hideSteam();
      return;
    }

    this.animateSteam(dt);
    const finished = session.tick(dt);
    if (finished) {
      this.finish(finished, ctx);
      return;
    }

    // The beat is a short window, so it is published the tick it opens or
    // lapses; the shell's own 4 Hz republish keeps the rest honest.
    const open = session.beatOpen;
    const missed = session.beatMissed;
    if (open !== this.beatOpen || missed !== this.beatMissed) {
      this.beatOpen = open;
      this.beatMissed = missed;
      this.uiRefreshLeft = 0;
    }
    this.uiRefreshLeft -= dt;
    if (this.uiRefreshLeft <= 0) {
      this.uiRefreshLeft = UI_REFRESH_SECONDS;
      ctx.refreshUi();
    }
  }

  action(command: string, payload: unknown, ctx: GameplayContext): boolean {
    switch (command) {
      case 'open':
        this.openHearth();
        return true;
      case 'close':
        this.closeHearth(ctx);
        return true;
      case 'select':
        return this.select(payload, ctx);
      case 'cook':
        return this.startCook(payload, ctx);
      case 'mind':
        return this.mindFire(ctx);
      case 'cancel':
        return this.cancelCook(ctx);
      case 'eat':
        return this.eat(payload, ctx);
      case 'share':
        return this.share(payload, ctx);
      default:
        return false;
    }
  }

  ui(): CookingUiSlice {
    const ctx = this.ctx;
    const pantry = ctx?.inventory ?? null;
    const session = this.session;
    const cooking = session?.busy ?? false;
    const active = session?.active ?? null;
    const selected = this.selectedRecipe();
    const record = this.ledger.get(this.selectedId);
    const known = (record?.times ?? 0) > 0;
    const rows = pantry ? recipeRows(pantry, this.ledger) : [];
    const row = rows.find((item) => item.id === this.selectedId) ?? null;
    const fuel = pantry ? hasFuel(pantry) : false;
    const villager = this.nearVillager();
    const quality: Quality = active ? (session?.quality ?? 'plain') : (record?.best ?? 'plain');

    return {
      open: this.open,
      state: hearthState(cooking, fuel),
      hint: hintFor({
        cooking,
        active,
        beatOpen: session?.beatOpen ?? false,
        beatMissed: session?.beatMissed ?? false,
        mindedAs: session?.mindedAs ?? null,
        fuel,
        selected,
        known,
      }),
      plate: plateFor(selected, active, quality, known),
      recipes: rows,
      selected: this.selectedId,
      cooking,
      progress: session?.progress ?? 0,
      fuel: pantry ? pantry.count(FUEL_ITEM) : 0,
      footer: footerFor({
        cooking,
        beatOpen: session?.beatOpen ?? false,
        selected: selected !== null,
        canCook: row?.canCook ?? false,
        missing: row && !row.canCook ? row.note : null,
        ready: row?.ready ?? 0,
        villager,
      }),
    };
  }

  serialize(): { cooked: Record<string, CookedRecord> } {
    return ledgerToSaved(this.ledger);
  }

  load(saved: unknown): void {
    this.ledger = ledgerFrom(saved);
  }

  dispose(): void {
    const ctx = this.ctx;
    // A module swap should not eat the ingredients of a dish mid-cook.
    this.session?.cancel();
    this.session = null;
    this.buff = null;
    ctx?.removeInteractable(HEARTH_ID);
    if (this.group) {
      this.group.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
      ctx?.scene.remove(this.group);
    }
    // MAT.* come from the shared palette cache and are disposed with the world;
    // the steam puff is the only material this module owns.
    this.steam?.material.dispose();
    this.group = null;
    this.steam = null;
    this.ctx = null;
    this.open = false;
    this.uiRefreshLeft = 0;
    this.beatOpen = false;
    this.beatMissed = false;
  }

  // --- The station --------------------------------------------------------

  private build(ctx: GameplayContext): void {
    const group = new THREE.Group();
    group.name = 'cooking-hearth';
    group.position.copy(ctx.campfirePosition).add(HEARTH_OFFSET);

    const wood = MAT.woodDark();
    const brass = MAT.brass();
    const cord = MAT.rope();
    const up = new THREE.Vector3(0, 1, 0);
    const apex = new THREE.Vector3(0, APEX_Y, 0);

    // Three stakes leaning in to a common apex.
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const foot = new THREE.Vector3(Math.cos(angle) * FOOT_RADIUS, 0, Math.sin(angle) * FOOT_RADIUS);
      const direction = apex.clone().sub(foot);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.048, direction.length(), 6), wood);
      leg.position.copy(foot).add(apex).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(up, direction.normalize());
      group.add(leg);
    }

    // Cord from the apex down to the pot's bail.
    const cordLength = Math.max(0.02, APEX_Y - POT_TOP_Y);
    const cordMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, cordLength, 4), cord);
    cordMesh.position.y = POT_TOP_Y + cordLength / 2;
    group.add(cordMesh);

    // The pot: a tapered brass body, a rolled rim and an arched bail.
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, POT_HEIGHT, 12), brass);
    body.position.y = POT_Y;
    group.add(body);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.021, 5, 12), brass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = POT_TOP_Y;
    group.add(rim);

    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.014, 4, 10, Math.PI), brass);
    bail.position.y = POT_TOP_Y;
    bail.rotation.y = 0.6;
    group.add(bail);

    // One soft puff, visible only while something is on the fire.
    const steam = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xf6eee2, transparent: true, opacity: 0, depthWrite: false }),
    );
    steam.name = 'cooking-steam';
    steam.position.y = STEAM_BASE_Y;
    steam.visible = false;
    group.add(steam);

    ctx.scene.add(group);
    this.group = group;
    this.steam = steam;
  }

  private animateSteam(dt: number): void {
    const steam = this.steam;
    if (!steam || this.reducedMotion) return;
    this.steamRise = (this.steamRise + dt * 0.5) % 1;
    const rise = this.steamRise;
    steam.visible = true;
    steam.position.y = STEAM_BASE_Y + rise * 0.42;
    steam.scale.setScalar(0.7 + rise * 0.7);
    // Faint at both ends of the rise, thickest halfway up.
    steam.material.opacity = Math.sin(rise * Math.PI) * 0.3;
  }

  private hideSteam(): void {
    if (!this.steam) return;
    this.steamRise = 0;
    this.steam.visible = false;
    this.steam.material.opacity = 0;
  }

  // --- Commands -----------------------------------------------------------

  private openHearth(): void {
    if (this.open) return;
    this.open = true;
    this.ctx?.refreshUi();
  }

  private closeHearth(ctx: GameplayContext): void {
    if (!this.open && !this.session?.busy) return;
    // Closing the panel takes the pot off the fire: nothing cooks unseen.
    this.cancelCook(ctx);
    this.open = false;
    ctx.refreshUi();
  }

  private select(payload: unknown, ctx: GameplayContext): boolean {
    const recipe = this.targetRecipe(payload);
    if (!recipe) return false;
    this.selectedId = recipe.id;
    ctx.refreshUi();
    return true;
  }

  private startCook(payload: unknown, ctx: GameplayContext): boolean {
    const session = this.session;
    if (!session) return false;
    const recipe = this.targetRecipe(payload);
    if (!recipe) return false;
    this.selectedId = recipe.id;

    if (session.busy) {
      ctx.toast('Something is already in the pot.', 'warn');
      ctx.refreshUi();
      return true;
    }
    if (!canCook(recipe, ctx.inventory)) {
      ctx.toast(
        hasFuel(ctx.inventory)
          ? 'The basket is short of what this dish needs.'
          : 'The fire wants wood before anything goes in the pot.',
        'warn',
      );
      ctx.refreshUi();
      return true;
    }
    if (!session.begin(recipe)) {
      ctx.toast('The pot would not take it.', 'warn');
      ctx.refreshUi();
      return true;
    }

    this.open = true;
    this.steamRise = 0;
    this.beatOpen = false;
    this.beatMissed = false;
    this.uiRefreshLeft = UI_REFRESH_SECONDS;
    ctx.setAnim('cook', COOK_ANIM_SECONDS);
    ctx.toast(`${recipe.name} goes into the pot.`, 'info');
    ctx.refreshUi();
    return true;
  }

  private mindFire(ctx: GameplayContext): boolean {
    const session = this.session;
    if (!session?.busy || !session.active) return false;
    const mastery = this.ledger.get(session.active.id)?.times ?? 0;
    const quality = session.mind(mastery);
    if (!quality) {
      ctx.toast(
        session.beatMissed ? 'That moment has passed. The pot stays where it is.' : 'The fire is not asking yet.',
        'info',
      );
      ctx.refreshUi();
      return true;
    }
    this.beatOpen = false;
    ctx.toast(
      quality === 'perfect'
        ? 'You ease the pot back at exactly the right moment.'
        : 'You ease the pot back from the hottest of the flame.',
      'info',
    );
    ctx.refreshUi();
    return true;
  }

  private cancelCook(ctx: GameplayContext): boolean {
    const dropped = this.session?.cancel() ?? null;
    if (!dropped) return false;
    this.hideSteam();
    this.beatOpen = false;
    this.beatMissed = false;
    // The cook pose is a one-shot; ask for idle to hand the rig back early.
    ctx.setAnim('idle');
    ctx.toast('You lift the pot off. The ingredients go back in the basket.', 'info');
    ctx.refreshUi();
    return true;
  }

  private eat(payload: unknown, ctx: GameplayContext): boolean {
    const recipe = this.targetRecipe(payload);
    if (!recipe) return false;
    const name = recipe.name.toLowerCase();

    if (!ctx.inventory.remove(recipe.id, 1)) {
      ctx.toast(`There is no ${name} in the pack.`, 'warn');
      ctx.refreshUi();
      return true;
    }
    // A dish is worth the best it has ever come off your own fire at.
    const quality: Quality = this.ledger.get(recipe.id)?.best ?? 'plain';
    const gain = restoreFor(recipe, quality);
    ctx.stats.restore(gain.stamina);
    ctx.stats.heal(gain.health);
    this.buff = new DishBuff(recipe, quality);
    ctx.toast(dishFlavour(recipe), 'success');
    ctx.refreshUi();
    return true;
  }

  private share(payload: unknown, ctx: GameplayContext): boolean {
    const recipe = this.targetRecipe(payload);
    if (!recipe) return false;
    const name = recipe.name.toLowerCase();

    if (!ctx.inventory.has(recipe.id)) {
      ctx.toast(`There is no ${name} to offer.`, 'warn');
      ctx.refreshUi();
      return true;
    }
    const villager = this.nearVillager();
    if (!villager) {
      ctx.toast('There is nobody close enough to offer it to.', 'info');
      ctx.refreshUi();
      return true;
    }
    ctx.inventory.remove(recipe.id, 1);
    ctx.friendship.gift(villager, SHARE_CREDIT_ITEM, SHARE_POINTS);
    ctx.toast(`${villager} takes the ${name} and eats it slowly, standing by the fire.`, 'success');
    ctx.refreshUi();
    return true;
  }

  private finish(result: CookResult, ctx: GameplayContext): void {
    this.hideSteam();
    this.beatOpen = false;
    this.beatMissed = false;
    const { recipe, quality } = result;
    const name = recipe.name.toLowerCase();
    ctx.inventory.add(recipe.id, 1);
    recordCook(this.ledger, recipe.id, quality);
    ctx.toast(
      quality === 'perfect'
        ? `The ${name} comes off the fire at its best.`
        : quality === 'good'
          ? `The ${name} comes off the fire just right.`
          : `The ${name} is ready.`,
      quality === 'plain' ? 'info' : 'success',
    );
    ctx.refreshUi();
  }

  private selectedRecipe(): Recipe | null {
    return recipeById(this.selectedId) ?? RECIPES[0] ?? null;
  }

  /** A bare dish id, `{ recipeId }` or `{ dishId }`, or the chosen row when nothing is named. */
  private targetRecipe(payload: unknown): Recipe | null {
    if (payload === undefined || payload === null) return this.selectedRecipe();
    const id = resolveId(payload);
    return id ? recipeById(id) : null;
  }

  /** The closest villager standing near enough to be handed a dish. */
  private nearVillager(): string | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const near = nearestVillager(ctx.villagers(), ctx.player.group.position, SHARE_RADIUS);
    return near?.name ?? null;
  }
}

/** Reads a dish id out of a bare string or a `{ recipeId }` / `{ dishId }` payload. */
function resolveId(payload: unknown): string | null {
  if (typeof payload === 'string') return payload;
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const value = record.recipeId ?? record.dishId;
  return typeof value === 'string' ? value : null;
}
