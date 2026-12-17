import * as THREE from 'three';
import { MAT } from '../materials';
import { box, contactPatchMesh, footprintPatchRadius } from '../geometry';
import { mergeParts, type Part } from './mergeParts';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveRing } from './eave';
import { tintParts } from '../instanceTint';

export interface GhibliCottageParams {
  width?: number;
  depth?: number;
  height?: number;
  seed?: number;
  regionKey?: string;
  hamletKey?: string;
  worldSeed?: number;
  x?: number;
  z?: number;
}

/**
 * Cozy Artisan / Tea-House Cottage:
 * Blends warm lime-plaster timber framing with a flared terracotta & slate
 * hipped roof, stone chimney, window flower boxes, and recessed porch steps.
 * Note: geometry.box() has its pivot at bottom y=0 (height 0..h).
 */
export function createGhibliCottage(p: Partial<GhibliCottageParams> = {}): THREE.Group {
  const params: GhibliCottageParams = { width: 3.6, depth: 2.9, height: 2.2, seed: 13, ...p };
  const g = new THREE.Group();
  g.name = 'ghibli-cottage';

  const w = params.width ?? 3.6;
  const d = params.depth ?? 2.9;
  const h = params.height ?? 2.2;
  const plinthH = 0.28;
  const seed = params.seed ?? 13;
  const kit = roofKit(roofKindForBuilding(params.regionKey ?? `ghibli-cottage-${seed}`, params.hamletKey ?? 'gitakure'));

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // Laterite stone plinth (y = 0 .. 0.28)
  at(box(w + 0.35, plinthH, d + 0.35), MAT.laterite(), 0, 0, 0);

  // Lime plaster walls sitting cleanly on plinth (y = 0.28 .. 0.28 + h)
  at(box(w, h, d), MAT.limePlaster(), 0, plinthH, 0);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      at(box(0.13, h + plinthH, 0.13), MAT.woodDark(), (sx * w) / 2, 0, (sz * d) / 2);
    }
  }

  // Timber door + stone stoop
  at(box(0.8, 1.45, 0.1), MAT.woodDark(), 0, plinthH, d / 2 + 0.03);
  at(box(1.15, 0.16, 0.55), MAT.stone(), 0, 0, d / 2 + 0.34);

  // Glowing lattice windows + wooden window flower boxes
  const winBaseY = plinthH + h * 0.42;
  for (const sx of [-1.05, 1.05]) {
    at(box(0.62, 0.62, 0.08), MAT.woodDark(), sx, winBaseY, d / 2 + 0.03);
    at(box(0.5, 0.5, 0.06), MAT.shojiGlow(), sx, winBaseY + 0.06, d / 2 + 0.05);
    at(box(0.66, 0.16, 0.22), MAT.woodPlank(), sx, winBaseY - 0.16, d / 2 + 0.14);

    for (let f = -1; f <= 1; f++) {
      at(
        new THREE.SphereGeometry(0.075, 5, 5),
        f === 0 ? MAT.flowerPink() : MAT.flowerYellow(),
        sx + f * 0.16,
        winBaseY + 0.06,
        d / 2 + 0.16,
      );
    }
  }

  // Two-tier flared hipped roof (lower wide eave skirt + upper pitched cap).
  // Both tiers take the hamlet's roof material and the shared eave silhouette:
  // 0.12-0.18 m corner lift, exposed rafter tails and a laterite fascia.
  const wallTop = plinthH + h;
  const lowerR = Math.max(w, d) * 0.88;
  const lowerH = h * 0.55;
  const lowerY = wallTop + h * 0.22;
  at(new THREE.ConeGeometry(lowerR, lowerH, 4), kit.deck, 0, lowerY, 0, [0, Math.PI / 4, 0]);
  at(new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.68, 4), kit.course, 0, wallTop + h * 0.52, 0, [0, Math.PI / 4, 0]);
  for (const part of eaveRing({
    halfSpan: lowerR / Math.SQRT2,
    eaveY: lowerY - lowerH / 2,
    overhang: 0.42,
    seed: seed + 41,
  })) {
    parts.push(part);
  }

  // Stone hearth chimney + terracotta pot
  at(box(0.4, 1.15, 0.4), MAT.stoneDark(), w * 0.28, wallTop + 0.2, -d * 0.18);
  at(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 6), MAT.laterite(), w * 0.28, wallTop + 1.46, -d * 0.18);

  // Hanging lantern under eaves
  at(box(0.2, 0.26, 0.2), MAT.shojiGlow(), 0.55, wallTop - 0.34, d / 2 + 0.35);
  const lanternLight = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
  lanternLight.position.set(0.55, wallTop - 0.22, d / 2 + 0.35);
  g.add(lanternLight);

  tintParts(parts, {
    worldSeed: params.worldSeed ?? 0,
    x: params.x ?? (seed % 97) - 48,
    z: params.z ?? ((seed * 7) % 89) - 44,
  });

  for (const mesh of mergeParts(parts, 'cottage')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(w + 0.35, d + 0.35, 1.1)));
  return g;
}
