import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { MAT } from '../materials';
import { box } from '../geometry';
import type { Part } from './mergeParts';

// §7 "one eave silhouette": Kerala's padippura flare and the Japanese irimoya
// both turn up at the corner. Every roof this project builds wears the same
// three pieces — a continuous laterite fascia along the whole eave, six to ten
// exposed rafter tails under it, and corners that kick up 0.12–0.18 m. That one
// detail is what makes a roof read as fused rather than swapped.

const RAFTER_SECTION = { w: 0.06, h: 0.09 } as const;
const RAFTER_COUNT = { min: 6, max: 10 } as const;
const CORNER_LIFT = { min: 0.12, max: 0.18 } as const;
const CORNER_BEAM_LENGTH = 0.55;

/** Even spacing for the rafter tails along one eave of `span` metres. */
function rafterPositions(span: number, count: number): number[] {
  const inset = Math.min(0.3, span * 0.12);
  const usable = Math.max(0.2, span - inset * 2);
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(-span / 2 + inset + (i / (count - 1)) * usable);
  return out;
}

/** A corner beam that lifts the eave tip by `lift` at its outboard end. */
function cornerBeam(sx: number, sz: number, reach: number, eaveY: number, lift: number): Part {
  const tilt = Math.asin(THREE.MathUtils.clamp(lift / CORNER_BEAM_LENGTH, 0, 1));
  return {
    geometry: box(CORNER_BEAM_LENGTH, 0.1, 0.12),
    material: MAT.fascia(),
    position: [sx * (reach - 0.16), eaveY - 0.04 + lift * 0.35, sz * (reach - 0.16)],
    // Rz tilts the beam before Ry turns it into the corner diagonal.
    rotation: [0, Math.atan2(-sz, sx), tilt],
  };
}

export interface EaveParams {
  /** Eave length across the roof, overhang included. */
  width: number;
  /** Ridge-to-eave reach, i.e. where the eave edge sits on z. */
  run: number;
  /** World y of the underside of the eave edge. */
  eaveY: number;
  /** How far the roof reaches past the wall — the rafter tail length. */
  overhang: number;
  seed: number;
  /** Hero detail: extra rafter tails per eave, added after the seeded draw
   *  so standard buildings keep their exact seeded count. */
  rafterBonus?: number;
}

/** A gable roof's two eaves: fascia board, rafter tails and four lifted corners. */
export function eaveAssembly(p: EaveParams): Part[] {
  const rng = new Rng(p.seed);
  const count = rng.int(RAFTER_COUNT.min, RAFTER_COUNT.max) + (p.rafterBonus ?? 0);
  const lift = rng.range(CORNER_LIFT.min, CORNER_LIFT.max);
  const tail = THREE.MathUtils.clamp(p.overhang * 0.95, 0.35, 0.9);
  const xs = rafterPositions(p.width, count);
  const parts: Part[] = [];

  for (const side of [1, -1] as const) {
    const edgeZ = side * p.run;
    parts.push({
      geometry: box(p.width + 0.12, 0.17, 0.07),
      material: MAT.fascia(),
      position: [0, p.eaveY - 0.03, edgeZ],
    });
    for (const x of xs) {
      parts.push({
        geometry: box(RAFTER_SECTION.w, RAFTER_SECTION.h, tail),
        material: MAT.rafter(),
        position: [x, p.eaveY - RAFTER_SECTION.h, edgeZ - side * tail * 0.5],
      });
    }
    for (const sx of [-1, 1] as const) parts.push(cornerBeam(sx, side, p.width / 2, p.eaveY, lift));
  }
  return parts;
}

/**
 * A rectangular beam spanning from point a to point b. Handy for hip ridges,
 * bargeboards, brackets and rope-pole frames where the Euler angles would be
 * awkward to derive by hand. The beam is centred on the segment.
 */
export function orientedBoxPart(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  width: number,
  thickness: number,
  material: THREE.Material,
): Part {
  const start = new THREE.Vector3(a[0], a[1], a[2]);
  const end = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = end.clone().sub(start);
  const length = Math.max(0.001, dir.length());
  dir.normalize();
  const geometry = box(width, thickness, length).translate(0, -thickness / 2, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const euler = new THREE.Euler().setFromQuaternion(quat, 'XYZ');
  const mid = start.add(end).multiplyScalar(0.5);
  return {
    geometry,
    material,
    position: [mid.x, mid.y, mid.z],
    rotation: [euler.x, euler.y, euler.z],
  };
}

export interface EaveRingParams {
  /** Half the eave span on both axes — the roof's reach from its centre. */
  halfSpan: number;
  /** World y of the underside of the eave edge. */
  eaveY: number;
  overhang: number;
  seed: number;
  /** Hero detail: extra rafter tails per eave (see EaveParams.rafterBonus). */
  rafterBonus?: number;
}

/** A hipped or pyramidal roof's four eaves in the same grammar as the gable one. */
export function eaveRing(p: EaveRingParams): Part[] {
  const rng = new Rng(p.seed);
  const lift = rng.range(CORNER_LIFT.min, CORNER_LIFT.max);
  const tail = THREE.MathUtils.clamp(p.overhang * 0.95, 0.35, 0.9);
  const span = p.halfSpan * 2;
  const parts: Part[] = [];

  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2;
    const count = rng.int(RAFTER_COUNT.min, RAFTER_COUNT.max) + (p.rafterBonus ?? 0);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Each side is authored along +z and turned into place, so one set of
    // coordinates serves all four eaves.
    const put = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): void => {
      parts.push({ geometry, material, position: [x * cos + z * sin, y, -x * sin + z * cos], rotation: [0, yaw, 0] });
    };
    put(box(span + 0.12, 0.17, 0.07), MAT.fascia(), 0, p.eaveY - 0.03, p.halfSpan);
    for (const x of rafterPositions(span, count)) {
      put(box(RAFTER_SECTION.w, RAFTER_SECTION.h, tail), MAT.rafter(), x, p.eaveY - RAFTER_SECTION.h, p.halfSpan - tail * 0.5);
    }
  }

  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) parts.push(cornerBeam(sx, sz, p.halfSpan, p.eaveY, lift));
  }
  return parts;
}
