import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// VegetationSystem.build() fires optional GLB scatter through loadModel; in
// headless Node there is no asset server (and a retry can hang under bun), so
// the loader rejects immediately and the fail-soft scatter skips itself.
vi.mock('@/game/assets/AssetManager', () => ({
  loadModel: () => Promise.reject(new Error('GLB scatter disabled in headless test')),
  instantiate: () => {
    throw new Error('GLB scatter disabled in headless test');
  },
}));

import { TerrainSystem } from '@/game/world/TerrainSystem';
import {
  HOUSE_MARGIN_GROVE,
  HOUSE_MARGIN_UNDERSTORY,
  INTERLEAVE_CELL_MAX,
  INTERLEAVE_CELL_MIN,
  INTERLEAVE_CELL_PROBES,
  INTERLEAVE_CORE_HALF,
  INTERLEAVE_MAX_PLANTS,
  INTERLEAVE_SPACING,
  INTERLEAVE_SUBCELL,
  INTERLEAVE_SUBCELL_PROBES,
  MIN_ELEPHANT_EAR_SPACING,
  MIN_TRUNK_SPACING,
  ROAD_WEIGHT_ELEPHANT_EAR,
  ROAD_WEIGHT_TREE,
  VISTA_ELEPHANT_EAR_RADIUS,
  VISTA_KEEP_OUT,
  VISTA_TREE_RADIUS,
  VegetationSystem,
  canPlantAt,
  inHousePadAt,
  inVistaKeepOutAt,
  inWaterAt,
  interleaveCellOrder,
  interleaveLatticeCandidates,
  isGroveSpecies,
  isInterleaveGroveCell,
  planInterleavePlacements,
} from '@/game/world/VegetationSystem';
import {
  GROVE_THREE,
  INTERLEAVE_FOUR,
  type PlantSpecies,
} from '@/game/procedural/vegetation/planting';
import { createReedClumpGeometry, REED_GREENS, REED_HEIGHT_BAND } from '@/game/procedural/vegetation/reed';
import { createLilyPadGeometry, LILY_PAD_RADIUS } from '@/game/procedural/vegetation/lily';

function firstPlantable(
  terrain: TerrainSystem,
  species: PlantSpecies,
  trunks: Array<{ x: number; z: number }> = [],
): { x: number; z: number } {
  for (let z = -30; z <= 30; z += 1) {
    for (let x = -30; x <= 30; x += 1) {
      if (canPlantAt(terrain, species, x, z, trunks)) return { x, z };
    }
  }
  throw new Error(`no plantable ground found for ${species}`);
}

function uniqueVertexColors(geometry: THREE.BufferGeometry): number {
  const attr = geometry.getAttribute('color');
  const seen = new Set<string>();
  for (let i = 0; i < attr.count; i++) {
    seen.add(`${attr.getX(i).toFixed(3)},${attr.getY(i).toFixed(3)},${attr.getZ(i).toFixed(3)}`);
  }
  return seen.size;
}

describe('§7 20 m lattice planning helpers', () => {
  it('orders the 6×6 lattice cells (centres -50..50 m, 20 m apart) without duplicates', () => {
    const cells = interleaveCellOrder();
    expect(INTERLEAVE_SPACING).toBe(20);
    expect(INTERLEAVE_SUBCELL).toBe(6);
    expect(cells).toHaveLength((INTERLEAVE_CELL_MAX - INTERLEAVE_CELL_MIN + 1) ** 2); // 36
    expect(new Set(cells.map((c) => `${c.cx},${c.cz}`)).size).toBe(cells.length);

    const centreX = (c: { cx: number }) => c.cx * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2;
    const centreZ = (c: { cz: number }) => c.cz * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2;
    // Nearest cell to origin first: the four cells centred at (±10, ±10) → distance² = 200.
    expect(centreX(cells[0]!) ** 2 + centreZ(cells[0]!) ** 2).toBe(200);

    for (const c of cells) {
      expect(c.cx).toBeGreaterThanOrEqual(INTERLEAVE_CELL_MIN);
      expect(c.cx).toBeLessThanOrEqual(INTERLEAVE_CELL_MAX);
      expect(c.cz).toBeGreaterThanOrEqual(INTERLEAVE_CELL_MIN);
      expect(c.cz).toBeLessThanOrEqual(INTERLEAVE_CELL_MAX);
    }
    const xs = [...new Set(cells.map(centreX))].sort((a, b) => a - b);
    expect(xs).toEqual([-50, -30, -10, 10, 30, 50]);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBe(INTERLEAVE_SPACING);
  });

  it('hashes each species lattice anchor into a 6 m sub-cell on its 20 m cell centre, deterministically', () => {
    const cx = 0;
    const cz = -1;
    const centreX = cx * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2; // 10
    const centreZ = cz * INTERLEAVE_SPACING + INTERLEAVE_SPACING / 2; // -10
    const a = interleaveLatticeCandidates(7, 'palm', cx, cz);
    expect(a).toEqual(interleaveLatticeCandidates(7, 'palm', cx, cz));
    expect(a).not.toEqual(interleaveLatticeCandidates(8, 'palm', cx, cz));
    expect(a).toHaveLength(INTERLEAVE_SUBCELL_PROBES + INTERLEAVE_CELL_PROBES);

    // Anchor and sub-cell probes stay inside the 6 m sub-cell on the cell centre.
    for (let i = 0; i < INTERLEAVE_SUBCELL_PROBES; i++) {
      expect(Math.abs(a[i]!.x - centreX)).toBeLessThanOrEqual(INTERLEAVE_SUBCELL / 2 + 1e-9);
      expect(Math.abs(a[i]!.z - centreZ)).toBeLessThanOrEqual(INTERLEAVE_SUBCELL / 2 + 1e-9);
    }
    // Fallback probes stay inside the inner 18 m box (1 m inset from the 20 m cell edges).
    for (let i = INTERLEAVE_SUBCELL_PROBES; i < a.length; i++) {
      expect(Math.abs(a[i]!.x - centreX)).toBeLessThanOrEqual(INTERLEAVE_SPACING / 2 - 1 + 1e-9);
      expect(Math.abs(a[i]!.z - centreZ)).toBeLessThanOrEqual(INTERLEAVE_SPACING / 2 - 1 + 1e-9);
    }

    // Per-species offsets: the four understory anchors are four different
    // hashed points, so the species never line up in rows.
    const anchors = INTERLEAVE_FOUR.map((species) => interleaveLatticeCandidates(7, species, cx, cz)[0]!);
    expect(new Set(anchors.map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`)).size).toBe(4);
    for (const p of anchors) {
      expect(Math.abs(p.x - centreX)).toBeLessThanOrEqual(INTERLEAVE_SUBCELL / 2);
      expect(Math.abs(p.z - centreZ)).toBeLessThanOrEqual(INTERLEAVE_SUBCELL / 2);
    }
    // Grove anchors differ from every understory anchor too.
    for (const species of GROVE_THREE) {
      const p = interleaveLatticeCandidates(7, species, cx, cz)[0]!;
      expect(anchors.some((q) => Math.abs(q.x - p.x) < 0.01 && Math.abs(q.z - p.z) < 0.01)).toBe(false);
    }
  });

  it('gate enforces water, road corridor, house margins, vista keep-out and spacing', () => {
    const terrain = new TerrainSystem({ segments: 32 });
    const open = firstPlantable(terrain, 'palm');
    expect(canPlantAt(terrain, 'palm', open.x, open.z, [])).toBe(true);
    expect(canPlantAt(terrain, 'banana', open.x, open.z, [])).toBe(true);

    // River and creek channels.
    expect(canPlantAt(terrain, 'palm', terrain.riverCenterAt(0), 0, [])).toBe(false);
    expect(canPlantAt(terrain, 'elephantEar', terrain.creekCenterAt(4), 4, [])).toBe(false);
    expect(inWaterAt(terrain, terrain.riverCenterAt(0), 0)).toBe(true);

    // Compacted lane: off-limits to every species at its centre.
    const road = terrain.mainRoad.getPoint(0.5);
    expect(canPlantAt(terrain, 'palm', road.x, road.z, [])).toBe(false);
    expect(canPlantAt(terrain, 'elephantEar', road.x, road.z, [])).toBe(false);
    // Road corridor split: (27, -11) has roadWeight ≈ 0.80 — woody species must
    // keep > 0.92 (≥ ~4 m off the lane) while a low elephant-ear may sit there.
    expect(terrain.roadWeightAt(27, -11)).toBeGreaterThan(ROAD_WEIGHT_ELEPHANT_EAR);
    expect(terrain.roadWeightAt(27, -11)).toBeLessThanOrEqual(ROAD_WEIGHT_TREE);
    expect(canPlantAt(terrain, 'palm', 27, -11, [])).toBe(false);
    expect(canPlantAt(terrain, 'elephantEar', 27, -11, [])).toBe(true);

    // House pads: (11, 10.75) sits 5.25 m off the centre of pad (10, 16) along
    // z — outside the 3.25 + 2.0 m understory margin but inside the 3.25 + 3.0 m
    // grove margin, so an understory palm is allowed there and no grove tree is.
    expect(HOUSE_MARGIN_UNDERSTORY).toBe(2.0);
    expect(HOUSE_MARGIN_GROVE).toBe(3.0);
    expect(inHousePadAt(11, 10.75, HOUSE_MARGIN_UNDERSTORY)).toBe(false);
    expect(inHousePadAt(11, 10.75, HOUSE_MARGIN_GROVE)).toBe(true);
    expect(canPlantAt(terrain, 'palm', 11, 10.75, [])).toBe(true);
    for (const species of GROVE_THREE) expect(canPlantAt(terrain, species, 11, 10.75, [])).toBe(false);
    // Inside the 2.0 m understory margin of the same pad, even a palm is out.
    expect(inHousePadAt(11, 11.5, HOUSE_MARGIN_UNDERSTORY)).toBe(true);
    expect(canPlantAt(terrain, 'palm', 11, 11.5, [])).toBe(false);

    // Vista keep-out: 12 m around the bench (8.5,-1) and campfire (6,-2) for
    // woody species, 7 m for elephant-ears.
    expect(VISTA_TREE_RADIUS).toBe(12);
    expect(VISTA_ELEPHANT_EAR_RADIUS).toBe(7);
    expect(VISTA_KEEP_OUT).toEqual([{ x: 8.5, z: -1 }, { x: 6, z: -2 }]);
    for (const species of ['palm', 'areca', 'banana', 'bamboo', 'sakura', 'momiji'] as PlantSpecies[]) {
      expect(inVistaKeepOutAt(8.5, 7, species), `${species} 8 m from bench`).toBe(true);
    }
    expect(inVistaKeepOutAt(8.5, 7, 'elephantEar')).toBe(false); // 8 m from bench, > 7 m
    expect(inVistaKeepOutAt(8.5, 5, 'elephantEar')).toBe(true); // 6 m from bench
    expect(inVistaKeepOutAt(8.5, 12, 'palm')).toBe(false); // 13 m from bench, >12 m from campfire
    expect(inVistaKeepOutAt(6, -13, 'palm')).toBe(true); // 11 m from campfire, 12.3 m from bench
    expect(inVistaKeepOutAt(6, -13, 'elephantEar')).toBe(false);
    expect(inVistaKeepOutAt(6, -16, 'palm')).toBe(false);
    // The old capture spot (13, 4) sits inside both the tree and elephant-ear keep-outs.
    expect(inVistaKeepOutAt(13, 4, 'palm')).toBe(true);
    expect(inVistaKeepOutAt(13, 4, 'elephantEar')).toBe(true);

    // Spacing: woody species need 2.4 m from registered trunks, elephant-ears
    // 1.5 m; new woody plants also keep 1.5 m off elephant-ear clumps.
    const trunkAt = (d: number) => [{ x: open.x - d, z: open.z }];
    expect(MIN_TRUNK_SPACING).toBe(2.4);
    expect(MIN_ELEPHANT_EAR_SPACING).toBe(1.5);
    expect(canPlantAt(terrain, 'palm', open.x, open.z, trunkAt(MIN_TRUNK_SPACING - 0.4))).toBe(false);
    expect(canPlantAt(terrain, 'palm', open.x, open.z, trunkAt(MIN_TRUNK_SPACING + 0.2))).toBe(true);
    expect(canPlantAt(terrain, 'elephantEar', open.x, open.z, trunkAt(MIN_ELEPHANT_EAR_SPACING - 0.1))).toBe(false);
    expect(canPlantAt(terrain, 'elephantEar', open.x, open.z, trunkAt(MIN_ELEPHANT_EAR_SPACING + 0.1))).toBe(true);
    expect(canPlantAt(terrain, 'palm', open.x, open.z, [], trunkAt(MIN_ELEPHANT_EAR_SPACING - 0.1))).toBe(false);
    expect(canPlantAt(terrain, 'palm', open.x, open.z, [], trunkAt(MIN_ELEPHANT_EAR_SPACING + 0.1))).toBe(true);

    // Outside the ±45 m core (+1 m tolerance) nothing is added.
    expect(canPlantAt(terrain, 'palm', 50, 0, [])).toBe(false);
    terrain.dispose();
  });
});

describe('§7 interleave wiring + §9 water-edge flora', () => {
  let terrain: TerrainSystem;
  let veg: VegetationSystem;
  let added: THREE.Object3D[];
  let preExistingTrunks: Array<{ x: number; z: number }>;

  beforeAll(async () => {
    // Default terrain (segments 96) matches the shipped game world.
    terrain = new TerrainSystem();
    veg = new VegetationSystem(terrain);
    await veg.build();
    added = veg.group.children.filter((c) => typeof c.userData.interleaveSpecies === 'string');
    preExistingTrunks = veg.trunks.filter((t) => !t.species).map((t) => ({ x: t.x, z: t.z }));
  }, 15000);

  afterAll(() => {
    veg.dispose();
    terrain.dispose();
  });

  it('adds a breathable 20 m lattice layer: ~25–30 per understory species, 12–18 grove trees, 90–130 total', () => {
    expect(added.length).toBeGreaterThanOrEqual(90);
    expect(added.length).toBeLessThanOrEqual(INTERLEAVE_MAX_PLANTS);
    expect(INTERLEAVE_MAX_PLANTS).toBeLessThanOrEqual(130);

    const counts = new Map<PlantSpecies, number>();
    for (const p of added) {
      const species = p.userData.interleaveSpecies as PlantSpecies;
      counts.set(species, (counts.get(species) ?? 0) + 1);
    }
    let understory = 0;
    for (const species of INTERLEAVE_FOUR) {
      const n = counts.get(species) ?? 0;
      expect(n, `${species} count`).toBeGreaterThanOrEqual(24);
      expect(n, `${species} count`).toBeLessThanOrEqual(31);
      understory += n;
    }
    let grove = 0;
    for (const species of GROVE_THREE) {
      const n = counts.get(species) ?? 0;
      expect(n, `${species} grove count`).toBeGreaterThan(0);
      grove += n;
    }
    expect(grove).toBeGreaterThanOrEqual(12);
    expect(grove).toBeLessThanOrEqual(18);
    expect(understory + grove).toBe(added.length);

    // Hand-placed vegetation survives: hero sakura (-13,-4) + dozens of authored trunks.
    expect(preExistingTrunks.length).toBeGreaterThan(30);
    expect(preExistingTrunks.some((t) => Math.hypot(t.x + 13, t.z + 4) < 1e-6)).toBe(true);
  });

  it('keeps the bench/campfire vista open while every understory species stands within 25 m', () => {
    const benchX = 8.5;
    const benchZ = -1;
    const campX = 6;
    const campZ = -2;
    const near25 = new Map<PlantSpecies, number>();
    let treesInBenchKeepOut = 0;
    let treesInCampKeepOut = 0;
    let softInBenchKeepOut = 0;
    let softInCampKeepOut = 0;
    let nearestTreeToBench = Infinity;
    let nearestTreeToCamp = Infinity;
    let nearestWoodyToCapture = Infinity;

    for (const p of added) {
      const species = p.userData.interleaveSpecies as PlantSpecies;
      const soft = species === 'elephantEar';
      const x = p.position.x;
      const z = p.position.z;
      const db = Math.hypot(x - benchX, z - benchZ);
      const dc = Math.hypot(x - campX, z - campZ);
      if (db <= 25) near25.set(species, (near25.get(species) ?? 0) + 1);
      if (soft) {
        if (db <= VISTA_ELEPHANT_EAR_RADIUS) softInBenchKeepOut++;
        if (dc <= VISTA_ELEPHANT_EAR_RADIUS) softInCampKeepOut++;
      } else {
        nearestTreeToBench = Math.min(nearestTreeToBench, db);
        nearestTreeToCamp = Math.min(nearestTreeToCamp, dc);
        nearestWoodyToCapture = Math.min(nearestWoodyToCapture, Math.hypot(x - 13, z - 4));
        if (db <= VISTA_TREE_RADIUS) treesInBenchKeepOut++;
        if (dc <= VISTA_TREE_RADIUS) treesInCampKeepOut++;
      }
    }

    expect(treesInBenchKeepOut).toBe(0);
    expect(treesInCampKeepOut).toBe(0);
    expect(softInBenchKeepOut).toBe(0);
    expect(softInCampKeepOut).toBe(0);
    expect(nearestTreeToBench).toBeGreaterThan(VISTA_TREE_RADIUS);
    expect(nearestTreeToCamp).toBeGreaterThan(VISTA_TREE_RADIUS);
    // No palm trunk/canopy at the old capture spot (13, 4): nearest woody plant is > 6 m away.
    expect(nearestWoodyToCapture).toBeGreaterThan(6);

    // The grove frames the view from further back: every understory species within 25 m of the bench.
    for (const species of INTERLEAVE_FOUR) {
      expect(near25.get(species) ?? 0, `${species} within 25 m of bench`).toBeGreaterThan(0);
    }
  });

  it('registers matching trunk colliders for every woody species and none for elephant-ears', () => {
    const benchX = 8.5;
    const benchZ = -1;
    for (const species of INTERLEAVE_FOUR) {
      const near = added.filter(
        (p) =>
          p.userData.interleaveSpecies === species &&
          Math.hypot(p.position.x - benchX, p.position.z - benchZ) <= 25,
      );
      expect(near.length, `${species} near the village and bench`).toBeGreaterThan(0);
      if (species === 'elephantEar') {
        // A soft clump: no solid trunk collider that would block paths/footholds.
        expect(veg.trunks.some((t) => t.species === 'elephantEar')).toBe(false);
      } else {
        for (const p of near) {
          const t = veg.trunks.find(
            (trunk) => trunk.species === species && trunk.x === p.position.x && trunk.z === p.position.z,
          );
          expect(t, `${species} trunk at ${p.position.x.toFixed(1)},${p.position.z.toFixed(1)}`).toBeDefined();
          expect(t!.radius).toBeGreaterThanOrEqual(0.2);
          expect(t!.radius).toBeLessThanOrEqual(0.28);
          expect(t!.top).toBeGreaterThan(p.position.y + 1);
        }
      }
    }

    // Every added plant either has exactly one matching collider or is an elephant-ear.
    let colliderMisses = 0;
    let softWithCollider = 0;
    for (const p of added) {
      const species = p.userData.interleaveSpecies as PlantSpecies;
      const match = veg.trunks.filter((t) => t.x === p.position.x && t.z === p.position.z && t.species === species);
      if (species === 'elephantEar') softWithCollider += match.length;
      else if (match.length !== 1) colliderMisses++;
    }
    expect(colliderMisses).toBe(0);
    expect(softWithCollider).toBe(0);
  });

  it('respects every exclusion: height, water, house margins, road corridor, vista keep-out and spacing', () => {
    let badCore = 0;
    let badGround = 0;
    let badWater = 0;
    let badHouse = 0;
    let badRoad = 0;
    let badVista = 0;
    let badExistingSpacing = 0;
    let badPairSpacing = 0;
    const placed: Array<{ x: number; z: number; soft: boolean }> = [];

    for (const p of added) {
      const species = p.userData.interleaveSpecies as PlantSpecies;
      const soft = species === 'elephantEar';
      const grove = isGroveSpecies(species);
      const x = p.position.x;
      const z = p.position.z;
      if (Math.abs(x) > INTERLEAVE_CORE_HALF || Math.abs(z) > INTERLEAVE_CORE_HALF) badCore++;
      if (!(terrain.heightAt(x, z) > -0.05)) badGround++;
      if (inWaterAt(terrain, x, z)) badWater++;
      if (inHousePadAt(x, z, grove ? HOUSE_MARGIN_GROVE : HOUSE_MARGIN_UNDERSTORY)) badHouse++;
      if (!(terrain.roadWeightAt(x, z) > (soft ? ROAD_WEIGHT_ELEPHANT_EAR : ROAD_WEIGHT_TREE))) badRoad++;
      if (inVistaKeepOutAt(x, z, species)) badVista++;

      const trunkGap = soft ? MIN_ELEPHANT_EAR_SPACING : MIN_TRUNK_SPACING;
      for (const t of preExistingTrunks) {
        if (Math.hypot(x - t.x, z - t.z) <= trunkGap) badExistingSpacing++;
      }
      for (const q of placed) {
        const required = soft || q.soft ? MIN_ELEPHANT_EAR_SPACING : MIN_TRUNK_SPACING;
        if (Math.hypot(x - q.x, z - q.z) <= required) badPairSpacing++;
      }
      placed.push({ x, z, soft });
    }

    expect(badCore).toBe(0);
    expect(badGround).toBe(0);
    expect(badWater).toBe(0);
    expect(badHouse).toBe(0);
    expect(badRoad).toBe(0);
    expect(badVista).toBe(0);
    expect(badExistingSpacing).toBe(0);
    expect(badPairSpacing).toBe(0);
  });

  it('is deterministic from hashed lattices and keeps the ~20 m promise across the plantable core', () => {
    const worldSeed = terrain.opts.seed;
    const first = planInterleavePlacements(terrain, preExistingTrunks, worldSeed);
    const second = planInterleavePlacements(terrain, preExistingTrunks, worldSeed);
    expect(second).toEqual(first);
    expect(first).toHaveLength(added.length);

    let latticeCount = 0;
    let coverageCount = 0;
    for (let i = 0; i < first.length; i++) {
      const e = first[i]!;
      const p = added[i]!;
      expect(p.userData.interleaveSpecies).toBe(e.species);
      expect(p.position.x).toBeCloseTo(e.x, 6);
      expect(p.position.z).toBeCloseTo(e.z, 6);
      expect(p.userData.interleaveCell).toEqual([e.cx, e.cz]);
      expect(e.cx).toBeGreaterThanOrEqual(INTERLEAVE_CELL_MIN);
      expect(e.cx).toBeLessThanOrEqual(INTERLEAVE_CELL_MAX);
      expect(e.cz).toBeGreaterThanOrEqual(INTERLEAVE_CELL_MIN);
      expect(e.cz).toBeLessThanOrEqual(INTERLEAVE_CELL_MAX);
      expect(e.cx).toBe(Math.floor(e.x / INTERLEAVE_SPACING));
      expect(e.cz).toBe(Math.floor(e.z / INTERLEAVE_SPACING));

      if (e.source === 'lattice') {
        latticeCount++;
        // The built plant sits on one of its species' hashed 20 m lattice candidates.
        const candidates = interleaveLatticeCandidates(worldSeed, e.species, e.cx, e.cz);
        expect(candidates.some((c) => Math.abs(c.x - e.x) < 1e-9 && Math.abs(c.z - e.z) < 1e-9)).toBe(true);
        if (isGroveSpecies(e.species)) {
          expect(isInterleaveGroveCell(worldSeed, e.species, e.cx, e.cz)).toBe(true);
        }
      } else {
        coverageCount++;
        expect(e.source).toBe('coverage');
      }
    }
    // The lattice does nearly all the planting; only a few coverage top-ups fill gaps.
    expect(latticeCount).toBeGreaterThanOrEqual(110);
    expect(coverageCount).toBeLessThanOrEqual(10);

    // A different world seed builds a different grove.
    const other = planInterleavePlacements(terrain, preExistingTrunks, worldSeed + 1);
    expect(other.map((p) => `${p.species}@${p.x.toFixed(2)},${p.z.toFixed(2)}`)).not.toEqual(
      first.map((p) => `${p.species}@${p.x.toFixed(2)},${p.z.toFixed(2)}`),
    );

    // Coverage: sample dry circles on a 4 m grid over the ±40 m core. Circles
    // centred in the river are skipped, and circles centred inside the 12 m
    // vista keep-out are exempt: no woody species may stand within 12 m of the
    // bench or campfire by design, so a circle centred in that clearing can
    // lack a tree species even though its outer ring is planted. Every other
    // dry circle holds all four understory species within 20 m.
    let checked = 0;
    const missingCircles: string[] = [];
    for (let x = -40; x <= 40; x += 4) {
      for (let z = -40; z <= 40; z += 4) {
        if (inWaterAt(terrain, x, z)) continue;
        if (inVistaKeepOutAt(x, z, 'palm')) continue;
        checked++;
        const near = first.filter((p) => Math.hypot(p.x - x, p.z - z) <= 20);
        const missing = INTERLEAVE_FOUR.filter((s) => !near.some((p) => p.species === s));
        if (missing.length > 0) missingCircles.push(`(${x},${z}): ${missing.join(', ')}`);
      }
    }
    expect(checked).toBeGreaterThan(250);
    expect(missingCircles).toEqual([]);
  });

  it('builds deterministic reed and lily geometry with the §9 palettes', () => {
    const reedA = createReedClumpGeometry(11);
    const reedB = createReedClumpGeometry(11);
    reedA.computeBoundingBox();
    reedB.computeBoundingBox();
    expect(reedA.boundingBox!.max.y).toBeGreaterThan(0.9);
    expect(reedA.boundingBox!.max.y).toBeLessThanOrEqual(1.01);
    // Leaning blade bases may dip a few millimetres into the mud, never float.
    expect(reedA.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.02);
    expect(reedA.boundingBox!.equals(reedB.boundingBox!)).toBe(true);
    expect(uniqueVertexColors(reedA)).toBe(REED_GREENS.length);
    expect(REED_GREENS.length).toBeGreaterThanOrEqual(2);
    expect(REED_GREENS.length).toBeLessThanOrEqual(3);

    const lilyA = createLilyPadGeometry(5);
    const lilyB = createLilyPadGeometry(5);
    lilyA.computeBoundingBox();
    lilyB.computeBoundingBox();
    expect(lilyA.boundingBox!.max.x).toBeGreaterThan(LILY_PAD_RADIUS * 0.95);
    expect(lilyA.boundingBox!.min.x).toBeLessThan(-LILY_PAD_RADIUS * 0.95);
    expect(lilyA.boundingBox!.max.y).toBeGreaterThan(0.1); // flower blob rises above the pad
    expect(lilyA.boundingBox!.equals(lilyB.boundingBox!)).toBe(true);
    expect(uniqueVertexColors(lilyA)).toBeGreaterThanOrEqual(3);
  });

  it('instances riverbank reeds and floating lily pads in two registered draw calls', () => {
    const reeds = veg.group.children.find((c) => c.name === 'instanced-reeds') as THREE.InstancedMesh | undefined;
    const lilies = veg.group.children.find((c) => c.name === 'instanced-lily-pads') as THREE.InstancedMesh | undefined;
    expect(reeds).toBeInstanceOf(THREE.InstancedMesh);
    expect(lilies).toBeInstanceOf(THREE.InstancedMesh);
    expect(reeds!.count).toBeGreaterThan(60);
    expect(lilies!.count).toBeGreaterThan(30);

    const internals = veg as unknown as { instancedMeshes: THREE.InstancedMesh[] };
    const registered = internals.instancedMeshes.map((m) => m.name);
    expect(registered).toContain('instanced-reeds');
    expect(registered).toContain('instanced-lily-pads');

    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const half = terrain.opts.riverHalfWidth;
    const dockX = terrain.riverCenterAt(6) + half + 0.5;
    const dockZ = 6;
    const southX = terrain.riverCenterAt(28);

    // Reeds hug both river banks and the creek edges, never rooted deep under
    // water, never on the bridge/dock zones.
    let reedsOnBank = 0;
    let reedMinY = Infinity;
    let reedMaxY = -Infinity;
    let reedMinH = Infinity;
    let reedMaxH = -Infinity;
    let reedMinObstacle = Infinity;
    for (let i = 0; i < reeds!.count; i++) {
      reeds!.getMatrixAt(i, mat4);
      mat4.decompose(pos, quat, scl);
      reedMinY = Math.min(reedMinY, pos.y);
      reedMaxY = Math.max(reedMaxY, pos.y);
      reedMinH = Math.min(reedMinH, scl.y);
      reedMaxH = Math.max(reedMaxH, scl.y);
      reedMinObstacle = Math.min(
        reedMinObstacle,
        Math.hypot(pos.x - 18, pos.z + 2),
        Math.hypot(pos.x - dockX, pos.z - dockZ),
        Math.hypot(pos.x - southX, pos.z - 28),
      );
      const riverD = Math.abs(pos.x - terrain.riverCenterAt(pos.z));
      const creekD = Math.abs(pos.x - terrain.creekCenterAt(pos.z));
      const onRiverBank = riverD >= half - 0.31 && riverD <= half + 0.81;
      const onCreekEdge = pos.z >= -24.6 && pos.z <= 20.6 && creekD >= 3.04 && creekD <= 4.11;
      if (onRiverBank || onCreekEdge) reedsOnBank++;
    }
    expect(reedsOnBank).toBe(reeds!.count);
    expect(reedMinObstacle).toBeGreaterThan(3.0);
    expect(reedMinY).toBeGreaterThanOrEqual(-0.55 - 0.15 - 1e-6);
    expect(reedMaxY).toBeLessThanOrEqual(-0.22 + 0.9 + 1e-6);
    expect(reedMinH).toBeGreaterThanOrEqual(REED_HEIGHT_BAND.min + 0.01);
    expect(reedMaxH).toBeLessThanOrEqual(REED_HEIGHT_BAND.max + 1e-6);
    expect(reeds!.castShadow).toBe(true);

    // Reed sway reuses the grass wind pattern on the shared grassTime uniform.
    const reedMat = reeds!.material as THREE.MeshStandardMaterial;
    expect(reedMat.vertexColors).toBe(true);
    expect(reedMat.customProgramCacheKey()).toBe('reed-wind');
    const fakeShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: 'void main() {\n#include <begin_vertex>\n}',
      fragmentShader: '',
    };
    veg.update(1.25);
    reedMat.onBeforeCompile(
      fakeShader as unknown as Parameters<typeof reedMat.onBeforeCompile>[0],
      undefined as unknown as Parameters<typeof reedMat.onBeforeCompile>[1],
    );
    expect(fakeShader.uniforms.uTime?.value).toBe(1.25);
    expect(fakeShader.vertexShader).toContain('reedSway');

    // Lily pads float on the authored waterline heights in the calm bands
    // between deep centre and bank reeds; only "a few" carry an upright bloom.
    let liliesOnCalmWater = 0;
    let flowered = 0;
    let flipped = 0;
    let lilyMinObstacle = Infinity;
    for (let i = 0; i < lilies!.count; i++) {
      lilies!.getMatrixAt(i, mat4);
      mat4.decompose(pos, quat, scl);
      const riverY = -0.55 + 0.07;
      const creekY = -0.22 + 0.07;
      // River pads now run out into the outer ring (z ±122); creek pads stay in the village.
      const onRiver = Math.abs(pos.y - riverY) < 1e-6 && pos.z >= -122 && pos.z <= 122;
      const onCreek = Math.abs(pos.y - creekY) < 1e-6 && pos.z >= -24 && pos.z <= 20;
      const riverD = Math.abs(pos.x - terrain.riverCenterAt(pos.z));
      const creekD = Math.abs(pos.x - terrain.creekCenterAt(pos.z));
      if ((onRiver && riverD >= 1.79 && riverD <= 5.61) || (onCreek && creekD >= 0.79 && creekD <= 2.41)) {
        liliesOnCalmWater++;
      }
      // Flowering pads stay upright (yaw only); flowerless pads are flipped π about X.
      if (quat.x > 0.5) flipped++;
      else if (Math.abs(quat.x) < 1e-6) flowered++;
      lilyMinObstacle = Math.min(
        lilyMinObstacle,
        Math.hypot(pos.x - 18, pos.z + 2),
        Math.hypot(pos.x - dockX, pos.z - dockZ),
        Math.hypot(pos.x - southX, pos.z - 28),
      );
    }
    expect(liliesOnCalmWater).toBe(lilies!.count);
    expect(lilyMinObstacle).toBeGreaterThan(3.0);
    expect(flowered).toBeGreaterThan(0);
    expect(flowered).toBeLessThan(lilies!.count * 0.5);
    expect(flipped).toBe(lilies!.count - flowered);
    expect((lilies!.material as THREE.MeshStandardMaterial).side).toBe(THREE.DoubleSide);
  });

  it('disposes the whole vegetation layer, including both new instanced meshes', () => {
    const internals = veg as unknown as {
      instancedMeshes: THREE.InstancedMesh[];
      ownedMaterials: THREE.Material[];
    };
    const names = internals.instancedMeshes.map((m) => m.name);
    expect(names).toContain('instanced-reeds');
    expect(names).toContain('instanced-lily-pads');
    // Meadow grass, verge grass, flowers, path stones + reeds + lily pads.
    expect(internals.instancedMeshes.length).toBeGreaterThanOrEqual(6);

    veg.dispose();
    expect(veg.group.children).toHaveLength(0);
    expect(internals.instancedMeshes).toHaveLength(0);
    expect(internals.ownedMaterials).toHaveLength(0);
  });
});
