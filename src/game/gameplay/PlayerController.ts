import * as THREE from 'three';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem, CylinderCollider } from '@/game/systems/MovementSystem';
import type { CameraController } from '@/game/rendering/CameraController';
import type { InteractionSystem } from '@/game/systems/InteractionSystem';
import type { Lighting } from '@/game/rendering/Lighting';
import { AnimationStateMachine, ONE_SHOT_STATES, locomotionFor, type AnimState } from '@/game/animations/AnimationStateMachine';

// Everything that happens to the avatar each tick, in one place: input-driven
// movement, solid collision, the animation state, the follow camera and the
// shadow anchor. Game.ts owns *when* this runs; this module owns *what* runs.

export interface PlayerControllerDeps {
  player: Player;
  movement: MovementSystem;
  camera: CameraController;
  interactions: InteractionSystem;
  lighting: Lighting;
  animations: AnimationStateMachine;
  /** Meshes the third-person camera must not clip through. */
  cameraColliders: THREE.Object3D[];
}

export interface ControllerFrame {
  menuMode: boolean;
  /** Other actors that block the player this tick. */
  blockers: readonly CylinderCollider[];
}

export interface ControllerResult {
  speed: number;
  swimming: boolean;
  airborne: boolean;
  /** Facing yaw written to the player state (first-person follows the camera). */
  rotation: number;
}

export class PlayerController {
  private readonly deps: PlayerControllerDeps;
  private lastState: AnimState = 'idle';
  private wasAirborne = false;

  constructor(deps: PlayerControllerDeps) {
    this.deps = deps;
  }

  /** Animation authority shared with the gameplay modules. */
  get animations(): AnimationStateMachine {
    return this.deps.animations;
  }

  /**
   * Pick the state the rig should be in. One-shots win until they finish, so a
   * cast or a hoe swing is never cut short by the locomotion resolver.
   */
  private resolveState(speed: number, frame: ControllerFrame): AnimState {
    const { player, movement } = this.deps;
    if (this.deps.animations.busy) return this.deps.animations.state;
    if (frame.menuMode) return 'sit';
    if (movement.isSitting) return 'sit';
    if (movement.isSwimming) return locomotionFor(speed, false, true);
    if (movement.isGliding) return 'glide';
    if (movement.isAirborne) return 'jump';
    const state = locomotionFor(speed, speed > 4.2);
    // A held pose (fishing, cooking, petting) keeps the rig until released.
    if (state === 'idle' && ONE_SHOT_STATES.includes(this.lastState) && player.currentAnim !== 'idle') {
      return this.lastState;
    }
    return state;
  }

  update(dt: number, frame: ControllerFrame): ControllerResult {
    const { player, movement, camera, interactions, lighting, animations } = this.deps;
    animations.update(dt);

    movement.update(dt, player.group.position, camera.lookYaw, frame.blockers);
    if (!this.wasAirborne && movement.isAirborne) player.triggerJump();
    this.wasAirborne = movement.isAirborne;
    if (movement.justLanded) player.triggerLand();

    const speed = movement.speed;
    const state = this.resolveState(speed, frame);
    if (state !== this.lastState) {
      if (!animations.busy) animations.set(state);
      player.setAnimState(state);
      this.lastState = state;
    }

    player.update(dt, speed);

    interactions.update(player.group.position);

    camera.update(player.group.position, dt, this.deps.cameraColliders);
    lighting.setFollowTarget(player.group);
    lighting.updateShadow();

    return {
      speed,
      swimming: movement.isSwimming,
      airborne: movement.isAirborne,
      rotation: camera.cameraMode === 'firstPerson' ? camera.lookYaw + Math.PI : movement.facingYaw,
    };
  }

  /** Follow-only frame for when something else (a canoe) owns the avatar. */
  followOnly(dt: number): void {
    const { player, camera, interactions, lighting, animations } = this.deps;
    animations.update(dt);
    interactions.update(player.group.position);
    camera.update(player.group.position, dt, this.deps.cameraColliders);
    lighting.setFollowTarget(player.group);
    lighting.updateShadow();
  }

  /** Force a state from gameplay code (cast, reel, till, water, pet, cook). */
  playPose(state: AnimState, duration = 0.9): void {
    this.deps.animations.playOneShot(state, duration);
    this.deps.player.playPose(toRigPose(state), duration);
    this.lastState = state;
  }

  /** End a held pose early (letting go of the rod, standing up from the pot). */
  releasePose(): void {
    this.deps.animations.release();
    this.lastState = 'idle';
  }
}

function toRigPose(state: AnimState): Parameters<Player['playPose']>[0] {
  switch (state) {
    case 'fish_cast':
      return 'fish_cast';
    case 'fish_reel':
      return 'fish_reel';
    case 'farm_till':
      return 'farm_till';
    case 'farm_water':
      return 'farm_water';
    case 'pet':
      return 'pet';
    case 'cook':
      return 'cook';
    case 'swim':
      return 'swim';
    default:
      return 'idle';
  }
}
