import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createBanana } from '@/game/procedural/vegetation/banana';
import { createMaple } from '@/game/procedural/vegetation/maple';
import { createCoconutPalm, PALM_HEIGHT_BAND, PALM_LEAN_DEG } from '@/game/procedural/vegetation/palm';
import { createAreca, ARECA_HEIGHT_BAND } from '@/game/procedural/vegetation/areca';
import { createBamboo, BAMBOO_CULMS, BAMBOO_HEIGHT } from '@/game/procedural/vegetation/bamboo';
import { createElephantEar, ELEPHANT_EAR_LEAF_LENGTH } from '@/game/procedural/vegetation/elephantEar';
import {
  GROVE_THREE,
  INTERLEAVE_CELL,
  INTERLEAVE_FOUR,
  createPlant,
  speciesForSlot,
} from '@/game/procedural/vegetation/planting';

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(o);
  });
  return out;
}

function meshCount(root: THREE.Object3D): number {
  return meshes(root).length;
}

function disposeAll(root: THREE.Object3D): void {
  for (const mesh of meshes(root)) mesh.geometry?.dispose();
}

function heightOf(root: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(root);
  return box.max.y - box.min.y;
}

/** The lean a palm trunk actually carries, measured off its own geometry. */
function measuredLeanDeg(palm: THREE.Group): number {
  const trunk = palm.children[0] as THREE.Mesh;
  const tube = trunk.geometry as THREE.TubeGeometry;
  // The trunk tube is swept along its own curve, so the curve's tip is the
  // trunk axis — the tube's vertices sit a radius off it and would read wrong.
  const tip = tube.parameters.path.getPoint(1);
  return THREE.MathUtils.radToDeg(Math.atan2(Math.hypot(tip.x, tip.z), tip.y));
}

describe('banana generator', () => {
  it('builds a clumped plant roughly the requested height', () => {
    const plant = createBanana({ height: 3, seed: 42 });
    expect(meshCount(plant)).toBeGreaterThan(8);
    const h = heightOf(plant);
    expect(h).toBeGreaterThan(2.2);
    expect(h).toBeLessThan(4.2);
    disposeAll(plant);
  });

  it('is deterministic per seed', () => {
    const a = createBanana({ height: 3, seed: 7 });
    const b = createBanana({ height: 3, seed: 7 });
    expect(meshCount(a)).toBe(meshCount(b));
    expect(heightOf(a)).toBeCloseTo(heightOf(b), 5);
    disposeAll(a);
    disposeAll(b);
  });
});

describe('maple generator', () => {
  it('builds a trunk with a flattened vermilion canopy near the requested height', () => {
    const tree = createMaple({ height: 4.5, seed: 11 });
    expect(meshCount(tree)).toBeGreaterThan(10);
    const h = heightOf(tree);
    expect(h).toBeGreaterThan(4.2);
    expect(h).toBeLessThan(6.8);
    disposeAll(tree);
  });

  it('is deterministic per seed', () => {
    const a = createMaple({ height: 4.5, seed: 3 });
    const b = createMaple({ height: 4.5, seed: 3 });
    expect(meshCount(a)).toBe(meshCount(b));
    expect(heightOf(a)).toBeCloseTo(heightOf(b), 5);
    disposeAll(a);
    disposeAll(b);
  });
});

describe('coconut palm', () => {
  it('stands in the 7-11 m band and leans 4-9° by seed', () => {
    for (const seed of [1, 7, 42, 99, 1234]) {
      for (const request of [undefined, 3, 9, 11, 20]) {
        const palm = createCoconutPalm({ seed, height: request });
        const h = heightOf(palm);
        expect(h).toBeGreaterThanOrEqual(PALM_HEIGHT_BAND.min);
        expect(h).toBeLessThanOrEqual(PALM_HEIGHT_BAND.max + 0.05);
        const lean = measuredLeanDeg(palm);
        expect(lean).toBeGreaterThanOrEqual(PALM_LEAN_DEG.min - 0.3);
        expect(lean).toBeLessThanOrEqual(PALM_LEAN_DEG.max + 0.3);
        disposeAll(palm);
      }
    }
  });

  it('leans differently for different seeds', () => {
    const leans = [3, 8, 21, 44, 77].map((seed) => {
      const palm = createCoconutPalm({ height: 9, seed });
      const lean = measuredLeanDeg(palm);
      disposeAll(palm);
      return lean;
    });
    // Not one fixed angle: the lean is picked inside the band, not assigned.
    expect(new Set(leans.map((l) => l.toFixed(2))).size).toBeGreaterThan(1);
  });
});

describe('areca palm', () => {
  it('is a thin palm in the 5-8 m band', () => {
    for (const seed of [2, 9, 30]) {
      for (const request of [undefined, 2, 8, 30]) {
        const areca = createAreca({ seed, height: request });
        const h = heightOf(areca);
        expect(h).toBeGreaterThanOrEqual(ARECA_HEIGHT_BAND.min);
        expect(h).toBeLessThanOrEqual(ARECA_HEIGHT_BAND.max + 0.05);
        // Thin: the trunk's widest cross-section is under 30 cm across.
        const trunk = new THREE.Box3().setFromObject(areca.children[0]!).getSize(new THREE.Vector3());
        expect(Math.max(trunk.x, trunk.z)).toBeLessThan(0.3);
        disposeAll(areca);
      }
    }
  });
});

describe('bamboo run', () => {
  it('carries 5-9 culms at 8-14 m in the §7 bamboo and node colours', () => {
    for (const seed of [2, 13, 64]) {
      const run = createBamboo({ seed, stalkCount: 1, stalkHeight: 40 });
      const culms = meshes(run).filter((m) => (m.material as THREE.MeshToonMaterial).color.getHex() === 0x8fb34a);
      expect(culms.length).toBeGreaterThanOrEqual(BAMBOO_CULMS.min);
      expect(culms.length).toBeLessThanOrEqual(BAMBOO_CULMS.max);
      const h = heightOf(run);
      expect(h).toBeGreaterThanOrEqual(BAMBOO_HEIGHT.min);
      expect(h).toBeLessThanOrEqual(BAMBOO_HEIGHT.max + 0.05);
      const nodes = meshes(run).filter((m) => (m.material as THREE.MeshToonMaterial).color.getHex() === 0x6b7f3a);
      expect(nodes.length).toBeGreaterThan(0);
      disposeAll(run);
    }
  });
});

describe('elephant ear', () => {
  it('spreads broad 1.8 m paddles in #3E7F5E', () => {
    expect(ELEPHANT_EAR_LEAF_LENGTH).toBe(1.8);
    const clump = createElephantEar({ seed: 5 });
    const blades = meshes(clump).filter((m) => (m.material as THREE.MeshToonMaterial).color.getHex() === 0x3e7f5e);
    expect(blades.length).toBeGreaterThan(0);
    for (const blade of blades) {
      const size = new THREE.Box3().setFromObject(blade).getSize(new THREE.Vector3());
      // A 1.8 m blade laid out from the crown spans well over a metre of leaf.
      expect(Math.max(size.x, size.z)).toBeGreaterThan(1.1);
    }
    const h = heightOf(clump);
    expect(h).toBeGreaterThan(1.5);
    expect(h).toBeLessThan(2.8);
    disposeAll(clump);
  });
});

describe('§7 planting interleave', () => {
  it('fills every cell with the four understory species and then grove trees', () => {
    for (let worldSeed = 0; worldSeed < 4; worldSeed++) {
      for (let cx = -3; cx <= 3; cx++) {
        for (let cz = -3; cz <= 3; cz++) {
          const ox = cx * INTERLEAVE_CELL;
          const oz = cz * INTERLEAVE_CELL;
          const slots = Array.from({ length: 7 }, (_, i) =>
            speciesForSlot(worldSeed, ox + (i % 3) * 3, oz + Math.floor(i / 3) * 3, i),
          );
          for (const species of INTERLEAVE_FOUR) expect(slots.slice(0, 4)).toContain(species);
          expect(slots.slice(4).every((s) => GROVE_THREE.includes(s))).toBe(true);
        }
      }
    }
  });

  it('puts all four species inside any 20 m radius, even one centred on a cell corner', () => {
    // Every point in the world is inside some cell's 20 m radius: the circle
    // holds the 14.14 m inscribed square, which always holds a whole 10 m cell.
    const radius = 20;
    const corners: Array<[number, number]> = [
      [0, 0],
      [INTERLEAVE_CELL, INTERLEAVE_CELL],
      [INTERLEAVE_CELL, 0],
      [INTERLEAVE_CELL / 2, INTERLEAVE_CELL / 2],
      [3.7, 8.1],
      [-INTERLEAVE_CELL, 7.3],
    ];
    for (const [px, pz] of corners) {
      let fullCells = 0;
      for (let cx = -4; cx <= 4; cx++) {
        for (let cz = -4; cz <= 4; cz++) {
          const x0 = cx * INTERLEAVE_CELL;
          const z0 = cz * INTERLEAVE_CELL;
          const x1 = x0 + INTERLEAVE_CELL;
          const z1 = z0 + INTERLEAVE_CELL;
          const cornersInside =
            Math.hypot(x0 - px, z0 - pz) <= radius &&
            Math.hypot(x1 - px, z0 - pz) <= radius &&
            Math.hypot(x0 - px, z1 - pz) <= radius &&
            Math.hypot(x1 - px, z1 - pz) < radius;
          if (!cornersInside) continue;
          fullCells += 1;
          const slots = Array.from({ length: 6 }, (_, i) =>
            speciesForSlot(999, x0 + (i % 3) * 3, z0 + Math.floor(i / 3) * 3, i),
          );
          for (const species of INTERLEAVE_FOUR) expect(slots).toContain(species);
        }
      }
      expect(fullCells).toBeGreaterThan(0);
    }
  });

  it('gives a return visit the same grove', () => {
    const first = speciesForSlot(5, 12.4, -7.9, 6);
    const returnVisit = speciesForSlot(5, 12.4, -7.9, 6);
    expect(returnVisit).toBe(first);
    expect(createPlant('palm', { worldSeed: 5, x: 12.4, z: -7.9 }).name).toBe('coconut-palm');
  });

  it('builds every species in the planting vocabulary', () => {
    const all = [...INTERLEAVE_FOUR, ...GROVE_THREE];
    for (const species of all) {
      const plant = createPlant(species, { seed: 4 });
      expect(meshCount(plant)).toBeGreaterThan(1);
      disposeAll(plant);
    }
  });
});
