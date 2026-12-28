import * as THREE from 'three';
import { clamp, damp } from '@/utils/math';
import type { CameraMode } from '@/types';

// Dual-mode camera: first-person (eye-level) and third-person (over-the-
// shoulder follow, fixed orientation, gentle downward pitch). Smooth damping,
// adjustable follow distance. Toggleable at runtime via `setMode`.

export interface CameraControllerOptions {
  mode: CameraMode;
  followDistance: number;
  fov: number;
  /** World-up offset of the player's focus point. */
  focusHeight?: number;
  /** Terrain sampler, so the camera can never sink into a hill. */
  groundHeight?: (x: number, z: number) => number;
}

/** Clearance kept between the camera and the terrain below it. */
const GROUND_CLEARANCE = 0.45;
/** Seconds over which a mode switch eases instead of cutting. */
const MODE_BLEND_SECONDS = 0.5;
/** Re-run the wall raycast every Nth update; the result is cached between. */
const OCCLUSION_INTERVAL = 4;

// Default camera yaw (spec §11: fixed orientation, no uncontrolled rotation).
// 0 places the camera on the +Z axis looking toward -Z, keeping world-axis WASD
// screen-aligned (W moves away from the camera) with the player seen from
// behind. The player can orbit away from this default by dragging.
const DEFAULT_CAMERA_YAW = 0;

// Orbit input sensitivity (radians per pixel dragged).
const ORBIT_SENSITIVITY = 0.005;
// Vertical orbit clamp (radians added to the base elevation).
const PITCH_MIN = -1.35;
const PITCH_MAX = 1.35;
// Follow-distance clamp shared by settings and wheel zoom.
const MIN_FOLLOW_DISTANCE = 3.0;
const MAX_FOLLOW_DISTANCE = 24.0;

/**
 * Resting downward pitch of the third-person view (11°): low enough that the
 * lane, houses and horizon sit in the upper half of the frame, steep enough to
 * keep the path underfoot readable. The camera rides `focus + lift` above the
 * player, where lift = distance * tan(pitch).
 */
const THIRD_PERSON_PITCH = (14 * Math.PI) / 180;
const THIRD_PERSON_PITCH_TAN = Math.tan(THIRD_PERSON_PITCH);

/** Camera lift above the focus point for a given follow distance. */
export function thirdPersonLift(followDistance: number): number {
  return followDistance * THIRD_PERSON_PITCH_TAN;
}

// Menu vista offsets relative to the bench anchor.
const MENU_CAM_OFFSET = new THREE.Vector3(0.6, 2.35, 6.4);
const MENU_LOOK_OFFSET = new THREE.Vector3(-0.6, 0.6, -13.5);

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode;
  private followDistance: number;
  private focusHeight: number;
  private baseFov: number;
  private currentFov: number;
  private speedFovBoost = 0;
  private surveyActive = false;
  private surveyFollowTarget = 0;
  private reducedMotion = false;

  private currentPos = new THREE.Vector3(0, 5, 10);
  private currentTarget = new THREE.Vector3(0, 1, 0);
  private raycaster = new THREE.Raycaster();
  private readonly groundHeight: ((x: number, z: number) => number) | null;
  // Reused scratch vectors so update() allocates nothing per frame.
  private readonly scratchFocus = new THREE.Vector3();
  private readonly scratchLookFocus = new THREE.Vector3();
  private readonly scratchIdealPos = new THREE.Vector3();
  private readonly scratchOffset = new THREE.Vector3();
  private readonly scratchDir = new THREE.Vector3();
  private readonly scratchAhead = new THREE.Vector3();
  /** Remaining seconds of eased mode transition. */
  private modeBlend = 0;
  private occlusionFrame = 0;
  private occlusionDistance = Infinity;

  // User-controlled orbit (third-person) around the player.
  private yaw = DEFAULT_CAMERA_YAW;
  private pitchOffset = 0;

  constructor(aspect: number, opts: CameraControllerOptions) {
    this.mode = opts.mode;
    this.followDistance = clamp(opts.followDistance, MIN_FOLLOW_DISTANCE, MAX_FOLLOW_DISTANCE);
    this.focusHeight = opts.focusHeight ?? 1.3;
    this.groundHeight = opts.groundHeight ?? null;
    this.baseFov = clamp(opts.fov, 45, 50);
    this.currentFov = this.baseFov;
    // Blueprint framing stays in the 45–50° band regardless of saved settings (§6).
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.1, 500);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  get cameraMode(): CameraMode {
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.modeBlend = MODE_BLEND_SECONDS;
    this.occlusionDistance = Infinity;
    this.occlusionFrame = 0;
  }

  toggleMode(): CameraMode {
    this.setMode(this.mode === 'thirdPerson' ? 'firstPerson' : 'thirdPerson');
    return this.mode;
  }

  setFollowDistance(d: number): void {
    this.followDistance = clamp(d, MIN_FOLLOW_DISTANCE, MAX_FOLLOW_DISTANCE);
  }
  setSurvey(active: boolean): void {
    this.surveyActive = active;
    if (!active) this.surveyFollowTarget = 0;
  }

  setFov(fov: number): void {
    this.baseFov = clamp(fov, 45, 50);
    this.currentFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** Subtle speed-driven FOV lift (clamped strictly inside the 45–50° band). */
  setSpeedBoost(normalizedSpeed: number): void {
    this.speedFovBoost = this.reducedMotion ? 0 : clamp(normalizedSpeed, 0, 1) * 3.2;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (value) this.speedFovBoost = 0;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Horizontal look yaw used for camera-relative movement. */
  get lookYaw(): number {
    return this.yaw;
  }

  /** Mouse drag (dx/dy in pixels): orbit the camera around the player. */
  orbit(dx: number, dy: number): void {
    this.yaw -= dx * ORBIT_SENSITIVITY;
    this.pitchOffset = clamp(
      this.pitchOffset + dy * ORBIT_SENSITIVITY,
      PITCH_MIN,
      PITCH_MAX,
    );
  }

  /** Mouse wheel (deltaY): zoom the follow distance in/out. */
  zoom(deltaY: number): void {
    this.followDistance = clamp(
      this.followDistance + deltaY * 0.01,
      MIN_FOLLOW_DISTANCE,
      MAX_FOLLOW_DISTANCE,
    );
  }

  /** Third-person camera offset from the focus for the current yaw/zoom. */
  private thirdPersonOffset(out: THREE.Vector3): THREE.Vector3 {
    const behind = this.surveyActive ? (this.surveyFollowTarget || this.followDistance) : this.followDistance;
    const height = thirdPersonLift(behind);
    const dist = Math.hypot(behind, height);
    const pitch = Math.atan2(height, behind) + this.pitchOffset;
    const cp = Math.cos(pitch);
    return out.set(
      Math.sin(this.yaw) * cp * dist,
      Math.sin(pitch) * dist,
      Math.cos(this.yaw) * cp * dist,
    );
  }

  /**
   * @param target    player root position (feet)
   * @param dt        delta seconds
   * @param colliders optional meshes the third-person camera should not clip through
   */
  update(
    target: THREE.Vector3,
    dt: number,
    colliders?: THREE.Object3D[],
  ): void {
    const focus = this.scratchFocus.set(target.x, target.y + this.focusHeight, target.z);

    if (this.mode === 'menu') {
      // Cinematic menu vista: close behind the seated character, with the
      // village street, bridge and sunset layered beyond.
      const time = performance.now() * 0.0003;
      const breatheX = Math.sin(time) * 0.18;
      const breatheY = Math.cos(time * 0.7) * 0.08;

      const camX = target.x + MENU_CAM_OFFSET.x + breatheX;
      const camY = target.y + MENU_CAM_OFFSET.y + breatheY;
      const camZ = target.z + MENU_CAM_OFFSET.z;
      const lookX = target.x + MENU_LOOK_OFFSET.x;
      const lookY = target.y + MENU_LOOK_OFFSET.y;
      const lookZ = target.z + MENU_LOOK_OFFSET.z;

      this.currentPos.x = damp(this.currentPos.x, camX, 4, dt);
      this.currentPos.y = damp(this.currentPos.y, camY, 4, dt);
      this.currentPos.z = damp(this.currentPos.z, camZ, 4, dt);
      this.currentTarget.x = damp(this.currentTarget.x, lookX, 4, dt);
      this.currentTarget.y = damp(this.currentTarget.y, lookY, 4, dt);
      this.currentTarget.z = damp(this.currentTarget.z, lookZ, 4, dt);

      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentTarget);
      return;
    }

    if (this.mode === 'firstPerson') {
      const eye = this.scratchIdealPos.set(
        target.x,
        target.y + this.focusHeight + 0.4,
        target.z,
      );
      // Full spherical pitch + yaw look direction so first-person looks skyward or groundward.
      const lookPitch = clamp(-this.pitchOffset, PITCH_MIN, PITCH_MAX);
      const cp = Math.cos(lookPitch);
      const ahead = this.scratchAhead.set(
        target.x - Math.sin(this.yaw) * cp * 4,
        target.y + this.focusHeight + Math.sin(lookPitch) * 4,
        target.z - Math.cos(this.yaw) * cp * 4,
      );
      const rate = this.modeBlend > 0 ? 7 : 18;
      this.currentPos.x = damp(this.currentPos.x, eye.x, rate, dt);
      this.currentPos.y = damp(this.currentPos.y, eye.y, rate, dt);
      this.currentPos.z = damp(this.currentPos.z, eye.z, rate, dt);
      this.currentTarget.x = damp(this.currentTarget.x, ahead.x, rate, dt);
      this.currentTarget.y = damp(this.currentTarget.y, ahead.y, rate, dt);
      this.currentTarget.z = damp(this.currentTarget.z, ahead.z, rate, dt);
      this.clampToGround(this.currentPos);
    } else {
      // Third-person: low over-the-shoulder follow the player can orbit (drag)
      // and zoom (wheel). When pitching upward (pitch < 0), clamp camera above
      // ground and lift focus skyward so treetops, roofs, and sky frame cleanly.
      const basePitch = Math.atan2(thirdPersonLift(this.followDistance), this.followDistance);
      const effectivePitch = basePitch + this.pitchOffset;
      const skyTilt = Math.max(0, -effectivePitch);
      const lookFocus = this.scratchLookFocus.copy(focus);
      lookFocus.y += skyTilt * 3.8;

      const idealPos = this.scratchIdealPos.copy(focus).add(this.thirdPersonOffset(this.scratchOffset));
      idealPos.y = Math.max(idealPos.y, target.y + 0.35);

      // Camera collision: pull in if something blocks the view. Raycasting the
      // merged village costs more than a frame allows, so it runs every Nth
      // update and the last clear distance is reused in between.
      if (colliders && colliders.length > 0) {
        if (this.occlusionFrame === 0) {
          const dir = this.scratchDir.subVectors(idealPos, focus);
          const dist = dir.length();
          dir.normalize();
          this.raycaster.set(focus, dir);
          this.raycaster.far = dist;
          const hits = this.raycaster.intersectObjects(colliders, true);
          this.occlusionDistance = hits.length > 0 ? Math.max(1.4, hits[0]!.distance - 0.3) : Infinity;
        }
        this.occlusionFrame = (this.occlusionFrame + 1) % OCCLUSION_INTERVAL;
        if (Number.isFinite(this.occlusionDistance)) {
          const dir = this.scratchDir.subVectors(idealPos, focus).normalize();
          idealPos.copy(focus).addScaledVector(dir, this.occlusionDistance);
        }
      }

      const rate = this.modeBlend > 0 ? 4 : 6;
      this.currentPos.x = damp(this.currentPos.x, idealPos.x, rate, dt);
      this.currentPos.y = damp(this.currentPos.y, idealPos.y, rate, dt);
      this.currentPos.z = damp(this.currentPos.z, idealPos.z, rate, dt);
      this.currentTarget.x = damp(this.currentTarget.x, lookFocus.x, 8, dt);
      this.currentTarget.y = damp(this.currentTarget.y, lookFocus.y, 8, dt);
      this.currentTarget.z = damp(this.currentTarget.z, lookFocus.z, 8, dt);
      this.clampToGround(this.currentPos);
    }

    if (this.modeBlend > 0) this.modeBlend = Math.max(0, this.modeBlend - dt);
    const surveyFov = this.surveyActive ? Math.min(72, this.baseFov + 16) : this.baseFov;
    const targetFov = this.surveyActive ? surveyFov : clamp(this.baseFov + this.speedFovBoost, 45, 50);
    const targetFollow = this.surveyActive ? Math.min(22, this.followDistance + 9) : this.followDistance;
    this.surveyFollowTarget = THREE.MathUtils.lerp(this.surveyFollowTarget || this.followDistance, targetFollow, 0.12);
    if (Math.abs(targetFov - this.currentFov) > 0.02 || this.surveyActive) {
      this.currentFov = damp(this.currentFov, targetFov, 5, dt);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  /** Keep the eye above whatever ground is under it. */
  private clampToGround(position: THREE.Vector3): void {
    if (!this.groundHeight) return;
    const floor = this.groundHeight(position.x, position.z) + GROUND_CLEARANCE;
    if (position.y < floor) position.y = floor;
  }

  /** Snap immediately (no damping) — used on first frame / teleport. */
  snap(target: THREE.Vector3): void {
    const focus = this.scratchFocus.set(target.x, target.y + this.focusHeight, target.z);
    if (this.mode === 'menu') {
      this.currentPos.set(
        target.x + MENU_CAM_OFFSET.x,
        target.y + MENU_CAM_OFFSET.y,
        target.z + MENU_CAM_OFFSET.z,
      );
      this.currentTarget.set(
        target.x + MENU_LOOK_OFFSET.x,
        target.y + MENU_LOOK_OFFSET.y,
        target.z + MENU_LOOK_OFFSET.z,
      );
    } else if (this.mode === 'firstPerson') {
      const lookPitch = clamp(-this.pitchOffset, PITCH_MIN, PITCH_MAX);
      const cp = Math.cos(lookPitch);
      this.currentPos.set(target.x, target.y + this.focusHeight + 0.4, target.z);
      this.currentTarget.set(
        target.x - Math.sin(this.yaw) * cp * 4,
        target.y + this.focusHeight + Math.sin(lookPitch) * 4,
        target.z - Math.cos(this.yaw) * cp * 4,
      );
    } else {
      const basePitch = Math.atan2(thirdPersonLift(this.followDistance), this.followDistance);
      const skyTilt = Math.max(0, -(basePitch + this.pitchOffset));
      const off = this.thirdPersonOffset(this.scratchOffset);
      this.currentPos.set(focus.x + off.x, Math.max(focus.y + off.y, target.y + 0.35), focus.z + off.z);
      this.currentTarget.set(focus.x, focus.y + skyTilt * 3.8, focus.z);
    }
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  /** Skip the eased transition (teleport, first frame, mode snap). */
  settle(): void {
    this.modeBlend = 0;
    this.occlusionDistance = Infinity;
    this.occlusionFrame = 0;
  }
}
