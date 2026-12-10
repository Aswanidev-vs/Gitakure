import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';
import type { GameplayContext, GameplayModule } from '@/game/gameplay/types';
import {
  COOK_ANIM_SECONDS,
  CookingSession,
  FUEL_ITEM,
  RECIPES,
  canCook,
  dishFlavour,
  hasFuel,
  recipeById,
  recipeName,
  recipeRows,
  type Recipe,
} from './recipes';
import type { CookingUiSlice } from './ui';

// The hearth at the village campfire: a stake tripod, a brass pot on a cord,
// and five dishes the player can make over the fire that is already there.
//
// The rules live in ./recipes.ts with no renderer attached; this file owns the
// meshes, the 4.5 s timer and the panel's command surface.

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
  private mealsCooked = 0;

  init(ctx: GameplayContext): void {
    this.ctx = ctx;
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

    // The shell republishes gameplay state at 4 Hz on its own; this keeps the
    // countdown honest if that ever stops, without flooding the bridge.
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
      case 'cook':
        return this.startCook(payload, ctx);
      case 'cancel':
        return this.cancelCook(ctx);
      case 'eat':
        return this.eat(payload, ctx);
      default:
        return false;
    }
  }

  ui(): CookingUiSlice {
    const pantry = this.ctx?.inventory ?? null;
    const session = this.session;
    return {
      open: this.open,
      recipes: pantry ? recipeRows(pantry) : [],
      cooking: session?.busy ?? false,
      progress: session?.progress ?? 0,
      fuel: pantry ? pantry.count(FUEL_ITEM) : 0,
      hint: this.hint(),
    };
  }

  serialize(): { mealsCooked: number } {
    return { mealsCooked: this.mealsCooked };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const meals = (saved as { mealsCooked?: unknown }).mealsCooked;
    if (typeof meals === 'number' && Number.isFinite(meals) && meals >= 0) {
      this.mealsCooked = Math.floor(meals);
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    // A module swap should not eat the ingredients of a dish mid-cook.
    this.session?.cancel();
    this.session = null;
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

  private startCook(payload: unknown, ctx: GameplayContext): boolean {
    const session = this.session;
    if (!session) return false;
    const recipe = resolveRecipe(payload);
    if (!recipe) return false;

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
    this.uiRefreshLeft = UI_REFRESH_SECONDS;
    ctx.setAnim('cook', COOK_ANIM_SECONDS);
    ctx.toast(`${recipeName(recipe)} goes into the pot.`, 'info');
    ctx.refreshUi();
    return true;
  }

  private cancelCook(ctx: GameplayContext): boolean {
    const dropped = this.session?.cancel() ?? null;
    if (!dropped) return false;
    this.hideSteam();
    // The cook pose is a one-shot; ask for idle to hand the rig back early.
    ctx.setAnim('idle');
    ctx.toast('You lift the pot off. The ingredients go back in the basket.', 'info');
    ctx.refreshUi();
    return true;
  }

  private eat(payload: unknown, ctx: GameplayContext): boolean {
    const recipe = recipeById(resolveDishId(payload) ?? '');
    if (!recipe) return false;

    if (!ctx.inventory.remove(recipe.id, 1)) {
      ctx.toast(`There is no ${recipeName(recipe).toLowerCase()} in the pack.`, 'warn');
      ctx.refreshUi();
      return true;
    }
    ctx.stats.restore(recipe.stamina);
    ctx.stats.heal(recipe.health);
    ctx.toast(dishFlavour(recipe), 'success');
    ctx.refreshUi();
    return true;
  }

  private finish(recipe: Recipe, ctx: GameplayContext): void {
    this.hideSteam();
    ctx.inventory.add(recipe.id, 1);
    this.mealsCooked++;
    ctx.toast(`${recipeName(recipe)} is ready.`, 'success');
    ctx.refreshUi();
  }

  private hint(): string {
    const pantry = this.ctx?.inventory;
    if (!pantry) return 'The pot hangs over the fire.';
    const active = this.session?.active;
    if (active) return `${recipeName(active)} is on the fire.`;
    if (!hasFuel(pantry)) return 'The fire wants wood. Nothing goes in the pot until it has some.';
    if (!RECIPES.some((recipe) => canCook(recipe, pantry))) {
      return 'Nothing in the basket makes a whole dish yet.';
    }
    return 'The pot is hot. Choose one thing to cook.';
  }
}

/** Accepts a bare recipe id or `{ recipeId }`. */
function resolveRecipe(payload: unknown): Recipe | null {
  return recipeById(resolveId(payload, 'recipeId') ?? '');
}

/** Accepts a bare dish id or `{ dishId }`. */
function resolveDishId(payload: unknown): string | null {
  return resolveId(payload, 'dishId');
}

function resolveId(payload: unknown, key: string): string | null {
  if (typeof payload === 'string') return payload;
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}
