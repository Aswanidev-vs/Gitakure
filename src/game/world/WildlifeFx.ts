import * as THREE from 'three';
import { Rng } from '@/utils/rng';

/**
 * Ambient daylight wildlife: a single InstancedMesh of village butterflies and
 * river-edge dragonflies. One draw call, zero per-frame allocations, hidden at
 * night and during rain, and respectful of reduced-motion.
 */

export interface WildlifeTerrain {
  heightAt(x: number, z: number): number;
}

export interface WildlifeCenter {
  x: number;
  z: number;
  kind?: 'butterfly' | 'dragonfly';
}

export const WILDLIFE_SUN_THRESHOLD = 0.3;
export const WILDLIFE_DEFAULT_COUNT = 22;

/** Wildlife only flies in clear daylight; night and rain hide it. */
export function wildlifeVisible(sunStrength: number, raining: boolean): boolean {
  return !raining && sunStrength >= WILDLIFE_SUN_THRESHOLD;
}

const DEFAULT_CENTERS: readonly WildlifeCenter[] = [
  { x: 8, z: 4, kind: 'butterfly' }, // Aoi's flower garden
  { x: -2, z: -41, kind: 'butterfly' }, // shrine garden
  { x: 3, z: 2, kind: 'butterfly' }, // village square blooms
  { x: 14, z: -12, kind: 'butterfly' }, // tea-house lane
  { x: 9, z: 5, kind: 'dragonfly' }, // riverbank near the village
  { x: -10, z: 20, kind: 'dragonfly' }, // southern meander
];

const BUTTERFLY_COLORS = [0xffe39a, 0xfff4d6, 0xf7b6ca, 0xffc57a] as const;
const DRAGONFLY_COLORS = [0x7fd3e8, 0x6fc4cc, 0x9ad6f0] as const;

interface Insect {
  cx: number;
  cy: number;
  cz: number;
  radiusX: number;
  radiusZ: number;
  phase: number;
  speed: number;
  w1: number;
  w2: number;
  flapSpeed: number;
  scale: number;
  bob: number;
}

export class WildlifeFx {
  readonly mesh: THREE.InstancedMesh;
  readonly count: number;
  private readonly insects: Insect[] = [];
  private readonly dummy = new THREE.Object3D();
  private reducedMotion = false;

  constructor(
    terrain: WildlifeTerrain,
    centers: readonly WildlifeCenter[] = DEFAULT_CENTERS,
    seed = 707,
    count = WILDLIFE_DEFAULT_COUNT,
  ) {
    const safeCenters = centers.length > 0 ? centers : DEFAULT_CENTERS;
    this.count = Math.max(1, count);
    const rng = new Rng(seed);

    const geometry = createWingGeometry();
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, this.count);
    this.mesh.name = 'wildlife-fx';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    const color = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      const center = safeCenters[i % safeCenters.length]!;
      const dragonfly =
        center.kind === 'dragonfly' || (center.kind === undefined && i % 3 === 2);
      const angle = rng.range(0, Math.PI * 2);
      const dist = rng.range(0.5, 3.6);
      const cx = center.x + Math.cos(angle) * dist;
      const cz = center.z + Math.sin(angle) * dist;
      const ground = terrain.heightAt(cx, cz);
      const hover = dragonfly ? rng.range(0.35, 1.05) : rng.range(0.55, 1.6);

      this.insects.push({
        cx,
        cy: ground + hover,
        cz,
        radiusX: dragonfly ? rng.range(1.6, 3.4) : rng.range(0.6, 1.8),
        radiusZ: dragonfly ? rng.range(1.2, 2.6) : rng.range(0.6, 1.7),
        phase: rng.range(0, Math.PI * 2),
        speed: dragonfly ? rng.range(0.9, 1.5) : rng.range(0.45, 0.85),
        w1: dragonfly ? rng.range(0.8, 1.4) : rng.range(0.7, 1.15),
        w2: dragonfly ? rng.range(0.7, 1.2) : rng.range(0.6, 1.1),
        flapSpeed: dragonfly ? rng.range(7, 10) : rng.range(12, 17),
        scale: dragonfly ? rng.range(0.52, 0.72) : rng.range(0.75, 1.15),
        bob: dragonfly ? 0.12 : 0.22,
      });

      const palette = dragonfly ? DRAGONFLY_COLORS : BUTTERFLY_COLORS;
      color.setHex(palette[Math.floor(rng.next() * palette.length)]!);
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    // Hide until the first update gives us daylight state.
    this.mesh.visible = false;
    // Seed matrices at the home positions so an update-less frame is still valid.
    this.applyMatrices(0);
  }

  /** Whether the swarm is currently shown (exposed for tests / debug). */
  get visible(): boolean {
    return this.mesh.visible;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  update(elapsed: number, _dt: number, sunStrength: number, raining: boolean): void {
    const show = wildlifeVisible(sunStrength, raining);
    this.mesh.visible = show;
    if (!show) return;
    this.applyMatrices(elapsed);
  }

  private applyMatrices(elapsed: number): void {
    const slow = this.reducedMotion ? 0.25 : 1;
    const t = elapsed * slow;
    for (let i = 0; i < this.count; i++) {
      const b = this.insects[i]!;
      const phaseT = t * b.speed + b.phase;
      const x = b.cx + Math.cos(phaseT * b.w1) * b.radiusX * (this.reducedMotion ? 0.35 : 1);
      const z = b.cz + Math.sin(phaseT * b.w2) * b.radiusZ * (this.reducedMotion ? 0.35 : 1);
      const y = b.cy + Math.sin(phaseT * 2.3) * b.bob * (this.reducedMotion ? 0.3 : 1);

      const dx = -Math.sin(phaseT * b.w1) * b.w1 * b.radiusX;
      const dz = Math.cos(phaseT * b.w2) * b.w2 * b.radiusZ;
      const yaw = Math.atan2(dx, dz);

      const flap = this.reducedMotion ? 1 : 0.35 + 0.65 * Math.abs(Math.cos(elapsed * b.flapSpeed + b.phase));
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, yaw, 0);
      this.dummy.scale.set(b.scale * flap, b.scale, b.scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}

/** Two flat wing triangles meeting at the body, lying in the XZ plane. */
function createWingGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0.06, -0.17, 0, 0.2, -0.13, 0, -0.06,
    0, 0, 0.06, 0.17, 0, 0.2, 0.13, 0, -0.06,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
