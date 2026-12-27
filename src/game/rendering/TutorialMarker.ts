import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';

// A single pulsing golden beacon that points at the current tutorial target.
// One shared toon material, no real lights, no per-frame geometry allocation.

export class TutorialMarker {
  readonly group = new THREE.Group();
  private readonly beacon: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private target: THREE.Vector3 | null = null;

  constructor() {
    this.group.name = 'tutorial-marker';
    const mat = MAT.brass();
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), mat);
    this.beacon.position.y = 0.45;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), MAT.shojiGlow());
    this.arrow.position.y = 1.6;
    this.group.add(this.beacon);
    this.group.add(this.arrow);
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
    const pulse = 1 + Math.sin(elapsed * 3.2) * 0.18;
    this.beacon.scale.setScalar(pulse);
    this.arrow.position.y = 1.6 + Math.sin(elapsed * 2.4) * 0.25;
    this.arrow.rotation.y = elapsed * 1.6;
    this.group.position.lerp(this.target, 0.12);
  }

  dispose(): void {
    this.beacon.geometry.dispose();
    this.arrow.geometry.dispose();
    this.group.clear();
  }
}
