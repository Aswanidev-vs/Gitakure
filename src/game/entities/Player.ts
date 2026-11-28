import * as THREE from 'three';
import {
  buildFemaleCharacter,
  buildMaleCharacter,
  type CharacterGender,
  type CharacterExpression,
  type CharacterRig,
} from './CharacterFactory';
import { createContactShadow } from './contactShadow';
import { clamp, damp } from '@/utils/math';

export type PlayerAnim = 'idle' | 'walk' | 'run' | 'jump' | 'sit' | 'fish' | 'harvest' | 'wave';

/** Above this speed the walk cycle is promoted to a run. */
const RUN_SPEED = 4.4;
/** Hysteresis so the walk/run swap cannot flicker at the threshold. */
const RUN_EXIT_SPEED = RUN_SPEED * 0.8;
const LAND_DURATION = 0.18;

/**
 * Stylized Anime Player Entity (Image 2)
 * Supports dynamic switching between Female (Mika style) and Male (Traveler style)
 * with animated face expressions, walk cycles, breathing, and sitting poses.
 */
export class Player {
  readonly group: THREE.Group;
  private currentRig: CharacterRig;
  private gender: CharacterGender;
  private anim: PlayerAnim = 'idle';
  private walkPhase = 0;
  private sitBlend = 0;
  private facing = 0;
  private actionTimer = 0;
  private landTimer = 0;
  private leanRoll = 0;
  private prevFacing = 0;
  private torsoBaseY = 1.05;
  private headBaseY = 1.62;

  constructor(gender: CharacterGender = 'female') {
    this.gender = gender;
    this.group = new THREE.Group();
    this.group.name = 'player';

    // Soft contact shadow: grounds the character even when the low sun throws
    // his/her cast shadow far behind the body.
    this.group.add(createContactShadow(1.15, 0.55));

    this.currentRig = gender === 'female' ? buildFemaleCharacter() : buildMaleCharacter();
    this.captureBaselines();
    this.group.add(this.currentRig.root);
  }

  /** Replace the active rig (and re-read its animation baselines). */
  private swapRig(rig: CharacterRig): void {
    this.group.remove(this.currentRig.root);
    this.currentRig = rig;
    this.captureBaselines();
    this.group.add(rig.root);
  }

  private captureBaselines(): void {
    this.torsoBaseY = this.currentRig.torso.position.y;
    this.headBaseY = this.currentRig.head.position.y;
  }

  get modelGender(): CharacterGender {
    return this.gender;
  }

  get currentAnim(): PlayerAnim {
    return this.anim;
  }

  setModel(gender: CharacterGender): void {
    if (this.gender === gender) return;
    this.gender = gender;
    this.swapRig(gender === 'female' ? buildFemaleCharacter() : buildMaleCharacter());
  }

  setExpression(expr: CharacterExpression): void {
    this.currentRig.setExpression(expr);
  }

  setAnim(anim: PlayerAnim): void {
    // One-shot actions finish on their own timer; don't let the per-frame
    // locomotion state cut them short.
    if (this.actionTimer > 0 && (this.anim === 'harvest' || this.anim === 'wave')) return;
    this.anim = anim;
  }

  setFacing(yaw: number): void {
    this.facing = yaw;
  }

  stand(): void {
    this.sitBlend = 0;
    this.anim = 'idle';
  }

  /** Play a one-shot animation, then settle back into idle. */
  playAction(anim: 'harvest' | 'wave', duration = 0.9): void {
    this.anim = anim;
    this.actionTimer = duration;
  }

  /** Begin the touchdown squash; called on the frame the player lands. */
  triggerLand(): void {
    this.landTimer = LAND_DURATION;
  }

  /** Promote walk to run from speed alone, so the caller keeps calling `walk`. */
  private resolveAnim(speed: number): PlayerAnim {
    if (this.anim === 'walk' && speed > RUN_SPEED) this.anim = 'run';
    else if (this.anim === 'run' && speed <= RUN_EXIT_SPEED) this.anim = 'walk';
    return this.anim;
  }

  /**
   * Advance procedural animations based on dt and velocity.
   */
  update(dt: number, speed: number): void {
    const r = this.currentRig;
    const anim = this.resolveAnim(speed);

    if (anim === 'walk') {
      this.walkPhase += dt * (5 + speed * 6);
      const legSwing = Math.sin(this.walkPhase) * 0.65;
      const armSwing = Math.sin(this.walkPhase) * 0.55;

      r.legL.rotation.x = legSwing;
      r.legR.rotation.x = -legSwing;
      r.armL.rotation.x = -armSwing;
      r.armR.rotation.x = armSwing;

      // Natural torso and head bob
      const bob = Math.abs(Math.sin(this.walkPhase)) * 0.04;
      r.torso.rotation.x = 0;
      r.torso.position.y = this.torsoBaseY + bob;
      r.head.position.y = this.headBaseY + bob * 0.25;

      // Gentle ponytail physics sway
      if (r.hairExtra) {
        r.hairExtra.rotation.x = Math.sin(this.walkPhase - 0.4) * 0.25;
      }
    } else if (anim === 'run') {
      this.walkPhase += dt * (9 + speed * 3.5);
      const swing = Math.sin(this.walkPhase) * 0.95;
      r.legL.rotation.x = swing;
      r.legR.rotation.x = -swing;
      // The -0.45 base holds the arms forward of the body rather than hanging
      // straight; at walk speed that reads as a pose, at run speed as effort.
      r.armL.rotation.x = -0.45 - swing * 0.85;
      r.armR.rotation.x = -0.45 + swing * 0.85;
      r.torso.rotation.x = 0.16;
      const bob = Math.abs(Math.sin(this.walkPhase)) * 0.07;
      r.torso.position.y = this.torsoBaseY + bob;
      r.head.position.y = this.headBaseY + bob * 0.3;
      if (r.hairExtra) {
        r.hairExtra.rotation.x = Math.sin(this.walkPhase - 0.4) * 0.3;
      }
    } else if (anim === 'idle') {
      this.walkPhase = 0;
      const time = performance.now() * 0.0016;
      const breathe = Math.sin(time) * 0.015;

      r.legL.rotation.x = 0;
      r.legR.rotation.x = 0;
      r.armL.rotation.x = Math.sin(time * 0.8) * 0.03;
      r.armR.rotation.x = -Math.sin(time * 0.8) * 0.03;
      r.torso.rotation.x = 0;
      r.torso.position.y = this.torsoBaseY + breathe;
      r.head.position.y = this.headBaseY + breathe * 0.3;

      if (r.hairExtra) {
        r.hairExtra.rotation.x = Math.sin(time * 0.5) * 0.06;
      }
    } else if (anim === 'sit') {
      // Smoothly blend sitting posture. The rig's forward is +Z and the legs
      // hang down -Y from the hip, so a NEGATIVE X rotation is what swings them
      // forward onto the seat; positive rotated them out behind the bench.
      this.sitBlend = Math.min(1, this.sitBlend + dt * 4);
      const b = this.sitBlend;

      r.legL.rotation.x = b * (-Math.PI / 2.6);
      r.legR.rotation.x = b * (-Math.PI / 2.6);
      r.armL.rotation.x = b * -0.18;
      r.armR.rotation.x = b * -0.18;

      r.torso.position.y = this.torsoBaseY - b * 0.12;
      r.head.position.y = this.headBaseY;
    } else if (anim === 'jump') {
      // Front leg tucked up, trailing leg extended, arms raised.
      r.legL.rotation.x = -0.62;
      r.legR.rotation.x = 0.34;
      r.armL.rotation.x = -0.95;
      r.armR.rotation.x = -0.95;
      r.torso.position.y = this.torsoBaseY;
      r.head.position.y = this.headBaseY;
      r.torso.rotation.x = 0.08;
    } else if (anim === 'fish') {
      const time = performance.now() * 0.002;
      r.legL.rotation.x = 0;
      r.legR.rotation.x = 0;
      r.armR.rotation.x = -Math.PI * 0.38 + Math.sin(time) * 0.04;
      r.armL.rotation.x = -Math.PI * 0.15 + Math.sin(time) * 0.02;
      r.torso.position.y = this.torsoBaseY + Math.sin(time * 0.8) * 0.01;
      r.head.position.y = this.headBaseY;
    } else if (anim === 'harvest' || anim === 'wave') {
      // One-shot actions: ease in, hold, ease out, then return to idle.
      this.actionTimer -= dt;
      const t = Math.max(0, this.actionTimer);
      const phase = 1 - t / 0.9;
      const pulse = Math.sin(Math.min(1, phase) * Math.PI);
      r.legL.rotation.x = 0;
      r.legR.rotation.x = 0;
      if (anim === 'harvest') {
        r.armR.rotation.x = -pulse * 1.15;
        r.armL.rotation.x = -pulse * 0.35;
        r.torso.rotation.x = pulse * 0.22;
      } else {
        r.armR.rotation.x = -pulse * 2.3;
        r.armL.rotation.x = -0.1;
        r.torso.rotation.x = 0;
      }
      r.torso.position.y = this.torsoBaseY - pulse * 0.03;
      r.head.position.y = this.headBaseY;
      if (this.actionTimer <= 0) {
        r.torso.rotation.x = 0;
        this.anim = 'idle';
      }
    }

    // Overlays run after the pose so they never fight the state machine.
    if (this.landTimer > 0) {
      this.landTimer = Math.max(0, this.landTimer - dt);
      const k = this.landTimer / LAND_DURATION;
      r.legL.rotation.x -= 0.35 * k;
      r.legR.rotation.x -= 0.35 * k;
      r.armL.rotation.x -= 0.5 * k;
      r.armR.rotation.x -= 0.5 * k;
      r.torso.position.y -= 0.1 * k;
    }

    let dYaw = this.facing - this.prevFacing;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.prevFacing = this.facing;
    const yawRate = dt > 0 ? dYaw / dt : 0;
    this.leanRoll = damp(this.leanRoll, clamp(-yawRate * 0.03, -0.12, 0.12) * Math.min(1, speed / 2), 10, dt);
    r.root.rotation.z = this.leanRoll;

    const sway = anim === 'idle' ? Math.sin(performance.now() * 0.00045) * 0.018 : 0;
    r.root.position.x = damp(r.root.position.x, sway, 6, dt);

    this.group.rotation.y = this.facing;
  }
}
