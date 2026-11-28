import * as THREE from 'three';
import type { Season } from '@/types';
import { clamp } from '@/utils/math';
import { Rng } from '@/utils/rng';
import type { SeasonSystem } from '@/game/systems/SeasonSystem';
import type { TerrainSystem } from '@/game/world/TerrainSystem';

// Season-aware GPU drift: one THREE.Points cloud shed from the sakura and
// broadleaf canopies. Generalises the pink-only petal cloud in
// VegetationSystem (spec §14) by moving every colour and motion constant
// into uniforms that retarget per season (spec §14.2).

const PARTICLE_COUNT = 600;
const ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [22, -10],
  [-18, -26],
  [16, -32],
  [-13, -4],
  [24, -6],
  [28, -12],
  [-16, -18],
];

const EASE_RATE = 1.4;
const MAX_STEP = 0.1;
const REDUCED_MOTION_COUNT_FACTOR = 0.25;
const REDUCED_MOTION_ALPHA_CAP = 0.5;

type SeasonTarget = {
  tintA: number;
  tintB: number;
  alpha: number;
  fallSpeed: number;
  driftX: number;
  sizeScale: number;
};

const SEASON_TARGETS: Record<Season, SeasonTarget> = {
  spring: { tintA: 0xffb7c5, tintB: 0xb84a62, alpha: 0.85, fallSpeed: 0.55, driftX: 1.0, sizeScale: 1.0 },
  summer: { tintA: 0xffb7c5, tintB: 0xb84a62, alpha: 0.0, fallSpeed: 0.55, driftX: 1.0, sizeScale: 1.0 },
  monsoon: { tintA: 0x9fb4c4, tintB: 0x63798c, alpha: 0.35, fallSpeed: 1.4, driftX: 1.8, sizeScale: 0.9 },
  autumn: { tintA: 0xdb7a2e, tintB: 0x8c4017, alpha: 0.9, fallSpeed: 0.75, driftX: 1.2, sizeScale: 1.15 },
  winter: { tintA: 0xf0f4fa, tintB: 0xc9d6e4, alpha: 0.8, fallSpeed: 0.9, driftX: 0.6, sizeScale: 1.25 },
};

type SeasonalUniforms = {
  uTime: THREE.IUniform<number>;
  uTintA: THREE.IUniform<THREE.Color>;
  uTintB: THREE.IUniform<THREE.Color>;
  uAlpha: THREE.IUniform<number>;
  uFallSpeed: THREE.IUniform<number>;
  uDriftX: THREE.IUniform<number>;
  uSizeScale: THREE.IUniform<number>;
};

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uFallSpeed;
  uniform float uDriftX;
  uniform float uSizeScale;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aTint;
  varying float vTint;
  varying float vFade;
  void main() {
    float t = uTime * aSpeed + aPhase;
    float fall = mod(t, 6.0);
    vec3 p = position;
    p.y -= fall * 0.55 * uFallSpeed;
    p.x += (sin(t * 0.9) * 0.7 + mod(t, 4.0) * 0.12) * uDriftX;
    p.z += cos(t * 0.7) * 0.45;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * uSizeScale * (60.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
    vTint = aTint;
    vFade = smoothstep(0.0, 0.6, fall) * (1.0 - smoothstep(4.6, 6.0, fall));
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uTintA;
  uniform vec3 uTintB;
  uniform float uAlpha;
  varying float vTint;
  varying float vFade;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(vec2(c.x * 1.4, c.y));
    float a = smoothstep(0.5, 0.12, d) * vFade;
    if (a < 0.01) discard;
    vec3 col = mix(uTintA, uTintB, vTint);
    gl_FragColor = vec4(col, a * uAlpha);
  }
`;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  const query = window.matchMedia;
  if (typeof query !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class SeasonalParticles {
  readonly group: THREE.Group;

  private readonly terrain: TerrainSystem;
  private readonly seasons: SeasonSystem;

  private points: THREE.Points | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private uniforms: SeasonalUniforms | null = null;

  private readonly targetA = new THREE.Color();
  private readonly targetB = new THREE.Color();
  private targetAlpha = 0;
  private targetFallSpeed = 1;
  private targetDriftX = 1;
  private targetSizeScale = 1;

  private reducedMotion = false;
  private primed = false;
  private hasPrevious = false;
  private previousElapsed = 0;

  private readonly onSeason: () => void;

  constructor(terrain: TerrainSystem, seasons: SeasonSystem) {
    this.terrain = terrain;
    this.seasons = seasons;
    this.group = new THREE.Group();
    this.group.name = 'seasonal-particles';
    this.onSeason = () => this.retarget();
  }

  build(): void {
    if (this.points) this.dispose();

    this.reducedMotion = prefersReducedMotion();
    this.primed = false;
    this.hasPrevious = false;

    const count = this.reducedMotion
      ? Math.round(PARTICLE_COUNT * REDUCED_MOTION_COUNT_FACTOR)
      : PARTICLE_COUNT;
    const rng = new Rng(this.terrain.opts.seed + 9090);

    const positions = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const speed = new Float32Array(count);
    const size = new Float32Array(count);
    const tint = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const anchor = ANCHORS[i % ANCHORS.length]!;
      const px = anchor[0] + rng.range(-7, 7);
      const pz = anchor[1] + rng.range(-7, 7);
      positions[i * 3] = px;
      positions[i * 3 + 1] = this.terrain.heightAt(px, pz) + rng.range(3.2, 6.8);
      positions[i * 3 + 2] = pz;
      phase[i] = rng.range(0, 100);
      speed[i] = rng.range(0.45, 0.95);
      size[i] = rng.range(2.5, 5.5);
      tint[i] = rng.next();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));

    const uniforms: SeasonalUniforms = {
      uTime: { value: 0 },
      uTintA: { value: new THREE.Color(0xffffff) },
      uTintB: { value: new THREE.Color(0xffffff) },
      uAlpha: { value: 0 },
      uFallSpeed: { value: 1 },
      uDriftX: { value: 1 },
      uSizeScale: { value: 1 },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    });

    const points = new THREE.Points(geometry, material);
    points.name = 'seasonal-particles';
    points.frustumCulled = false; // particles drift outside their source bounds

    this.geometry = geometry;
    this.material = material;
    this.uniforms = uniforms;
    this.points = points;
    this.group.add(points);

    this.seasons.onSeasonChange(this.onSeason);
    this.retarget();
  }

  update(elapsed: number): void {
    const uniforms = this.uniforms;
    if (!uniforms) return;

    const rawStep = this.hasPrevious ? elapsed - this.previousElapsed : 0;
    this.hasPrevious = true;
    this.previousElapsed = elapsed;

    const k = 1 - Math.exp(-clamp(rawStep, 0, MAX_STEP) * EASE_RATE);
    uniforms.uTime.value = elapsed;
    if (k <= 0) return;

    uniforms.uTintA.value.lerp(this.targetA, k);
    uniforms.uTintB.value.lerp(this.targetB, k);
    uniforms.uAlpha.value += (this.targetAlpha - uniforms.uAlpha.value) * k;
    uniforms.uFallSpeed.value += (this.targetFallSpeed - uniforms.uFallSpeed.value) * k;
    uniforms.uDriftX.value += (this.targetDriftX - uniforms.uDriftX.value) * k;
    uniforms.uSizeScale.value += (this.targetSizeScale - uniforms.uSizeScale.value) * k;
  }

  dispose(): void {
    this.seasons.offSeasonChange(this.onSeason);
    if (this.points) {
      this.group.remove(this.points);
      this.points = null;
    }
    this.geometry?.dispose();
    this.geometry = null;
    this.material?.dispose();
    this.material = null;
    this.uniforms = null;
  }

  private retarget(): void {
    const target = SEASON_TARGETS[this.seasons.season];
    const alphaCap = this.reducedMotion ? REDUCED_MOTION_ALPHA_CAP : 1;

    this.targetA.setHex(target.tintA);
    this.targetB.setHex(target.tintB);
    this.targetAlpha = Math.min(target.alpha, alphaCap);
    this.targetFallSpeed = target.fallSpeed;
    this.targetDriftX = target.driftX;
    this.targetSizeScale = target.sizeScale;

    const uniforms = this.uniforms;
    if (!uniforms) return;

    // First target snaps so the opening frame is already seasonal; later
    // changes ease through update().
    if (!this.primed) {
      this.primed = true;
      uniforms.uTintA.value.copy(this.targetA);
      uniforms.uTintB.value.copy(this.targetB);
      uniforms.uAlpha.value = this.targetAlpha;
      uniforms.uFallSpeed.value = this.targetFallSpeed;
      uniforms.uDriftX.value = this.targetDriftX;
      uniforms.uSizeScale.value = this.targetSizeScale;
    }
  }
}
