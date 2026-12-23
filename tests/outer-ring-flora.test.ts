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
  OUTER_BUSH_TARGET,
  OUTER_FLOWER_TARGET,
  OUTER_GRASS_TARGET,
  OUTER_RING_INNER,
  OUTER_RING_OUTER,
  OUTER_ROCK_TARGET,
  OUTER_SCATTER_INNER,
  OUTER_SCATTER_OUTER,
  OUTER_SLOPE_COVER,
  OUTER_SLOPE_TREE,
  OUTER_TREE_EDGE,
  OUTER_TRUNK_SPACING,
  VegetationSystem,
  inWaterAt,
  isDryLandAt,
} from '@/game/world/VegetationSystem';

function findInstanced(veg: VegetationSystem, name: string): THREE.InstancedMesh {
  const mesh = veg.group.children.find((c) => c.name === name);
  expect(mesh, name).toBeInstanceOf(THREE.InstancedMesh);
  return mesh as THREE.InstancedMesh;
}

function instanceDigest(mesh: THREE.InstancedMesh): string {
  let h = mesh.count;
  const arr = mesh.instanceMatrix.array;
  for (let i = 0; i < mesh.count * 16; i++) {
    h = (Math.imul(h, 31) + Math.round((arr[i] as number) * 100)) | 0;
  }
  return `${mesh.count}:${h}`;
}

describe('outer ring flora (radius ~64–124 m)', () => {
  let terrain: TerrainSystem;
  let veg: VegetationSystem;

  beforeAll(async () => {
    terrain = new TerrainSystem(); // default 256 m home terrain, segments 96
    veg = new VegetationSystem(terrain);
    await veg.build();
  }, 15000);

  afterAll(() => {
    veg.dispose();
    terrain.dispose();
  });

  it('fills the ring 64–128 m with outer groves: > 150 ring trunks, 190–220 outer trees, sentinels, all stand types', () => {
    const ringTrunks = veg.trunks.filter((t) => {
      const r = Math.hypot(t.x, t.z);
      return r > 64 && r < 128;
    });
    expect(ringTrunks.length).toBeGreaterThan(150);

    const outer = veg.trunks.filter((t) => t.layer === 'outer');
    expect(outer.length).toBeGreaterThanOrEqual(190);
    expect(outer.length).toBeLessThanOrEqual(220);

    const counts = new Map<string, number>();
    for (const t of outer) counts.set(t.species!, (counts.get(t.species!) ?? 0) + 1);

    // Distinct stand types: doubled Kerala set (4 river stands), sakura, momiji,
    // two bamboo-run stands, pine copses and broadleaf ghibli groves.
    const standMins: Array<[string, number]> = [
      ['palm', 10],
      ['banana', 6],
      ['areca', 6],
      ['sakura', 24],
      ['momiji', 24],
      ['bamboo', 8], // two stands of 5–6 runs
      ['pine', 24],
      ['ghibli', 32],
    ];
    for (const [species, min] of standMins) {
      expect(counts.get(species) ?? 0, `${species} outer trees`).toBeGreaterThanOrEqual(min);
    }

    // A handful of lone sentinel trees sit in the clearings between groves.
    const sentinels = outer.filter((t) => t.sentinel);
    expect(sentinels.length).toBeGreaterThanOrEqual(6);
    const groveTrees = outer.filter((t) => !t.sentinel);
    for (const s of sentinels) {
      for (const g of groveTrees) {
        expect(Math.hypot(s.x - g.x, s.z - g.z), 'sentinel sits clear of every grove tree').toBeGreaterThan(10.5);
      }
    }

    // Kerala set stands sit on dry ground in the river's wet band.
    for (const t of outer.filter((o) => ['palm', 'banana', 'areca'].includes(o.species!))) {
      const riverDist = Math.abs(t.x - terrain.riverCenterAt(t.z));
      expect(riverDist).toBeGreaterThan(terrain.opts.riverHalfWidth);
      expect(riverDist).toBeLessThan(terrain.opts.riverHalfWidth + 23);
    }

    // Variety: several distinct trunk radii (bamboo .30, areca .20, momiji .22,
    // sakura/palm/banana/pine .24, ghibli .26) and trees in all four quadrants.
    const radii = new Set(outer.map((t) => t.radius.toFixed(2)));
    expect(radii.size).toBeGreaterThanOrEqual(5);
    const quadrants = new Set(outer.map((t) => `${t.x >= 0 ? 'E' : 'W'}${t.z >= 0 ? 'S' : 'N'}`));
    expect(quadrants.size).toBe(4);

    // Every outer tree has a sensible collider top above the ground.
    for (const t of outer) {
      expect(t.top).toBeGreaterThan(terrain.heightAt(t.x, t.z) + 1);
      expect(t.radius).toBeGreaterThanOrEqual(0.2);
      expect(t.radius).toBeLessThanOrEqual(0.3);
    }
  });

  it('keeps every outer tree dry (water-proximity gate + −2.8 m floor), gentle, in the ring, away from the edge and spaced ≥ 2.2 m', () => {
    const outer = veg.trunks.filter((t) => t.layer === 'outer');
    let badRing = 0;
    let badEdge = 0;
    let badGround = 0;
    let badSlope = 0;
    let badRiver = 0;
    let badCreek = 0;
    let badSpacing = 0;

    for (const t of outer) {
      const r = Math.hypot(t.x, t.z);
      if (r < OUTER_RING_INNER || r > OUTER_RING_OUTER) badRing++;
      // ≥ 9 m inside the ±128 m terrain edge (also < 124 m).
      if (Math.abs(t.x) >= 124 || Math.abs(t.z) >= 124) badEdge++;
      if (Math.abs(t.x) >= OUTER_TREE_EDGE || Math.abs(t.z) >= OUTER_TREE_EDGE) badEdge++;
      // Dry = outside the river/creek water bands and above the deepest river
      // bed (−2.8 m); low-lying meadows below −0.05 m are valid planting land.
      if (!isDryLandAt(terrain, t.x, t.z)) badGround++;
      if (terrain.slopeAt(t.x, t.z) >= OUTER_SLOPE_TREE) badSlope++;
      if (Math.abs(t.x - terrain.riverCenterAt(t.z)) <= terrain.opts.riverHalfWidth) badRiver++;
      if (t.z > -26 && t.z < 22 && Math.abs(t.x - terrain.creekCenterAt(t.z)) <= 3.8) badCreek++;
      for (const other of veg.trunks) {
        if (other !== t && Math.hypot(t.x - other.x, t.z - other.z) < OUTER_TRUNK_SPACING - 1e-9) {
          badSpacing++;
          break;
        }
      }
    }

    expect(badRing).toBe(0);
    expect(badEdge).toBe(0);
    expect(badGround).toBe(0);
    expect(badSlope).toBe(0);
    expect(badRiver).toBe(0);
    expect(badCreek).toBe(0);
    expect(badSpacing).toBe(0);

    // Low ground is genuinely planted now: many outer trees stand below −0.05 m
    // in the basins/meadows that the old absolute height floor left bare.
    const lowOuterTrees = outer.filter((t) => terrain.heightAt(t.x, t.z) < -0.05).length;
    expect(lowOuterTrees).toBeGreaterThan(20);
  });

  it('extends the instanced grass and wildflower layers into the ring on the same meshes', () => {
    const grass = findInstanced(veg, 'instanced-grass');
    const flowers = findInstanced(veg, 'instanced-flowers');

    // Inner layers cap at 4200 grass / 442 flowers; outer points are appended.
    expect(OUTER_GRASS_TARGET).toBeGreaterThanOrEqual(9000);
    expect(OUTER_GRASS_TARGET).toBeLessThanOrEqual(11000);
    expect(OUTER_FLOWER_TARGET).toBeGreaterThanOrEqual(900);
    expect(OUTER_FLOWER_TARGET).toBeLessThanOrEqual(1000);
    expect(grass.count).toBeGreaterThanOrEqual(4200 + OUTER_GRASS_TARGET);
    expect(grass.count).toBeGreaterThan(13000);
    expect(flowers.count).toBeGreaterThanOrEqual(442 + OUTER_FLOWER_TARGET);
    expect(flowers.count).toBeGreaterThan(1300);

    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    let outerGrass = 0;
    let outerFlowers = 0;
    let lowGrass = 0;
    let lowFlowers = 0;
    let badCover = 0;
    let lowlandGrass = 0;
    let lowlandFlowers = 0;
    const scan = (mesh: THREE.InstancedMesh, isGrass: boolean) => {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, mat4);
        pos.setFromMatrixPosition(mat4);
        const r = Math.hypot(pos.x, pos.z);
        // Low western basin probe point: (-65, 30) sits at ~-0.67 m, far from
        // any water body, so the water-proximity gate must plant it.
        if (Math.hypot(pos.x + 65, pos.z - 30) <= 15) {
          if (isGrass) lowlandGrass++;
          else lowlandFlowers++;
        }
        if (r < 60) continue;
        const y = terrain.heightAt(pos.x, pos.z);
        if (isGrass) {
          outerGrass++;
          if (y < -0.05) lowGrass++;
        } else {
          outerFlowers++;
          if (y < -0.05) lowFlowers++;
        }
        if (r < OUTER_SCATTER_INNER || r > OUTER_SCATTER_OUTER) badCover++;
        if (Math.abs(pos.x) >= 124 || Math.abs(pos.z) >= 124) badCover++;
        if (inWaterAt(terrain, pos.x, pos.z)) badCover++;
        // Water-proximity dry gate: outside the river/creek bands and y > −2.8.
        if (!isDryLandAt(terrain, pos.x, pos.z, y)) badCover++;
        if (terrain.slopeAt(pos.x, pos.z) >= OUTER_SLOPE_COVER) badCover++;
      }
    };
    scan(grass, true);
    scan(flowers, false);
    expect(outerGrass).toBe(OUTER_GRASS_TARGET);
    expect(outerFlowers).toBe(OUTER_FLOWER_TARGET);
    expect(badCover).toBe(0);

    // Low basins are no longer bare: plenty of cover stands below −0.05 m, and
    // the western meadow around (-65, 30) has grass, flowers and nearby trunks.
    expect(lowGrass).toBeGreaterThan(1000);
    expect(lowFlowers).toBeGreaterThan(100);
    expect(terrain.heightAt(-65, 30)).toBeLessThan(-0.3);
    expect(inWaterAt(terrain, -65, 30)).toBe(false);
    expect(isDryLandAt(terrain, -65, 30)).toBe(true);
    expect(lowlandGrass, 'outer grass within 15 m of (-65, 30)').toBeGreaterThan(10);
    expect(lowlandFlowers, 'outer flowers within 15 m of (-65, 30)').toBeGreaterThan(0);
    expect(
      veg.trunks.some((t) => Math.hypot(t.x + 65, t.z - 30) <= 25),
      'at least one trunk within 25 m of (-65, 30)',
    ).toBe(true);

    // Outer grass shares the wind-shader material and both meshes stay registered for disposal.
    expect(grass.material).toBe(veg.grassMaterial);
    const registered = (veg as unknown as { instancedMeshes: THREE.InstancedMesh[] }).instancedMeshes;
    expect(registered).toContain(grass);
    expect(registered).toContain(flowers);
  });

  it('adds outer bushes, rocks and elephant-ear clumps, and extends reeds/lilies down the river', () => {
    const bushes = veg.group.children.filter((c) => c.userData.outerProp === 'bush');
    const rocks = veg.group.children.filter((c) => c.userData.outerProp === 'rock');
    const ears = veg.group.children.filter((c) => c.userData.outerProp === 'elephantEar');
    expect(bushes.length).toBe(OUTER_BUSH_TARGET);
    expect(rocks.length).toBe(OUTER_ROCK_TARGET);
    expect(bushes.length).toBeGreaterThanOrEqual(50);
    expect(rocks.length).toBeGreaterThanOrEqual(40);
    expect(ears.length).toBeGreaterThanOrEqual(16);
    expect(ears.length).toBeLessThanOrEqual(28);
    // Elephant-ear clumps are soft: no trunk collider is registered for them.
    expect(veg.trunks.some((t) => t.species === 'elephantEar')).toBe(false);

    let badEars = 0;
    for (const ear of ears) {
      const x = ear.position.x;
      const z = ear.position.z;
      const r = Math.hypot(x, z);
      if (r < OUTER_RING_INNER || r > OUTER_RING_OUTER) badEars++;
      if (Math.abs(x) >= OUTER_TREE_EDGE || Math.abs(z) >= OUTER_TREE_EDGE) badEars++;
      if (!isDryLandAt(terrain, x, z)) badEars++;
      if (terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) badEars++;
      // Handful of clumps sits along the riverbank near the Kerala stands.
      if (Math.abs(x - terrain.riverCenterAt(z)) > terrain.opts.riverHalfWidth + 25) badEars++;
    }
    expect(badEars).toBe(0);

    let badProps = 0;
    for (const prop of [...bushes, ...rocks]) {
      const x = prop.position.x;
      const z = prop.position.z;
      const r = Math.hypot(x, z);
      if (r < OUTER_SCATTER_INNER || r > 122) badProps++;
      if (!isDryLandAt(terrain, x, z)) badProps++;
      if (terrain.slopeAt(x, z) >= OUTER_SLOPE_TREE) badProps++;
      if (veg.trunks.some((t) => Math.hypot(x - t.x, z - t.z) < OUTER_TRUNK_SPACING - 1e-9)) badProps++;
    }
    expect(badProps).toBe(0);

    const reeds = findInstanced(veg, 'instanced-reeds');
    const lilies = findInstanced(veg, 'instanced-lily-pads');
    // Inner counts before the outer ring were 168 reeds / 84 lily pads.
    expect(reeds.count).toBeGreaterThan(168 + 100);
    expect(lilies.count).toBeGreaterThan(84 + 20);

    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    let outerReeds = 0;
    let outerLilies = 0;
    let badWaterFlora = 0;
    for (let i = 0; i < reeds.count; i++) {
      reeds.getMatrixAt(i, mat4);
      pos.setFromMatrixPosition(mat4);
      if (Math.abs(pos.z) <= 64) continue;
      outerReeds++;
      const d = Math.abs(pos.x - terrain.riverCenterAt(pos.z));
      if (d < terrain.opts.riverHalfWidth - 0.31 || d > terrain.opts.riverHalfWidth + 0.81) badWaterFlora++;
      if (pos.y < -0.55 - 0.15 - 1e-6) badWaterFlora++;
    }
    for (let i = 0; i < lilies.count; i++) {
      lilies.getMatrixAt(i, mat4);
      pos.setFromMatrixPosition(mat4);
      if (Math.abs(pos.z) <= 64) continue;
      outerLilies++;
      const d = Math.abs(pos.x - terrain.riverCenterAt(pos.z));
      if (d < 1.79 || d > 5.61) badWaterFlora++;
      if (Math.abs(pos.y - (-0.55 + 0.07)) > 1e-6) badWaterFlora++;
      // Pads only float where the carved channel bed is actually below the surface.
      if (terrain.heightAt(pos.x, pos.z) > -0.55 - 0.05 + 1e-6) badWaterFlora++;
    }
    expect(outerReeds).toBeGreaterThan(100);
    expect(outerLilies).toBeGreaterThan(20);
    expect(badWaterFlora).toBe(0);
  });

  it('is deterministic across two builds', async () => {
    const terrainB = new TerrainSystem();
    const vegB = new VegetationSystem(terrainB);
    await vegB.build();
    try {
      const outerSig = (v: VegetationSystem) =>
        v.trunks
          .filter((t) => t.layer === 'outer')
          .map((t) => `${t.species}:${t.x.toFixed(4)},${t.z.toFixed(4)},${t.radius.toFixed(2)},${t.top.toFixed(3)}`)
          .join('|');
      const trunkSig = (v: VegetationSystem) =>
        v.trunks.map((t) => `${t.layer ?? 'hand'}:${t.species ?? ''}:${t.x.toFixed(4)},${t.z.toFixed(4)}`).join('|');
      const propSig = (v: VegetationSystem) =>
        v.group.children
          .filter((c) => c.userData.outerProp)
          .map((c) => `${c.userData.outerProp}:${c.position.x.toFixed(3)},${c.position.z.toFixed(3)}`)
          .join('|');
      const meshSig = (v: VegetationSystem) =>
        ['instanced-grass', 'instanced-flowers', 'instanced-reeds', 'instanced-lily-pads'].map((name) =>
          instanceDigest(findInstanced(v, name)),
        );

      expect(outerSig(vegB)).toBe(outerSig(veg));
      expect(trunkSig(vegB)).toBe(trunkSig(veg));
      expect(propSig(vegB)).toBe(propSig(veg));
      expect(meshSig(vegB)).toEqual(meshSig(veg));
    } finally {
      vegB.dispose();
      terrainB.dispose();
    }
  }, 15000);
});
