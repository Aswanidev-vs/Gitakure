import * as THREE from 'three';
import { hashSeed } from '@/utils/rng';
import { MAT } from '../materials';

// §7 three roof materials, one grammar. The choice is never hand-assigned: it
// comes from a seeded hash of the building's key, bounded by its hamlet so no
// village ever shows all three roofs at once.

export type RoofKind = 'terracotta' | 'laterite' | 'thatch';

export const ROOF_KINDS: readonly RoofKind[] = ['terracotta', 'laterite', 'thatch'];

export interface RoofKit {
  /** The big slope surface. */
  deck: THREE.Material;
  /** Raised tile / slate courses laid over the slope. */
  course: THREE.Material;
  /** Ridge cap. */
  ridge: THREE.Material;
}

/** The roof material a single building key asks for, ignoring the hamlet cap. */
export function roofKindFor(key: string): RoofKind {
  return ROOF_KINDS[hashSeed(`roof:${key}`) % ROOF_KINDS.length]!;
}

/**
 * The one or two roof materials a hamlet builds with. The third is never
 * returned, which is the whole point of the rule: a village reads as one
 * carpenter's work, not a sample book.
 */
export function hamletRoofKinds(hamletKey: string): RoofKind[] {
  const h = hashSeed(`hamlet:${hamletKey}`);
  const primary = roofKindFor(hamletKey);
  const step = 1 + (Math.floor(h / 16) % 2);
  const second = ROOF_KINDS[(ROOF_KINDS.indexOf(primary) + step) % ROOF_KINDS.length]!;
  // A quarter of hamlets build in one material only.
  return Math.floor(h / 256) % 4 === 0 ? [primary] : [primary, second];
}

/** The roof material for one house, hashed on its own key inside the hamlet cap. */
export function roofKindForBuilding(buildingKey: string, hamletKey: string): RoofKind {
  const allowed = hamletRoofKinds(hamletKey);
  if (allowed.length === 1) return allowed[0]!;
  return hashSeed(`building:${buildingKey}`) % allowed.length === 0 ? allowed[0]! : allowed[1]!;
}

export function roofKit(kind: RoofKind): RoofKit {
  switch (kind) {
    case 'terracotta':
      // Sun-bleached courses over fired clay: the two-tone Mangalore roof.
      return { deck: MAT.roofTerracotta(), course: MAT.roofTerracottaSun(), ridge: MAT.roofRidge() };
    case 'laterite':
      // Laterite slate: darker courses reading as rows under a maroon ridge.
      return { deck: MAT.roofLaterite(), course: MAT.roofRidge(), ridge: MAT.roofRidge() };
    case 'thatch':
      return { deck: MAT.roofThatch(), course: MAT.roofThatchDark(), ridge: MAT.roofThatchDark() };
  }
}
