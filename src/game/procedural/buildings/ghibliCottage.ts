import * as THREE from 'three';
import { MAT } from '../materials';
import { box, cone, contactPatchMesh, footprintPatchRadius, type BoxOptions } from '../geometry';
import { mergeParts, type Part } from './mergeParts';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveRing, orientedBoxPart } from './eave';
import { skirtRoof } from './roofSurface';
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
  /** 'hero' adds close-range lattice/ridge/plinth detail (see house.ts);
   *  default 'standard' is the authored cost and exact authored height. */
  detail?: 'standard' | 'hero';
}

/**
 * Cozy Artisan / Tea-House Cottage:
 * Blends warm lime-plaster timber framing with a flared terracotta & slate
 * hipped roof, stone chimney, shoji lattice door and windows, flower boxes,
 * a covered engawa porch with its own tiled awning, and hanging lanterns.
 * Note: geometry.box() has its pivot at bottom y=0 (height 0..h).
 * Authored height: plinth + wall + upper roof apex = 4.372 m (kept exact).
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
  const hero = params.detail === 'hero';
  const kit = roofKit(roofKindForBuilding(params.regionKey ?? `ghibli-cottage-${seed}`, params.hamletKey ?? 'gitakure'));

  const wallTop = plinthH + h;
  const frontZ = d / 2;

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });
  const grounded: BoxOptions = { groundShade: true };

  // Laterite stone plinth (y = 0 .. 0.28) with a projecting water-table course
  // and corner foundation stones.
  at(box(w + 0.35, plinthH, d + 0.35, grounded), MAT.laterite(), 0, 0, 0);
  at(box(w + 0.52, 0.08, d + 0.52), MAT.lateriteDark(), 0, 0, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      at(box(0.26, 0.18, 0.26, grounded), MAT.lateriteDark(), sx * (w / 2 + 0.19), 0.05, sz * (d / 2 + 0.19));
    }
  }

  // Lime plaster walls sitting cleanly on plinth (y = 0.28 .. 0.28 + h)
  at(box(w, h, d, grounded), MAT.limePlaster(), 0, plinthH, 0);

  // Timber corner posts and framing (sill, waist rail, top plate, studs).
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      at(box(0.13, h + plinthH, 0.13), MAT.woodDark(), (sx * w) / 2, 0, (sz * d) / 2);
    }
  }
  for (const sz of [-1, 1]) {
    at(box(w + 0.14, 0.11, 0.09), MAT.woodDark(), 0, plinthH, sz * (d / 2 + 0.045));
    at(box(w + 0.12, 0.08, 0.075), MAT.woodDark(), 0, plinthH + h * 0.5, sz * (d / 2 + 0.04));
    at(box(w + 0.2, 0.12, 0.09), MAT.woodDark(), 0, wallTop - 0.12, sz * (d / 2 + 0.045));
  }
  for (const sx of [-1, 1]) {
    at(box(0.09, 0.11, d + 0.14), MAT.woodDark(), sx * (w / 2 + 0.045), plinthH, 0);
    at(box(0.075, 0.08, d + 0.12), MAT.woodDark(), sx * (w / 2 + 0.04), plinthH + h * 0.5, 0);
    at(box(0.09, 0.12, d + 0.2), MAT.woodDark(), sx * (w / 2 + 0.045), wallTop - 0.12, 0);
    at(box(0.07, h, 0.07), MAT.woodDark(), sx * (w / 2 + 0.04), plinthH, 0);
  }
  // Front studs flank the door, back studs divide the plaster panels.
  for (const sx of [-1, 1]) {
    at(box(0.07, h, 0.07), MAT.woodDark(), sx * 0.57, plinthH, frontZ + 0.035);
  }
  for (const bx of [-w / 4, 0, w / 4]) {
    at(box(0.07, h, 0.07), MAT.woodDark(), bx, plinthH, -frontZ - 0.035);
  }

  // --- Covered porch (engawa) with a small curved tile awning ----------------
  const porchZ = frontZ + 0.34;
  at(box(2.0, 0.07, 0.54), MAT.woodPlank(), 0, 0.16, porchZ);
  for (const sx of [-1, 1]) {
    at(box(0.2, 0.14, 0.2, grounded), MAT.stoneDark(), sx * 0.94, 0, porchZ + 0.22);
    at(box(0.09, 1.72, 0.09), MAT.woodDark(), sx * 0.98, 0, porchZ + 0.24);
    // Knee braces from the posts to the awning plate.
    parts.push(
      orientedBoxPart([sx * 0.98, 1.42, porchZ + 0.24], [sx * 0.98, 1.68, porchZ + 0.04], 0.055, 0.065, MAT.woodDark()),
    );
  }
  const awnRun = 0.92;
  const awnZ = frontZ - 0.05;
  const awnBaseY = wallTop - 0.78;
  const awnFlare = 0.1;
  const awning = skirtRoof({
    width: 2.55,
    run: awnRun,
    rise: 0.3,
    flare: awnFlare,
    thickness: 0.08,
    segments: 4,
    courses: 2,
  });
  at(awning.deck, kit.deck, 0, awnBaseY, awnZ);
  for (const course of awning.courses) at(course, kit.course, 0, awnBaseY, awnZ);
  const awnEaveZ = awnZ + awnRun;
  at(box(2.62, 0.08, 0.06), MAT.fascia(), 0, awnBaseY + awnFlare - 0.08, awnEaveZ);
  for (let i = 0; i < 5; i++) {
    const rx = -1.08 + (i / 4) * 2.16;
    at(box(0.05, 0.06, 0.4), MAT.rafter(), rx, awnBaseY + awnFlare - 0.15, awnEaveZ - 0.2);
  }
  at(box(2.1, 0.09, 0.1), MAT.woodDark(), 0, 1.69, porchZ + 0.24);
  // Porch side rail with turned balusters.
  for (const sx of [-1, 1]) {
    at(box(0.06, 0.52, 0.06), MAT.woodDark(), sx * 0.98, 0.23, porchZ - 0.02);
    at(box(0.06, 0.06, 0.42), MAT.woodDark(), sx * 0.98, 0.72, porchZ + 0.02);
  }

  // --- Door: timber frame, glowing shoji panels, kumiko, indigo noren --------
  at(box(0.8, 1.45, 0.1), MAT.woodDark(), 0, plinthH, frontZ + 0.03);
  at(box(1.0, 0.09, 0.13), MAT.woodDark(), 0, plinthH + 1.44, frontZ + 0.06);
  at(box(0.07, 1.48, 0.12), MAT.woodDark(), -0.45, plinthH, frontZ + 0.05);
  at(box(0.07, 1.48, 0.12), MAT.woodDark(), 0.45, plinthH, frontZ + 0.05);
  at(box(0.62, 1.12, 0.05), MAT.shojiGlow(), 0, plinthH + 0.18, frontZ + 0.085);
  for (const bx of [-0.18, 0, 0.18]) {
    at(box(0.03, 1.08, 0.03), MAT.kumiko(), bx, plinthH + 0.2, frontZ + 0.12);
  }
  for (const by of [plinthH + 0.48, plinthH + 0.74, plinthH + 1.0]) {
    at(box(0.62, 0.03, 0.03), MAT.kumiko(), 0, by, frontZ + 0.12);
  }
  at(box(0.88, 0.035, 0.035), MAT.woodDark(), 0, plinthH + 1.43, frontZ + 0.15);
  for (const nx of [-0.27, 0, 0.27]) {
    at(box(0.24, 0.42, 0.025, { plain: true }), MAT.noren(), nx, plinthH + 1.02, frontZ + 0.145);
  }

  // --- Glowing lattice windows + wooden window flower boxes ------------------
  const winBaseY = plinthH + h * 0.42;
  for (const sx of [-1.05, 1.05]) {
    at(box(0.62, 0.62, 0.08), MAT.woodDark(), sx, winBaseY, frontZ + 0.03);
    at(box(0.5, 0.5, 0.06), MAT.shojiGlow(), sx, winBaseY + 0.06, frontZ + 0.05);
    for (const bx of [-0.12, 0.12]) {
      at(box(0.026, 0.5, 0.026), MAT.kumiko(), sx + bx, winBaseY + 0.06, frontZ + 0.095);
    }
    at(box(0.5, 0.026, 0.026), MAT.kumiko(), sx, winBaseY + 0.31, frontZ + 0.095);
    at(box(0.66, 0.16, 0.22), MAT.woodPlank(), sx, winBaseY - 0.16, frontZ + 0.14);
    at(box(0.56, 0.03, 0.16), MAT.dirt(), sx, winBaseY - 0.005, frontZ + 0.15);
    for (let f = -1; f <= 1; f++) {
      at(
        new THREE.SphereGeometry(0.075, 5, 5),
        f === 0 ? MAT.flowerPink() : MAT.flowerYellow(),
        sx + f * 0.16,
        winBaseY + 0.06,
        frontZ + 0.16,
      );
      at(
        cone(0.05, 0.14 + (f === 0 ? 0.03 : 0), 4),
        f === 0 ? MAT.leafLight() : MAT.leafMid(),
        sx + f * 0.16 + 0.08,
        winBaseY,
        frontZ + 0.17,
      );
    }
  }

  // --- Two-tier flared hipped roof (lower wide eave skirt + upper pitched cap).
  // Both tiers take the hamlet's roof material and the shared eave silhouette:
  // 0.12-0.18 m corner lift, exposed rafter tails and a laterite fascia.
  const lowerR = Math.max(w, d) * 0.88;
  const lowerH = h * 0.55;
  const lowerY = wallTop + h * 0.22;
  at(new THREE.ConeGeometry(lowerR, lowerH, 4), kit.deck, 0, lowerY, 0, [0, Math.PI / 4, 0]);
  // Upper cap apex lands at wallTop + h*0.52 + (h*0.68)/2 = 4.372 m.
  at(new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.68, 4), kit.course, 0, wallTop + h * 0.52, 0, [0, Math.PI / 4, 0]);
  for (const part of eaveRing({
    halfSpan: lowerR / Math.SQRT2,
    eaveY: lowerY - lowerH / 2,
    overhang: 0.42,
    seed: seed + 41,
  })) {
    parts.push(part);
  }
  const lowerHalf = lowerR / Math.SQRT2;
  const lowerBase = lowerY - lowerH / 2;
  const lowerApex = lowerY + lowerH / 2;
  const upperR = Math.max(w, d) * 0.62;
  const upperHalf = upperR / Math.SQRT2;
  const upperBase = wallTop + h * 0.52 - (h * 0.68) / 2;
  // Hip ridges sweeping from each lower corner to the tier break, with little
  // upturned eave horns at the four corners.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(
        orientedBoxPart(
          [sx * lowerHalf, lowerBase + 0.02, sz * lowerHalf],
          [0, lowerApex + 0.02, 0],
          0.075,
          0.075,
          kit.ridge,
        ),
      );
      parts.push(
        orientedBoxPart(
          [sx * (lowerHalf + 0.06), lowerBase + 0.03, sz * (lowerHalf + 0.06)],
          [sx * (lowerHalf + 0.36), lowerBase + 0.22, sz * (lowerHalf + 0.36)],
          0.08,
          0.06,
          kit.ridge,
        ),
      );
      parts.push(
        orientedBoxPart(
          [sx * upperHalf, upperBase + 0.02, sz * upperHalf],
          [0, 4.29, 0],
          0.055,
          0.055,
          kit.ridge,
        ),
      );
    }
  }
  // Ridge collar tying the upper tier to the lower roof.
  at(box(upperHalf * 2 + 0.26, 0.09, 0.1), MAT.fascia(), 0, upperBase - 0.05, upperHalf + 0.05);
  at(box(upperHalf * 2 + 0.26, 0.09, 0.1), MAT.fascia(), 0, upperBase - 0.05, -upperHalf - 0.05);
  at(box(0.1, 0.09, upperHalf * 2 + 0.26), MAT.fascia(), upperHalf + 0.05, upperBase - 0.05, 0);
  at(box(0.1, 0.09, upperHalf * 2 + 0.26), MAT.fascia(), -upperHalf - 0.05, upperBase - 0.05, 0);

  // Stone hearth chimney + terracotta pot
  at(box(0.4, 1.15, 0.4), MAT.stoneDark(), w * 0.28, wallTop + 0.2, -d * 0.18);
  at(box(0.46, 0.08, 0.46), MAT.stone(), w * 0.28, wallTop + 1.33, -d * 0.18);
  at(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 6), MAT.laterite(), w * 0.28, wallTop + 1.46, -d * 0.18);

  // Hanging paper lanterns under the eaves (the right one carries the warm light).
  at(box(0.2, 0.26, 0.2), MAT.shojiGlow(), 0.55, wallTop - 0.34, frontZ + 0.35);
  at(box(0.27, 0.05, 0.27), MAT.woodDark(), 0.55, wallTop - 0.09, frontZ + 0.35);
  at(box(0.24, 0.04, 0.24), MAT.woodDark(), 0.55, wallTop - 0.38, frontZ + 0.35);
  at(new THREE.ConeGeometry(0.17, 0.08, 4), MAT.roofDark(), 0.55, wallTop - 0.03, frontZ + 0.35, [0, Math.PI / 4, 0]);
  at(box(0.02, 0.2, 0.02), MAT.rope(), 0.55, wallTop - 0.02, frontZ + 0.35);
  at(new THREE.CylinderGeometry(0.02, 0.016, 0.12, 5), MAT.clayPot(), 0.55, wallTop - 0.45, frontZ + 0.35);
  // Second, smaller lantern hanging from the porch awning on the left.
  at(box(0.016, 0.13, 0.016), MAT.rope(), -0.72, 1.56, porchZ + 0.12);
  at(box(0.15, 0.19, 0.15), MAT.shojiGlow(), -0.72, 1.36, porchZ + 0.12);
  at(box(0.2, 0.035, 0.2), MAT.woodDark(), -0.72, 1.55, porchZ + 0.12);
  at(box(0.18, 0.03, 0.18), MAT.woodDark(), -0.72, 1.33, porchZ + 0.12);
  at(new THREE.ConeGeometry(0.12, 0.06, 4), MAT.roofDark(), -0.72, 1.6, porchZ + 0.12, [0, Math.PI / 4, 0]);

  const lanternLight = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
  lanternLight.position.set(0.55, wallTop - 0.22, frontZ + 0.35);
  g.add(lanternLight);

  // --- Hero close-range layer (appended last, no rng draws, shared MAT) ----
  if (hero) {
    // Finer second kumiko layer behind the door/window face bars.
    for (const bx of [-0.24, -0.08, 0.08, 0.24]) {
      at(box(0.02, 1.08, 0.02), MAT.kumiko(), bx, plinthH + 0.2, frontZ + 0.095);
    }
    for (const by of [plinthH + 0.61, plinthH + 0.87]) {
      at(box(0.62, 0.02, 0.02), MAT.kumiko(), 0, by, frontZ + 0.095);
    }
    for (const sx of [-1.05, 1.05]) {
      at(box(0.02, 0.5, 0.02), MAT.kumiko(), sx, winBaseY + 0.06, frontZ + 0.085);
      at(box(0.5, 0.02, 0.02), MAT.kumiko(), sx, winBaseY + 0.18, frontZ + 0.085);
    }
    // Porch plank seams and a stone step up to the deck.
    for (const sx of [-0.75, -0.25, 0.25, 0.75]) {
      at(box(0.025, 0.012, 0.5), MAT.woodDark(), sx, 0.23, porchZ);
    }
    at(box(1.1, 0.09, 0.4, grounded), MAT.stoneDark(), 0, 0, porchZ + 0.47);
    at(box(1.14, 0.03, 0.08), MAT.stone(), 0, 0.075, porchZ + 0.63);
    // Interleaved awning rafter tails.
    for (let i = 0; i < 4; i++) {
      const rx = -1.08 + ((i + 0.5) / 4) * 2.16;
      at(box(0.04, 0.05, 0.4), MAT.rafter(), rx, awnBaseY + awnFlare - 0.13, awnEaveZ - 0.2);
    }
    // Plinth masonry joints on all four faces.
    for (const bx of [-w / 4, 0, w / 4]) {
      at(box(0.03, 0.2, 0.02), MAT.woodDark(), bx, 0.02, frontZ + 0.18);
      at(box(0.03, 0.2, 0.02), MAT.woodDark(), bx, 0.02, -frontZ - 0.18);
    }
    for (const bz of [-d / 4, 0, d / 4]) {
      at(box(0.02, 0.2, 0.03), MAT.woodDark(), w / 2 + 0.18, 0.02, bz);
      at(box(0.02, 0.2, 0.03), MAT.woodDark(), -w / 2 - 0.18, 0.02, bz);
    }
    // Beaded tile segments riding the lower hip ridges + brass horn tips.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const a: readonly [number, number, number] = [sx * lowerHalf, lowerBase + 0.05, sz * lowerHalf];
        const b: readonly [number, number, number] = [0, lowerApex + 0.05, 0];
        const along = (t: number): [number, number, number] => [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t + 0.05,
          a[2] + (b[2] - a[2]) * t,
        ];
        for (const [t0, t1] of [[0.16, 0.34], [0.4, 0.58], [0.64, 0.82]] as const) {
          parts.push(orientedBoxPart(along(t0), along(t1), 0.05, 0.04, kit.ridge));
        }
        at(new THREE.SphereGeometry(0.045, 6, 6), MAT.brass(), sx * (lowerHalf + 0.38), lowerBase + 0.24, sz * (lowerHalf + 0.38));
      }
    }
    // Chimney course band and noren hems.
    at(box(0.46, 0.07, 0.46), MAT.fascia(), w * 0.28, wallTop + 0.85, -d * 0.18);
    for (const nx of [-0.27, 0, 0.27]) {
      at(box(0.24, 0.04, 0.03), MAT.clothWhite(), nx, plinthH + 1.02, frontZ + 0.145);
    }
  }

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
