import * as THREE from 'three';
import type { Threat, ThreatKind } from '@/game/gameplay/CombatAI';
import { MAT } from '@/game/procedural/materials';

// Animated pooled silhouettes for natural/dream threats. At most 6 threat meshes
// and 12 pooled FX meshes. Shared geometries/materials, zero real lights, no
// per-frame geometry allocation.

const MAX_THREATS = 6;
const MAX_FX = 12;

interface ThreatSlot {
  id: string | null;
  group: THREE.Group;
  variants: Record<ThreatKind, THREE.Group>;
  groundRing: THREE.Mesh;
  motes: THREE.Mesh[];
  arm: THREE.Object3D | null;
  kind: ThreatKind | null;
  state: string;
  mercyOpen: boolean;
  telegraphTimer: number;
  telegraphDuration: number;
  x: number;
  z: number;
  active: boolean;
  staggerAnim: number;
  lastState: string;
}

interface FxSlot {
  active: boolean;
  type: 'parryFlash' | 'dodgeAfterimage' | 'spiritPulse' | null;
  group: THREE.Group;
  mesh: THREE.Mesh;
  t: number;
  duration: number;
  radius: number;
}

export class ThreatVisuals {
  readonly group = new THREE.Group();
  private readonly slots: ThreatSlot[] = [];
  private readonly fxSlots: FxSlot[] = [];
  private lastElapsed: number | null = null;

  private readonly geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(0.5, 8, 6),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
    ring: new THREE.RingGeometry(0.85, 1.0, 24),
    cone: new THREE.ConeGeometry(0.5, 1.2, 6),
  };

  private readonly matDanger = MAT.vermillion();
  private readonly matMercy = MAT.brass();
  private readonly matRooter = MAT.barkDark();
  private readonly matDrifter = MAT.clothWhite();
  private readonly matHollow = MAT.noren();
  private readonly matMote = MAT.shojiGlow();
  private readonly matFxFlash = MAT.flame();
  private readonly matFxDodge = MAT.clothWhite();
  private readonly matFxPulse = MAT.brass();

  constructor() {
    this.group.name = 'threat-visuals';
    for (let i = 0; i < MAX_THREATS; i++) {
      const slot = this.createThreatSlot();
      this.slots.push(slot);
      this.group.add(slot.group);
    }
    for (let i = 0; i < MAX_FX; i++) {
      const fx = this.createFxSlot();
      this.fxSlots.push(fx);
      this.group.add(fx.group);
    }
  }

  private createThreatSlot(): ThreatSlot {
    const group = new THREE.Group();
    const variants: Record<ThreatKind, THREE.Group> = {
      rooter: this.buildRooter(),
      drifter: this.buildDrifter(),
      hollow: this.buildHollow(),
    };
    for (const v of Object.values(variants)) {
      v.visible = false;
      group.add(v);
    }
    const ringGeo = this.geo.ring;
    const groundRing = new THREE.Mesh(ringGeo, this.matDanger);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.03;
    groundRing.visible = false;
    group.add(groundRing);

    const slot: ThreatSlot = {
      id: null,
      group,
      variants,
      groundRing,
      motes: [],
      arm: null,
      kind: null,
      state: 'idle',
      mercyOpen: false,
      telegraphTimer: 0,
      telegraphDuration: 1,
      x: 0,
      z: 0,
      active: false,
      staggerAnim: 0,
      lastState: 'idle',
    };
    // collect motes + arm references
    const hollow = variants.hollow;
    hollow.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === 'mote') slot.motes.push(o);
    });
    const drifter = variants.drifter;
    drifter.traverse((o) => {
      if (o instanceof THREE.Object3D && o.name === 'armPivot') slot.arm = o;
    });
    return slot;
  }

  private buildRooter(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.geo.box, this.matRooter);
    body.name = 'body';
    body.scale.set(0.9, 0.45, 0.5);
    body.position.set(0, 0.6, 0);
    g.add(body);
    const head = new THREE.Mesh(this.geo.box, this.matRooter);
    head.scale.set(0.35, 0.3, 0.3);
    head.position.set(0.5, 0.75, 0);
    g.add(head);
    const legGeo = this.geo.cylinder;
    const positions: Array<[number, number, number]> = [
      [-0.3, 0.3, 0.2], [-0.3, 0.3, -0.2],
      [0.3, 0.3, 0.2], [0.3, 0.3, -0.2],
    ];
    for (const p of positions) {
      const leg = new THREE.Mesh(legGeo, this.matRooter);
      leg.scale.set(0.08, 0.3, 0.08);
      leg.position.set(p[0], p[1], p[2]);
      g.add(leg);
    }
    return g;
  }

  private buildDrifter(): THREE.Group {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(this.geo.box, this.matDrifter);
    torso.scale.set(0.45, 0.7, 0.3);
    torso.position.set(0, 0.95, 0);
    g.add(torso);
    const head = new THREE.Mesh(this.geo.sphere, this.matDrifter);
    head.scale.set(0.22, 0.22, 0.22);
    head.position.set(0, 1.45, 0);
    g.add(head);
    const armPivot = new THREE.Group();
    armPivot.name = 'armPivot';
    armPivot.position.set(0.3, 1.2, 0.1);
    const arm = new THREE.Mesh(this.geo.box, this.matDrifter);
    arm.scale.set(0.12, 0.5, 0.12);
    arm.position.set(0, -0.25, 0);
    armPivot.add(arm);
    g.add(armPivot);
    const arm2 = new THREE.Mesh(this.geo.box, this.matDrifter);
    arm2.scale.set(0.12, 0.5, 0.12);
    arm2.position.set(-0.3, 0.95, 0);
    g.add(arm2);
    return g;
  }

  private buildHollow(): THREE.Group {
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.geo.cone, this.matHollow);
    core.rotation.x = Math.PI;
    core.position.set(0, 0.9, 0);
    g.add(core);
    for (let i = 0; i < 4; i++) {
      const mote = new THREE.Mesh(this.geo.sphere, this.matMote);
      mote.name = 'mote';
      mote.scale.setScalar(0.08);
      g.add(mote);
    }
    return g;
  }

  private createFxSlot(): FxSlot {
    const group = new THREE.Group();
    group.visible = false;
    const mesh = new THREE.Mesh(this.geo.ring, this.matFxPulse);
    mesh.visible = true;
    group.add(mesh);
    return { active: false, type: null, group, mesh, t: 0, duration: 0.5, radius: 1 };
  }

  sync(threats: readonly Threat[] | null | undefined, heightAt: (x: number, z: number) => number, elapsed: number, _fx?: unknown): void {
    const list = Array.isArray(threats) ? threats : [];
    const dt = this.lastElapsed === null ? 0 : Math.max(0, Math.min(0.1, elapsed - (this.lastElapsed as number)));
    this.lastElapsed = elapsed;

    // deactivate all slots first (keep ids for matching)
    for (const slot of this.slots) slot.active = false;

    const used = new Set<ThreatSlot>();
    for (const threat of list.slice(0, MAX_THREATS)) {
      let slot = this.slots.find((s) => !used.has(s) && s.id !== null && s.id === threat.id);
      if (!slot) slot = this.slots.find((s) => !used.has(s) && s.id === null);
      if (!slot) slot = this.slots.find((s) => !used.has(s));
      if (!slot) continue;
      used.add(slot);
      slot.active = true;
      slot.id = threat.id;
      const k = threat.kind;
      slot.kind = (k === 'rooter' || k === 'drifter' || k === 'hollow') ? k : 'drifter';
      slot.state = threat.state ?? 'idle';
      const rec = threat as unknown as Record<string, unknown>;
      slot.mercyOpen = !!(rec.mercyOpen || rec.mercyPromptOpen || rec.mercyPrompted || threat.state === 'stagger');
      slot.x = Number.isFinite(threat.x) ? threat.x : 0;
      slot.z = Number.isFinite(threat.z) ? threat.z : 0;
      const rec0 = threat as unknown as Record<string, unknown>;
      slot.telegraphTimer = Number.isFinite(rec0.telegraphTimer) ? Number(rec0.telegraphTimer) : (Number.isFinite(threat.telegraphTimer) ? threat.telegraphTimer : 0);
      slot.telegraphDuration = Number.isFinite(rec0.telegraphDuration) ? Number(rec0.telegraphDuration) : (Number.isFinite(threat.telegraphDuration) ? threat.telegraphDuration : 1);
    }

    // hide unused slots
    for (const slot of this.slots) {
      if (slot.active) continue;
      slot.id = null;
      slot.kind = null;
      slot.group.visible = false;
      for (const v of Object.values(slot.variants)) v.visible = false;
      slot.groundRing.visible = false;
    }

    // update active slots
    for (const slot of this.slots) {
      if (!slot.active || !slot.kind) continue;
      const kind = slot.kind;
      for (const k of Object.keys(slot.variants) as ThreatKind[]) {
        slot.variants[k].visible = k === kind;
      }
      const variant = slot.variants[kind];
      slot.group.visible = true;
      const h = heightAt(slot.x, slot.z);
      slot.group.position.set(slot.x, h, slot.z);

      // stagger reaction tracking
      if (slot.state === 'stagger' && slot.lastState !== 'stagger') {
        slot.staggerAnim = 1;
      }
      if (slot.state !== 'stagger') {
        slot.staggerAnim = Math.max(0, slot.staggerAnim - dt * 2.5);
      } else {
        slot.staggerAnim = Math.max(slot.staggerAnim, 0.001);
      }
      const stagger = slot.staggerAnim;
      const staggerScale = 1 - 0.22 * stagger;
      const staggerDip = -0.12 * stagger;

      // animation
      if (kind === 'rooter') {
        const bob = slot.state === 'telegraph'
          ? Math.sin(elapsed * 10) * 0.12
          : Math.sin(elapsed * 2) * 0.04;
        variant.position.y = bob + staggerDip;
        variant.scale.setScalar(staggerScale);
      } else if (kind === 'drifter') {
        if (slot.arm) {
          const raised = slot.state === 'telegraph' ? 1 : 0;
          slot.arm.rotation.x = -raised * 1.2 + Math.sin(elapsed * 2) * 0.05;
        }
        variant.position.y = staggerDip;
        variant.scale.setScalar(staggerScale);
      } else if (kind === 'hollow') {
        slot.group.position.y = h + 1.0 + Math.sin(elapsed * 1.5) * 0.15 + staggerDip;
        for (let i = 0; i < slot.motes.length; i++) {
          const m = slot.motes[i]!;
          const a = elapsed * 1.2 + i * 1.57;
          m.position.set(Math.cos(a) * 0.45, Math.sin(a * 0.7) * 0.2, Math.sin(a) * 0.45);
        }
        variant.scale.setScalar(staggerScale);
      }

      // ground ring (telegraph expands 0->1.5 over telegraphDuration)
      slot.groundRing.visible = true;
      if (slot.state === 'telegraph') {
        slot.groundRing.material = this.matDanger;
        const telDur = slot.telegraphDuration > 0 ? slot.telegraphDuration : 1;
        const telTimer = slot.telegraphTimer;
        const progress = telDur > 0 ? Math.max(0, Math.min(1, 1 - telTimer / telDur)) : 1;
        const ringScale = progress * 1.5;
        slot.groundRing.scale.setScalar(Math.max(0.01, ringScale));
      } else {
        slot.groundRing.material = slot.mercyOpen ? this.matMercy : this.matDanger;
        slot.groundRing.scale.setScalar(1);
      }

      slot.lastState = slot.state;
    }

    // update fx pool
    for (const fx of this.fxSlots) {
      if (!fx.active) continue;
      fx.t += dt;
      const progress = Math.min(1, fx.t / Math.max(0.001, fx.duration));
      if (fx.type === 'spiritPulse') {
        const s = 0.1 + progress * fx.radius;
        fx.group.scale.set(s, 1, s);
      } else if (fx.type === 'parryFlash') {
        const s = 0.5 + progress * 1.5;
        fx.group.scale.setScalar(s);
      } else if (fx.type === 'dodgeAfterimage') {
        // hold then expire
      }
      if (progress >= 1) {
        fx.active = false;
        fx.group.visible = false;
      }
    }
  }

  // FX triggers (pooled, <=12 total).
  spiritPulse(x: number, z: number, radius = 6, y?: number): boolean {
    return this.spawnFx('spiritPulse', x, z, radius, y);
  }
  pulse(x: number, z: number, radius = 6, y?: number): boolean {
    return this.spiritPulse(x, z, radius, y);
  }
  pulseRing(x: number, z: number, radius = 6, y?: number): boolean {
    return this.spiritPulse(x, z, radius, y);
  }
  parryFlash(x: number, z: number, y?: number): boolean {
    return this.spawnFx('parryFlash', x, z, 1, y);
  }
  flashParry(x: number, z: number, y?: number): boolean {
    return this.parryFlash(x, z, y);
  }
  dodgeAfterimage(x: number, z: number, y?: number): boolean {
    return this.spawnFx('dodgeAfterimage', x, z, 1, y);
  }
  afterimage(x: number, z: number, y?: number): boolean {
    return this.dodgeAfterimage(x, z, y);
  }
  // Extra aliases for integration convenience.
  parry(x: number, z: number, y?: number): boolean { return this.parryFlash(x, z, y); }
  flash(x: number, z: number, y?: number): boolean { return this.parryFlash(x, z, y); }
  dodge(x: number, z: number, y?: number): boolean { return this.dodgeAfterimage(x, z, y); }
  spawnFxAlias(type: string, x: number, z: number, radius = 1, y?: number): boolean {
    if (type === 'spiritPulse' || type === 'pulse' || type === 'ring') return this.spiritPulse(x, z, radius, y);
    if (type === 'parry' || type === 'flash') return this.parryFlash(x, z, y);
    if (type === 'dodge' || type === 'afterimage') return this.dodgeAfterimage(x, z, y);
    return false;
  }
  spawnParryFlash(x: number, z: number, y?: number): boolean { return this.parryFlash(x, z, y); }
  spawnDodgeAfterimage(x: number, z: number, y?: number): boolean { return this.dodgeAfterimage(x, z, y); }
  spawnSpiritPulse(x: number, z: number, radius = 6, y?: number): boolean { return this.spiritPulse(x, z, radius, y); }

  private spawnFx(type: 'parryFlash' | 'dodgeAfterimage' | 'spiritPulse', x: number, z: number, radius: number, y?: number): boolean {
    const slot = this.fxSlots.find((f) => !f.active);
    if (!slot) return false;
    slot.active = true;
    slot.type = type;
    slot.t = 0;
    slot.radius = radius;
    slot.duration = type === 'spiritPulse' ? 0.8 : type === 'parryFlash' ? 0.3 : 0.4;
    slot.group.visible = true;
    slot.group.position.set(x, y ?? 0, z);
    slot.group.scale.setScalar(1);
    if (type === 'spiritPulse') {
      slot.mesh.geometry = this.geo.ring;
      slot.mesh.material = this.matFxPulse;
      slot.mesh.rotation.x = -Math.PI / 2;
    } else if (type === 'parryFlash') {
      slot.mesh.geometry = this.geo.sphere;
      slot.mesh.material = this.matFxFlash;
      slot.mesh.rotation.x = 0;
    } else {
      slot.mesh.geometry = this.geo.box;
      slot.mesh.material = this.matFxDodge;
      slot.mesh.rotation.x = 0;
    }
    return true;
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.group.removeFromParent();
    }
    for (const fx of this.fxSlots) {
      fx.group.removeFromParent();
    }
    this.slots.length = 0;
    this.fxSlots.length = 0;
    for (const g of Object.values(this.geo)) g.dispose();
    this.group.clear();
  }
}