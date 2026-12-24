import * as THREE from 'three';
import type { Threat } from '@/game/gameplay/CombatAI';
import { MAT } from '@/game/procedural/materials';

// Minimal pooled silhouettes for natural/dream threats: at most 6 meshes,
// shared geometries and materials, zero real lights, zero per-frame allocation.

const MAX_VISUALS = 6;

interface VisualSlot {
  id: string;
  mesh: THREE.Mesh;
}

export class ThreatVisuals {
  readonly group = new THREE.Group();
  private readonly slots: VisualSlot[] = [];
  private readonly geometries: Record<'rooter' | 'drifter' | 'hollow', THREE.BufferGeometry>;
  private readonly materials: Record<'rooter' | 'drifter' | 'hollow', THREE.Material>;

  constructor() {
    this.group.name = 'threat-visuals';
    this.geometries = {
      rooter: new THREE.DodecahedronGeometry(0.75, 0),
      drifter: new THREE.CapsuleGeometry(0.35, 1.0, 4, 6),
      hollow: new THREE.ConeGeometry(0.6, 1.75, 6),
    };
    this.materials = {
      rooter: MAT.barkDark(),
      drifter: MAT.clothWhite(),
      hollow: new THREE.MeshToonMaterial({ color: 0x354063, emissive: 0x10162d, emissiveIntensity: 0.6 }),
    };
  }

  sync(threats: readonly Threat[], heightAt: (x: number, z: number) => number, elapsed: number): void {
    const active = threats.slice(0, MAX_VISUALS);
    // Remove slots whose threat has left the pool.
    for (let i = this.slots.length - 1; i >= 0; i--) {
      const slot = this.slots[i]!;
      if (!active.some((t) => t.id === slot.id)) {
        slot.mesh.visible = false;
        this.slots.splice(i, 1);
      }
    }
    for (const threat of active) {
      let slot = this.slots.find((s) => s.id === threat.id);
      if (!slot) {
        const mesh = new THREE.Mesh(
          this.geometries[threat.kind],
          this.materials[threat.kind],
        );
        mesh.name = `threat-${threat.id}`;
        this.group.add(mesh);
        slot = { id: threat.id, mesh };
        this.slots.push(slot);
      }
      const mesh = slot.mesh;
      const calmed = threat.state === 'calmed';
      mesh.visible = !calmed;
      if (calmed) continue;
      mesh.position.set(threat.x, heightAt(threat.x, threat.z) + 0.9, threat.z);
      // Telegraph swells; stagger dips; idle breathes gently.
      const pulse =
        threat.state === 'telegraph'
          ? 1 + Math.sin(elapsed * 14) * 0.13
          : threat.state === 'stagger'
            ? 0.82
            : 1 + Math.sin(elapsed * 2.2) * 0.03;
      mesh.scale.setScalar(pulse);
      mesh.rotation.y = elapsed * 0.6;
    }
  }

  dispose(): void {
    for (const slot of this.slots) slot.mesh.removeFromParent();
    this.slots.length = 0;
    for (const g of Object.values(this.geometries)) g.dispose();
    this.materials.hollow.dispose();
    this.group.clear();
  }
}
