import * as THREE from 'three';

export interface CurvedRoofParams {
  /** Span across the ridge (x). */
  width: number;
  /** Ridge-to-eave reach (z, one slope). */
  run: number;
  /** Eave-to-ridge rise (y). */
  rise: number;
  /** How far the eave tip kicks back up, the gesture shared by kawara and Kerala clay. */
  flare?: number;
  thickness?: number;
  segments?: number;
  /** Horizontal tile courses laid over each slope. */
  courses?: number;
}

export interface CurvedRoofGeometry {
  deck: THREE.BufferGeometry;
  courses: THREE.BufferGeometry[];
}

/** Roof surface height at t = 0 (ridge) .. 1 (eave). */
function surface(t: number, rise: number, flare: number): number {
  return rise * Math.pow(1 - t, 1.35) + flare * Math.pow(t, 3);
}

function signedArea(points: ReadonlyArray<readonly [number, number]>): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[(i + 1) % points.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return area / 2;
}

/**
 * ExtrudeGeometry derives its normals from the contour winding, so a clockwise
 * outline would turn the whole solid inside out. Normalise it up front.
 */
function solidShape(points: ReadonlyArray<readonly [number, number]>): THREE.Shape {
  const ordered = signedArea(points) < 0 ? [...points].reverse() : points;
  return new THREE.Shape(ordered.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Extrude a (z, y) profile across the roof width, centred on x = 0. */
function across(shape: THREE.Shape, width: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1, curveSegments: 1 });
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-width / 2, 0, 0);
  return geometry;
}

/**
 * A closed, watertight roof slab whose profile is sampled along a concave curve,
 * plus the raised tile courses that break up the slope. Built as extruded
 * profiles rather than per-segment boxes so the silhouette is a real curve.
 */
export function curvedRoof(params: CurvedRoofParams): CurvedRoofGeometry {
  const { width, run, rise } = params;
  const flare = params.flare ?? 0.22;
  const thickness = params.thickness ?? 0.16;
  const segments = params.segments ?? 7;
  const courses = params.courses ?? 5;

  const at = (t: number, side: number, drop = 0): readonly [number, number] => [
    side * t * run,
    surface(t, rise, flare) - drop,
  ];

  const profile: Array<readonly [number, number]> = [[0, rise]];
  for (let i = 1; i <= segments; i++) profile.push(at(i / segments, 1));
  profile.push([run, flare - thickness]);
  for (let i = segments - 1; i >= 0; i--) profile.push(at(i / segments, 1, thickness));
  for (let i = 1; i <= segments; i++) profile.push(at(i / segments, -1, thickness));
  profile.push([-run, flare]);
  for (let i = segments - 1; i >= 1; i--) profile.push(at(i / segments, -1));

  // Shape space maps to world z as z = -x, so the outline is mirrored here.
  const deck = across(solidShape(profile.map(([z, y]) => [-z, y] as const)), width);

  const raised: THREE.BufferGeometry[] = [];
  const lip = 0.05;
  for (const side of [1, -1]) {
    for (let k = 0; k < courses; k++) {
      const t0 = (k + 0.34) / courses;
      const t1 = (k + 0.82) / courses;
      const band: Array<readonly [number, number]> = [];
      for (let i = 0; i <= 2; i++) {
        const [z, y] = at(t0 + ((t1 - t0) * i) / 2, side);
        band.push([-z, y + lip]);
      }
      for (let i = 2; i >= 0; i--) {
        const [z, y] = at(t0 + ((t1 - t0) * i) / 2, side);
        band.push([-z, y - 0.02]);
      }
      raised.push(across(solidShape(band), width * 0.995));
    }
  }

  return { deck, courses: raised };
}

/**
 * A mono-pitch curved skirt roof (Japanese hisashi / Kerala veranda eave). The
 * profile starts at the wall (z = 0, high) and sweeps down to the eave at
 * z = run with a gentle upturned kick, extruded across the roof width. Built in
 * the same watertight, solid-shape style as `curvedRoof`.
 */
export interface SkirtRoofParams {
  width: number;
  run: number;
  rise: number;
  flare?: number;
  thickness?: number;
  segments?: number;
  courses?: number;
}

export interface SkirtRoofGeometry {
  deck: THREE.BufferGeometry;
  courses: THREE.BufferGeometry[];
}

export function skirtRoof(params: SkirtRoofParams): SkirtRoofGeometry {
  const { width, run, rise } = params;
  const flare = params.flare ?? 0.14;
  const thickness = params.thickness ?? 0.1;
  const segments = params.segments ?? 5;
  const courses = params.courses ?? 3;
  const top = (t: number): number => rise * Math.pow(1 - t, 1.25) + flare * Math.pow(t, 3);

  const profile: Array<readonly [number, number]> = [[0, rise]];
  for (let i = 1; i <= segments; i++) profile.push([(i / segments) * run, top(i / segments)]);
  profile.push([run, flare - thickness]);
  for (let i = segments; i >= 0; i--) profile.push([(i / segments) * run, top(i / segments) - thickness]);
  const deck = across(solidShape(profile.map(([z, y]) => [-z, y] as const)), width);

  const raised: THREE.BufferGeometry[] = [];
  const lip = 0.042;
  for (let k = 0; k < courses; k++) {
    const t0 = (k + 0.24) / courses;
    const t1 = (k + 0.8) / courses;
    const band: Array<readonly [number, number]> = [];
    for (let i = 0; i <= 2; i++) {
      const t = t0 + ((t1 - t0) * i) / 2;
      band.push([-t * run, top(t) + lip]);
    }
    for (let i = 2; i >= 0; i--) {
      const t = t0 + ((t1 - t0) * i) / 2;
      band.push([-t * run, top(t) - 0.015]);
    }
    raised.push(across(solidShape(band), width * 0.992));
  }
  return { deck, courses: raised };
}

/** Vertical gable triangle spanning 2*halfRun with its apex at `height`. */
export function gablePanel(halfRun: number, height: number, thickness: number): THREE.BufferGeometry {
  const outline: Array<readonly [number, number]> = [
    [-halfRun, 0],
    [halfRun, 0],
    [0, height],
  ];
  return across(solidShape(outline.map(([z, y]) => [-z, y] as const)), thickness);
}
