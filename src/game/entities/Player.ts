import * as THREE from 'three';
import {
  buildFemaleCharacter,
  buildMaleCharacter,
  type CharacterGender,
  type CharacterExpression,
  type CharacterRig,
} from './CharacterFactory';
import { createContactShadow } from './contactShadow';
import { GltfCharacterLoader } from './GltfCharacterLoader';
import { clamp, damp } from '@/utils/math';
import type { AnimState } from '@/game/animations/AnimationStateMachine';

export type PlayerAnim =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'sit'
  | 'swim'
  | 'fish'
  | 'fish_cast'
  | 'fish_reel'
  | 'farm_till'
  | 'farm_water'
  | 'pet'
  | 'cook'
  | 'harvest'
  | 'wave'
  | 'combat_strike'
  | 'combat_heavy'
  | 'combat_dodge'
  | 'combat_dash'
  | 'combat_parry'
  | 'combat_pulse';

/** Above this speed the walk cycle is promoted to a run. */
const RUN_SPEED = 4.4;
/** Hysteresis so the walk/run swap cannot flicker at the threshold. */
const RUN_EXIT_SPEED = RUN_SPEED * 0.8;
const LAND_DURATION = 0.18;
/** Default length of a procedural crossfade between two poses. */
const FADE_SECONDS = 0.22;

/** One frame's worth of rig targets. Absolute positions, local rotations. */
interface Pose {
  legL: number;
  legR: number;
  armL: number;
  armR: number;
  torsoX: number;
  torsoY: number;
  headY: number;
  hairX: number;
}

/** Gameplay animation state → the rig's own vocabulary. */
const STATE_TO_ANIM: Record<AnimState, PlayerAnim> = {
  idle: 'idle',
  walk: 'walk',
  run: 'run',
  jump: 'jump',
  glide: 'jump',
  swim: 'swim',
  sit: 'sit',
  fish_cast: 'fish_cast',
  fish_reel: 'fish_reel',
  farm_till: 'farm_till',
  farm_water: 'farm_water',
  pet: 'pet',
  cook: 'cook',
  combat_strike: 'combat_strike',
  combat_heavy: 'combat_heavy',
  combat_dodge: 'combat_dodge',
  combat_dash: 'combat_dash',
  combat_parry: 'combat_parry',
  combat_pulse: 'combat_pulse',
};

/**
 * Stylized Anime Player Entity (Image 2)
 * Supports dynamic switching between Female (Mika style) and Male (Traveler style)
 * with animated face expressions, walk cycles, breathing, and sitting poses.
 */
export class Player {
  readonly group: THREE.Group;
  private currentRig: CharacterRig;
  private gltfMixer: THREE.AnimationMixer | null = null;
  private gltfIdleAction: THREE.AnimationAction | null = null;
  /** Resolves once the GLTF character (and its baked clips) have loaded. */
  public gltfReady: Promise<{ mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[] } | null>;
  /** True once the animation state machine owns the GLTF mixer (no double update). */
  public clipDriven = false;
  private gender: CharacterGender;
  private anim: PlayerAnim = 'idle';
  private walkPhase = 0;
  private sitBlend = 0;
  private facing = 0;
  private actionTimer = 0;
  private landTimer = 0;
  private stretchTimer = 0;
  private idleSeconds = 0;
  private squashY = 1;
  private leanRoll = 0;
  private prevFacing = 0;
  private torsoBaseY = 1.05;
  private headBaseY = 1.62;
  /** Pose the current crossfade is leaving, captured at the transition. */
  private fromPose: Pose | null = null;
  /** Last pose written to the rig, so a transition has something to leave. */
  private lastPose: Pose | null = null;
  /** Duration of the current one-shot pose, so its pulse matches its timer. */
  private actionDuration = 0.9;
  private fadeElapsed = 1;
  private fadeDuration = FADE_SECONDS;
  /** True while a timed pose owns the rig and must hand back to locomotion. */
  private poseHold = false;

  constructor(gender: CharacterGender = 'female', useGltf = false) {
    this.gender = gender;
    this.group = new THREE.Group();
    this.group.name = 'player';

    // Soft contact shadow: grounds the character even when the low sun throws
    // his/her cast shadow far behind the body.
    this.group.add(createContactShadow(1.15, 0.55));

    this.currentRig = gender === 'female' ? buildFemaleCharacter() : buildMaleCharacter();
    this.captureBaselines();
    this.group.add(this.currentRig.root);

    // Promise tracking for GLTF readiness (resolved even on failure with null).
    let resolveReady: (v: { mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[] } | null) => void = () => {};
    this.gltfReady = new Promise((res) => { resolveReady = res; });

    // Optionally load a real Mixamo GLTF character alongside the procedural rig.
    // The procedural rig is hidden; the GLTF character uses embedded + baked clips.
    if (useGltf) {
      const url = gender === 'female'
        ? '/assets/models/characters/arissa.glb'
        : '/assets/models/characters/aj.glb';
      const loader = new GltfCharacterLoader();
      loader.load(url).then(async ({ scene, animations, mixer }) => {
        this.currentRig.root.visible = false;
        this.gltfMixer = mixer;
        this.group.add(scene);
        const { loadClips, retargetClipToRig, filterClipTracksToRig } = await import('@/game/animations/clipLoader');
        const clips: THREE.AnimationClip[] = animations.map((c) => filterClipTracksToRig(retargetClipToRig(c, scene), scene));
        // Load baked clips (Mixamo-compatible) and retarget to this skeleton.
        const bakedUrls = [
          '/assets/animations/idle_mixamo.json',
          '/assets/animations/walk_mixamo.json',
          '/assets/animations/run_mixamo.json',
          '/assets/animations/jump.json',
          '/assets/animations/sit_idle.json',
          '/assets/animations/combat_strike.json',
          '/assets/animations/swim.json',
          '/assets/animations/swim_idle.json',
          '/assets/animations/fish_cast.json',
          '/assets/animations/fish_reel.json',
          '/assets/animations/fish_catch.json',
          '/assets/animations/farm_harvest.json',
          '/assets/animations/farm_plant.json',
        ];
        try {
          const baked = await loadClips(bakedUrls);
          for (const c of baked) clips.push(filterClipTracksToRig(retargetClipToRig(c, scene), scene));
        } catch { /* baked clips optional */ }
        if (clips.length > 0 && mixer) {
          this.gltfIdleAction = mixer.clipAction(clips[0]);
          this.gltfIdleAction.play();
        }
        if (mixer) resolveReady({ mixer, clips });
        else resolveReady(null);
      }).catch(() => { resolveReady(null); /* keep procedural rig on failure */ });
    } else {
      resolveReady(null);
    }
  }

  /** Replace the active rig (and re-read its animation baselines). */
  private swapRig(rig: CharacterRig): void {
    // The old rig owns unique toon materials and a face texture; dropping the
    // reference without disposing leaks a full character per model swap.
    this.currentRig.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) value.dispose();
        }
        mat.dispose();
      }
    });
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
    const oneShotAnims: readonly PlayerAnim[] = [
      'harvest', 'wave', 'combat_strike', 'combat_heavy',
      'combat_dodge', 'combat_dash', 'combat_parry', 'combat_pulse',
    ];
    if (this.actionTimer > 0 && oneShotAnims.includes(this.anim)) return;
    this.transitionTo(anim);
  }

  /** Drive the rig from a gameplay animation state (idle, swim, cook, …). */
  setAnimState(state: AnimState): void {
    this.transitionTo(STATE_TO_ANIM[state]);
  }

  private transitionTo(anim: PlayerAnim): void {
    if (this.anim === anim) return;
    // Capture what the rig is showing now so the crossfade starts from the
    // visible pose, even mid-way through an earlier fade.
    this.fromPose = this.lastPose ? { ...this.lastPose } : null;
    this.fadeElapsed = 0;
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
    this.transitionTo(anim);
    this.actionTimer = duration;
    this.actionDuration = duration;
    this.poseHold = true;
  }

  /** Play a sustained pose for `duration`, then return to idle. */
  playPose(anim: Exclude<PlayerAnim, 'harvest' | 'wave'>, duration = 0.9): void {
    this.transitionTo(anim);
    this.actionTimer = duration;
    this.actionDuration = duration;
    this.poseHold = true;
  }

  /** Begin the touchdown squash; called on the frame the player lands. */
  triggerLand(): void {
    this.landTimer = LAND_DURATION;
    this.squashY = 0.88;
  }

  /** Subtle upward stretch when launching into a jump. */
  triggerJump(): void {
    this.stretchTimer = 0.16;
    this.squashY = 1.12;
  }

  /** Promote walk to run from speed alone, so the caller keeps calling `walk`. */
  private resolveAnim(speed: number): PlayerAnim {
    if (this.anim === 'walk' && speed > RUN_SPEED) this.anim = 'run';
    else if (this.anim === 'run' && speed <= RUN_EXIT_SPEED) this.anim = 'walk';
    return this.anim;
  }

  /**
   * Advance procedural animations based on dt and velocity.
   *
   * Every state fills the same Pose struct, so a transition can blend the pose
   * it is leaving against the pose it is entering instead of snapping.
   */
  update(dt: number, speed: number): void {
    if (!this.clipDriven) this.gltfMixer?.update(dt);
    const r = this.currentRig;

    const anim = this.resolveAnim(speed);
    const target = this.evaluate(anim, dt, speed);

    // One clock for held poses: advance it here, never inside evaluate, so the
    // pose stays a pure function of the current timer value.
    if (this.actionTimer > 0) this.actionTimer = Math.max(0, this.actionTimer - dt);
    if (this.poseHold && this.actionTimer === 0) {
      this.poseHold = false;
      if (this.anim !== 'idle' && this.anim !== 'sit') this.transitionTo('idle');
    }

    let pose = target;
    if (this.fromPose && this.fadeElapsed < this.fadeDuration) {
      this.fadeElapsed += dt;
      const k = clamp(this.fadeElapsed / this.fadeDuration, 0, 1);
      const eased = k * k * (3 - 2 * k);
      pose = blendPose(this.fromPose, target, eased);
      if (k >= 1) this.fromPose = null;
    } else {
      this.fromPose = null;
    }

    this.lastPose = pose;
    this.applyPose(pose);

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

    if (this.stretchTimer > 0) this.stretchTimer = Math.max(0, this.stretchTimer - dt);
    const scaleTargetY = this.stretchTimer > 0 ? 1.1 : this.landTimer > 0 ? 0.9 : 1;
    this.squashY = damp(this.squashY, scaleTargetY, 16, dt);
    const invXZ = 1 / Math.sqrt(Math.max(0.75, this.squashY));
    r.root.scale.set(invXZ, this.squashY, invXZ);

    // Subtle idle curiosity look-around after standing quiet for a few seconds.
    if (anim === 'idle' && speed < 0.15) {
      this.idleSeconds += dt;
      const lookTarget = this.idleSeconds > 2.6 ? Math.sin(this.idleSeconds * 0.65) * 0.18 : 0;
      r.head.rotation.y = damp(r.head.rotation.y, lookTarget, 4, dt);
    } else {
      this.idleSeconds = 0;
      r.head.rotation.y = damp(r.head.rotation.y, 0, 10, dt);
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

  private applyPose(p: Pose): void {
    const r = this.currentRig;
    r.legL.rotation.x = p.legL;
    r.legR.rotation.x = p.legR;
    r.armL.rotation.x = p.armL;
    r.armR.rotation.x = p.armR;
    r.torso.rotation.x = p.torsoX;
    r.torso.position.y = p.torsoY;
    r.head.position.y = p.headY;
    if (r.hairExtra) r.hairExtra.rotation.x = p.hairX;
  }

  /** Fill the pose struct for one state. Side effects stay out of here. */
  private evaluate(anim: PlayerAnim, dt: number, speed: number): Pose {
    const base = this.torsoBaseY;
    const head = this.headBaseY;
    const pose: Pose = {
      legL: 0,
      legR: 0,
      armL: 0,
      armR: 0,
      torsoX: 0,
      torsoY: base,
      headY: head,
      hairX: 0,
    };

    if (anim === 'walk') {
      this.walkPhase += dt * (5 + speed * 6);
      const speedFactor = Math.min(1, speed / 2.6);
      const legSwing = Math.sin(this.walkPhase) * (0.58 + speedFactor * 0.12);
      const armSwing = Math.sin(this.walkPhase + 0.12) * (0.46 + speedFactor * 0.12);
      // Soft secondary sway on the sleeves/hair follows a half-frequency.
      const sleeveSway = Math.sin(this.walkPhase * 2) * 0.04;
      pose.legL = legSwing;
      pose.legR = -legSwing;
      pose.armL = -armSwing + sleeveSway;
      pose.armR = armSwing - sleeveSway;
      pose.torsoX = 0.05 + speedFactor * 0.04;
      const bob = Math.abs(Math.sin(this.walkPhase)) * (0.032 + speedFactor * 0.012);
      pose.torsoY = base + bob;
      pose.headY = head + bob * 0.25;
      pose.hairX = Math.sin(this.walkPhase - 0.4) * 0.22 + Math.sin(this.walkPhase * 0.5) * 0.08;
    } else if (anim === 'run') {
      this.walkPhase += dt * (9 + speed * 3.5);
      const swing = Math.sin(this.walkPhase) * 0.95;
      const sleeveSway = Math.sin(this.walkPhase * 2) * 0.06;
      pose.legL = swing;
      pose.legR = -swing;
      pose.armL = -0.45 - swing * 0.85 + sleeveSway;
      pose.armR = -0.45 + swing * 0.85 - sleeveSway;
      pose.torsoX = 0.18 + Math.min(0.06, (speed - RUN_SPEED) * 0.015);
      const bob = Math.abs(Math.sin(this.walkPhase)) * 0.075;
      pose.torsoY = base + bob;
      pose.headY = head + bob * 0.32;
      pose.hairX = Math.sin(this.walkPhase - 0.4) * 0.32 + Math.sin(this.walkPhase * 0.5) * 0.1;
    } else if (anim === 'idle') {
      this.walkPhase = 0;
      const time = performance.now() * 0.0016;
      const breathe = Math.sin(time) * 0.015;
      const weight = Math.sin(time * 0.45) * 0.012;
      pose.armL = Math.sin(time * 0.8) * 0.03 + weight;
      pose.armR = -Math.sin(time * 0.8) * 0.03 - weight;
      pose.torsoX = weight * 0.6;
      pose.torsoY = base + breathe;
      pose.headY = head + breathe * 0.3;
      pose.hairX = Math.sin(time * 0.5) * 0.06 + Math.sin(time * 0.25) * 0.03;
    } else if (anim === 'sit') {
      // Smoothly blend sitting posture. The rig's forward is +Z and the legs
      // hang down -Y from the hip, so a NEGATIVE X rotation is what swings them
      // forward onto the seat; positive rotated them out behind the bench.
      this.sitBlend = Math.min(1, this.sitBlend + dt * 4);
      const b = this.sitBlend;
      pose.legL = b * (-Math.PI / 2.6);
      pose.legR = b * (-Math.PI / 2.6);
      pose.armL = b * -0.18;
      pose.armR = b * -0.18;
      pose.torsoY = base - b * 0.12;
    } else if (anim === 'jump') {
      // Front leg tucked up, trailing leg extended, arms raised.
      pose.legL = -0.62;
      pose.legR = 0.34;
      pose.armL = -0.95;
      pose.armR = -0.95;
      pose.torsoX = 0.08;
    } else if (anim === 'swim') {
      // Head-up front crawl: torso pitched forward, arms alternate, legs flutter.
      this.walkPhase += dt * (6 + speed * 2);
      const stroke = Math.sin(this.walkPhase);
      const flutter = Math.sin(this.walkPhase * 2.4) * 0.3;
      pose.torsoX = 0.42;
      pose.torsoY = base - 0.06;
      pose.armL = -Math.PI * 0.55 + stroke * 1.15;
      pose.armR = -Math.PI * 0.55 - stroke * 1.15;
      pose.legL = flutter;
      pose.legR = -flutter;
      pose.hairX = Math.sin(this.walkPhase - 0.5) * 0.18;
    } else if (anim === 'fish') {
      const time = performance.now() * 0.002;
      pose.armR = -Math.PI * 0.38 + Math.sin(time) * 0.04;
      pose.armL = -Math.PI * 0.15 + Math.sin(time) * 0.02;
      pose.torsoY = base + Math.sin(time * 0.8) * 0.01;
    } else if (anim === 'fish_cast') {
      // Over-the-shoulder wind-up that releases forward.
      const p = this.pulse();
      pose.torsoX = -0.2 + p * 0.42;
      pose.armR = -2.5 + p * 2.9;
      pose.armL = -0.5 + p * 0.9;
      pose.legL = -0.12;
      pose.legR = 0.12;
      pose.torsoY = base - p * 0.04;
    } else if (anim === 'fish_reel') {
      const time = performance.now() * 0.006;
      const crank = Math.sin(time) * 0.16;
      pose.torsoX = 0.12;
      pose.armR = -1.05 + crank;
      pose.armL = -0.92 - crank;
      pose.legL = -0.08;
      pose.legR = 0.08;
    } else if (anim === 'farm_till') {
      // Hoe swing: bend, strike, recover.
      const p = this.pulse();
      pose.torsoX = 0.3 + p * 0.3;
      pose.armR = -0.6 - p * 1.5;
      pose.armL = -0.3 - p * 0.7;
      pose.legL = -0.16;
      pose.legR = 0.16;
      pose.torsoY = base - p * 0.08;
    } else if (anim === 'farm_water') {
      const time = performance.now() * 0.003;
      pose.torsoX = 0.16;
      pose.armR = -1.25 + Math.sin(time) * 0.1;
      pose.armL = -0.35;
      pose.legL = -0.06;
      pose.legR = 0.1;
    } else if (anim === 'pet') {
      // Squat down and reach a hand out to the animal.
      const time = performance.now() * 0.004;
      pose.torsoX = 0.5;
      pose.torsoY = base - 0.34;
      pose.headY = head - 0.34;
      pose.legL = -0.85;
      pose.legR = -0.85;
      pose.armR = -1.35 + Math.sin(time) * 0.12;
      pose.armL = -0.4;
    } else if (anim === 'cook') {
      // Stirring a pot: both hands forward, wrist circling.
      const time = performance.now() * 0.005;
      pose.torsoX = 0.18;
      pose.armR = -1.15 + Math.cos(time) * 0.14;
      pose.armL = -1.05 + Math.sin(time) * 0.14;
      pose.headY = head - 0.04;
    } else if (anim === 'harvest' || anim === 'wave') {
      // One-shot actions: ease in, hold, ease out, then return to idle.
      const t = Math.max(0, this.actionTimer);
      const phase = 1 - t / Math.max(this.actionDuration, 0.001);
      const pulse = Math.sin(Math.min(1, Math.max(0, phase)) * Math.PI);
      if (anim === 'harvest') {
        pose.armR = -pulse * 1.15;
        pose.armL = -pulse * 0.35;
        pose.torsoX = pulse * 0.22;
      } else {
        pose.armR = -pulse * 2.3;
        pose.armL = -0.1;
      }
      pose.torsoY = base - pulse * 0.03;
    } else if (anim === 'combat_strike') {
      // Fast forward torso twist + arm sweep.
      const p = this.pulse();
      pose.torsoY = base - p * 0.02;
      pose.torsoX = p * 0.35;
      pose.armR = -0.4 - p * 1.6;
      pose.armL = 0.2 - p * 0.5;
      pose.legL = -0.12 * p;
      pose.legR = 0.12 * p;
    } else if (anim === 'combat_heavy') {
      // Wind-up then overhead swing.
      const p = this.pulse();
      pose.torsoY = base - p * 0.06;
      pose.torsoX = -0.35 + p * 0.9;
      pose.armR = -2.6 + p * 3.2;
      pose.armL = -1.6 + p * 1.9;
      pose.legL = -0.18;
      pose.legR = 0.18;
    } else if (anim === 'combat_dodge') {
      // Low crouch / roll lean.
      const p = this.pulse();
      pose.torsoY = base - 0.35 + p * 0.15;
      pose.torsoX = 0.55 - p * 0.2;
      pose.legL = -1.1 + p * 0.3;
      pose.legR = -1.1 + p * 0.3;
      pose.armL = -0.6 + p * 0.4;
      pose.armR = -0.6 + p * 0.4;
      pose.headY = head - 0.25 + p * 0.1;
    } else if (anim === 'combat_dash') {
      // Low forward lean with trailing arm, distinct from the roll crouch.
      const p = this.pulse();
      pose.torsoY = base - 0.14;
      pose.torsoX = 0.35 - p * 0.15;
      pose.armL = -0.45 + p * 0.25;
      pose.armR = 0.55 - p * 0.25;
      pose.legL = -0.55 + p * 0.35;
      pose.legR = 0.45 - p * 0.3;
    } else if (anim === 'combat_parry') {
      // Braced crossed arms.
      const p = this.pulse();
      pose.torsoY = base - 0.05 * p;
      pose.torsoX = 0.12 * p;
      pose.armL = -1.3 + p * 0.1;
      pose.armR = 1.3 - p * 0.1;
      pose.legL = -0.18;
      pose.legR = 0.18;
    } else if (anim === 'combat_pulse') {
      // Both arms rise with a slight asymmetric sweep to read as an outward pulse.
      const p = this.pulse();
      pose.torsoY = base + p * 0.04;
      pose.armL = -1.9 - p * 0.65;
      pose.armR = -1.9 - p * 0.15;
      pose.legL = -0.1;
      pose.legR = 0.1;
    }

    return pose;
  }

  /** 0..1 pulse for a timed action pose; loops on wall-clock when untimed. */
  private pulse(): number {
    if (this.poseHold) {
      const t = Math.max(0, this.actionTimer);
      const phase = 1 - t / Math.max(this.actionDuration, 0.001);
      return Math.sin(Math.min(1, Math.max(0, phase)) * Math.PI);
    }
    // No timer: loop the motion so held states still read as alive.
    const time = performance.now() * 0.0016;
    return Math.sin(time) * 0.5 + 0.5;
  }
}

function blendPose(a: Pose, b: Pose, t: number): Pose {
  return {
    legL: a.legL + (b.legL - a.legL) * t,
    legR: a.legR + (b.legR - a.legR) * t,
    armL: a.armL + (b.armL - a.armL) * t,
    armR: a.armR + (b.armR - a.armR) * t,
    torsoX: a.torsoX + (b.torsoX - a.torsoX) * t,
    torsoY: a.torsoY + (b.torsoY - a.torsoY) * t,
    headY: a.headY + (b.headY - a.headY) * t,
    hairX: a.hairX + (b.hairX - a.hairX) * t,
  };
}
