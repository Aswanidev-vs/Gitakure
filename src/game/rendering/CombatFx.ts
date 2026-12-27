import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';

// CombatFx — pooled impact VFX for threat attacks: hit sparks, expanding ground
// telegraphs, and stagger flashes. Shared toon materials only, no real lights,
// no per-frame geometry allocation. At most 12 pooled FX meshes total.

const MAX_FX = 12;
const MAX_PARTICLES = 8;

interface FxSlot {
  active: boolean;
  kind: 'spark' | 'telegraph' | 'flash' | null;
  t: number;
  duration: number;
  x: number;
  y: number;
  z: number;
  // spark
  count: number;
  vel: Float32Array;
  // telegraph
  radius: number;
  // bookkeeping
  group: THREE.Group;
  mesh: THREE.InstancedMesh;
  material: THREE.Material;
  ownsMaterial: boolean;
}

function toHex(color?: unknown): number | undefined {
  if (color === undefined || color === null) return undefined;
  if (color instanceof THREE.Color) return color.getHex();
  if (typeof color === 'number') return color;
  if (typeof color === 'string') {
    try {
      return new THREE.Color(color).getHex();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export class CombatFx {
  readonly group = new THREE.Group();

  private readonly slots: FxSlot[] = [];
  private readonly geo = {
    particle: new THREE.SphereGeometry(0.06, 6, 4),
    ring: new THREE.RingGeometry(0.85, 1.0, 24),
    flash: new THREE.SphereGeometry(0.3, 8, 6),
  };

  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.group.name = 'combat-fx';
    for (let i = 0; i < MAX_FX; i++) {
      const mesh = new THREE.InstancedMesh(this.geo.particle, MAT.flame(), MAX_PARTICLES);
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.visible = false;
      mesh.frustumCulled = false;
      const group = new THREE.Group();
      group.visible = false;
      group.add(mesh);
      const slot: FxSlot = {
        active: false,
        kind: null,
        t: 0,
        duration: 0.4,
        x: 0,
        y: 0,
        z: 0,
        count: 0,
        vel: new Float32Array(MAX_PARTICLES * 3),
        radius: 1,
        group,
        mesh,
        material: mesh.material as THREE.Material,
        ownsMaterial: false,
      };
      this.slots.push(slot);
      this.group.add(group);
    }
  }

  get activeCount(): number {
    let n = 0;
    for (const s of this.slots) if (s.active) n++;
    return n;
  }

  get activeSparks(): number {
    let n = 0;
    for (const s of this.slots) if (s.active && s.kind === 'spark') n++;
    return n;
  }

  get activeTelegraphs(): number {
    let n = 0;
    for (const s of this.slots) if (s.active && s.kind === 'telegraph') n++;
    return n;
  }

  get activeFlashes(): number {
    let n = 0;
    for (const s of this.slots) if (s.active && s.kind === 'flash') n++;
    return n;
  }

  spawnHitSpark(x: number, y: number, z: number, color?: unknown): boolean {
    if (this.activeSparks >= 12) return false;
    const slot = this.freeSlot();
    if (!slot) return false;
    if (slot.ownsMaterial) { try { slot.material.dispose(); } catch { /* ignore */ } }
    slot.ownsMaterial = false;
    const hex = toHex(color);
    const baseMat = MAT.flame();
    const mat = baseMat.clone() as THREE.Material;
    if (hex !== undefined) {
      const m = mat as THREE.MeshToonMaterial;
      m.color.setHex(hex);
      if (m.emissive) m.emissive.setHex(hex);
    }
    (mat as THREE.MeshToonMaterial).transparent = true;
    (mat as THREE.MeshToonMaterial).opacity = 1;
    (mat as THREE.MeshToonMaterial).depthWrite = false;

    const count = 6 + Math.floor(Math.random() * 3); // 6-8

    slot.active = true;
    slot.kind = 'spark';
    slot.t = 0;
    slot.duration = 0.4;
    slot.x = Number.isFinite(x) ? x : 0;
    slot.y = Number.isFinite(y) ? y : 0;
    slot.z = Number.isFinite(z) ? z : 0;
    slot.count = count;
    slot.radius = 1;

    // velocities
    for (let i = 0; i < count; i++) {
      const theta = Math.acos(2 * Math.random() - 1);
      const phi = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * 0.6;
      slot.vel[i * 3] = Math.sin(theta) * Math.cos(phi) * r;
      slot.vel[i * 3 + 1] = Math.cos(theta) * r * 0.5 + 0.4;
      slot.vel[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }

    slot.mesh.geometry = this.geo.particle;
    slot.mesh.material = mat;
    slot.material = mat;
    slot.ownsMaterial = true;
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.count = count;
    slot.mesh.visible = true;
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.group.visible = true;
    slot.group.position.set(slot.x, slot.y, slot.z);

    // initial matrices
    for (let i = 0; i < count; i++) {
      this.dummy.position.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      slot.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.mesh.computeBoundingSphere();
    return true;
  }

  spawnTelegraph(x: number, z: number, radius: number, duration: number, color?: unknown): boolean {
    if (this.activeTelegraphs >= 6) return false;
    const slot = this.freeSlot();
    if (!slot) return false;
    if (slot.ownsMaterial) { try { slot.material.dispose(); } catch { /* ignore */ } }
    slot.ownsMaterial = false;
    const hex = toHex(color);
    const baseMat = hex === undefined ? MAT.vermillion() : MAT.vermillion();
    const mat = baseMat.clone() as THREE.Material;
    if (hex !== undefined) {
      const m = mat as THREE.MeshToonMaterial;
      m.color.setHex(hex);
      if (m.emissive) m.emissive.setHex(hex);
    }
    (mat as THREE.MeshToonMaterial).transparent = true;
    (mat as THREE.MeshToonMaterial).opacity = 0.85;
    (mat as THREE.MeshToonMaterial).depthWrite = false;
    (mat as THREE.MeshToonMaterial).side = THREE.DoubleSide;

    const r = Number.isFinite(radius) && radius > 0 ? radius : 1;
    const dur = Number.isFinite(duration) && duration > 0 ? duration : 0.6;

    slot.active = true;
    slot.kind = 'telegraph';
    slot.t = 0;
    slot.duration = dur;
    slot.x = Number.isFinite(x) ? x : 0;
    slot.y = 0;
    slot.z = Number.isFinite(z) ? z : 0;
    slot.count = 1;
    slot.radius = r;

    slot.mesh.geometry = this.geo.ring;
    slot.mesh.material = mat;
    slot.material = mat;
    slot.ownsMaterial = true;
    slot.mesh.rotation.x = -Math.PI / 2;
    slot.mesh.count = 1;
    slot.mesh.visible = true;
    slot.group.visible = true;
    slot.group.position.set(slot.x, 0.03, slot.z);

    this.dummy.position.set(0, 0, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    slot.mesh.setMatrixAt(0, this.dummy.matrix);
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.mesh.computeBoundingSphere();
    return true;
  }

  spawnStaggerFlash(x: number, y: number, z: number): boolean {
    const slot = this.freeSlot();
    if (!slot) return false;
    if (slot.ownsMaterial) { try { slot.material.dispose(); } catch { /* ignore */ } }
    slot.ownsMaterial = false;
    const baseMat = MAT.clothWhite();
    const mat = baseMat.clone() as THREE.Material;
    const m = mat as THREE.MeshToonMaterial;
    m.color.setHex(0xffffff);
    if (m.emissive) {
      m.emissive.setHex(0xffffff);
      m.emissiveIntensity = 1.2;
    }
    m.transparent = true;
    m.opacity = 1;
    m.depthWrite = false;

    slot.active = true;
    slot.kind = 'flash';
    slot.t = 0;
    slot.duration = 0.2;
    slot.x = Number.isFinite(x) ? x : 0;
    slot.y = Number.isFinite(y) ? y : 0;
    slot.z = Number.isFinite(z) ? z : 0;
    slot.count = 1;
    slot.radius = 1;

    slot.mesh.geometry = this.geo.flash;
    slot.mesh.material = mat;
    slot.material = mat;
    slot.ownsMaterial = true;
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.count = 1;
    slot.mesh.visible = true;
    slot.group.visible = true;
    slot.group.position.set(slot.x, slot.y, slot.z);

    this.dummy.position.set(0, 0, 0);
    this.dummy.scale.setScalar(0.4);
    this.dummy.updateMatrix();
    slot.mesh.setMatrixAt(0, this.dummy.matrix);
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.mesh.computeBoundingSphere();
    return true;
  }

  update(dt: number, elapsed: number): void {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.t += step;
      const progress = Math.min(1, slot.t / Math.max(0.001, slot.duration));

      if (slot.kind === 'spark') {
        const speed = 2.5;
        const gravity = -1.2;
        for (let i = 0; i < slot.count; i++) {
          const i3 = i * 3;
          const vx = slot.vel[i3]! * speed;
          const vy = slot.vel[i3 + 1]! * speed;
          const vz = slot.vel[i3 + 2]! * speed;
          const px = vx * slot.t;
          const py = vy * slot.t + 0.5 * gravity * slot.t * slot.t;
          const pz = vz * slot.t;
          const s = Math.max(0.05, 1 - progress);
          this.dummy.position.set(px, py, pz);
          this.dummy.scale.setScalar(s);
          this.dummy.updateMatrix();
          slot.mesh.setMatrixAt(i, this.dummy.matrix);
        }
        slot.mesh.instanceMatrix.needsUpdate = true;
        slot.mesh.computeBoundingSphere();
        const mat = slot.material as THREE.MeshToonMaterial;
        if (mat) mat.opacity = Math.max(0, 1 - progress);
      } else if (slot.kind === 'telegraph') {
        const s = Math.max(0.001, progress * slot.radius);
        this.dummy.position.set(0, 0, 0);
        this.dummy.scale.set(s, s, 1);
        this.dummy.updateMatrix();
        slot.mesh.setMatrixAt(0, this.dummy.matrix);
        slot.mesh.instanceMatrix.needsUpdate = true;
        slot.mesh.computeBoundingSphere();
        const mat = slot.material as THREE.MeshToonMaterial;
        if (mat) mat.opacity = Math.max(0, 0.85 * (1 - progress));
      } else if (slot.kind === 'flash') {
        const s = 0.4 + progress * 1.2;
        this.dummy.position.set(0, 0, 0);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        slot.mesh.setMatrixAt(0, this.dummy.matrix);
        slot.mesh.instanceMatrix.needsUpdate = true;
        slot.mesh.computeBoundingSphere();
        const mat = slot.material as THREE.MeshToonMaterial;
        if (mat) mat.opacity = Math.max(0, 1 - progress);
      }

      if (progress >= 1) {
        slot.active = false;
        slot.kind = null;
        slot.group.visible = false;
        slot.mesh.count = 0;
        slot.mesh.visible = false;
      }
    }
    // keep elapsed referenced (no-op) for API compatibility
    void elapsed;
  }

  private freeSlot(): FxSlot | null {
    for (const s of this.slots) if (!s.active) return s;
    return null;
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.group.removeFromParent();
      slot.mesh.geometry = slot.mesh.geometry; // noop
    }
    for (const slot of this.slots) {
      // geometry is shared; do not dispose shared geo? We own geo objects; dispose below.
      if (slot.material && slot.material !== (slot.mesh.material as THREE.Material)) {
        // material may have been replaced; ensure dispose
      }
      if (slot.ownsMaterial) {
        try {
          slot.material.dispose();
        } catch {
          // ignore
        }
      }
    }
    this.slots.length = 0;
    this.group.clear();
    for (const g of Object.values(this.geo)) g.dispose();
  }
}
