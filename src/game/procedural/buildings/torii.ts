import * as THREE from 'three';
import { taperedCylinder, box, transform } from '../geometry';
import { MAT } from '../materials';

export interface ToriiParams {
  width: number;
  height: number;
  postThickness: number;
  seed: number;
}

export const DEFAULT_TORII: ToriiParams = {
  width: 4,
  height: 4,
  postThickness: 0.25,
  seed: 10,
};

/**
 * Shinto torii gate: two posts, a curved kasagi (top lintel), and a nuki
 * (lower crossbeam). Japanese shrine accent.
 */
export function createTorii(p: Partial<ToriiParams> = {}): THREE.Group {
  const params = { ...DEFAULT_TORII, ...p };
  const g = new THREE.Group();
  const w = params.width;
  const h = params.height;
  const r = params.postThickness;

  const vermilion = new THREE.MeshStandardMaterial({ color: 0xc83e2b, roughness: 0.7, flatShading: true });

  // Two posts on dark kamebara pedestals (spec §4.2).
  for (const sx of [-1, 1]) {
    const pedestal = new THREE.Mesh(box(r * 2.4, 0.32, r * 2.4), MAT.stoneDark());
    pedestal.position.set((sx * w) / 2, 0, 0);
    g.add(pedestal);

    const post = taperedCylinder(r, r * 0.9, h, 6);
    transform(post, { x: (sx * w) / 2, y: 0.32 });
    const m = new THREE.Mesh(post, vermilion);
    m.castShadow = true;
    g.add(m);
  }

  // Nuki (lower tie beam)
  const nuki = box(w + r * 2, r * 1.2, r * 0.8);
  transform(nuki, { y: h * 0.72 });
  g.add(new THREE.Mesh(nuki, vermilion));

  // Kasagi (top lintel, slightly wider) with a dark stone/wood cap.
  const kasagi = box(w + r * 4, r * 1.4, r * 1.2);
  transform(kasagi, { y: h });
  g.add(new THREE.Mesh(kasagi, vermilion));
  const kasagiCap = box(w + r * 4.6, r * 0.5, r * 1.5);
  transform(kasagiCap, { y: h + r * 1.4 });
  g.add(new THREE.Mesh(kasagiCap, MAT.stoneDark()));

  // Shimenawa: a packed straw rope slung below the nuki, with zigzag shide.
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.34, w - r * 0.4, 8), MAT.rope());
  rope.rotation.z = Math.PI / 2;
  rope.position.y = h * 0.58;
  g.add(rope);
  for (const sx of [-1, 1]) {
    const knot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.46, 6, 6), MAT.rope());
    knot.position.set(sx * (w / 2 - r * 0.2), h * 0.58, 0);
    g.add(knot);
  }
  for (let i = -1; i <= 1; i++) {
    const shide = new THREE.Mesh(box(r * 0.42, r * 1.5, r * 0.16), MAT.plaster());
    shide.position.set(i * (w / 5), h * 0.58 - r * 0.95, r * 0.34);
    g.add(shide);
  }

  // Laterite oil-lamp pedestals at the foot of each post — a Kerala offering
  // custom that sits naturally beside the Japanese gate.
  for (const sx of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.9, r * 1.6, 6), MAT.laterite());
    lamp.position.set(sx * (w / 2 + r * 1.5), r * 0.8, r * 0.6);
    g.add(lamp);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 6, 6), MAT.shojiGlow());
    flame.position.set(sx * (w / 2 + r * 1.5), r * 1.8, r * 0.6);
    g.add(flame);
  }

  return g;
}
