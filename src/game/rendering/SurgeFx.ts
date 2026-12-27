import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';

// Boss-style "Thinning Surge" VFX. Pooled meshes (<=12), shared MAT materials
// only, no real lights, no per-frame geometry allocation.

const BEACON_COUNT = 3;

export class SurgeFx {
  readonly group = new THREE.Group();

  private readonly geo = {
    vignette: new THREE.RingGeometry(7.5, 9, 32),
    aura: new THREE.RingGeometry(4.0, 4.6, 32),
    beacon: new THREE.ConeGeometry(0.35, 1.1, 6),
  };

  private readonly vignette: THREE.Mesh;
  private readonly aura: THREE.Mesh;
  private readonly beacons: THREE.Mesh[] = [];

  private fade = 0;

  constructor() {
    this.group.name = 'surge-fx';

    this.vignette = new THREE.Mesh(this.geo.vignette, MAT.noren());
    this.vignette.rotation.x = -Math.PI / 2;
    this.vignette.position.y = 0.04;
    this.vignette.visible = false;
    this.group.add(this.vignette);

    for (let i = 0; i < BEACON_COUNT; i++) {
      const m = new THREE.Mesh(this.geo.beacon, MAT.brassLamp());
      m.visible = false;
      this.beacons.push(m);
      this.group.add(m);
    }

    this.aura = new THREE.Mesh(this.geo.aura, MAT.brass());
    this.aura.rotation.x = -Math.PI / 2;
    this.aura.position.y = 0.06;
    this.aura.visible = false;
    this.group.add(this.aura);
  }

  start(playerX: number, playerZ: number, heightAt: (x: number, z: number) => number): void {
    // active tracked via fade;
    this.fade = 1;
    const h = heightAt(playerX, playerZ);
    this.vignette.visible = true;
    this.vignette.position.set(playerX, h + 0.04, playerZ);
    this.aura.visible = true;
    this.aura.position.set(playerX, h + 0.06, playerZ);
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i]!;
      b.visible = true;
    }
    this.updateBeaconPositions(playerX, playerZ, heightAt);
  }

  update(dt: number, elapsed: number, playerX: number, playerZ: number, heightAt: (x: number, z: number) => number, active: boolean): void {

    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

    if (active) {
      this.fade = Math.min(1, this.fade + step * 2);
      this.vignette.visible = true;
      this.aura.visible = true;
      for (const b of this.beacons) b.visible = true;

      const h = heightAt(playerX, playerZ);
      this.vignette.position.set(playerX, h + 0.04, playerZ);
      this.aura.position.set(playerX, h + 0.06, playerZ);

      // aura pulse
      const pulse = 1 + Math.sin(elapsed * 2.2) * 0.18;
      this.aura.scale.setScalar(pulse * this.fade);

      // beacon glow bob + positions
      this.updateBeaconPositions(playerX, playerZ, heightAt);
      for (let i = 0; i < this.beacons.length; i++) {
        const b = this.beacons[i]!;
        const bob = Math.sin(elapsed * 3 + i * 2.1) * 0.12;
        b.position.y = heightAt(b.position.x, b.position.z) + 0.55 + bob;
        const glow = 0.9 + Math.sin(elapsed * 4 + i) * 0.12;
        b.scale.setScalar(glow * this.fade);
      }

      // vignette subtle pulse
      const vScale = 1 + Math.sin(elapsed * 1.4) * 0.04;
      this.vignette.scale.setScalar(vScale * this.fade);
    } else {
      this.fade = Math.max(0, this.fade - step * 2);
      const f = this.fade;
      this.vignette.scale.setScalar(f);
      this.aura.scale.setScalar(f);
      for (const b of this.beacons) b.scale.setScalar(f);
      if (f <= 0) {
        this.vignette.visible = false;
        this.aura.visible = false;
        for (const b of this.beacons) b.visible = false;
      }
    }
  }

  stop(): void {
    // inactive
    this.fade = 0;
    this.vignette.visible = false;
    this.aura.visible = false;
    for (const b of this.beacons) b.visible = false;
  }

  dispose(): void {
    // remove from parent but keep group; free owned geometries.
    for (const g of Object.values(this.geo)) g.dispose();
    this.group.clear();
  }

  private updateBeaconPositions(playerX: number, playerZ: number, heightAt: (x: number, z: number) => number): void {
    const radius = 6;
    for (let i = 0; i < this.beacons.length; i++) {
      const angle = (i / this.beacons.length) * Math.PI * 2;
      const bx = playerX + Math.cos(angle) * radius;
      const bz = playerZ + Math.sin(angle) * radius;
      const by = heightAt(bx, bz);
      const b = this.beacons[i]!;
      b.position.set(bx, by + 0.55, bz);
    }
  }
}