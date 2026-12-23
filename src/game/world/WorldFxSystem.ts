import * as THREE from 'three';

// Single-draw-call pooled particle emitter for micro-VFX feedback:
// footstep dust, water splashes, soil clods, sparkles, petals, embers, hearts.
// Zero per-frame allocation, soft radial canvas sprite (guarded for headless tests),
// cleanly respects reduced-motion mode.

export type FxKind = 'dust' | 'splash' | 'soil' | 'sparkle' | 'petal' | 'ember' | 'heart';

interface FxSpec {
  color: number;
  count: number;
  speed: number;
  lift: number;
  gravity: number;
  life: number;
  spread: number;
}

const FX_SPECS: Record<FxKind, FxSpec> = {
  dust:    { color: 0xded2b8, count: 5,  speed: 0.9, lift: 0.9,  gravity: -2.2, life: 0.52, spread: 0.25 },
  splash:  { color: 0xdff5ff, count: 9,  speed: 1.8, lift: 2.8,  gravity: -8.5, life: 0.62, spread: 0.35 },
  soil:    { color: 0x7a4e32, count: 8,  speed: 1.5, lift: 2.5,  gravity: -9.5, life: 0.58, spread: 0.35 },
  sparkle: { color: 0xf7cf66, count: 10, speed: 1.4, lift: 2.1,  gravity: -0.9, life: 0.95, spread: 0.42 },
  petal:   { color: 0xf7b2c2, count: 10, speed: 1.2, lift: 1.8,  gravity: -0.7, life: 1.35, spread: 0.48 },
  ember:   { color: 0xffa64a, count: 8,  speed: 0.7, lift: 1.9,  gravity: 0.25, life: 1.1,  spread: 0.25 },
  heart:   { color: 0xe86c7a, count: 7,  speed: 0.85, lift: 1.75, gravity: 0.1, life: 1.15, spread: 0.32 },
};

const POOL_SIZE = 160;

export class WorldFxSystem {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly maxAge: Float32Array;
  private readonly grav: Float32Array;
  private readonly colorScratch = new THREE.Color();
  private readonly texture: THREE.CanvasTexture | null;
  private cursor = 0;
  private aliveCount = 0;
  private reducedMotion = false;

  constructor(private readonly poolSize = POOL_SIZE) {
    this.positions = new Float32Array(poolSize * 3);
    this.colors = new Float32Array(poolSize * 3);
    this.vx = new Float32Array(poolSize);
    this.vy = new Float32Array(poolSize);
    this.vz = new Float32Array(poolSize);
    this.age = new Float32Array(poolSize);
    this.maxAge = new Float32Array(poolSize);
    this.grav = new Float32Array(poolSize);

    // Park dead slots far below the valley so they never render.
    for (let i = 0; i < poolSize; i++) {
      this.positions[i * 3 + 1] = -999;
      this.age[i] = 1;
      this.maxAge[i] = 1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.texture = createSoftSprite();
    const mat = new THREE.PointsMaterial({
      size: 0.24,
      map: this.texture ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'world-fx';
    this.points.frustumCulled = false;
  }

  get activeCount(): number {
    return this.aliveCount;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (value) {
      for (let i = 0; i < this.poolSize; i++) {
        this.age[i] = this.maxAge[i]!;
        this.positions[i * 3 + 1] = -999;
      }
      this.aliveCount = 0;
      (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  emit(kind: FxKind, x: number, y: number, z: number, scale = 1): void {
    if (this.reducedMotion) return;
    const spec = FX_SPECS[kind];
    const count = Math.max(1, Math.round(spec.count * Math.max(0.4, Math.min(2, scale))));
    this.colorScratch.setHex(spec.color);

    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.poolSize;

      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * spec.spread;
      this.positions[i * 3] = x + Math.cos(angle) * dist;
      this.positions[i * 3 + 1] = y + Math.random() * 0.14;
      this.positions[i * 3 + 2] = z + Math.sin(angle) * dist;

      const speed = spec.speed * (0.45 + Math.random() * 0.85);
      this.vx[i] = Math.cos(angle) * speed;
      this.vz[i] = Math.sin(angle) * speed;
      this.vy[i] = spec.lift * (0.6 + Math.random() * 0.65);

      const jitter = 0.88 + Math.random() * 0.24;
      this.colors[i * 3] = Math.min(1, this.colorScratch.r * jitter);
      this.colors[i * 3 + 1] = Math.min(1, this.colorScratch.g * jitter);
      this.colors[i * 3 + 2] = Math.min(1, this.colorScratch.b * jitter);

      this.age[i] = 0;
      this.maxAge[i] = spec.life * (0.75 + Math.random() * 0.45);
      this.grav[i] = spec.gravity;
    }

    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number): void {
    if (this.reducedMotion) return;
    const step = Math.min(0.1, Math.max(0, dt));
    let alive = 0;
    let dirty = false;

    for (let i = 0; i < this.poolSize; i++) {
      const a = this.age[i]!;
      const m = this.maxAge[i]!;
      if (a >= m) continue;
      dirty = true;
      const nextAge = a + step;
      this.age[i] = nextAge;
      if (nextAge >= m) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      alive++;
      this.vy[i] = this.vy[i]! + this.grav[i]! * step;
      // Gentle air drag on horizontal motion.
      const drag = Math.max(0, 1 - 1.8 * step);
      this.vx[i] = this.vx[i]! * drag;
      this.vz[i] = this.vz[i]! * drag;
      this.positions[i * 3] = this.positions[i * 3]! + this.vx[i]! * step;
      this.positions[i * 3 + 1] = this.positions[i * 3 + 1]! + this.vy[i]! * step;
      this.positions[i * 3 + 2] = this.positions[i * 3 + 2]! + this.vz[i]! * step;

      // Subtle fade-by-dimming via vertex color (keeps one draw call).
      const fade = Math.max(0, 1 - nextAge / m);
      if (fade < 0.35) {
        this.colors[i * 3] = this.colors[i * 3]! * 0.92;
        this.colors[i * 3 + 1] = this.colors[i * 3 + 1]! * 0.92;
        this.colors[i * 3 + 2] = this.colors[i * 3 + 2]! * 0.92;
      }
    }

    this.aliveCount = alive;
    if (dirty) {
      (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.texture?.dispose();
    this.points.removeFromParent();
  }
}

function createSoftSprite(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
