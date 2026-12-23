import * as THREE from 'three';
import { box, cone, taperedCylinder } from '../geometry';
import { MAT } from '../materials';
import { mergeParts, type Part } from './mergeParts';

export interface ToriiParams {
  width: number;
  height: number;
  postThickness: number;
  seed: number;
  /** 'hero' raises segment counts and adds close-range rope/brass detail
   *  inside the unchanged gate envelope. Default 'standard'. */
  detail?: 'standard' | 'hero';
}

export const DEFAULT_TORII: ToriiParams = {
  width: 4,
  height: 4,
  postThickness: 0.25,
  seed: 10,
};

/**
 * Hybrid Myōjin Torii & Kerala Kavu gate. Vermilion tapered hashira on stepped
 * stone bases with brass daiwa rings, nuki tie beam with wedges, a curved
 * kasagi with raised tile cap, shimenawa rope with tassels and folded shide
 * streamers, plus flanking laterite deepastambham oil-lamp pillars. Authored
 * as merged parts — the gate was 40 separate draws, which the village could not
 * afford.
 */
export function createTorii(p: Partial<ToriiParams> = {}): THREE.Group {
  const params = { ...DEFAULT_TORII, ...p };
  const g = new THREE.Group();
  g.name = 'torii';
  const hero = params.detail === 'hero';
  const w = params.width;
  const h = params.height;
  const r = params.postThickness;

  const vermilion = MAT.vermillion();
  const laterite = MAT.laterite();
  const stone = MAT.stone();
  const stoneDark = MAT.stoneDark();
  const roofDark = MAT.roofDark();
  const woodDark = MAT.woodDark();
  const brass = MAT.brass();
  const brassWorn = MAT.brassWorn();
  const iron = MAT.iron();
  const rope = MAT.rope();
  const plaster = MAT.plaster();
  const glowMat = MAT.shojiGlow();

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

  // Tapered hashira on stepped stone bases with brass collars
  for (const sx of [-1, 1]) {
    const px = (sx * w) / 2;
    at(box(r * 2.9, 0.22, r * 2.9, { groundShade: true }), laterite, px, 0, 0);
    at(box(r * 2.35, 0.24, r * 2.35), stoneDark, px, 0.22, 0);
    at(box(r * 1.95, 0.06, r * 1.95), stone, px, 0.46, 0);
    at(taperedCylinder(r, r * 0.88, h, hero ? 16 : 12), vermilion, px, 0.52, 0);
    // Iron shoe at the foot and brass daiwa ring near the top.
    at(new THREE.CylinderGeometry(r * 1.12, r * 1.18, r * 0.55, hero ? 14 : 10), iron, px, 0.52 + r * 0.32, 0);
    at(new THREE.CylinderGeometry(r * 1.28, r * 1.28, r * 0.55, hero ? 14 : 10), brass, px, 0.52 + h - r * 0.72, 0);
    if (hero) {
      // Close-range brass studs around the daiwa ring and a foot bevel band.
      for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        at(
          new THREE.SphereGeometry(r * 0.13, 8, 6),
          brassWorn,
          px + Math.cos(ang) * r * 1.27,
          0.52 + h - r * 0.72,
          Math.sin(ang) * r * 1.27,
        );
      }
      at(new THREE.CylinderGeometry(r * 1.2, r * 1.24, r * 0.12, 14), brassWorn, px, 0.52 + r * 0.86, 0);
    }
    // Small stone wedges (sagari) bracing the post base.
    for (const sz of [-1, 1]) {
      at(box(r * 0.75, r * 0.5, r * 0.55), stone, px, 0.46, sz * r * 1.15);
    }
  }

  const postTop = 0.52 + h;

  // Nuki tie beam with projecting wedges (kusabi) and brass end caps.
  at(box(w + r * 3.2, r * 1.1, r * 0.72), vermilion, 0, h * 0.74, 0);
  for (const sx of [-1, 1]) {
    const ex = sx * (w / 2 + r * 1.28);
    at(box(r * 0.42, r * 1.55, r * 1.02), woodDark, ex, h * 0.74 - r * 0.22, 0);
    at(box(r * 0.5, r * 1.18, r * 0.95), brass, sx * (w / 2 + r * 1.68), h * 0.74 - r * 0.04, 0);
  }
  // Secondary lower tie beam (sainuki) ties the posts at waist height.
  at(box(w + r * 2.2, r * 0.82, r * 0.56), vermilion, 0, h * 0.48, 0);
  at(box(w + r * 1.6, r * 0.16, r * 0.68), brass, 0, h * 0.48 + r * 0.33, 0);

  // Shimaki lintel just under the curved kasagi.
  const topY = postTop;
  at(box(w + r * 3.9, r * 0.78, r * 0.98), vermilion, 0, topY - r * 1.32, 0);

  // Curved Myōjin kasagi with a raised tile cap, ridge rib and brass end shoes.
  const lintelSegments = hero ? 13 : 9;
  const totalSpan = w + r * 5.6;
  const segW = totalSpan / lintelSegments;
  for (let i = 0; i < lintelSegments; i++) {
    const t = (i / (lintelSegments - 1)) * 2 - 1;
    const lx = t * (totalSpan / 2 - segW * 0.22);
    const lift = Math.pow(Math.abs(t), 2.1) * (r * 1.55);
    const tilt: readonly [number, number, number] = [0, 0, Math.sign(t) * Math.abs(t) * 0.26];
    at(box(segW * 1.1, r * 1.25, r * 1.32), vermilion, lx, topY - r * 0.35 + lift, 0, tilt);
    at(box(segW * 1.14, r * 0.55, r * 1.58), roofDark, lx, topY + r * 0.9 + lift, 0, tilt);
    at(box(segW * 1.02, r * 0.24, r * 0.46), roofDark, lx, topY + r * 1.45 + lift, 0, tilt);
    if (i === 0 || i === lintelSegments - 1) {
      at(box(segW * 0.45, r * 0.5, r * 1.4), brass, lx, topY + r * 0.55 + lift, 0, tilt);
    }
  }

  // Gakuzuka nameplate with a vermilion surround and brass face.
  const nukiTop = h * 0.74 + r * 1.1;
  const plaqueH = Math.max(0.4, topY - r * 1.32 - nukiTop);
  at(box(r * 2.35, plaqueH, r * 0.75), vermilion, 0, nukiTop, 0);
  at(box(r * 2.0, plaqueH, r * 0.95), woodDark, 0, nukiTop, 0);
  at(box(r * 1.5, plaqueH * 0.72, r * 1.02), brass, 0, nukiTop + plaqueH * 0.14, 0);
  at(box(r * 1.22, plaqueH * 0.5, r * 1.05), woodDark, 0, nukiTop + plaqueH * 0.25, 0);

  // Shimenawa rope slung below the nuki, with tassels and folded shide streamers
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(w / 2 - r * 0.2), h * 0.7, 0),
    new THREE.Vector3(-(w / 4), h * 0.57, r * 0.14),
    new THREE.Vector3(0, h * 0.52, r * 0.18),
    new THREE.Vector3(w / 4, h * 0.57, r * 0.14),
    new THREE.Vector3(w / 2 - r * 0.2, h * 0.7, 0),
  ]);
  add(new THREE.TubeGeometry(ropeCurve, hero ? 28 : 18, r * 0.42, hero ? 9 : 7, false), rope);
  if (hero) {
    // Thick braided centre knot with a brass band under the nuki.
    at(new THREE.SphereGeometry(r * 0.48, 12, 10), rope, 0, h * 0.5, r * 0.2);
    at(new THREE.CylinderGeometry(r * 0.2, r * 0.2, r * 0.28, 12), brassWorn, 0, h * 0.5 - r * 0.82, r * 0.24);
  }

  for (let i = -1; i <= 1; i++) {
    const shideX = i * (w / 4.8);
    const shideY = h * (i === 0 ? 0.52 : 0.56);
    add(new THREE.CylinderGeometry(r * 0.34, r * 0.16, r * 1.25, hero ? 9 : 6), rope, [shideX - w * 0.035, shideY - r * 0.68, r * 0.26]);
    at(box(r * 0.45, r * 1.05, r * 0.1, { plain: true }), plaster, shideX, shideY - r * 1.05, r * 0.34, [0, 0, 0.24]);
    at(box(r * 0.42, r * 1.05, r * 0.1, { plain: true }), plaster, shideX + r * 0.18, shideY - r * 1.95, r * 0.34, [0, 0, -0.24]);
    at(box(r * 0.4, r * 0.85, r * 0.1, { plain: true }), plaster, shideX - r * 0.02, shideY - r * 2.75, r * 0.34, [0, 0, 0.2]);
  }

  // Kerala deepastambham oil-lamp pillars flanking the gate
  for (const sx of [-1, 1]) {
    const lx = sx * (w / 2 + r * 2.15);
    const lz = r * 0.95;
    at(box(r * 2.5, 0.26, r * 2.5, { groundShade: true }), stoneDark, lx, 0, lz);
    at(box(r * 2.0, 0.14, r * 2.0), laterite, lx, 0.26, lz);
    at(taperedCylinder(r * 0.7, r * 0.95, r * 3.3, hero ? 12 : 8), laterite, lx, 0.4, lz);
    at(new THREE.CylinderGeometry(r * 0.95, r * 0.95, r * 0.28, hero ? 12 : 8), stone, lx, 0.4 + r * 0.18, lz);
    for (let t = 0; t < 3; t++) {
      const bowlR = r * (1.18 - t * 0.2);
      at(
        new THREE.CylinderGeometry(bowlR, bowlR * 0.45, r * 0.4, hero ? 14 : 10),
        t === 2 ? brassWorn : brass,
        lx,
        0.4 + r * (2.3 + t * 0.85),
        lz,
      );
    }
    const glowY = 0.4 + r * 3.62;
    at(new THREE.SphereGeometry(r * 0.42, hero ? 12 : 8, hero ? 10 : 8), glowMat, lx, glowY, lz);
    at(new THREE.CylinderGeometry(r * 0.44, r * 0.44, r * 0.16, hero ? 12 : 8), brass, lx, glowY + r * 0.46, lz);
    at(cone(r * 1.35, r * 0.95, hero ? 10 : 6), roofDark, lx, glowY + r * 0.56, lz);
    at(new THREE.SphereGeometry(r * 0.18, hero ? 8 : 6, hero ? 8 : 6), brass, lx, glowY + r * 1.58, lz);

    const glow = new THREE.PointLight(0xff9b35, 3.4, 5.5, 2);
    glow.position.set(lx, glowY, lz);
    g.add(glow);
  }

  for (const mesh of mergeParts(parts, 'torii')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}
