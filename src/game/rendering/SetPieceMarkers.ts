import * as THREE from 'three';
import type { FoxDen, HotSpring, BambooStrike, HaikuSpot, ShrineSetPiece } from '@/game/world/setpieces';

type Piece = FoxDen | HotSpring | BambooStrike | HaikuSpot | ShrineSetPiece;

interface Marker {
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  piece: Piece;
  baseY: number;
}

/**
 * Small glowing beacons at set-piece locations so players can discover them.
 * Cheap: 2 meshes per piece, no shadows, additive-blended.
 */
export class SetPieceMarkers {
  readonly group = new THREE.Group();
  private readonly markers: Marker[] = [];

  constructor(pieces: Piece[], heightAt: (x: number, z: number) => number) {
    this.group.name = 'set-piece-markers';
    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.06, 0.18, 2.4, 8, 1, true);

    for (const piece of pieces) {
      const x = (piece as any).X ?? (piece as any).DEN_X ?? 0;
      const z = (piece as any).Z ?? (piece as any).DEN_Z ?? 0;
      const y = heightAt(x, z);
      const color = colorFor(piece.id);

      const g = new THREE.Group();
      g.position.set(x, y + 0.05, z);

      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.05;
      g.add(ring);

      const beamMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 1.2;
      g.add(beam);

      // small ground disc
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 20),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.03;
      g.add(disc);

      this.group.add(g);
      this.markers.push({ group: g, ring, beam, piece, baseY: y });
    }
  }

  update(time: number, playerX: number, playerZ: number): void {
    for (const m of this.markers) {
      const phase = (m.piece as any).phase as string;
      const completed = phase === 'completed';
      const active = phase === 'active' || phase === 'available';
      const dx = playerX - m.group.position.x;
      const dz = playerZ - m.group.position.z;
      const dist = Math.hypot(dx, dz);
      const near = Math.max(0, 1 - dist / 18);

      const pulse = 1 + Math.sin(time * 2.2 + m.baseY) * 0.08;
      m.ring.scale.setScalar(pulse);
      m.ring.rotation.y = time * 0.4;

      const ringMat = m.ring.material as THREE.MeshBasicMaterial;
      const beamMat = m.beam.material as THREE.MeshBasicMaterial;
      const targetOpacity = completed ? 0.08 : active ? 0.45 + near * 0.35 : 0.25;
      ringMat.opacity += (targetOpacity - ringMat.opacity) * 0.08;
      beamMat.opacity = completed ? 0.03 : 0.10 + near * 0.18;
      m.beam.visible = !completed;
      m.beam.scale.y = 0.8 + near * 0.6 + Math.sin(time * 1.5) * 0.05;
      m.beam.position.y = 1.2 * m.beam.scale.y;

      // hide entirely when very far and undiscovered to reduce clutter
      m.group.visible = dist < 120 || active || completed;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
      else mat?.dispose?.();
    });
    this.group.removeFromParent();
  }
}

function colorFor(id: string): number {
  switch (id) {
    case 'fox-den': return 0xffa86a;
    case 'hot-spring': return 0x8fd7ff;
    case 'bamboo-strike': return 0xa8e06a;
    case 'haiku-spot': return 0xf4c6ff;
    case 'hillside-shrine': return 0xffe6a0;
    default: return 0xffffff;
  }
}
