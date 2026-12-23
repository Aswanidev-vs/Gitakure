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

const BUTTERFLY_COLORS = [0xffe39a, 0xfff4d6, 0xf7b6ca, 0xffc57a, 0xc9b6ff, 0xa8dcff] as const;
const DRAGONFLY_COLORS = [0x7fd3e8, 0x6fc4cc, 0x9ad6f0, 0x7fe0c0] as const;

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
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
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
      const dist = rng.range(0.5, 3.8);
      const cx = center.x + Math.cos(angle) * dist;
      const cz = center.z + Math.sin(angle) * dist;
      const ground = terrain.heightAt(cx, cz);
      const hover = dragonfly ? rng.range(0.4, 1.05) : rng.range(0.5, 1.45);

      this.insects.push({
        cx,
        cy: ground + hover,
        cz,
        radiusX: dragonfly ? rng.range(1.8, 3.6) : rng.range(0.7, 2.0),
        radiusZ: dragonfly ? rng.range(1.4, 2.8) : rng.range(0.7, 1.9),
        phase: rng.range(0, Math.PI * 2),
        speed: dragonfly ? rng.range(0.9, 1.5) : rng.range(0.45, 0.85),
        w1: dragonfly ? rng.range(0.8, 1.4) : rng.range(0.7, 1.15),
        w2: dragonfly ? rng.range(0.7, 1.2) : rng.range(0.6, 1.1),
        flapSpeed: dragonfly ? rng.range(7, 10) : rng.range(12, 17),
        // Slightly bolder silhouettes so the swarm reads from the third-person camera.
        scale: dragonfly ? rng.range(0.78, 1.02) : rng.range(0.95, 1.38),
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
    const radiusScale = this.reducedMotion ? 0.35 : 1;
    const bobScale = this.reducedMotion ? 0.3 : 1;
    for (let i = 0; i < this.count; i++) {
      const b = this.insects[i]!;
      const phaseT = t * b.speed + b.phase;
      const x = b.cx + Math.cos(phaseT * b.w1) * b.radiusX * radiusScale;
      const z = b.cz + Math.sin(phaseT * b.w2) * b.radiusZ * radiusScale;
      const y = b.cy + Math.sin(phaseT * 2.3) * b.bob * bobScale;

      const dx = -Math.sin(phaseT * b.w1) * b.w1 * b.radiusX;
      const dz = Math.cos(phaseT * b.w2) * b.w2 * b.radiusZ;
      const yaw = Math.atan2(dx, dz);

      // A gentle banking roll makes the flight path feel alive without a rig.
      const roll = this.reducedMotion ? 0 : Math.sin(phaseT * 1.7 + b.phase) * 0.16;
      const flap = this.reducedMotion ? 1 : 0.38 + 0.62 * Math.abs(Math.cos(elapsed * b.flapSpeed + b.phase));
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, yaw, roll);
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

/**
 * Four-winged insect silhouette lying in the XZ plane (10 triangles): a dark
 * tapered body along +Z, larger forewings and smaller hindwings on each side.
 * Vertex colours are near-white with darker wing roots so `instanceColor`
 * chooses the butterfly/dragonfly hue while the wing pattern stays readable.
 */
function createWingGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const tri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: [number, number, number],
    cb: [number, number, number],
    cc: [number, number, number],
  ): void => {
    positions.push(...a, ...b, ...c);
    colors.push(...ca, ...cb, ...cc);
  };

  const bodyDark: [number, number, number] = [0.32, 0.24, 0.18];
  const bodyLight: [number, number, number] = [0.5, 0.4, 0.3];
  const root: [number, number, number] = [0.72, 0.68, 0.62];
  const wingMid: [number, number, number] = [0.98, 0.96, 0.92];
  const wingTip: [number, number, number] = [1.12, 1.1, 1.04];

  // Body: narrow diamond along Z.
  tri([0, 0.005, 0.095], [0.022, 0, 0.02], [-0.022, 0, 0.02], bodyDark, bodyLight, bodyLight);
  tri([0, 0.005, 0.095], [-0.022, 0, 0.02], [0, 0.005, -0.075], bodyDark, bodyLight, bodyDark);
  tri([0, 0.005, 0.095], [0, 0.005, -0.075], [0.022, 0, 0.02], bodyDark, bodyDark, bodyLight);

  for (const side of [-1, 1]) {
    const s = side;
    // Forewing: root near thorax -> swept tip -> trailing edge.
    tri(
      [s * 0.02, 0.002, 0.055],
      [s * 0.225, 0.015, 0.165],
      [s * 0.16, 0.008, -0.005],
      root,
      wingTip,
      wingMid,
    );
    // Hindwing: rounded lower lobe.
    tri(
      [s * 0.02, 0.002, 0.025],
      [s * 0.165, 0.008, -0.035],
      [s * 0.095, 0.006, -0.135],
      root,
      wingMid,
      wingTip,
    );
    // Return triangle so the near wing root stays filled when flapping closes.
    tri(
      [s * 0.02, 0.002, 0.025],
      [s * 0.095, 0.006, -0.135],
      [s * 0.03, 0.004, -0.06],
      root,
      wingMid,
      root,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
