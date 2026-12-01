import * as THREE from 'three';
import { MAT } from '../materials';
import { box } from '../geometry';
import { mergeParts, type Part } from './mergeParts';

export interface GhibliCottageParams {
  width?: number;
  depth?: number;
  height?: number;
}

/**
 * Cozy Artisan / Tea-House Cottage:
 * Blends warm lime-plaster timber framing with a flared terracotta & slate
 * hipped roof, stone chimney, window flower boxes, and recessed porch steps.
 * Note: geometry.box() has its pivot at bottom y=0 (height 0..h).
 */
export function createGhibliCottage(p: Partial<GhibliCottageParams> = {}): THREE.Group {
  const params: GhibliCottageParams = { width: 3.6, depth: 2.9, height: 2.2, ...p };
  const g = new THREE.Group();
  g.name = 'ghibli-cottage';

  const w = params.width ?? 3.6;
  const d = params.depth ?? 2.9;
  const h = params.height ?? 2.2;
  const plinthH = 0.28;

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

  // Limewash plaster walls sitting cleanly on plinth (y = 0.28 .. 0.28 + h)
  at(box(w, h, d), MAT.plasterWarm(), 0, plinthH, 0);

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

  // Two-tier flared hipped roof (lower wide eave skirt + upper pitched cap)
  const wallTop = plinthH + h;
  at(
    new THREE.ConeGeometry(Math.max(w, d) * 0.88, h * 0.55, 4),
    MAT.roofTerracotta(),
    0,
    wallTop + h * 0.22,
    0,
    [0, Math.PI / 4, 0],
  );
  at(
    new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.68, 4),
    MAT.roofTerracotta(),
    0,
    wallTop + h * 0.52,
    0,
    [0, Math.PI / 4, 0],
  );

  // Stone hearth chimney + terracotta pot
  at(box(0.4, 1.15, 0.4), MAT.stoneDark(), w * 0.28, wallTop + 0.2, -d * 0.18);
  at(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 6), MAT.laterite(), w * 0.28, wallTop + 1.46, -d * 0.18);

  // Hanging lantern under eaves
  at(box(0.2, 0.26, 0.2), MAT.shojiGlow(), 0.55, wallTop - 0.34, d / 2 + 0.35);
  const lanternLight = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
  lanternLight.position.set(0.55, wallTop - 0.22, d / 2 + 0.35);
  g.add(lanternLight);

  for (const mesh of mergeParts(parts, 'cottage')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}
