import * as THREE from 'three';
import { buoyancyStep } from '@/game/physics/WaterField';
import { MAT } from '@/game/procedural/materials';

// A small Kerala-style canoe punted along the backwaters. It floats on the
// sampled water surface with a real buoyancy spring, so it settles, bobs and
// rolls instead of being pinned to a fixed Y.

export interface BoatMotion {
  x: number;
  z: number;
  heading: number;
}

/** Hull length/beam in metres. */
export const BOAT_LENGTH = 3.4;
export const BOAT_BEAM = 1.15;

export interface BoatBounds {
  riverCenterAt(z: number): number;
  halfWidth: number;
  minZ?: number;
  maxZ?: number;
}

export class Boat {
  readonly group = new THREE.Group();
  private verticalVelocity = 0;
  private heading = 0;
  private occupied = false;
  private roll = 0;
  private paddlePhase = 0;
  private wakeAccum = 0;
  private speed = 0;

  constructor(x: number, z: number, y = -0.5) {
    this.group.name = 'canoe';
    this.group.position.set(x, y, z);

    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(BOAT_BEAM * 0.5, BOAT_LENGTH - BOAT_BEAM, 4, 10),
      MAT.woodPlank(),
    );
    hull.rotation.z = Math.PI / 2;
    hull.scale.set(1, 0.42, 0.62);
    hull.position.y = 0.16;
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.group.add(hull);

    // Hollow interior: a darker inner shell reads as an open boat.
    const inner = new THREE.Mesh(
      new THREE.CapsuleGeometry(BOAT_BEAM * 0.34, BOAT_LENGTH - BOAT_BEAM * 1.4, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.95, flatShading: true }),
    );
    inner.rotation.z = Math.PI / 2;
    inner.scale.set(1, 0.2, 0.5);
    inner.position.y = 0.34;
    this.group.add(inner);

    for (const zOffset of [-0.9, 0.9]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(BOAT_BEAM * 0.8, 0.06, 0.26), MAT.woodDark());
      seat.position.set(0, 0.38, zOffset);
      seat.castShadow = true;
      this.group.add(seat);
    }
  }

  get isOccupied(): boolean {
    return this.occupied;
  }

  get headingYaw(): number {
    return this.heading;
  }

  /** Player steps in: the hull stops being scenery and starts being a vehicle. */
  board(): void {
    this.occupied = true;
  }

  dismount(): void {
    this.occupied = false;
  }

  get currentSpeed(): number {
    return this.speed;
  }

  /**
   * Advance buoyancy and (when occupied) steering momentum inside river bounds.
   * Returns `true` when an oar stroke should emit a wake ripple / soft splash.
   */
  update(
    dt: number,
    elapsed: number,
    surfaceY: number,
    throttle = 0,
    steer = 0,
    bounds?: BoatBounds,
  ): boolean {
    const buoy = buoyancyStep(this.group.position.y, this.verticalVelocity, surfaceY + 0.28, dt, 22, 5.5);
    this.group.position.y = buoy.y;
    this.verticalVelocity = buoy.velocity;

    let woke = false;
    if (this.occupied) {
      const targetSpeed = throttle * 3.8;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 4.5);
      // Responsive turning even at slow drift so paddling out of banks feels effortless.
      this.heading += steer * dt * 1.75 * (0.45 + Math.abs(throttle) * 0.55);
      this.paddlePhase += dt * (1.8 + Math.abs(this.speed) * 1.6);
      this.group.position.x += Math.sin(this.heading) * this.speed * dt;
      this.group.position.z += Math.cos(this.heading) * this.speed * dt;
      // Gentle downstream current when resting so the canoe always feels afloat.
      if (Math.abs(throttle) < 0.05) {
        this.group.position.z += dt * 0.22;
      }
      if (bounds) {
        const minZ = bounds.minZ ?? -68;
        const maxZ = bounds.maxZ ?? 68;
        if (this.group.position.z < minZ) this.group.position.z = minZ;
        if (this.group.position.z > maxZ) this.group.position.z = maxZ;
        const centerX = bounds.riverCenterAt(this.group.position.z);
        const safeHalf = Math.max(1.2, bounds.halfWidth - 1.5);
        const offset = this.group.position.x - centerX;
        if (Math.abs(offset) > safeHalf) {
          this.group.position.x = centerX + Math.sign(offset) * safeHalf;
          this.speed *= 0.85;
        }
      }
      if (Math.abs(throttle) > 0.1 || Math.abs(this.speed) > 0.5) {
        this.wakeAccum += dt;
        if (this.wakeAccum >= 0.42) {
          this.wakeAccum = 0;
          woke = true;
        }
      } else {
        this.wakeAccum = 0;
      }
    } else {
      this.speed *= Math.max(0, 1 - dt * 3);
      this.wakeAccum = 0;
    }

    // Roll into the turn, and a slow idle sway even at rest.
    const targetRoll = this.occupied ? -steer * 0.18 : Math.sin(elapsed * 0.9) * 0.03;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 4);
    this.group.rotation.set(Math.sin(elapsed * 1.3) * 0.025, this.heading, this.roll);
    this.group.position.y += Math.sin(this.paddlePhase) * (this.occupied ? 0.018 : 0);
    return woke;
  }

  /** Where a seated passenger sits, in world space. */
  seatPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(
      this.group.position.x - Math.sin(this.heading) * 0.1,
      this.group.position.y + 0.42,
      this.group.position.z - Math.cos(this.heading) * 0.1,
    );
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
