import * as THREE from 'three';
import { Rng } from '@/utils/rng';

/**
 * Ambient drifting fireflies / golden pollen motes across the valley.
 * Uses a single THREE.Points draw call with additive blending for Ghibli atmosphere.
 */
export class FireflySystem {
  readonly points: THREE.Points;
  private readonly basePositions: Float32Array;
  private readonly phases: Float32Array;
  private readonly count: number;
  private readonly texture: THREE.CanvasTexture;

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
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'fireflies';
    // The swarm is authored around the village rather than the origin of the
    // camera, so use its explicit world bounds instead of dropping it during
    // frustum checks as the player walks toward the valley edge.
    this.points.frustumCulled = false;
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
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

  update(elapsed: number): void {
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.count; i++) {
      const p = this.phases[i]!;
      const bx = this.basePositions[i * 3]!;
      const by = this.basePositions[i * 3 + 1]!;
      const bz = this.basePositions[i * 3 + 2]!;

      pos.setXYZ(
        i,
        bx + Math.sin(elapsed * 0.6 + p) * 0.8,
        by + Math.sin(elapsed * 0.9 + p * 1.3) * 0.45,
        bz + Math.cos(elapsed * 0.5 + p * 0.7) * 0.8,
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
