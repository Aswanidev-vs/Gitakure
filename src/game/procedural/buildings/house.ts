import * as THREE from 'three';
import { MAT } from '../materials';
import { box, contactPatchMesh, footprintPatchRadius, taperedCylinder, type BoxOptions } from '../geometry';
import { Rng } from '@/utils/rng';
import { mergeParts, type Part } from './mergeParts';
import { curvedRoof, gablePanel } from './roofSurface';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveAssembly } from './eave';
import { tintParts } from '../instanceTint';

export interface HouseParams {
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  roofOverhang: number;
  style: 'japanese' | 'kerala';
  hasSecondFloor?: boolean;
  seed: number;
  /** Names the house inside its hamlet's two-roof-material cap. */
  regionKey?: string;
  hamletKey?: string;
  /** World seed and placement, so the instance tint is keyed on the same
   *  (worldSeed, x, z) a return visit will hash to. */
  worldSeed?: number;
  x?: number;
  z?: number;
}

export const DEFAULT_HOUSE: HouseParams = {
  width: 5.5,
  depth: 4.4,
  // §7 silhouette: a house is 3.2-4.5 m to the ridge, counted from the plinth
  // top (0.36) through the wall and the roof rise, so the 5-7 m band stays the
  // palms' and the bamboo's alone.
  wallHeight: 2.5,
  roofHeight: 1.5,
  roofOverhang: 0.7,
  style: 'japanese',
  hasSecondFloor: false,
  seed: 9,
};

/**
 * Countryside house generator ("Nalukettu-Machiya" fusion residence): swept
 * tiled roof, glowing shoji lattice, teak engawa, laterite plinth.
 *
 * Authored as a flat list of parts and merged per material at the end. Adding
 * pieces one mesh at a time cost ~200 draw calls per house, which was the
 * dominant cost in the village.
 */
export function createHouse(p: Partial<HouseParams> = {}): THREE.Group {
  const params = { ...DEFAULT_HOUSE, ...p };
  const g = new THREE.Group();
  const { width: w, depth: d, wallHeight: wh, roofOverhang: ov } = params;
  const rng = new Rng(params.seed);

  const baseTop = 0.36;
  const wallTop = baseTop + wh;
  const verandaDepth = 1.38 * rng.range(0.92, 1.14);
  const verandaTop = 0.48;

  const kerala = params.style === 'kerala';
  const kit = roofKit(roofKindForBuilding(params.regionKey ?? `house-${params.seed}`, params.hamletKey ?? 'gitakure'));
  // The roof material the whole house wears: the grammar's deck for the main
  // slope, the crest and the upper tier, so no roof is ever hand-assigned.
  const roofMat = kit.deck;
  const plinthMat = kerala ? MAT.laterite() : MAT.stoneDark();
  const wallMat = kerala ? MAT.ochreWash() : MAT.limePlaster();
  const timber = MAT.woodDark();
  const plank = MAT.woodPlank();
  const glow = MAT.shojiGlow();
  const brass = MAT.brass();

  const parts: Part[] = [];
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position?: readonly [number, number, number],
    rotation?: readonly [number, number, number],
  ) => {
    parts.push({ geometry, material, position, rotation });
  };
  const slab = (
    bw: number,
    bh: number,
    bd: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
    options?: BoxOptions,
  ) => add(box(bw, bh, bd, options), material, [x, y, z], rotation);
  // Every wall, plinth and pier takes the baked ground darkening.
  const grounded: BoxOptions = { groundShade: true };

  const frontZ = d / 2;
  const backZ = -d / 2;
  const sideX = w / 2;

  // Plinth and foundation
  slab(w + 0.65, baseTop, d + 0.65, plinthMat, 0, 0, 0, undefined, grounded);
  slab(w + 0.3, 0.12, d + 0.3, plinthMat, 0, baseTop - 0.02, 0);

  // Engawa veranda, edge beam and steps
  const verandaZ = frontZ + verandaDepth / 2;
  slab(w + 0.85, 0.16, verandaDepth, plank, 0, 0.32, verandaZ);
  slab(w + 0.85, 0.18, 0.1, timber, 0, 0.14, verandaZ + verandaDepth / 2);
  const stepX = -0.4;
  slab(1.9, 0.15, 0.55, plinthMat, stepX, 0, frontZ + verandaDepth + 0.19);
  slab(1.7, 0.15, 0.4, plinthMat, stepX, 0.15, frontZ + verandaDepth - 0.02);
  for (const sx of [-1, 1]) {
    add(taperedCylinder(0.07, 0.06, 0.32, 6), timber, [sx * 1.0, verandaTop, verandaZ + verandaDepth / 2 - 0.12]);
  }
  for (let s = 0; s < 3; s++) {
    add(
      new THREE.CylinderGeometry(0.32, 0.35, 0.09, 7),
      plinthMat,
      [stepX + (s % 2 === 0 ? -0.15 : 0.15), 0.045, frontZ + verandaDepth + 0.85 + s * 0.65],
    );
  }

  // Kerala charupadi bench; the Japanese side gets the indigo noren instead
  if (kerala) {
    const benchW = Math.min(2.1, w * 0.38);
    const benchX = w * 0.25;
    for (const sx of [-1, 1]) {
      slab(0.09, 0.32, 0.42, timber, benchX + sx * (benchW / 2 - 0.12), verandaTop, frontZ + verandaDepth - 0.38);
    }
    slab(benchW, 0.08, 0.44, plank, benchX, verandaTop + 0.3, frontZ + verandaDepth - 0.4);
    add(box(benchW, 0.48, 0.07), timber, [benchX, verandaTop + 0.36, frontZ + verandaDepth - 0.18], [0.22, 0, 0]);

    // Jali screens and veranda railing
    for (const sx of [1, -1]) {
      slab(0.05, 1.1, 1.5, timber, sx * (sideX + 0.06), baseTop + 1.0, 0);
      for (let i = -2; i <= 2; i++) {
        slab(0.07, 1.0, 0.05, plank, sx * (sideX + 0.09), baseTop + 1.05, i * 0.28);
      }
      slab(0.07, 0.05, 1.4, plank, sx * (sideX + 0.09), baseTop + 1.52, 0);
    }
    for (let i = 0; i < 5; i++) {
      slab(0.09, 0.72, 0.09, timber, -w / 2 + (i / 4) * w, verandaTop, frontZ + verandaDepth - 0.1);
    }
    slab(w + 0.1, 0.09, 0.09, timber, 0, verandaTop + 0.7, frontZ + verandaDepth - 0.1);
  }

  // Sacred thulasi planter pedestal beside the steps
  const planterX = -w / 2 - 0.42;
  const planterZ = frontZ + verandaDepth * 0.5;
  slab(0.55, 0.42, 0.55, plinthMat, planterX, 0, planterZ);
  add(new THREE.ConeGeometry(0.24, 0.38, 6), MAT.leafLight(), [planterX, 0.42, planterZ]);

  // Ground walls with a real post-and-beam frame rather than a single box
  slab(w, wh, d, wallMat, 0, baseTop, 0, undefined, grounded);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(taperedCylinder(0.12, 0.12, wh + baseTop, 6), timber, [(sx * w) / 2, 0, (sz * d) / 2]);
    }
  }
  for (const z of [frontZ + 0.045, backZ - 0.045]) {
    slab(w + 0.3, 0.13, 0.09, timber, 0, baseTop + 0.05, z);
    slab(w + 0.3, 0.15, 0.09, timber, 0, wallTop - 0.15, z);
    for (const x of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) {
      slab(0.12, wh - 0.15, 0.075, timber, x, baseTop + 0.08, z);
    }
  }
  for (const x of [sideX + 0.045, -sideX - 0.045]) {
    slab(0.075, 0.13, d + 0.3, timber, x, baseTop + 0.05, 0);
    slab(0.075, 0.15, d + 0.3, timber, x, wallTop - 0.15, 0);
    for (const z of [-d / 2 + 0.12, 0, d / 2 - 0.12]) {
      slab(0.075, wh - 0.15, 0.12, timber, x, baseTop + 0.08, z);
    }
  }

  // Openings: shoji door, window, side windows, all with kumiko lattices
  const doorX = -0.6;
  const doorZ = frontZ + 0.04;
  slab(1.2, 2.0, 0.08, timber, doorX, verandaTop, doorZ);
  slab(1.0, 1.82, 0.06, glow, doorX, verandaTop + 0.08, doorZ + 0.015);
  for (const bx of [-1.05, -0.6, -0.15]) {
    slab(0.035, 1.78, 0.03, timber, bx, verandaTop + 0.1, doorZ + 0.06);
  }
  for (const by of [verandaTop + 0.55, verandaTop + 1.0, verandaTop + 1.45]) {
    slab(1.0, 0.035, 0.03, timber, doorX, by, doorZ + 0.06);
  }

  const winX = 1.4;
  slab(1.4, 1.0, 0.08, timber, winX, baseTop + 1.05, doorZ);
  slab(1.2, 0.82, 0.06, glow, winX, baseTop + 1.14, doorZ + 0.015);
  for (const bx of [1.05, 1.4, 1.75]) {
    slab(0.03, 0.82, 0.03, timber, bx, baseTop + 1.14, doorZ + 0.06);
  }
  slab(1.18, 0.035, 0.03, timber, winX, baseTop + 1.54, doorZ + 0.06);

  for (const sx of [1, -1]) {
    slab(0.08, 0.9, 1.2, glow, sx * (sideX + 0.04), baseTop + 1.1, 0);
    for (const bz of [-0.4, 0, 0.4]) {
      slab(0.03, 0.85, 0.03, timber, sx * (sideX + 0.09), baseTop + 1.12, bz);
    }
    slab(0.03, 0.035, 1.14, timber, sx * (sideX + 0.09), baseTop + 1.54, 0);
  }

  if (!kerala) {
    for (const sx of [-1, 1]) {
      slab(0.46, 0.62, 0.04, MAT.noren(), doorX + sx * 0.26, verandaTop + 1.4, doorZ + 0.08);
    }
  }

  // Warm interior spill light onto the veranda
  const interiorLight = new THREE.PointLight(0xff8822, 8, 6, 2);
  interiorLight.position.set(0, 1.8, frontZ + 0.8);
  g.add(interiorLight);

  // Carved eave brackets
  const bracketMat = kerala ? MAT.laterite() : timber;
  for (const sz of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const bx = -w / 2 + (i / 6) * w;
      add(box(0.16, 0.42, 0.16), bracketMat, [bx, wallTop - 0.25, sz * (frontZ + ov * 0.35)], [sz * 0.45, 0, 0]);
      slab(0.34, 0.1, 0.34, timber, bx, wallTop - 0.3, sz * (frontZ + ov * 0.22));
    }
  }

  // Roof: one curved slab, one merged course layer, and the shared eave — a
  // laterite fascia, exposed rafter tails and a 0.12-0.18 m corner lift.
  const run = d / 2 + ov;
  const flare = kerala ? rng.range(0.3, 0.42) : rng.range(0.18, 0.29);
  const segments = rng.int(7, 9);
  const courses = rng.int(5, 7);

  const roof = (roofWidth: number, roofRun: number, rise: number, baseY: number, ridgeLength: number, overhang: number, seed: number) => {
    const built = curvedRoof({
      width: roofWidth,
      run: roofRun,
      rise,
      flare,
      thickness: 0.16,
      segments,
      courses,
    });
    add(built.deck, kit.deck, [0, baseY, 0]);
    for (const course of built.courses) add(course, kit.course, [0, baseY, 0]);
    slab(ridgeLength, 0.22, 0.36, kit.ridge, 0, baseY + rise - 0.06, 0);
    const eaveY = baseY + flare - 0.16;
    for (const part of eaveAssembly({ width: roofWidth, run: roofRun, eaveY, overhang, seed })) parts.push(part);
  };

  const roofBaseY = wallTop - 0.05;
  roof(w + ov * 2, run, params.roofHeight, roofBaseY, w + ov * 2.1, ov, params.seed + 31);

  // Gable ends with a carved pendant
  for (const sx of [-1, 1]) {
    add(gablePanel(run, params.roofHeight, 0.16), plank, [sx * (w / 2 + 0.02), wallTop, 0]);
    if (rng.chance(0.75)) {
      slab(0.12, 0.36, 0.22, brass, sx * (w / 2 + ov * 0.75), wallTop + params.roofHeight - 0.38, 0);
    }
  }

  // Ridge crest: terracotta comb for Kerala, brass finials for Japan
  if (kerala) {
    slab(w + ov * 1.6, 0.18, 0.12, roofMat, 0, wallTop + params.roofHeight + 0.12, 0);
    for (const sx of [-1, 1]) {
      add(new THREE.ConeGeometry(0.16, 0.4, 4), roofMat, [sx * (w / 2 + ov * 0.8), wallTop + params.roofHeight + 0.2, 0]);
    }
  } else {
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.13, 6, 6), brass, [sx * (w / 2 + ov * 0.8), wallTop + params.roofHeight + 0.14, 0]);
    }
  }

  // Furin wind-chime under the front eave
  const furinX = -w / 2 - ov * 0.4;
  const furinZ = frontZ + ov * 0.75;
  add(new THREE.SphereGeometry(0.11, 8, 8), brass, [furinX, wallTop - 0.16, furinZ]);
  slab(0.05, 0.24, 0.015, brass, furinX, wallTop - 0.5, furinZ);

  if (params.hasSecondFloor) {
    const sW = w * 0.65;
    const sD = d * 0.65;
    const sH = 1.8;
    const balconyY = wallTop + params.roofHeight * 0.52;

    slab(sW, sH, sD, plank, 0, balconyY, 0);
    slab(1.0, 0.7, 0.08, glow, 0, balconyY + 0.55, sD / 2 + 0.04);
    for (const sx of [1, -1]) {
      slab(0.06, 0.6, 0.9, glow, sx * (sW / 2 + 0.03), balconyY + 0.55, 0);
    }

    slab(sW + 1.0, 0.14, 0.8, plank, 0, balconyY, sD / 2 + 0.42);
    for (let i = 0; i < 6; i++) {
      slab(0.08, 0.72, 0.08, timber, -(sW + 0.8) / 2 + (i / 5) * (sW + 0.8), balconyY + 0.14, sD / 2 + 0.78);
    }
    slab(sW + 1.0, 0.09, 0.1, timber, 0, balconyY + 0.86, sD / 2 + 0.78);

    const uRh = 1.5;
    const uOv = 0.5;
    const upperTop = balconyY + sH;
    const upper = curvedRoof({
      width: sW + uOv * 2,
      run: sD / 2 + uOv,
      rise: uRh,
      flare,
      thickness: 0.14,
      segments,
      courses: Math.max(3, courses - 2),
    });
    add(upper.deck, roofMat, [0, upperTop - 0.05, 0]);
    for (const course of upper.courses) add(course, kit.course, [0, upperTop - 0.05, 0]);
    slab(sW + uOv * 2.1, 0.16, 0.28, timber, 0, upperTop - 0.08 + uRh, 0);
  }

  // §7 colour variation: hue ±6°, value ±7% and the timber/laterite weathering
  // tint, keyed on (worldSeed, x, z, part index). Applied before the merge so
  // each material still collapses to one draw call.
  tintParts(parts, {
    worldSeed: params.worldSeed ?? 0,
    x: params.x ?? (params.seed % 97) - 48,
    z: params.z ?? ((params.seed * 7) % 89) - 44,
  });

  for (const mesh of mergeParts(parts, 'house')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(w + 0.65, d + 0.65, 1.08)));
  return g;
}
