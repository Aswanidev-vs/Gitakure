import * as THREE from 'three';
import { MAT } from './materials';
import { box, blob, contactPatchMesh, footprintPatchRadius, taperedCylinder, type BoxOptions } from './geometry';
import { mergeParts, type Part } from './buildings/mergeParts';

// Village dressing for "Backwater Dusk" (§7.7: props, dressed not scattered):
// the chaya kada tea stall, the square's stone well, the river ghat and the
// chappals left beside a door. Every piece is authored low-poly in local space
// standing on y = 0 (the ghat's local y = 0 is its landing top and it descends
// toward local -X) and merged per shared MAT material, so mergeGroupByCell in
// WorldManager folds the whole set into the village's existing draw calls.

type Pos = readonly [number, number, number];
type Rot = readonly [number, number, number];

/** A box whose local origin is its centre, so rotated slabs pivot cleanly. */
function centeredBox(w: number, h: number, d: number, opts?: BoxOptions): THREE.BufferGeometry {
  return box(w, h, d, opts).translate(0, -h / 2, 0);
}

function addPart(
  parts: Part[],
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Pos,
  rotation?: Rot,
): void {
  parts.push({ geometry, material, position, rotation });
}

function buildMerged(parts: Part[], name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const mesh of mergeParts(parts, name)) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  return g;
}

export interface ChayaKadaParams {
  seed?: number;
}

/**
 * Chaya kada — the village tea stall. An open timber counter on a deep
 * laterite footing (plinth top flush with the anchor ground, counter top at
 * 0.94 m), mono-pitch thatch eave with laterite fascia and exposed rafters, a
 * brass kettle and clay chai pot with tumblers, a short indigo noren, and a
 * low sitting bench under the +X eave. Local +Z is the customer side; the
 * solid footprint is roughly x ∈ [-1.3, 1.75], z ∈ [-0.85, 0.95].
 */
export function createChayaKada(p: ChayaKadaParams = {}): THREE.Group {
  const parts: Part[] = [];
  const laterite = MAT.laterite();
  const lateriteDark = MAT.lateriteDark();
  const timber = MAT.woodDark();
  const plank = MAT.woodPlank();
  const thatch = MAT.roofThatch();
  const thatchDark = MAT.roofThatchDark();
  const fascia = MAT.fascia();
  const rafter = MAT.rafter();
  const noren = MAT.noren();
  const brass = MAT.brassLamp();
  const brassWorn = MAT.brassWorn();
  const clay = MAT.clayPot();
  const cloth = MAT.clothWhite();
  const iron = MAT.iron();

  // Deterministic tiny "lived-in" nudges so the stall shares the seed of the world.
  const sway = ((p.seed ?? 1) % 5) * 0.008;

  // Laterite footing, sunk 0.62 m so the downhill customer side stays grounded.
  // The plinth top is flush with the anchor ground; the plank floor sits 5 cm
  // above it, and the counter top lands 0.94 m above the anchor.
  addPart(parts, box(2.6, 0.62, 1.7, { chamfer: 0.04 }), laterite, [0, -0.62, 0.03]);
  addPart(parts, box(2.44, 0.05, 1.54, { chamfer: 0.02 }), plank, [0, 0, 0.03]);

  // Four-post timber frame: tall front posts, shorter back posts for the pitch.
  // Tops meet the underside of the mono-pitch roof (slab bottom is at 2.02 m
  // over the front line and 1.80 m over the back line).
  const POST_Y = 0.02;
  for (const sx of [-1, 1]) {
    addPart(parts, box(0.13, 1.89, 0.13, { chamfer: 0.02 }), timber, [sx * 1.06, POST_Y, 0.66]);
    addPart(parts, box(0.12, 1.67, 0.12, { chamfer: 0.02 }), timber, [sx * 1.06, POST_Y, -0.62]);
  }
  addPart(parts, centeredBox(2.44, 0.1, 0.14, { chamfer: 0.02 }), timber, [0, 1.96, 0.66]);
  addPart(parts, centeredBox(2.44, 0.1, 0.13, { chamfer: 0.02 }), timber, [0, 1.74, -0.62]);
  for (const sx of [-1, 1]) {
    addPart(parts, centeredBox(0.1, 0.1, 1.44, { chamfer: 0.02 }), timber, [sx * 1.06, 1.85, 0.02], [-0.13, 0, 0]);
  }

  // Mono-pitch thatch roof: front eave high over the counter, back low over
  // the shelves. The canopy reaches 1.8 m on +X so the sitting bench is covered.
  const THETA = -0.17;
  const cosT = Math.cos(THETA);
  const sinT = Math.sin(THETA);
  const roofPt = (u: number, v: number, up: number): Pos => [
    0.15 + u,
    1.97 + up * cosT - v * sinT,
    0.1 + up * sinT + v * cosT,
  ];
  addPart(parts, centeredBox(3.3, 0.09, 2.0, { chamfer: 0.03 }), thatch, roofPt(0, 0, 0), [THETA, 0, 0]);
  addPart(parts, centeredBox(3.34, 0.055, 0.5, { chamfer: 0.02 }), thatchDark, roofPt(0, 0.48, 0.072), [THETA, 0, 0]);
  addPart(parts, centeredBox(3.34, 0.055, 0.5, { chamfer: 0.02 }), thatchDark, roofPt(0, -0.42, 0.072), [THETA, 0, 0]);
  // Continuous laterite fascia on the front eave and both raked sides (§7.2).
  addPart(parts, centeredBox(3.36, 0.11, 0.06, { chamfer: 0.02 }), fascia, roofPt(0, 0.97, -0.035), [THETA, 0, 0]);
  for (const sx of [-1, 1]) {
    addPart(parts, centeredBox(0.06, 0.1, 2.0, { chamfer: 0.02 }), lateriteDark, roofPt(sx * 1.65, 0, -0.03), [THETA, 0, 0]);
  }
  // Exposed rafters under the canopy.
  for (const u of [-1.45, -0.83, -0.21, 0.41, 1.03]) {
    addPart(parts, centeredBox(0.06, 0.075, 1.86, { chamfer: 0.015 }), rafter, roofPt(u, 0, -0.085), [THETA, 0, 0]);
  }
  // Short indigo noren hanging from the front header.
  for (const nx of [-0.46, 0, 0.46]) {
    addPart(parts, box(0.34, 0.26, 0.025, { plain: true }), noren, [nx, 1.75, 0.74]);
  }

  // Counter (top at 0.94): plank top, apron, trestle supports, lower shelf.
  addPart(parts, box(2.26, 0.08, 0.62, { chamfer: 0.025 }), plank, [0, 0.86, 0.38]);
  addPart(parts, box(2.1, 0.46, 0.05, { chamfer: 0.018 }), plank, [0, 0.4, 0.655]);
  addPart(parts, box(1.86, 0.05, 0.42, { chamfer: 0.015 }), plank, [0, 0.31, 0.36]);
  for (const sx of [-1, 1]) {
    addPart(parts, box(0.11, 0.81, 0.52, { chamfer: 0.02 }), timber, [sx * 1.0, 0.05, 0.38]);
  }

  // Back counter (top at 0.83), shelves and jars.
  addPart(parts, box(2.24, 0.07, 0.42, { chamfer: 0.022 }), plank, [0, 0.76, -0.44]);
  for (const sx of [-1, 1]) {
    addPart(parts, box(0.1, 0.71, 0.38, { chamfer: 0.02 }), timber, [sx * 0.98, 0.05, -0.44]);
  }
  addPart(parts, box(2.1, 0.05, 0.22, { chamfer: 0.015 }), plank, [0, 1.3, -0.56]);
  for (const sx of [-1, 1]) {
    addPart(parts, box(0.05, 0.22, 0.18, { chamfer: 0.012 }), timber, [sx * 0.92, 1.08, -0.56]);
  }

  // Brass kettle (steam pot) on the counter: body, shoulder, knob, spout, handle.
  const kettleX = 0.42 + sway;
  addPart(parts, taperedCylinder(0.15, 0.115, 0.2, 8), brass, [kettleX, 0.94, 0.37]);
  addPart(parts, taperedCylinder(0.116, 0.055, 0.06, 8), brass, [kettleX, 1.14, 0.37]);
  addPart(parts, blob(0.028, 0.85, 5), brassWorn, [kettleX, 1.22, 0.37]);
  addPart(parts, taperedCylinder(0.02, 0.036, 0.2, 5), brassWorn, [kettleX + 0.13, 1.03, 0.37], [0, 0, -1.05]);
  addPart(parts, new THREE.TorusGeometry(0.1, 0.017, 4, 8, Math.PI), brassWorn, [kettleX, 1.19, 0.37]);

  // Clay chai pot under a cloth cap.
  const potX = -0.46 - sway;
  addPart(parts, taperedCylinder(0.125, 0.155, 0.23, 8), clay, [potX, 0.94, 0.37]);
  addPart(parts, taperedCylinder(0.16, 0.075, 0.055, 8), clay, [potX, 1.17, 0.37]);
  addPart(parts, taperedCylinder(0.08, 0.04, 0.045, 7), cloth, [potX, 1.225, 0.37]);

  // Tumblers: two clay, one brass, set loosely on the counter top.
  addPart(parts, taperedCylinder(0.042, 0.05, 0.075, 6), clay, [-0.16, 0.94, 0.5]);
  addPart(parts, taperedCylinder(0.042, 0.05, 0.075, 6), clay, [-0.03, 0.94, 0.56]);
  addPart(parts, taperedCylinder(0.036, 0.042, 0.08, 6), brassWorn, [0.14, 0.94, 0.52]);

  // Under-counter storage (shelf top 0.36): clay jars, a brass pot, cloth bundle.
  addPart(parts, taperedCylinder(0.11, 0.13, 0.22, 7), clay, [-0.62, 0.36, 0.36]);
  addPart(parts, taperedCylinder(0.095, 0.115, 0.2, 7), clay, [-0.3, 0.36, 0.36]);
  addPart(parts, taperedCylinder(0.085, 0.105, 0.17, 7), brassWorn, [0.42, 0.36, 0.36]);
  addPart(parts, blob(0.1, 0.7, 6), cloth, [0.68, 0.43, 0.36]);

  // Back counter (top 0.83): spice jars, griddle and a brass pot.
  addPart(parts, taperedCylinder(0.06, 0.078, 0.15, 6), clay, [-0.78, 0.83, -0.44]);
  addPart(parts, taperedCylinder(0.055, 0.07, 0.13, 6), clay, [-0.6, 0.83, -0.44]);
  addPart(parts, taperedCylinder(0.15, 0.16, 0.03, 10), iron, [0.02, 0.83, -0.42]);
  addPart(parts, taperedCylinder(0.06, 0.08, 0.14, 7), brassWorn, [0.62, 0.83, -0.44]);
  addPart(parts, taperedCylinder(0.055, 0.07, 0.12, 6), clay, [0.8, 0.83, -0.44]);

  // Upper shelf (top 1.35): two jars and a brass tumbler.
  addPart(parts, taperedCylinder(0.04, 0.05, 0.09, 6), brassWorn, [-0.5, 1.35, -0.56]);
  addPart(parts, taperedCylinder(0.06, 0.07, 0.14, 6), clay, [0.35, 1.35, -0.56]);
  addPart(parts, taperedCylinder(0.05, 0.06, 0.11, 6), clay, [0.55, 1.35, -0.56]);

  // Sitting bench on the +X side, under the eave. Legs reach 0.64 m below
  // y = 0 so the downhill side never floats.
  addPart(parts, box(0.34, 0.06, 1.42, { chamfer: 0.02 }), plank, [1.58, 0.18, 0.18]);
  addPart(parts, box(0.06, 0.06, 1.0, { plain: true }), timber, [1.58, -0.02, 0.18]);
  for (const lz of [-0.33, 0.69]) {
    addPart(parts, box(0.08, 0.82, 0.3, { chamfer: 0.015 }), timber, [1.58, -0.64, lz]);
  }

  const g = buildMerged(parts, 'chaya-kada');
  const patch = contactPatchMesh(footprintPatchRadius(3.0, 1.8, 1.0));
  patch.position.set(0.22, 0, 0.03);
  g.add(patch);
  return g;
}

/**
 * Stone well: two staggered courses of laterite blocks around a dark water
 * mouth, a short timber frame with pulley, rope and hanging bucket, and a
 * little gabled laterite-slate cap. Ring outer radius 0.78 m; foot ~2.4 m.
 */
export function createStoneWell(): THREE.Group {
  const parts: Part[] = [];
  const laterite = MAT.laterite();
  const lateriteDark = MAT.lateriteDark();
  const timber = MAT.woodDark();
  const plank = MAT.woodPlank();
  const slate = MAT.roofLaterite();
  const ridge = MAT.roofRidge();
  const water = MAT.deepWater();
  const iron = MAT.iron();
  const rope = MAT.coir();

  // Two staggered rings of chamfered blocks.
  const course = (
    radius: number, count: number, blockW: number, blockH: number, blockD: number, y: number, phase: number,
  ): void => {
    for (let i = 0; i < count; i++) {
      const a = phase + (i / count) * Math.PI * 2;
      addPart(
        parts,
        box(blockW, blockH, blockD, { chamfer: 0.025 }),
        i % 2 === 0 ? laterite : lateriteDark,
        [Math.cos(a) * radius, y, Math.sin(a) * radius],
        [0, Math.PI / 2 - a, 0],
      );
    }
  };
  course(0.64, 10, 0.45, 0.32, 0.28, 0, 0);
  course(0.6, 10, 0.42, 0.28, 0.24, 0.32, Math.PI / 10);

  // Dark water mouth inside the ring (ring top is y = 0.60).
  addPart(parts, taperedCylinder(0.5, 0.5, 0.04, 12), water, [0, 0.33, 0]);

  // Timber frame: two posts at the ring's shoulders and a cross beam.
  for (const sx of [-1, 1]) {
    addPart(parts, box(0.14, 1.86, 0.14, { chamfer: 0.02 }), timber, [sx * 0.82, 0, 0]);
    addPart(parts, box(0.08, 0.28, 0.08, { chamfer: 0.015 }), timber, [sx * 0.5, 1.99, 0]);
  }
  addPart(parts, centeredBox(2.04, 0.13, 0.13, { chamfer: 0.02 }), timber, [0, 1.925, 0]);

  // Little gabled cap of laterite slate with a ridge roll and eave fascias.
  const SLOPE = 0.58;
  for (const sz of [-1, 1]) {
    addPart(parts, centeredBox(1.92, 0.07, 0.88, { chamfer: 0.025 }), slate, [0, 2.06, sz * 0.33], [sz * SLOPE, 0, 0]);
    addPart(parts, centeredBox(1.94, 0.08, 0.05, { chamfer: 0.015 }), lateriteDark, [0, 1.79, sz * 0.7], [sz * SLOPE, 0, 0]);
  }
  addPart(parts, centeredBox(1.98, 0.1, 0.14, { chamfer: 0.025 }), ridge, [0, 2.33, 0]);

  // Pulley wheel, hanging coir rope and wooden bucket over the mouth.
  const wheel = new THREE.CylinderGeometry(0.12, 0.12, 0.07, 8);
  addPart(parts, wheel, timber, [0, 1.75, 0], [0, 0, Math.PI / 2]);
  addPart(parts, box(0.028, 0.42, 0.028, { plain: true }), rope, [0, 1.23, 0]);
  addPart(parts, taperedCylinder(0.12, 0.15, 0.24, 8), plank, [0, 0.99, 0]);
  addPart(parts, taperedCylinder(0.152, 0.152, 0.035, 8), iron, [0, 1.12, 0]);

  // Two loose coir coils resting against the ring (clear of the blocks).
  for (let i = 0; i < 2; i++) {
    const coil = new THREE.TorusGeometry(0.14, 0.035, 4, 10);
    coil.rotateX(Math.PI / 2);
    addPart(parts, coil, rope, [0.76 - i * 0.01, 0.035 + i * 0.06, 0.62], [0, 0.4 + i * 0.8, 0]);
  }

  const g = buildMerged(parts, 'stone-well');
  g.add(contactPatchMesh(footprintPatchRadius(1.9, 1.9, 1.0)));
  return g;
}

export interface RiverGhatParams {
  /** Number of laterite steps (clamped to 3–5). */
  steps?: number;
}

/**
 * River ghat: a laterite landing with flanking kerb blocks and a short flight
 * of 3–5 steps descending toward local -X to the waterline. Local origin is
 * the centre of the landing's top face (y = 0); the flight is 1.7 m wide and
 * every slab runs deep enough that the sloping bank buries its back edge.
 * Decorative only — callers add no colliders.
 */
export function createRiverGhat(p: RiverGhatParams = {}): THREE.Group {
  const steps = Math.max(3, Math.min(5, Math.round(p.steps ?? 5)));
  const RISE = 0.21;
  const TREAD = 0.6;
  const WIDTH = 1.8;
  const STEP_W = 1.7;
  const parts: Part[] = [];
  const laterite = MAT.laterite();
  const lateriteDark = MAT.lateriteDark();
  const timber = MAT.woodDark();
  const rope = MAT.coir();

  // Landing slab, top face at y = 0.
  addPart(parts, centeredBox(0.9, 0.8, WIDTH, { chamfer: 0.035 }), laterite, [0, -0.4, 0]);
  for (const sz of [-1, 1]) {
    addPart(parts, centeredBox(0.94, 0.36, 0.22, { chamfer: 0.03 }), lateriteDark, [0, -0.06, sz * (WIDTH / 2 + 0.09)]);
  }

  // Flight of steps with a darker nosing on each tread.
  for (let i = 0; i < steps; i++) {
    const top = -RISE * (i + 1);
    const cx = -0.45 - TREAD * (i + 0.5);
    const block = centeredBox(TREAD + 0.02, 0.52, STEP_W, { chamfer: 0.032 });
    addPart(parts, block, i % 2 === 0 ? laterite : lateriteDark, [cx, top - 0.26, 0]);
    addPart(
      parts,
      centeredBox(0.09, 0.075, STEP_W + 0.04, { chamfer: 0.02 }),
      lateriteDark,
      [cx - TREAD / 2 - 0.01, top - 0.036, 0],
    );
  }

  // Short mooring post at the dock-side corner of the landing with a coir turn.
  const postZ = -(WIDTH / 2 - 0.1);
  addPart(parts, box(0.1, 1.05, 0.1, { chamfer: 0.02 }), timber, [0.28, -0.55, postZ]);
  const wrap = new THREE.TorusGeometry(0.085, 0.024, 4, 8);
  wrap.rotateX(Math.PI / 2);
  addPart(parts, wrap, rope, [0.28, 0.22, postZ]);

  return buildMerged(parts, 'river-ghat');
}

/**
 * A pair of flattened chappals left on a small woven coir mat at a door.
 * Local +Z points toward the house; the mat is 0.5 × 0.34 m on y = 0.
 */
export function createChappals(): THREE.Group {
  const parts: Part[] = [];
  const coir = MAT.coir();
  const leather = MAT.woodDark();
  const strap = MAT.clayPot();

  addPart(parts, box(0.5, 0.014, 0.34, { plain: true }), coir, [0, 0, 0]);
  const pairs: ReadonlyArray<readonly [number, number]> = [[-0.075, 0.07], [0.075, -0.05]];
  for (const [sx, rot] of pairs) {
    const sole = new THREE.CylinderGeometry(0.062, 0.062, 0.024, 8);
    sole.scale(0.82, 1, 2.05);
    addPart(parts, sole, leather, [sx, 0.026, 0.01], [0, rot, 0]);
    addPart(parts, box(0.11, 0.022, 0.045, { plain: true }), strap, [sx, 0.034, 0.07], [0, rot, 0]);
    addPart(parts, blob(0.018, 0.85, 5), strap, [sx, 0.052, 0.07]);
  }
  return buildMerged(parts, 'chappals');
}
