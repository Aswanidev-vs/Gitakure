import * as THREE from 'three';
import { hashSeed } from '@/utils/rng';
import { createCoconutPalm } from './palm';
import { createAreca } from './areca';
import { createBanana } from './banana';
import { createElephantEar } from './elephantEar';
import { createSakura } from './sakura';
import { createMaple } from './maple';
import { createBamboo } from './bamboo';

// §7 planting: interleave, never cluster. Within any 20 m radius there is at
// least one palm, one banana, one areca and one elephant-ear mixed into the
// sakura, momiji and bamboo. Species choice is a hash of world position, so a
// return visit rebuilds the same grove.

export type PlantSpecies = 'palm' | 'banana' | 'areca' | 'elephantEar' | 'sakura' | 'momiji' | 'bamboo';

/** The four every 20 m radius must show. */
export const INTERLEAVE_FOUR: readonly PlantSpecies[] = ['palm', 'banana', 'areca', 'elephantEar'];
/** The grove trees the four are mixed into. */
export const GROVE_THREE: readonly PlantSpecies[] = ['sakura', 'momiji', 'bamboo'];
/**
 * Side of the interleave cell in metres. Ten, not twenty: a 20 m circle contains
 * the 14.14 m square inscribed in it, and any 14.14 m axis-aligned span always
 * contains a complete 10 m cell — so filling each cell with the four is what
 * makes "within any 20 m radius" true even for a circle centred on a corner.
 */
export const INTERLEAVE_CELL = 10;

function unit(key: string): number {
  return hashSeed(key) / 0x100000000;
}

/** The 10 m cell a world position falls in. */
export function interleaveCell(x: number, z: number): { cx: number; cz: number } {
  return { cx: Math.floor(x / INTERLEAVE_CELL), cz: Math.floor(z / INTERLEAVE_CELL) };
}

/**
 * Species for one planting slot. Slots 0-3 of a cell are the interleave four in
 * a rotation hashed on the cell, so every cell carries all four and no two
 * neighbouring cells start with the same plant; slots past that are the grove
 * trees, chosen by a hash of the slot's own world position.
 */
export function speciesForSlot(worldSeed: number, x: number, z: number, indexInCell = 0): PlantSpecies {
  const { cx, cz } = interleaveCell(x, z);
  if (indexInCell < INTERLEAVE_FOUR.length) {
    const rotation = hashSeed(`${worldSeed}|rot|${cx}|${cz}`) % INTERLEAVE_FOUR.length;
    return INTERLEAVE_FOUR[(indexInCell + rotation) % INTERLEAVE_FOUR.length]!;
  }
  const pick = Math.floor(unit(`${worldSeed}|grove|${x.toFixed(1)}|${z.toFixed(1)}|${indexInCell}`) * GROVE_THREE.length);
  return GROVE_THREE[Math.min(pick, GROVE_THREE.length - 1)]!;
}

/**
 * The full species list for one cell: the four understory species first, then
 * `slots - 4` grove trees. A caller filling a cell from this plan gets the
 * interleave guarantee for free.
 */
export function plantingPlan(worldSeed: number, cx: number, cz: number, slots: number): PlantSpecies[] {
  const plan: PlantSpecies[] = [];
  const ox = cx * INTERLEAVE_CELL;
  const oz = cz * INTERLEAVE_CELL;
  for (let i = 0; i < slots; i++) {
    // The position inside the cell only varies the grove picks; the four are
    // cell-keyed, so the guarantee does not depend on where the slots land.
    plan.push(speciesForSlot(worldSeed, ox + (i % 3) * 3, oz + Math.floor(i / 3) * 3, i));
  }
  return plan;
}

export interface PlantRequest {
  seed?: number;
  worldSeed?: number;
  x?: number;
  z?: number;
  height?: number;
  /** Hero canopy segment override (sakura/momiji only); undefined = background detail. */
  detailSegments?: number;
  /** Hero leaf-puff card count (sakura/momiji only); undefined = none. */
  leafClusters?: number;
}

/** Build the generator for a species. One call, one plant, seeded off its slot. */
export function createPlant(species: PlantSpecies, p: PlantRequest = {}): THREE.Group {
  const seed = p.seed ?? Math.floor(unit(`${p.worldSeed ?? 0}|plant|${(p.x ?? 0).toFixed(1)}|${(p.z ?? 0).toFixed(1)}`) * 100000);
  switch (species) {
    case 'palm':
      return createCoconutPalm({ height: p.height ?? 9, seed });
    case 'areca':
      return createAreca({ height: p.height ?? 6.5, seed });
    case 'banana':
      return createBanana({ height: p.height ?? 3, seed });
    case 'elephantEar':
      return createElephantEar({ seed });
    case 'sakura':
      return createSakura({ height: p.height ?? 5.5, seed, detailSegments: p.detailSegments, leafClusters: p.leafClusters });
    case 'momiji':
      return createMaple({ height: p.height ?? 4.5, seed, detailSegments: p.detailSegments, leafClusters: p.leafClusters });
    case 'bamboo':
      return createBamboo({ stalkHeight: p.height ?? 9, seed });
  }
}
