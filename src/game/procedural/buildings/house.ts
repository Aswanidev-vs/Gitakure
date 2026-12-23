import * as THREE from 'three';
import { MAT } from '../materials';
import { box, contactPatchMesh, footprintPatchRadius, taperedCylinder, type BoxOptions } from '../geometry';
import { Rng } from '@/utils/rng';
import { mergeParts, type Part } from './mergeParts';
import { curvedRoof, gablePanel, skirtRoof } from './roofSurface';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveAssembly, orientedBoxPart } from './eave';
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
  /** 'hero' layers extra close-range detail (denser roof sampling, deeper
   *  shoji lattice, braces, nosings, plinth weathering) for the houses the
   *  player stands next to; 'standard' (default) is the authored cost. Hero
   *  extras never draw from the seeded rng or move the silhouette. */
  detail?: 'standard' | 'hero';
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
 * Subtle roof weathering written into vertex colour: tile edges near the eave
 * pick up mossy/rain streaking, the ridge stays sun-bleached, and a seeded
 * per-vertex jitter breaks up the repeat. `tintParts` multiplies its instance
 * variation on top, so everything still merges per shared material.
 */
function bakeRoofWear(geometry: THREE.BufferGeometry, seed: number, lowY: number, highY: number): void {
  const position = geometry.getAttribute('position');
  if (!position) return;
  const colors = new Float32Array(position.count * 3);
  const span = Math.max(0.001, highY - lowY);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const t = THREE.MathUtils.clamp((y - lowY) / span, 0, 1); // 0 eave, 1 ridge
    const n = Math.sin(i * 12.9898 + seed * 4.1414 + x * 1.7 + z * 2.3) * 43758.5453;
    const jitter = 0.94 + (n - Math.floor(n)) * 0.08;
    // Eave edges are a little darker and cooler (rain/moss), ridge warmer.
    const shade = (0.8 + 0.2 * t) * jitter;
    const moss = (1 - t) * (1 - t) * 0.06;
    colors[i * 3] = shade * (1 - moss);
    colors[i * 3 + 1] = shade * (1 - moss * 0.25);
    colors[i * 3 + 2] = shade * (1 - moss * 0.5);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

/**
 * Hero plinth weathering: multiplies a ground-darkening gradient into the
 * part's existing vertex colours (or creates them), so stone courses read as
 * damp at the foot and dry at the water-table without a texture. Seeded hash
 * jitter only — no rng draws, so standard geometry is untouched.
 */
function bakePlinthWear(geometry: THREE.BufferGeometry, seed: number): void {
  const position = geometry.getAttribute('position');
  if (!position) return;
  const existing = geometry.getAttribute('color');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp(position.getY(i) / 0.36, 0, 1);
    const n = Math.sin(i * 7.233 + seed * 3.7 + position.getX(i) * 5.1) * 43758.5453;
    const jitter = 0.94 + (n - Math.floor(n)) * 0.09;
    const shade = (0.72 + 0.28 * t) * jitter;
    const moss = (1 - t) * 0.1;
    const r = existing ? existing.getX(i) : 1;
    const g = existing ? existing.getY(i) : 1;
    const b = existing ? existing.getZ(i) : 1;
    colors[i * 3] = r * shade * (1 - moss);
    colors[i * 3 + 1] = g * shade * (1 - moss * 0.3);
    colors[i * 3 + 2] = b * shade * (1 - moss * 0.55);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

/**
 * Countryside house generator ("Nalukettu-Machiya" fusion residence): layered
 * swept tiled roof with tile ridges and a curved veranda skirt, glowing shoji
 * lattice windows, teak engawa, carved brackets, laterite/stone plinth,
 * noren, hanging paper lanterns and a stepped entrance.
 *
 * Authored as a flat list of parts and merged per material at the end. Adding
 * pieces one mesh at a time cost ~200 draw calls per house, which was the
 * dominant cost in the village.
 */
export function createHouse(p: Partial<HouseParams> = {}): THREE.Group {
  const params = { ...DEFAULT_HOUSE, ...p };
  const hero = params.detail === 'hero';
  const g = new THREE.Group();
  const { width: w, depth: d, wallHeight: wh, roofOverhang: ov } = params;
  const rng = new Rng(params.seed);

  const baseTop = 0.36;
  const wallTop = baseTop + wh;
  // Keep this the first rng draw: VillageGenerator reserves VERANDA_REACH.
  const verandaDepth = 1.38 * rng.range(0.92, 1.14);
  const verandaTop = 0.48;

  const kerala = params.style === 'kerala';
  const kit = roofKit(roofKindForBuilding(params.regionKey ?? `house-${params.seed}`, params.hamletKey ?? 'gitakure'));
  // The roof material the whole house wears: the grammar's deck for the main
  // slope, the crest and the upper tier, so no roof is ever hand-assigned.
  const roofMat = kit.deck;
  const plinthMat = kerala ? MAT.laterite() : MAT.stoneDark();
  const trimStone = kerala ? MAT.lateriteDark() : MAT.stone();
  const wallMat = kerala ? MAT.ochreWash() : MAT.limePlaster();
  const timber = MAT.woodDark();
  const plank = MAT.woodPlank();
  const glow = MAT.shojiGlow();
  const brass = MAT.brass();
  const fascia = MAT.fascia();
  const rafter = MAT.rafter();
  const rope = MAT.rope();
  const clay = MAT.clayPot();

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

  // --- Stone plinth and foundation -----------------------------------------
  slab(w + 0.65, baseTop, d + 0.65, plinthMat, 0, 0, 0, undefined, grounded);
  slab(w + 0.3, 0.12, d + 0.3, plinthMat, 0, baseTop - 0.02, 0);
  // Projecting water-table course and corner foundation stones.
  slab(w + 0.74, 0.07, d + 0.74, trimStone, 0, 0.13, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      slab(0.44, 0.2, 0.44, trimStone, sx * (w / 2 + 0.24), 0.16, sz * (d / 2 + 0.24), undefined, grounded);
      slab(0.32, 0.16, 0.32, plinthMat, sx * (w / 2 + 0.42), 0.04, sz * (d / 2 + 0.42), undefined, grounded);
    }
  }
  // Cooling joints along the plinth face so the base reads as masonry courses.
  for (const bx of [-w / 4, 0, w / 4]) {
    slab(0.035, 0.2, 0.02, timber, bx, 0.02, frontZ + 0.335);
    slab(0.035, 0.2, 0.02, timber, bx, 0.02, backZ - 0.335);
  }

  // --- Engawa veranda, edge beam, plank seams and steps ---------------------
  const verandaZ = frontZ + verandaDepth / 2;
  slab(w + 0.85, 0.16, verandaDepth, plank, 0, 0.32, verandaZ);
  slab(w + 0.85, 0.18, 0.1, timber, 0, 0.14, verandaZ + verandaDepth / 2);
  for (let i = 0; i < 7; i++) {
    const sx = -w / 2 + 0.45 + (i / 6) * (w - 0.9);
    slab(0.03, 0.014, verandaDepth - 0.14, timber, sx, 0.478, verandaZ);
  }
  const stepX = -0.4;
  slab(1.9, 0.15, 0.55, plinthMat, stepX, 0, frontZ + verandaDepth + 0.19, undefined, grounded);
  slab(1.7, 0.15, 0.4, plinthMat, stepX, 0.15, frontZ + verandaDepth - 0.02);
  // Stone cheek blocks flanking the lower step.
  for (const sx of [-1, 1]) {
    slab(0.18, 0.19, 0.5, trimStone, stepX + sx * 1.06, 0, frontZ + verandaDepth + 0.2, undefined, grounded);
  }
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
      // Carved laterite jali jambs top and bottom.
      slab(0.11, 0.1, 1.6, MAT.laterite(), sx * (sideX + 0.08), baseTop + 0.88, 0);
      slab(0.11, 0.1, 1.6, MAT.laterite(), sx * (sideX + 0.08), baseTop + 2.08, 0);
    }
    for (let i = 0; i < 5; i++) {
      slab(0.09, 0.72, 0.09, timber, -w / 2 + (i / 4) * w, verandaTop, frontZ + verandaDepth - 0.1);
    }
    slab(w + 0.1, 0.09, 0.09, timber, 0, verandaTop + 0.7, frontZ + verandaDepth - 0.1);
  }

  // Sacred thulasi planter pedestal beside the steps
  const planterX = -w / 2 - 0.42;
  const planterZ = frontZ + verandaDepth * 0.5;
  slab(0.55, 0.42, 0.55, plinthMat, planterX, 0, planterZ, undefined, grounded);
  slab(0.63, 0.08, 0.63, trimStone, planterX, 0.42, planterZ);
  add(new THREE.ConeGeometry(0.24, 0.38, 6), MAT.leafLight(), [planterX, 0.42, planterZ]);
  add(new THREE.ConeGeometry(0.15, 0.3, 5), MAT.leafMid(), [planterX + 0.13, 0.44, planterZ - 0.08]);

  // --- Ground walls with a real post-and-beam frame -------------------------
  slab(w, wh, d, wallMat, 0, baseTop, 0, undefined, grounded);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(taperedCylinder(0.12, 0.12, wh + baseTop, 6), timber, [(sx * w) / 2, 0, (sz * d) / 2]);
    }
  }
  for (const z of [frontZ + 0.045, backZ - 0.045]) {
    slab(w + 0.3, 0.13, 0.09, timber, 0, baseTop + 0.05, z);
    slab(w + 0.3, 0.15, 0.09, timber, 0, wallTop - 0.15, z);
    // Waist rail (nageshi) tying the posts together.
    slab(w + 0.18, 0.08, 0.08, timber, 0, baseTop + 1.08, z * 1.04);
    for (const x of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) {
      slab(0.12, wh - 0.15, 0.075, timber, x, baseTop + 0.08, z);
    }
  }
  for (const x of [sideX + 0.045, -sideX - 0.045]) {
    slab(0.075, 0.13, d + 0.3, timber, x, baseTop + 0.05, 0);
    slab(0.075, 0.15, d + 0.3, timber, x, wallTop - 0.15, 0);
    slab(0.065, 0.08, d + 0.18, timber, x * 1.04, baseTop + 1.08, 0);
    for (const z of [-d / 2 + 0.12, 0, d / 2 - 0.12]) {
      slab(0.075, wh - 0.15, 0.12, timber, x, baseTop + 0.08, z);
    }
  }

  // --- Openings: shoji door, front window, side windows with kumiko ---------
  const doorX = -0.6;
  const doorZ = frontZ + 0.04;
  slab(1.2, 2.0, 0.08, timber, doorX, verandaTop, doorZ);
  slab(1.36, 0.12, 0.14, timber, doorX, verandaTop + 1.96, doorZ);
  slab(0.1, 2.05, 0.14, timber, doorX - 0.63, verandaTop, doorZ);
  slab(0.1, 2.05, 0.14, timber, doorX + 0.63, verandaTop, doorZ);
  slab(1.0, 1.82, 0.06, glow, doorX, verandaTop + 0.08, doorZ + 0.015);
  for (const bx of [-1.05, -0.83, -0.6, -0.38, -0.15]) {
    slab(0.035, 1.78, 0.03, timber, bx, verandaTop + 0.1, doorZ + 0.06);
  }
  for (const by of [verandaTop + 0.48, verandaTop + 0.86, verandaTop + 1.24, verandaTop + 1.62]) {
    slab(1.0, 0.035, 0.03, timber, doorX, by, doorZ + 0.06);
  }

  const winX = 1.4;
  slab(1.4, 1.0, 0.08, timber, winX, baseTop + 1.05, doorZ);
  slab(1.2, 0.82, 0.06, glow, winX, baseTop + 1.14, doorZ + 0.015);
  for (const bx of [1.05, 1.225, 1.4, 1.575, 1.75]) {
    slab(0.03, 0.82, 0.03, timber, bx, baseTop + 1.14, doorZ + 0.06);
  }
  for (const by of [baseTop + 1.34, baseTop + 1.74]) {
    slab(1.18, 0.035, 0.03, timber, winX, by, doorZ + 0.06);
  }
  // Window flower box with leaves and blossoms.
  slab(1.35, 0.16, 0.24, plank, winX, baseTop + 0.86, doorZ + 0.16);
  slab(1.2, 0.03, 0.16, MAT.dirt(), winX, baseTop + 1.01, doorZ + 0.17);
  for (let i = 0; i < 6; i++) {
    const fx = winX - 0.5 + (i / 5) * 1.0;
    add(new THREE.ConeGeometry(0.06, 0.16 + (i % 2) * 0.04, 4), i % 2 === 0 ? MAT.leafLight() : MAT.leafMid(), [fx, baseTop + 1.02, doorZ + 0.18]);
    const flowerMat = i % 3 === 0 ? MAT.flowerPink() : i % 3 === 1 ? MAT.flowerYellow() : MAT.flowerWhite();
    add(new THREE.SphereGeometry(0.055, 5, 4), flowerMat, [fx + (i % 2 === 0 ? 0.04 : -0.04), baseTop + 1.19, doorZ + 0.21]);
  }

  for (const sx of [1, -1]) {
    slab(0.08, 0.9, 1.2, glow, sx * (sideX + 0.04), baseTop + 1.1, 0);
    slab(0.1, 1.04, 1.36, timber, sx * (sideX + 0.01), baseTop + 1.02, 0);
    slab(0.08, 0.84, 1.22, glow, sx * (sideX + 0.07), baseTop + 1.12, 0);
    for (const bz of [-0.4, -0.2, 0, 0.2, 0.4]) {
      slab(0.03, 0.8, 0.03, timber, sx * (sideX + 0.12), baseTop + 1.14, bz);
    }
    for (const by of [baseTop + 1.42, baseTop + 1.74]) {
      slab(0.03, 0.035, 1.14, timber, sx * (sideX + 0.12), by, 0);
    }
  }

  if (!kerala) {
    // Three-panel indigo noren on a bamboo rod.
    slab(1.12, 0.045, 0.045, timber, doorX, verandaTop + 1.99, doorZ + 0.1);
    for (const nx of [doorX - 0.37, doorX, doorX + 0.37]) {
      slab(0.33, 0.62, 0.04, MAT.noren(), nx, verandaTop + 1.37, doorZ + 0.095);
    }
  } else {
    // Kerala cloth toran: a short white valance with brass bells.
    slab(1.1, 0.04, 0.04, timber, doorX, verandaTop + 2.0, doorZ + 0.1);
    for (let i = 0; i < 5; i++) {
      slab(0.16, 0.2, 0.025, MAT.clothWhite(), doorX - 0.42 + i * 0.21, verandaTop + 1.8, doorZ + 0.1);
    }
  }

  // Warm interior spill light onto the veranda
  const interiorLight = new THREE.PointLight(0xff8822, 8, 6, 2);
  interiorLight.position.set(0, 1.8, frontZ + 0.8);
  g.add(interiorLight);

  // --- Carved eave brackets -------------------------------------------------
  const bracketMat = kerala ? MAT.laterite() : timber;
  for (const sz of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const bx = -w / 2 + (i / 6) * w;
      add(box(0.16, 0.42, 0.16), bracketMat, [bx, wallTop - 0.25, sz * (frontZ + ov * 0.35)], [sz * 0.45, 0, 0]);
      slab(0.34, 0.1, 0.34, timber, bx, wallTop - 0.3, sz * (frontZ + ov * 0.22));
    }
  }

  // --- Main roof: curved slab, raised courses, tile ridges and shared eave ---
  const run = d / 2 + ov;
  const flare = kerala ? rng.range(0.3, 0.42) : rng.range(0.18, 0.29);
  // Hero roofs sample the same curve and wear the same courses envelope with
  // denser segments / two extra courses — a smoother read up close, no extra
  // rng draws and no silhouette change.
  const segments = rng.int(7, 9) + (hero ? 3 : 0);
  const courses = rng.int(5, 7) + (hero ? 2 : 0);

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
    bakeRoofWear(built.deck, seed + 3, flare - 0.16, rise);
    add(built.deck, kit.deck, [0, baseY, 0]);
    for (let i = 0; i < built.courses.length; i++) {
      const course = built.courses[i]!;
      bakeRoofWear(course, seed + i * 13, flare - 0.05, rise + 0.05);
      add(course, kit.course, [0, baseY, 0]);
    }
    // Ridge cap plus a run of rounded ridge tiles and end onigawara blocks.
    slab(ridgeLength, 0.14, 0.32, kit.ridge, 0, baseY + rise - 0.03, 0);
    const tileCount = Math.max(4, Math.round(ridgeLength / 0.72));
    for (let i = 0; i < tileCount; i++) {
      const tx = -ridgeLength / 2 + 0.3 + (i / Math.max(1, tileCount - 1)) * (ridgeLength - 0.6);
      const tile = new THREE.CylinderGeometry(0.062, 0.062, 0.3, hero ? 10 : 6);
      tile.rotateZ(Math.PI / 2);
      add(tile, kit.ridge, [tx, baseY + rise + 0.11, 0]);
    }
    for (const sx of [-1, 1]) {
      slab(0.2, 0.17, 0.4, kit.ridge, sx * (ridgeLength / 2 - 0.02), baseY + rise - 0.02, 0);
    }
    const eaveY = baseY + flare - 0.16;
    for (const part of eaveAssembly({ width: roofWidth, run: roofRun, eaveY, overhang, seed, rafterBonus: hero ? 4 : 0 })) parts.push(part);
  };

  const roofBaseY = wallTop - 0.05;
  roof(w + ov * 2, run, params.roofHeight, roofBaseY, w + ov * 2.1, ov, params.seed + 31);

  // Gable ends with a carved pendant and sloped bargeboards.
  for (const sx of [-1, 1]) {
    add(gablePanel(run, params.roofHeight, 0.16), plank, [sx * (w / 2 + 0.02), wallTop, 0]);
    const gableX = sx * (w / 2 + ov * 0.92);
    for (const sz of [-1, 1]) {
      parts.push(
        orientedBoxPart(
          [gableX, wallTop + flare - 0.04, sz * (frontZ + ov)],
          [gableX, wallTop + params.roofHeight - 0.06, sz * 0.06],
          0.09,
          0.14,
          fascia,
        ),
      );
    }
    if (rng.chance(0.75)) {
      slab(0.12, 0.34, 0.22, brass, sx * (w / 2 + ov * 0.75), wallTop + params.roofHeight - 0.4, 0);
    }
  }

  // Ridge crest: terracotta comb for Kerala, brass finials for Japan
  const ridgeTop = roofBaseY + params.roofHeight;
  if (kerala) {
    slab(w + ov * 1.6, 0.1, 0.12, MAT.roofRidge(), 0, ridgeTop + 0.11, 0);
    for (const sx of [-1, 1]) {
      add(new THREE.ConeGeometry(0.14, 0.2, 4), MAT.roofRidge(), [sx * (w / 2 + ov * 0.8), ridgeTop + 0.2, 0]);
    }
  } else {
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.085, 6, 6), brass, [sx * (w / 2 + ov * 0.8), ridgeTop + 0.06, 0]);
    }
  }

  // Furin wind-chime under the front eave
  const furinX = -w / 2 - ov * 0.4;
  const furinZ = frontZ + ov * 0.75;
  add(new THREE.SphereGeometry(0.11, 8, 8), brass, [furinX, wallTop - 0.16, furinZ]);
  slab(0.05, 0.24, 0.015, brass, furinX, wallTop - 0.5, furinZ);

  // --- Veranda hisashi: curved skirt roof, fascia, rafters and posts ---------
  const skirtRun = verandaDepth + 0.52;
  const skirtWidth = w + ov * 1.25;
  const skirtBaseY = wallTop - 0.66;
  const skirtFlare = 0.12;
  const skirt = skirtRoof({
    width: skirtWidth,
    run: skirtRun,
    rise: 0.36,
    flare: skirtFlare,
    thickness: 0.1,
    segments: hero ? 8 : 5,
    courses: hero ? 6 : 4,
  });
  const skirtZ = frontZ - 0.04;
  bakeRoofWear(skirt.deck, params.seed + 71, -0.1, 0.4);
  add(skirt.deck, kit.deck, [0, skirtBaseY, skirtZ]);
  for (let i = 0; i < skirt.courses.length; i++) {
    bakeRoofWear(skirt.courses[i]!, params.seed + 79 + i * 11, -0.1, 0.42);
    add(skirt.courses[i]!, kit.course, [0, skirtBaseY, skirtZ]);
  }
  const skirtEaveZ = skirtZ + skirtRun;
  slab(skirtWidth + 0.08, 0.09, 0.07, fascia, 0, skirtBaseY + skirtFlare - 0.1, skirtEaveZ);
  const skirtRafterY = skirtBaseY + skirtFlare - 0.18;
  for (let i = 0; i < 7; i++) {
    const rx = -skirtWidth / 2 + 0.55 + (i / 6) * (skirtWidth - 1.1);
    slab(0.055, 0.075, 0.52, rafter, rx, skirtRafterY, skirtEaveZ - 0.28);
  }
  // Veranda posts carrying the skirt eave at both ends, on stone footings.
  for (const sx of [-1, 1]) {
    const px = sx * (w / 2 + 0.12);
    const pz = verandaZ + verandaDepth / 2 - 0.28;
    const postH = skirtBaseY - 0.06 - verandaTop;
    slab(0.11, postH, 0.11, timber, px, verandaTop, pz);
    slab(0.22, 0.08, 0.22, plinthMat, px, verandaTop, pz);
    slab(0.2, 0.07, 0.2, brass, px, verandaTop + postH - 0.07, pz);
    // Short diagonal knee brace from post to eave beam.
    parts.push(
      orientedBoxPart(
        [px, skirtBaseY - 0.32, pz + 0.03],
        [px, skirtBaseY - 0.08, pz + 0.34],
        0.06,
        0.07,
        timber,
      ),
    );
  }
  // Mid veranda post for wide frontages.
  if (w >= 8) {
    const px = w * 0.28;
    const pz = verandaZ + verandaDepth / 2 - 0.28;
    slab(0.09, skirtBaseY - 0.06 - verandaTop, 0.09, timber, px, verandaTop, pz);
  }

  // --- Hanging paper lanterns under the veranda eave -------------------------
  const lanternSpots: Array<[number, number]> = [
    [doorX - 0.98, frontZ + skirtRun - 0.38],
    [doorX + 1.3, frontZ + skirtRun - 0.38],
  ];
  for (let li = 0; li < lanternSpots.length; li++) {
    const [lx, lz] = lanternSpots[li]!;
    const topY = skirtBaseY + skirtFlare - 0.14;
    const cordLen = 0.16;
    slab(0.022, cordLen, 0.022, rope, lx, topY - cordLen, lz);
    add(new THREE.CylinderGeometry(0.095, 0.1, 0.04, 8), timber, [lx, topY - cordLen - 0.02, lz]);
    add(new THREE.CylinderGeometry(0.088, 0.088, 0.24, 8), glow, [lx, topY - cordLen - 0.17, lz]);
    add(new THREE.CylinderGeometry(0.1, 0.09, 0.04, 8), timber, [lx, topY - cordLen - 0.31, lz]);
    add(new THREE.CylinderGeometry(0.022, 0.018, 0.12, 5), li % 2 === 0 ? clay : MAT.vermillion(), [lx, topY - cordLen - 0.39, lz]);
    add(new THREE.TorusGeometry(0.05, 0.014, 4, 8), brass, [lx, topY - cordLen + 0.015, lz], [Math.PI / 2, 0, 0]);
  }

  // --- Optional second storey: timber-framed upper room and tiled cap --------
  if (params.hasSecondFloor) {
    const sW = w * 0.65;
    const sD = d * 0.65;
    const sH = 1.42;
    const balconyY = wallTop + 0.24;

    slab(sW, sH, sD, wallMat, 0, balconyY, 0);
    // Upper timber framing.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        slab(0.1, sH, 0.1, timber, sx * sW / 2, balconyY, sz * sD / 2);
      }
      slab(0.08, 0.09, sD + 0.06, timber, sx * sW / 2, balconyY + sH - 0.1, 0);
    }
    slab(sW + 0.06, 0.09, 0.08, timber, 0, balconyY + 0.02, sD / 2);
    slab(sW + 0.06, 0.09, 0.08, timber, 0, balconyY + sH - 0.1, sD / 2);
    slab(1.0, 0.7, 0.08, glow, 0, balconyY + 0.55, sD / 2 + 0.04);
    slab(0.85, 0.58, 0.05, glow, 0, balconyY + 0.62, sD / 2 + 0.05);
    for (const bx of [-0.32, 0, 0.32]) slab(0.03, 0.56, 0.03, timber, bx, balconyY + 0.63, sD / 2 + 0.09);
    slab(0.84, 0.03, 0.03, timber, 0, balconyY + 0.9, sD / 2 + 0.09);
    for (const sx of [1, -1]) {
      slab(0.06, 0.6, 0.9, glow, sx * (sW / 2 + 0.03), balconyY + 0.55, 0);
      for (const bz of [-0.25, 0.1, 0.3]) slab(0.03, 0.56, 0.03, timber, sx * (sW / 2 + 0.07), balconyY + 0.57, bz);
    }

    // Balcony deck, railing and brackets.
    slab(sW + 1.0, 0.14, 0.8, plank, 0, balconyY, sD / 2 + 0.42);
    for (let i = 0; i < 6; i++) {
      slab(0.08, 0.72, 0.08, timber, -(sW + 0.8) / 2 + (i / 5) * (sW + 0.8), balconyY + 0.14, sD / 2 + 0.78);
    }
    slab(sW + 1.0, 0.09, 0.1, timber, 0, balconyY + 0.86, sD / 2 + 0.78);
    slab(sW + 1.0, 0.06, 0.08, timber, 0, balconyY + 0.48, sD / 2 + 0.78);
    for (const sx of [-1, 1]) {
      slab(0.12, 0.3, 0.55, timber, sx * (sW / 2 + 0.36), balconyY - 0.26, sD / 2 + 0.3, [0, 0, 0]);
    }

    const uRh = 1.08;
    const uOv = 0.55;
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
    bakeRoofWear(upper.deck, params.seed + 97, flare - 0.14, uRh);
    add(upper.deck, roofMat, [0, upperTop - 0.05, 0]);
    for (let i = 0; i < upper.courses.length; i++) {
      bakeRoofWear(upper.courses[i]!, params.seed + 103 + i * 7, flare - 0.05, uRh + 0.05);
      add(upper.courses[i]!, kit.course, [0, upperTop - 0.05, 0]);
    }
    slab(sW + uOv * 2.1, 0.1, 0.26, kit.ridge, 0, upperTop - 0.06 + uRh, 0);
    const upperTileCount = Math.max(3, Math.round((sW + uOv * 2) / 0.7));
    for (let i = 0; i < upperTileCount; i++) {
      const tx = -(sW + uOv * 2) * 0.42 + (i / Math.max(1, upperTileCount - 1)) * (sW + uOv * 2) * 0.84;
      const tile = new THREE.CylinderGeometry(0.05, 0.05, 0.24, hero ? 10 : 6);
      tile.rotateZ(Math.PI / 2);
      add(tile, kit.ridge, [tx, upperTop + uRh + 0.06, 0]);
    }
    for (const sz of [-1, 1]) {
      const eaveY = upperTop - 0.05 + flare - 0.14;
      slab(sW + uOv * 2 + 0.08, 0.14, 0.06, fascia, 0, eaveY, sz * (sD / 2 + uOv));
    }
  }

  // --- Hero close-range layer (appended last, no rng draws: every part above
  // keeps its index, tint hash and silhouette; shared MAT only) -------------
  if (hero) {
    // Plinth courses gain damp-foot weathering in vertex colour.
    for (const part of parts) {
      if (part.material === plinthMat || part.material === trimStone) bakePlinthWear(part.geometry, params.seed);
    }
    // Deeper shoji lattice: a second, finer bar layer set behind the face bars.
    for (const bx of [-0.94, -0.715, -0.49, -0.265]) {
      slab(0.022, 1.78, 0.02, timber, bx, verandaTop + 0.1, doorZ + 0.032);
    }
    for (const by of [verandaTop + 0.67, verandaTop + 1.05, verandaTop + 1.43]) {
      slab(1.0, 0.022, 0.02, timber, doorX, by, doorZ + 0.032);
    }
    for (const bx of [1.1375, 1.3125, 1.4875, 1.6625]) {
      slab(0.02, 0.82, 0.02, timber, bx, baseTop + 1.14, doorZ + 0.035);
    }
    slab(1.18, 0.022, 0.02, timber, winX, baseTop + 1.54, doorZ + 0.035);
    for (const sx of [1, -1]) {
      for (const bz of [-0.3, -0.1, 0.1, 0.3]) {
        slab(0.02, 0.8, 0.02, timber, sx * (sideX + 0.115), baseTop + 1.14, bz);
      }
      slab(0.02, 0.022, 1.14, timber, sx * (sideX + 0.115), baseTop + 1.58, 0);
    }
    // Corner knee braces in the wall plane + brass pegs at the rail joints.
    for (const sz of [1, -1]) {
      for (const sx of [-1, 1]) {
        parts.push(
          orientedBoxPart(
            [sx * (w / 2 - 0.12), baseTop + 0.18, sz * (frontZ + 0.07)],
            [sx * (w / 2 - 0.82), baseTop + 1.0, sz * (frontZ + 0.07)],
            0.07,
            0.045,
            timber,
          ),
        );
      }
      for (const px of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) {
        slab(0.05, 0.05, 0.03, brass, px, baseTop + 1.08, sz * (frontZ + 0.1));
        slab(0.05, 0.05, 0.03, brass, px, wallTop - 0.15, sz * (frontZ + 0.1));
      }
    }
    // Engawa: interleaved plank seams and proud step nosings.
    for (let i = 0; i < 6; i++) {
      const sx = -w / 2 + 0.45 + ((i + 0.5) / 6) * (w - 0.9);
      slab(0.022, 0.014, verandaDepth - 0.14, timber, sx, 0.478, verandaZ);
    }
    slab(1.9, 0.04, 0.07, trimStone, stepX, 0.12, frontZ + verandaDepth + 0.42);
    slab(1.7, 0.035, 0.06, trimStone, stepX, 0.28, frontZ + verandaDepth + 0.15);
    // Eave bead under the fascia + a second, thinner barge strip on the gables.
    const beadY = roofBaseY + flare - 0.2;
    for (const sz of [-1, 1]) {
      slab(w + ov * 2 + 0.08, 0.045, 0.05, kit.ridge, 0, beadY, sz * (run - 0.02));
    }
    for (const sx of [-1, 1]) {
      const gableX = sx * (w / 2 + ov * 0.92) + sx * 0.055;
      for (const sz of [-1, 1]) {
        parts.push(
          orientedBoxPart(
            [gableX, wallTop + flare + 0.01, sz * (frontZ + ov - 0.04)],
            [gableX, wallTop + params.roofHeight + 0.01, sz * 0.1],
            0.045,
            0.06,
            kit.ridge,
          ),
        );
      }
    }
    // Extra exposed rafter tails interleaved under the veranda skirt.
    for (let i = 0; i < 6; i++) {
      const rx = -skirtWidth / 2 + 0.55 + ((i + 0.5) / 6) * (skirtWidth - 1.1);
      slab(0.045, 0.065, 0.52, rafter, rx, skirtRafterY, skirtEaveZ - 0.28);
    }
    // Noren hems / kerala toran bells finish the doorway cloth.
    if (!kerala) {
      for (const nx of [doorX - 0.37, doorX, doorX + 0.37]) {
        slab(0.33, 0.045, 0.045, MAT.clothWhite(), nx, verandaTop + 1.37, doorZ + 0.1);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        add(new THREE.CylinderGeometry(0.02, 0.028, 0.05, 6), brass, [doorX - 0.42 + i * 0.21, verandaTop + 1.75, doorZ + 0.1]);
      }
    }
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
