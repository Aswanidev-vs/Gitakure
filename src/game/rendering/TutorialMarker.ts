import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';

// A tall, unmissable golden beacon that points at the current tutorial target.
// One shared toon material family, no real lights, no per-frame allocation.

export class TutorialMarker {
  readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private target: THREE.Vector3 | null = null;

  constructor() {
    this.group.name = 'tutorial-marker';

    // Tall vertical beam — visible from across the valley.
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), MAT.brass());
    this.beam.position.y = 3;
    this.group.add(this.beam);

    // Ground ring — pulsing circle on the terrain.
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 24), MAT.brass());
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.05;
    this.group.add(this.ring);

    // Arrow on top — rotates to draw the eye.
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.0, 6), MAT.shojiGlow());
    this.arrow.position.y = 6.6;
    this.group.add(this.arrow);

    // Inner glow sphere.
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), MAT.shojiGlow());
    this.glow.position.y = 0.6;
    this.group.add(this.glow);

    this.group.visible = false;
  }

  setTarget(x: number, y: number, z: number, _label?: string): void {
    this.target = new THREE.Vector3(x, y, z);
    this.group.visible = true;
  }

  clear(): void {
    this.target = null;
    this.group.visible = false;
  }

  update(elapsed: number): void {
    if (!this.target) return;
    const pulse = 1 + Math.sin(elapsed * 3.2) * 0.22;
    this.beam.scale.set(1, pulse, 1);
    this.ring.scale.setScalar(1 + Math.sin(elapsed * 2.6) * 0.15);
    const ringMat = this.ring.material as THREE.MeshToonMaterial;
    ringMat.transparent = true;
    ringMat.opacity = 0.5 + Math.sin(elapsed * 2.6) * 0.3;
    this.arrow.rotation.y = elapsed * 1.8;
    this.arrow.position.y = 6.6 + Math.sin(elapsed * 2.4) * 0.35;
    this.glow.scale.setScalar(1 + Math.sin(elapsed * 3.0) * 0.25);
    this.group.position.lerp(this.target, 0.12);
  }

  dispose(): void {
    this.beam.geometry.dispose();
    this.ring.geometry.dispose();
    this.arrow.geometry.dispose();
    this.glow.geometry.dispose();
    this.group.clear();
  }
}
