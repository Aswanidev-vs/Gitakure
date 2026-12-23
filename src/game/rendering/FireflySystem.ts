import * as THREE from 'three';
import { Rng } from '@/utils/rng';

/**
 * Ambient drifting fireflies / golden pollen motes across the valley.
 * Uses a single THREE.Points draw call with additive blending for Ghibli atmosphere.
 *
 * Atmosphere-driven: at bright noon they read as whisper-quiet warm pollen motes
 * (low opacity, slower drift); at dusk and night they become a luminous swarm;
 * rain gently shelters and dims them. Reduced-motion keeps the motes nearly still.
 */

export const FIREFLY_DAY_OPACITY = 0.16;
export const FIREFLY_NIGHT_OPACITY = 0.95;
export const FIREFLY_RAIN_DIM = 0.45;

/** Opacity curve from sun strength (0 night .. 1 noon) and rain. */
export function fireflyOpacity(sunStrength: number, raining: boolean): number {
  const s = Math.max(0, Math.min(1, sunStrength));
  const smooth = s * s * (3 - 2 * s);
  const base = FIREFLY_NIGHT_OPACITY + (FIREFLY_DAY_OPACITY - FIREFLY_NIGHT_OPACITY) * smooth;
  return raining ? base * FIREFLY_RAIN_DIM : base;
}

export class FireflySystem {
  readonly points: THREE.Points;
  private readonly basePositions: Float32Array;
  private readonly phases: Float32Array;
  private readonly count: number;
  private readonly texture: THREE.Texture;
  private readonly material: THREE.PointsMaterial;
  private currentOpacity = FIREFLY_NIGHT_OPACITY;
  private reducedMotion = false;

  constructor(count = 140, radius = 62, seed = 404) {
    this.count = count;
    this.basePositions = new Float32Array(count * 3);
    this.phases = new Float32Array(count);

    const rng = new Rng(seed);
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const dist = rng.range(3, radius);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const y = rng.range(0.6, 4.2);

      this.basePositions[i * 3] = x;
      this.basePositions[i * 3 + 1] = y;
      this.basePositions[i * 3 + 2] = z;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      this.phases[i] = rng.range(0, Math.PI * 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.texture = this.createGlowTexture();
    const mat = new THREE.PointsMaterial({
      size: 0.46,
      map: this.texture,
      color: 0xffe484,
      transparent: true,
      opacity: FIREFLY_NIGHT_OPACITY,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.material = mat;

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'fireflies';
    // The swarm is authored around the village rather than the origin of the
    // camera, so use its explicit world bounds instead of dropping it during
    // frustum checks as the player walks toward the valley edge.
    this.points.frustumCulled = false;
  }

  /** Current material opacity (exposed for tests / debug). */
  get opacity(): number {
    return this.currentOpacity;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  private createGlowTexture(): THREE.Texture {
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
          grad.addColorStop(0, 'rgba(255, 250, 210, 1)');
          grad.addColorStop(0.35, 'rgba(255, 215, 110, 0.7)');
          grad.addColorStop(1, 'rgba(255, 180, 60, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 32, 32);
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          return tex;
        }
      } catch {
        // Fall through to the data texture used in headless environments.
      }
    }
    // Headless-safe radial falloff sprite.
    const size = 16;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const d = Math.sqrt(dx * dx + dy * dy) * 2;
        const a = Math.max(0, 1 - d);
        const i = (y * size + x) * 4;
        data[i] = 255;
        data[i + 1] = 220;
        data[i + 2] = 130;
        data[i + 3] = Math.round(255 * a * a);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Advance the swarm. `sunStrength` is 0 at night and 1 at noon; `raining`
   * gently shelters and dims the motes.
   */
  update(elapsed: number, sunStrength = 1, raining = false): void {
    const s = Math.max(0, Math.min(1, sunStrength));
    this.currentOpacity = fireflyOpacity(s, raining);
    this.material.opacity = this.currentOpacity;
    this.points.visible = this.currentOpacity > 0.01;

    // Pollen motes drift slower by day; rain calms them; reduced-motion nearly stills them.
    const daySlow = 0.55 + 0.45 * (1 - s);
    const drift = this.reducedMotion ? 0.12 : daySlow * (raining ? 0.55 : 1);
    const amplitude = this.reducedMotion ? 0.16 : 1;
    const t = elapsed * drift;

    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.count; i++) {
      const p = this.phases[i]!;
      const bx = this.basePositions[i * 3]!;
      const by = this.basePositions[i * 3 + 1]!;
      const bz = this.basePositions[i * 3 + 2]!;

      pos.setXYZ(
        i,
        bx + Math.sin(t * 0.6 + p) * 0.8 * amplitude,
        by + Math.sin(t * 0.9 + p * 1.3) * 0.45 * amplitude,
        bz + Math.cos(t * 0.5 + p * 0.7) * 0.8 * amplitude,
      );
    }
    pos.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.texture.dispose();
  }
}
