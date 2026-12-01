import * as THREE from 'three';
import { taperedCylinder, box } from '../geometry';
import { MAT } from '../materials';
import { mergeParts, type Part } from './mergeParts';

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
 * Hybrid Myōjin Torii & Kerala Kavu gate. Authored as merged parts — the gate
 * was 40 separate draws, which the village could not afford.
 */
export function createTorii(p: Partial<ToriiParams> = {}): THREE.Group {
  const params = { ...DEFAULT_TORII, ...p };
  const g = new THREE.Group();
  g.name = 'torii';
  const w = params.width;
  const h = params.height;
  const r = params.postThickness;

  const vermilion = MAT.vermillion();
  const parts: Part[] = [];
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position?: readonly [number, number, number],
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position, rotation });
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // Tapered hashira on stepped stone bases
  for (const sx of [-1, 1]) {
    const px = (sx * w) / 2;
    at(box(r * 2.8, 0.22, r * 2.8), MAT.laterite(), px, 0, 0);
    at(box(r * 2.3, 0.26, r * 2.3), MAT.stoneDark(), px, 0.22, 0);
    at(taperedCylinder(r, r * 0.88, h, 10), vermilion, px, 0.48, 0);
  }

  // Nuki tie beam
  at(box(w + r * 3.2, r * 1.1, r * 0.72), vermilion, 0, h * 0.74, 0);

  // Curved Myōjin kasagi with a raised tile cap
  const topY = 0.48 + h;
  const lintelSegments = 7;
  const totalSpan = w + r * 5.2;
  const segW = totalSpan / lintelSegments;
  for (let i = 0; i < lintelSegments; i++) {
    const t = (i / (lintelSegments - 1)) * 2 - 1;
    const lx = t * (totalSpan / 2 - segW * 0.2);
    const lift = Math.pow(Math.abs(t), 2.1) * (r * 1.35);
    const tilt: readonly [number, number, number] = [0, 0, Math.sign(t) * Math.abs(t) * 0.24];
    at(box(segW * 1.08, r * 1.25, r * 1.25), vermilion, lx, topY - r * 0.35 + lift, 0, tilt);
    at(box(segW * 1.12, r * 0.55, r * 1.5), MAT.roofDark(), lx, topY + r * 0.9 + lift, 0, tilt);
  }

  // Gakuzuka nameplate
  const nukiTop = h * 0.74 + r * 1.1;
  const plaqueH = Math.max(0.4, topY - r * 0.35 - nukiTop);
  at(box(r * 2.2, plaqueH, r * 0.9), MAT.woodDark(), 0, nukiTop, 0);
  at(box(r * 1.6, plaqueH * 0.75, r * 0.96), MAT.brass(), 0, nukiTop + plaqueH * 0.125, 0);

  // Shimenawa rope slung below the nuki, with folded shide streamers
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(w / 2 - r * 0.3), h * 0.7, 0),
    new THREE.Vector3(-(w / 4), h * 0.58, r * 0.12),
    new THREE.Vector3(0, h * 0.53, r * 0.16),
    new THREE.Vector3(w / 4, h * 0.58, r * 0.12),
    new THREE.Vector3(w / 2 - r * 0.3, h * 0.7, 0),
  ]);
  add(new THREE.TubeGeometry(ropeCurve, 16, r * 0.34, 7, false), MAT.rope());

  for (let i = -1; i <= 1; i++) {
    const shideX = i * (w / 4.8);
    const shideY = h * (i === 0 ? 0.52 : 0.57);
    at(box(r * 0.38, r * 0.85, r * 0.1), MAT.plaster(), shideX, shideY - r * 0.85, r * 0.28, [0, 0, 0.22]);
    at(box(r * 0.34, r * 0.85, r * 0.1), MAT.plaster(), shideX + r * 0.14, shideY - r * 1.55, r * 0.28, [0, 0, -0.22]);
  }

  // Kerala deepastambham oil-lamp pillars flanking the gate
  for (const sx of [-1, 1]) {
    const lx = sx * (w / 2 + r * 2.1);
    const lz = r * 0.85;
    at(box(r * 2.2, 0.28, r * 2.2), MAT.stoneDark(), lx, 0, lz);
    at(new THREE.CylinderGeometry(r * 0.65, r * 0.95, r * 3.4, 8), MAT.laterite(), lx, 0.28 + r * 1.7, lz);
    for (let t = 0; t < 2; t++) {
      const bowlR = r * (1.15 - t * 0.25);
      at(
        new THREE.CylinderGeometry(bowlR, bowlR * 0.45, r * 0.4, 10),
        MAT.brass(),
        lx,
        0.28 + r * (2.4 + t * 1.1),
        lz,
      );
    }
    at(new THREE.SphereGeometry(r * 0.42, 7, 7), MAT.shojiGlow(), lx, 0.28 + r * 3.85, lz);

    const glow = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
    glow.position.set(lx, 0.28 + r * 3.9, lz);
    g.add(glow);
  }

  for (const mesh of mergeParts(parts, 'torii')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}
