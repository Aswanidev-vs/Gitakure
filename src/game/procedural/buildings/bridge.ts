import * as THREE from 'three';
import { MAT } from '../materials';
import { box } from '../geometry';
import { mergeParts, type Part } from './mergeParts';

export interface BridgeParams {
  length: number;
  width: number;
  arch: number;
  seed: number;
}

export const DEFAULT_BRIDGE: BridgeParams = {
  length: 11,
  width: 2.6,
  arch: 1.2,
  seed: 11,
};

/**
 * "Kavu-bashi" sacred monsoon arch bridge. The railing, balusters and rope
 * swags alone were >100 draws; they are merged per material here.
 */
export function createBridge(p: Partial<BridgeParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BRIDGE, ...p };
  const g = new THREE.Group();
  g.name = 'bridge';
  const len = params.length;
  const w = params.width;
  const arch = params.arch;
  const segments = 16;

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

  // Laterite abutments, granite coping and approach steps
  for (const sx of [-1, 1]) {
    const ax = sx * (len / 2 + 0.3);
    at(box(1.15, 1.25, w + 0.65), MAT.laterite(), ax, -0.9, 0);
    at(box(1.3, 0.14, w + 0.8), MAT.stone(), ax, 0.35, 0);
    for (let s = 1; s <= 2; s++) {
      at(box(0.55, 0.14, w + 0.1), MAT.stone(), sx * (len / 2 + 0.85 + s * 0.42), 0.25 - s * 0.12, 0);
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

    at(box(segLen * 0.94, 0.15, w - 0.06), MAT.woodPlank(), midX, midY, 0, tilt);
    for (const sz of [-1, 1]) {
      at(box(segLen * 1.04, 0.24, 0.14), MAT.woodDark(), midX, midY - 0.1, (sz * w) / 2, tilt);
    }

    if (i % 3 === 0 || i === segments - 1) postPositions.push({ x: x0, y: y0 });
  }
  postPositions.push({ x: len / 2, y: archY(1) });

  // Swept continuous handrails and mid rails
  for (const pts of [railCurvesL, railCurvesR]) {
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.055, 7, false), MAT.woodDark());
    const midPts = pts.map((pt) => new THREE.Vector3(pt.x, pt.y - 0.34, pt.z));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 24, 0.032, 6, false), MAT.woodPlank());
  }

  // Balusters, giboshi finials and rope swags
  for (let idx = 0; idx < postPositions.length; idx++) {
    const pos = postPositions[idx]!;
    const isEnd = idx === 0 || idx === postPositions.length - 1;
    const postH = isEnd ? 1.02 : 0.85;
    const postW = isEnd ? 0.15 : 0.11;

    for (const sz of [-1, 1]) {
      const railZ = (sz * (w - 0.16)) / 2;
      at(box(postW, postH, postW), MAT.woodDark(), pos.x, pos.y, railZ);
      at(
        new THREE.CylinderGeometry(postW * 0.65, postW * 0.75, 0.06, 8),
        MAT.brass(),
        pos.x,
        pos.y + postH + 0.03,
        railZ,
      );
      at(
        new THREE.SphereGeometry(isEnd ? 0.1 : 0.075, 8, 8),
        isEnd ? MAT.brass() : MAT.vermillion(),
        pos.x,
        pos.y + postH + (isEnd ? 0.12 : 0.09),
        railZ,
      );
      if (isEnd) {
        at(new THREE.ConeGeometry(0.05, 0.1, 6), MAT.brass(), pos.x, pos.y + postH + 0.24, railZ);
      }
      if (idx < postPositions.length - 1) {
        const next = postPositions[idx + 1]!;
        const swagCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pos.x, pos.y + 0.46, railZ),
          new THREE.Vector3((pos.x + next.x) / 2, (pos.y + next.y) / 2 + 0.26, railZ),
          new THREE.Vector3(next.x, next.y + 0.46, railZ),
        ]);
        add(new THREE.TubeGeometry(swagCurve, 8, 0.024, 5, false), MAT.rope());
      }
    }
  }

  // River pilings and cross beams
  for (const frac of [-0.28, 0.28]) {
    const px = frac * len;
    const py = Math.cos(frac * 2 * Math.PI * 0.45) * arch;
    for (const pz of [-(w - 0.36) / 2, (w - 0.36) / 2]) {
      at(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), MAT.woodDark(), px, py - 1.65, pz);
    }
    at(box(0.24, 0.22, w + 0.25), MAT.woodDark(), px, py - 0.22, 0);
  }

  // Nilavilakku-inspired lamps at the deck ends
  for (const sx of [-1, 1]) {
    const bx = sx * (len / 2 - 0.35);
    const by = Math.cos(sx * Math.PI * 0.45) * arch;
    const lz = w / 2 + 0.34;

    at(box(0.14, 1.4, 0.14), MAT.woodDark(), bx, by, lz);
    at(box(0.26, 0.08, 0.08), MAT.brass(), bx - sx * 0.06, by + 1.32, lz);
    at(new THREE.CylinderGeometry(0.15, 0.12, 0.32, 6), MAT.shojiGlow(), bx - sx * 0.14, by + 1.12, lz);
    at(new THREE.ConeGeometry(0.26, 0.18, 6), MAT.roofDark(), bx - sx * 0.14, by + 1.35, lz);

    const lampLight = new THREE.PointLight(0xff9a38, 4.5, 6.5, 2);
    lampLight.position.set(bx - sx * 0.14, by + 1.12, lz);
    g.add(lampLight);
  }

  for (const mesh of mergeParts(parts, 'bridge')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}
