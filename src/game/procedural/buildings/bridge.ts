import * as THREE from 'three';
import { MAT } from '../materials';
import { box, cone } from '../geometry';
import { mergeParts, type Part } from './mergeParts';

export interface BridgeParams {
  length: number;
  width: number;
  arch: number;
  seed: number;
  /** 'hero' densifies deck/tube segments and adds rope/brass close detail
   *  inside the same envelope (anchors and physics are caller's, unchanged);
   *  default 'standard' is the authored cost. */
  detail?: 'standard' | 'hero';
}

export const DEFAULT_BRIDGE: BridgeParams = {
  length: 11,
  width: 2.6,
  arch: 1.2,
  seed: 11,
};

/**
 * "Kavu-bashi" sacred monsoon arch bridge: curved plank deck with cross
 * sleepers and stringers, built-up railings with balusters, giboshi-capped
 * newel posts, rope swags with tassels, brass-capped lamp posts with warm
 * lantern glow, and laterite abutments with granite approach steps. The
 * railing, balusters and rope swags alone were >100 draws; they are merged
 * per material here.
 */
export function createBridge(p: Partial<BridgeParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BRIDGE, ...p };
  const g = new THREE.Group();
  g.name = 'bridge';
  const len = params.length;
  const w = params.width;
  const arch = params.arch;
  const hero = params.detail === 'hero';
  const segments = hero ? 24 : 16;

  const laterite = MAT.laterite();
  const stone = MAT.stone();
  const stoneDark = MAT.stoneDark();
  const woodPlank = MAT.woodPlank();
  const woodDark = MAT.woodDark();
  const rope = MAT.rope();
  const brass = MAT.brass();
  const vermilion = MAT.vermillion();
  const glowMat = MAT.shojiGlow();
  const roofDark = MAT.roofDark();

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

  // Laterite abutments, granite coping and approach steps with side kerbs
  for (const sx of [-1, 1]) {
    const ax = sx * (len / 2 + 0.3);
    at(box(1.15, 1.25, w + 0.65, { groundShade: true }), laterite, ax, -0.9, 0);
    at(box(1.3, 0.14, w + 0.8), stone, ax, 0.35, 0);
    at(box(1.22, 0.12, w + 0.72), stoneDark, ax, 0.33, 0);
    for (let s = 1; s <= 2; s++) {
      const stepX = sx * (len / 2 + 0.85 + s * 0.42);
      const stepY = 0.25 - s * 0.12;
      at(box(0.55, 0.14, w + 0.1), stone, stepX, stepY, 0);
      for (const sz of [-1, 1]) {
        at(box(0.55, 0.16, 0.18), stoneDark, stepX, stepY, sz * (w / 2 + 0.1));
      }
    }
  }

  const segLen = (len / segments) * 1.04;
  const archY = (t: number) => Math.cos(t * Math.PI * 0.45) * arch;
  const railCurvesL: THREE.Vector3[] = [];
  const railCurvesR: THREE.Vector3[] = [];
  const postPositions: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * 2 - 1;
    const x = t * (len / 2);
    const y = archY(t);
    railCurvesL.push(new THREE.Vector3(x, y + 0.82, -(w - 0.16) / 2));
    railCurvesR.push(new THREE.Vector3(x, y + 0.82, (w - 0.16) / 2));
  }

  for (let i = 0; i < segments; i++) {
    const t0 = (i / segments) * 2 - 1;
    const t1 = ((i + 1) / segments) * 2 - 1;
    const x0 = t0 * (len / 2);
    const x1 = t1 * (len / 2);
    const y0 = archY(t0);
    const y1 = archY(t1);

    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;
    const tilt: readonly [number, number, number] = [0, 0, Math.atan2(y1 - y0, x1 - x0)];

    at(box(segLen * 0.94, 0.15, w - 0.06), woodPlank, midX, midY, 0, tilt);
    // Dark plank seams riding just proud of the deck surface.
    for (const off of [-segLen * 0.23, segLen * 0.23]) {
      const seam = box(0.035, 0.014, w - 0.16).translate(off, 0.15, 0);
      at(seam, woodDark, midX, midY, 0, tilt);
    }
    // Transverse sleeper under each deck joint.
    at(box(0.13, 0.14, w + 0.02), woodDark, x0, y0 - 0.2, 0);
    for (const sz of [-1, 1]) {
      at(box(segLen * 1.04, 0.24, 0.14), woodDark, midX, midY - 0.1, (sz * w) / 2, tilt);
    }

    // Balusters fill each bay between the posts.
    const railZ = (w - 0.16) / 2;
    for (const sz of [-1, 1]) {
      for (const bx of [midX - segLen * 0.23, midX + segLen * 0.23]) {
        at(box(0.034, 0.6, 0.034), i % 2 === 0 ? woodDark : woodPlank, bx, midY + 0.16, sz * railZ, tilt);
      }
    }

    if (i % 2 === 0 || i === segments - 1) postPositions.push({ x: x0, y: y0 });
  }
  postPositions.push({ x: len / 2, y: archY(1) });

  // Curved side stringers tucked under the deck edges.
  for (const sz of [-1, 1]) {
    const stringerPts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * 2 - 1;
      stringerPts.push(new THREE.Vector3(t * (len / 2), archY(t) - 0.27, sz * (w / 2 - 0.26)));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stringerPts), hero ? 40 : 24, 0.1, hero ? 8 : 6, false), woodDark);
  }

  // Swept continuous handrails and mid rails
  for (const pts of [railCurvesL, railCurvesR]) {
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.06, 7, false), woodDark);
    const midPts = pts.map((pt) => new THREE.Vector3(pt.x, pt.y - 0.34, pt.z));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 28, 0.034, 6, false), woodPlank);
  }

  // Balusters, giboshi finials and rope swags with tassels
  for (let idx = 0; idx < postPositions.length; idx++) {
    const pos = postPositions[idx]!;
    const isEnd = idx === 0 || idx === postPositions.length - 1;
    const postH = isEnd ? 1.05 : 0.86;
    const postW = isEnd ? 0.16 : 0.115;

    for (const sz of [-1, 1]) {
      const railZ = (sz * (w - 0.16)) / 2;
      at(box(postW, postH, postW), woodDark, pos.x, pos.y + 0.06, railZ);
      at(box(postW + 0.06, 0.06, postW + 0.06), stoneDark, pos.x, pos.y + 0.07, railZ);
      at(
        new THREE.CylinderGeometry(postW * 0.65, postW * 0.75, 0.06, 8),
        brass,
        pos.x,
        pos.y + postH + 0.09,
        railZ,
      );
      at(
        new THREE.SphereGeometry(isEnd ? 0.1 : 0.075, 8, 8),
        isEnd ? brass : vermilion,
        pos.x,
        pos.y + postH + (isEnd ? 0.18 : 0.15),
        railZ,
      );
      if (isEnd) {
        at(new THREE.ConeGeometry(0.05, 0.1, 6), brass, pos.x, pos.y + postH + 0.3, railZ);
      }
      if (idx < postPositions.length - 1) {
        const next = postPositions[idx + 1]!;
        const midX = (pos.x + next.x) / 2;
        const midY = (pos.y + next.y) / 2 + 0.24;
        const swagCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pos.x, pos.y + 0.52, railZ),
          new THREE.Vector3(midX, midY, railZ),
          new THREE.Vector3(next.x, next.y + 0.52, railZ),
        ]);
        add(new THREE.TubeGeometry(swagCurve, 9, 0.024, 5, false), rope);
        // Knot + hanging tassel at the low point of each swag.
        at(new THREE.SphereGeometry(0.04, 6, 5), rope, midX, midY, railZ);
        at(cone(0.032, 0.14, 5), rope, midX, midY - 0.16, railZ);
        at(new THREE.SphereGeometry(0.026, 5, 4), vermilion, midX, midY - 0.02, railZ);
      }
    }
  }

  // River pilings and cross beams
  for (const frac of [-0.28, 0.28]) {
    const px = frac * len;
    const py = Math.cos(frac * 2 * Math.PI * 0.45) * arch;
    for (const pz of [-(w - 0.36) / 2, (w - 0.36) / 2]) {
      at(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), woodDark, px, py - 1.65, pz);
      at(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 8), brass, px, py - 0.55, pz);
    }
    at(box(0.24, 0.22, w + 0.25), woodDark, px, py - 0.22, 0);
  }

  // Nilavilakku-inspired lamps at the deck ends (warm glow on both sides,
  // point lights only on the +Z side to keep the light count bounded).
  for (const sx of [-1, 1]) {
    const bx = sx * (len / 2 - 0.35);
    const by = Math.cos(sx * Math.PI * 0.45) * arch;
    for (const sz of [-1, 1]) {
      const lz = sz * (w / 2 + 0.34);
      at(box(0.14, 1.4, 0.14), woodDark, bx, by, lz);
      at(box(0.28, 0.08, 0.08), brass, bx - sx * 0.06, by + 1.32, lz);
      at(new THREE.CylinderGeometry(0.14, 0.12, 0.04, 6), brass, bx - sx * 0.14, by + 0.99, lz);
      at(new THREE.CylinderGeometry(0.15, 0.12, 0.32, 6), glowMat, bx - sx * 0.14, by + 1.12, lz);
      at(new THREE.ConeGeometry(0.26, 0.18, 6), roofDark, bx - sx * 0.14, by + 1.35, lz);
      at(new THREE.SphereGeometry(0.04, 5, 5), brass, bx - sx * 0.14, by + 1.47, lz);
      at(box(0.18, 0.08, 0.18), stoneDark, bx, by, lz);

      if (sz === 1) {
        const lampLight = new THREE.PointLight(0xff9a38, 4.5, 6.5, 2);
        lampLight.position.set(bx - sx * 0.14, by + 1.12, lz);
        g.add(lampLight);
      }
    }
  }

  for (const mesh of mergeParts(parts, 'bridge')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}
