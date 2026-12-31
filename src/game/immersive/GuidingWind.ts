// Diegetic navigation: a wind that blows toward the current target.
// Pure, framework-free (no three.js). Smoothly steers a wind angle toward
// the bearing from the player to the target and modulates intensity/gust.

import { clamp, damp } from '@/utils/math';

export interface GuidingWindTarget {
  x: number;
  z: number;
}

export interface GuidingWindSnapshot {
  active: boolean;
  angle: number;
  intensity: number;
  gust: number;
}

export interface GuidingWindSerialized {
  target: GuidingWindTarget | null;
  active: boolean;
}

const TURN_RATE = 2.2; // rad/s
const INTENSITY_LAMBDA = 4;

export class GuidingWind {
  private target: GuidingWindTarget | null = null;
  private intensity = 0;
  private active = false;
  private windAngle = 0;
  private gust = 0.8;
  private time = 0;

  setTarget(x: number, z: number): void {
    this.target = { x, z };
    this.active = true;
  }

  clearTarget(): void {
    this.target = null;
    this.active = false;
  }

  update(dt: number, playerX: number, playerZ: number): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;

    this.time += step;

    // Layered sine noise, deterministic in time, bounded to 0.6..1.
    const l1 = Math.sin(this.time * 1.3);
    const l2 = Math.sin(this.time * 2.7 + 0.5);
    const l3 = Math.sin(this.time * 0.7 + 2.1);
    const layered = (l1 + l2 + l3) / 3;
    this.gust = clamp(0.8 + 0.2 * layered, 0.6, 1);

    // Intensity eases toward 1 when a target is set, else 0.
    const desiredIntensity = this.target !== null ? 1 : 0;
    this.intensity = clamp(damp(this.intensity, desiredIntensity, INTENSITY_LAMBDA, step), 0, 1);

    // Steer wind angle toward bearing (shortest path) at ~TURN_RATE rad/s.
    if (this.target !== null) {
      const dx = this.target.x - playerX;
      const dz = this.target.z - playerZ;
      if (dx * dx + dz * dz > 1e-12) {
        const desired = Math.atan2(dx, dz);
        this.windAngle = this.lerpAngle(this.windAngle, desired, TURN_RATE * step);
      }
    }
  }

  getWindVector(): { x: number; z: number } {
    const mag = this.intensity * this.gust;
    return {
      x: Math.sin(this.windAngle) * mag,
      z: Math.cos(this.windAngle) * mag,
    };
  }

  snapshot(): GuidingWindSnapshot {
    return {
      active: this.active,
      angle: this.windAngle,
      intensity: this.intensity,
      gust: this.gust,
    };
  }

  serialize(): GuidingWindSerialized {
    return {
      target: this.target ? { x: this.target.x, z: this.target.z } : null,
      active: this.active,
    };
  }

  load(data: Partial<GuidingWindSerialized> | null | undefined): void {
    if (!data) return;
    if (data.target === null) {
      this.target = null;
    } else if (data.target && Number.isFinite(data.target.x) && Number.isFinite(data.target.z)) {
      this.target = { x: data.target.x, z: data.target.z };
    }
    if (typeof data.active === 'boolean') {
      this.active = data.active;
    } else {
      this.active = this.target !== null;
    }
  }

  private lerpAngle(a: number, b: number, maxStep: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = Math.max(-maxStep, Math.min(maxStep, diff));
    return a + step;
  }
}
