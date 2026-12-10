import type * as THREE from 'three';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';
import type { InventorySystem } from '@/game/systems/InventorySystem';
import type { InteractionSystem, Interactable } from '@/game/systems/InteractionSystem';
import type { GameBridge } from '@/game/core/GameBridge';
import type { WaterField } from '@/game/physics/WaterField';
import type { AnimState } from '@/game/animations/AnimationStateMachine';
import type { Rng } from '@/utils/rng';
import type { Season } from '@/types';
import type { ActionResult, ToastTone } from '@/types/gameplay';
import type { PlayerStats } from './PlayerStats';
import type { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import type { GameDirector } from './GameDirector';
import type { FeedbackSystem } from '@/game/systems/FeedbackSystem';

export interface Villager {
  name: string;
  position: THREE.Vector3;
}

// The contract between the game shell and every gameplay module.
//
// A module never reaches into Game.ts. It receives this context, registers its
// interactables, reads the world samplers, and publishes one serializable UI
// slice. That keeps fishing, farming, animals, cooking and family independent
// of one another and safe to load, save and dispose in isolation.

export interface WorldClock {
  /** Day fraction, 0..1. */
  timeOfDay: number;
  day: number;
  season: Season;
}

export interface GameplayContext {
  readonly scene: THREE.Scene;
  readonly player: Player;
  readonly movement: MovementSystem;
  readonly inventory: InventorySystem;
  readonly interactions: InteractionSystem;
  readonly water: WaterField;
  readonly stats: PlayerStats;
  readonly bridge: GameBridge;
  readonly rng: Rng;
  /** Fixed world landmarks modules can build stations around. */
  readonly campfirePosition: THREE.Vector3;
  readonly benchPosition: THREE.Vector3;
  /** Live villager roster: names plus current positions. */
  villagers(): Villager[];
  /** Shared friendship ledger, so gifts and family progress agree. */
  readonly friendship: FriendshipSystem;
  /** The one current intention. Modules never own progression themselves. */
  readonly director: GameDirector;
  /** Animation, sound, effect and text response for one action. */
  readonly feedback: FeedbackSystem;

  /** Terrain height at a point. */
  heightAt(x: number, z: number): number;
  /** Spawn a water ripple ring at a world position (splash, oar, raindrop). */
  ripple(x: number, z: number, strength?: number): void;
  /** Register an `[F]` interactable with the world. */
  addInteractable(item: Interactable): void;
  removeInteractable(id: string): void;
  /** Drive the player's animation state machine. */
  setAnim(state: AnimState, duration?: number): void;
  /** Record a verb's consequence and let the director advance the current goal. */
  reportAction(action: string, payload?: Record<string, unknown>): ActionResult;
  /** Short, non-blocking world message. */
  toast(text: string, tone?: ToastTone): void;
  /** Ask the runtime to re-publish the UI state. */
  refreshUi(): void;
  clock(): WorldClock;
}

export interface GameplayModule {
  readonly id: string;
  /** One-time setup: build meshes, register interactables, restore state. */
  init(ctx: GameplayContext): void;
  /** Per fixed tick. */
  update(dt: number, ctx: GameplayContext): void;
  /**
   * UI-driven command, e.g. "cast", "harvest", "select-recipe".
   * Return true when the module handled it.
   */
  action?(command: string, payload: unknown, ctx: GameplayContext): boolean;
  /** Serializable slice published to the DOM layer. */
  ui(): unknown;
  serialize?(): unknown;
  load?(saved: unknown): void;
  dispose?(): void;
}
