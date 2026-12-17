import * as THREE from 'three';
import { MAT } from '../materials';
import { box, contactPatchMesh, footprintPatchRadius, taperedCylinder } from '../geometry';
import { mergeParts, type Part } from './mergeParts';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveRing } from './eave';
import { tintParts } from '../instanceTint';

export interface ShrineParams {
  scale?: number;
  seed?: number;
  regionKey?: string;
  hamletKey?: string;
  worldSeed?: number;
  x?: number;
  z?: number;
}

/**
 * "Kavu-Jinja" Sacred Sanctuary Pavilion:
 * Note: geometry.box() and taperedCylinder() start at y=0 (height 0..h).
 */
export function createShrineSanctuary(p: Partial<ShrineParams> = {}): THREE.Group {
  const s = p.scale ?? 1;
  const seed = p.seed ?? 21;
  const kit = roofKit(roofKindForBuilding(p.regionKey ?? 'shrine-sanctuary', p.hamletKey ?? 'gitakure'));
  const g = new THREE.Group();
  g.name = 'shrine-sanctuary';

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // 1. Stepped Laterite Courtyard Plinth (y = 0 .. 0.34) + Inner Plinth (0.34 .. 0.58)
  at(box(6.4, 0.34, 6.2), MAT.laterite(), 0, 0, 0);
  at(box(4.8, 0.24, 4.4), MAT.stone(), 0, 0.34, -0.35);

  // Approach steps
  at(box(2.6, 0.17, 0.55), MAT.stone(), 0, 0, 2.75);
  at(box(2.4, 0.17, 0.45), MAT.stone(), 0, 0.17, 2.35);

  // Pale stone Kolam / Sacred Mandala floral ring inlaid on outer plinth (y = 0.35)
  at(new THREE.RingGeometry(0.75, 0.92, 16), MAT.plaster(), 0, 0.35, 1.95, [-Math.PI / 2, 0, 0]);
  at(new THREE.RingGeometry(0.28, 0.4, 8), MAT.plaster(), 0, 0.35, 1.95, [-Math.PI / 2, 0, 0]);

  // 2. Open-Air Pavilion Columns resting flush on innerPlinth (y = 0.58)
  const colPositions: Array<[number, number]> = [
    [-1.85, -2.0],
    [1.85, -2.0],
    [-1.85, 1.2],
    [1.85, 1.2],
  ];
  for (const [cx, cz] of colPositions) {
    at(box(0.42, 0.14, 0.42), MAT.stoneDark(), cx, 0.58, cz);
    at(taperedCylinder(0.14, 0.12, 2.7, 8), MAT.vermillion(), cx, 0.72, cz);
  }

  // Rear sanctuary wall with glowing inner sanctum & brass mirror
  at(box(3.5, 2.65, 0.2), MAT.limePlaster(), 0, 0.58, -2.05);
  at(box(1.6, 1.85, 0.14), MAT.shojiGlow(), 0, 0.85, -1.94);
  at(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), MAT.brass(), 0, 1.9, -1.84, [Math.PI / 2, 0, 0]);

  // 3. Swept Two-Tiered Roof + Golden Kalasham / Hoju Spire. Both tiers take the
  // hamlet's roof material and the shared eave silhouette rather than a
  // hand-picked colour.
  const lowerR = 3.85;
  const lowerH = 1.15;
  const lowerY = 3.85;
  at(new THREE.ConeGeometry(lowerR, lowerH, 4), kit.deck, 0, lowerY, -0.4, [0, Math.PI / 4, 0]);
  at(new THREE.ConeGeometry(2.35, 1.1, 4), kit.course, 0, 4.6, -0.4, [0, Math.PI / 4, 0]);
  for (const part of eaveRing({
    halfSpan: lowerR / Math.SQRT2,
    eaveY: lowerY - lowerH / 2,
    overhang: 0.5,
    seed: seed + 53,
  })) {
    // The eave ring is authored around the roof's own centre.
    parts.push({ ...part, position: [(part.position?.[0] ?? 0), part.position?.[1] ?? 0, (part.position?.[2] ?? 0) - 0.4] });
  }
  at(new THREE.CylinderGeometry(0.28, 0.36, 0.2, 8), MAT.brass(), 0, 5.15, -0.4);
  at(new THREE.SphereGeometry(0.22, 10, 10), MAT.brass(), 0, 5.38, -0.4);
  at(new THREE.ConeGeometry(0.1, 0.42, 8), MAT.brass(), 0, 5.72, -0.4);

  // 4. Hanging Brass Suzu Temple Bell & Braided Rope + Saisen Offering Box
  at(box(3.8, 0.16, 0.18), MAT.woodDark(), 0, 3.22, 1.2);
  at(new THREE.SphereGeometry(0.24, 10, 10), MAT.brass(), 0, 2.92, 1.2);
  at(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 8), MAT.rope(), 0, 2.1, 1.2);

  at(box(1.15, 0.58, 0.72), MAT.woodDark(), 0, 0.58, 1.0);
  for (let i = -2; i <= 2; i++) {
    at(box(0.08, 0.04, 0.64), MAT.woodPlank(), i * 0.19, 1.16, 1.0);
  }

  // 5. Bamboo Tsukubai Purification Water Basin on the right courtyard
  const tsukubaiX = 2.65;
  const tsukubaiZ = 1.6;
  at(new THREE.CylinderGeometry(0.46, 0.52, 0.54, 10), MAT.stone(), tsukubaiX, 0.61, tsukubaiZ);
  at(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10), MAT.water(), tsukubaiX, 0.87, tsukubaiZ);
  at(new THREE.CylinderGeometry(0.06, 0.065, 0.85, 7), MAT.bamboo(), tsukubaiX + 0.46, 0.76, tsukubaiZ - 0.15);
  at(
    new THREE.CylinderGeometry(0.04, 0.04, 0.48, 7),
    MAT.bamboo(),
    tsukubaiX + 0.25,
    1.05,
    tsukubaiZ - 0.08,
    [0, 0, Math.PI / 2.4],
  );

  const shrineLight = new THREE.PointLight(0xffa442, 6, 9, 2);
  shrineLight.position.set(0, 2.3, 0.2);
  g.add(shrineLight);

  g.scale.setScalar(s);
  tintParts(parts, {
    worldSeed: p.worldSeed ?? 0,
    x: p.x ?? (seed % 97) - 48,
    z: p.z ?? ((seed * 7) % 89) - 44,
  });
  for (const mesh of mergeParts(parts, 'shrine')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(6.4, 6.2, 1.06)));
  return g;
}
