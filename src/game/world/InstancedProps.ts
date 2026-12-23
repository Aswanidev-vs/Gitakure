import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import type { TerrainSystem } from '@/game/world/TerrainSystem';
import { loadModel } from '@/game/assets/AssetManager';
import type { LoadedModel } from '@/game/assets/AssetManager';
import { Rng } from '@/utils/rng';
import { MAT } from '@/game/procedural/materials';

// §9: the shipped CC0 Quaternius nature GLBs, scattered across the world and
// drawn as one InstancedMesh per GLB sub-mesh (shared cached geometry, one
// draw call per sub-mesh regardless of instance count).
//
// Only single-object GLBs are used here. The "…Trees.glb"/"Bushes.glb" packs are
// variant sheets: five separately-transformed trees laid out tens of metres
// apart in one scene, so instancing one would stamp the whole formation down
// again at every point. `Pine.glb`, `Tree.glb`, `Twisted Tree.glb` and
// `Bush.glb` are the single-object files.

export interface InstancedPropsResult {
  group: THREE.Group;
  instanceCount: number;
  drawCalls: number;
}

type Zone = 'edge' | 'margin' | 'border' | 'pad' | 'ring';

interface PropSpec {
  url: string;
  height: number;
  count: number;
  zone: Zone;
  /** Caps the widest horizontal dimension, so flat stones cannot scale up past their footprint. */
  maxSpan?: number;
  sway?: boolean;
  minRadius?: number;
  maxRadius?: number;
}

interface Candidate {
  x: number;
  y: number;
  z: number;
  /** Squared distance to the origin, set only by the village-dressing scan
   *  so nearest-first selection never recomputes (or sqrts) it. */
  d2?: number;
}

const SPECS: readonly PropSpec[] = [
  { url: '/glb/Rock%20Path%20Round%20Small.glb', height: 0.18, maxSpan: 0.9, count: 45, zone: 'edge' },
  { url: '/glb/Rock%20Path%20Round%20Wide.glb', height: 0.16, maxSpan: 1.1, count: 25, zone: 'edge' },
  { url: '/glb/Rock%20Path%20Square%20Smal.glb', height: 0.18, maxSpan: 0.8, count: 25, zone: 'edge' },
  { url: '/glb/Pebble%20Round.glb', height: 0.12, maxSpan: 0.28, count: 70, zone: 'margin' },
  { url: '/glb/Pebble%20Square.glb', height: 0.12, maxSpan: 0.26, count: 30, zone: 'margin' },
  { url: '/glb/Fern.glb', height: 0.55, maxSpan: 1.6, count: 110, zone: 'border', sway: true },
  { url: '/glb/Plant.glb', height: 0.45, maxSpan: 0.7, count: 80, zone: 'border', sway: true },
  { url: '/glb/Clover.glb', height: 0.18, maxSpan: 0.35, count: 110, zone: 'border', sway: true },
  { url: '/glb/Tall%20Grass.glb', height: 0.68, maxSpan: 0.6, count: 120, zone: 'border', sway: true },
  { url: '/glb/Bush.glb', height: 0.7, maxSpan: 1.0, count: 22, zone: 'pad', sway: true },
  { url: '/glb/Tree.glb', height: 5.5, maxSpan: 7, count: 9, zone: 'ring', minRadius: 28, maxRadius: 55 },
  { url: '/glb/Twisted%20Tree.glb', height: 5.0, maxSpan: 6, count: 7, zone: 'ring', minRadius: 28, maxRadius: 55 },
  { url: '/glb/Pine.glb', height: 6.5, maxSpan: 7, count: 13, zone: 'ring', minRadius: 30, maxRadius: 55 },
];

// House footprints from the village layout; bushes ring these pads and
// scattered vegetation must not grow inside them.
export const HOUSE_PADS: ReadonlyArray<{ x: number; z: number; rx: number; rz: number }> = [
  { x: -11, z: 8, rx: 4.5, rz: 3.5 },
  { x: 10, z: 16, rx: 4.0, rz: 3.25 },
  { x: -13, z: -14, rx: 5.0, rz: 3.75 },
  { x: 11, z: -18, rx: 4.25, rz: 3.25 },
];

// Campfire clearing and bench overlook must stay open for the seated vista.
const CLEARINGS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 8.5, z: -1 },
  { x: 6, z: -2 },
];
const CLEARING_RADIUS = 4;
/** Floor below the deepest dry basin; anything lower is river bed. */
const DRY_FLOOR = -2.8;
const MAX_PER_SPEC = 600;

// The splat's road-edge band is only a few decimetres wide, so uniform disc
// sampling wastes most probes. A coarse scan marks the cells near the road,
// then only those get refined onto a fine lattice.
const COARSE_STEP = 3;
const COARSE_HALF = 5;
const FINE_STEP = 0.5;
const FINE_JITTER = 0.2;

class Band {
  private cursor = 0;
  constructor(private readonly pool: readonly Candidate[]) {}

  take(count: number): Candidate[] {
    const out = this.pool.slice(this.cursor, this.cursor + count);
    this.cursor += out.length;
    return out;
  }
}

interface Bands {
  edge: Band;
  margin: Band;
  verge: Band;
  meadow: Band;
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const swap = items[i]!;
    items[i] = items[j]!;
    items[j] = swap;
  }
  return items;
}

export class InstancedProps {
  readonly group = new THREE.Group();
  readonly trunks: Array<{ x: number; z: number; radius: number; top: number }> = [];

  private readonly density: number;
  private readonly swayTime = { value: 0 };
  private readonly instancedMeshes: THREE.InstancedMesh[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private result: InstancedPropsResult | null = null;

  constructor(
    private readonly terrain: TerrainSystem,
    opts: { density?: number } = {},
  ) {
    this.group.name = 'instanced-props';
    this.density = Math.max(0, opts.density ?? 1);
  }

  async build(): Promise<InstancedPropsResult> {
    if (this.result) return this.result;

    const seed = this.terrain.opts.seed + 4242;
    const poolRng = new Rng(seed);
    const bands = this.buildBands(poolRng);

    const plans = SPECS.map((spec, index) => {
      const rng = new Rng(seed + (index + 1) * 1013);
      const want = Math.min(MAX_PER_SPEC, Math.round(spec.count * this.density));
      return { spec, rng, points: want > 0 ? this.pick(spec, want, bands, rng) : [] };
    });

    const models = await Promise.all(
      plans.map(async (plan) => {
        try {
          return await loadModel(plan.spec.url);
        } catch {
          return null;
        }
      }),
    );

    let instanceCount = 0;
    let drawCalls = 0;

    for (let i = 0; i < plans.length; i++) {
      const plan = plans[i]!;
      const model: LoadedModel | null = models[i] ?? null;
      if (!model || plan.points.length === 0) continue;

      const matrices = this.instanceMatrices(model, plan.spec, plan.points, plan.rng);
      if (plan.spec.zone === 'ring') {
        for (const pt of plan.points) {
          this.trunks.push({
            x: pt.x,
            z: pt.z,
            radius: 0.42,
            top: pt.y + plan.spec.height,
          });
        }
      }
      const meshes: THREE.Mesh[] = [];
      model.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) meshes.push(obj);
      });

      for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        const material = plan.spec.sway ? this.swayMaterial(mesh.material) : mesh.material;
        const instanced = new THREE.InstancedMesh(mesh.geometry, material, matrices.length);
        instanced.name = `instanced-props:${plan.spec.url}`;
        instanced.matrixAutoUpdate = false;
        instanced.matrix.copy(mesh.matrixWorld);
        instanced.receiveShadow = true;
        for (let k = 0; k < matrices.length; k++) instanced.setMatrixAt(k, matrices[k]!);
        instanced.instanceMatrix.needsUpdate = true;
        instanced.boundingSphere = null;
        instanced.computeBoundingSphere();
        // Culled per instance-bounds: an instanced mesh that never leaves the
        // frustum pays for every off-screen instance every frame.
        instanced.frustumCulled = true;
        this.instancedMeshes.push(instanced);
        this.group.add(instanced);
        drawCalls++;
      }

      instanceCount += matrices.length;
    }

    const dressing = this.buildVillageDressing(seed);
    instanceCount += dressing.instanceCount;
    drawCalls += dressing.drawCalls;

    this.result = { group: this.group, instanceCount, drawCalls };
    return this.result;
  }

  update(elapsed: number): void {
    this.swayTime.value = elapsed;
  }

  private buildVillageDressing(seed: number): { instanceCount: number; drawCalls: number } {
    const rng = new Rng(seed + 7777);
    const riverHalf = this.terrain.opts.riverHalfWidth;
    // Candidate points around the village, paths and riverbanks. The accept
    // set and the rng draw order are unchanged from the straightforward scan;
    // only the gate order changed: cheap squared-distance gates run first and
    // the expensive roadWeightAt (sample-loop + fbm) runs only for the corner
    // candidates at >= 34 m, which are the only ones the near-village disc
    // does not already accept. riverDist is computed once per candidate and
    // reused for both the dry check and the bank gate (the jittered pz makes
    // a per-row river-cache key inexact, so the value is cached per point).
    const points: Candidate[] = [];
    for (let x = -32; x <= 32; x += 0.9) {
      for (let z = -32; z <= 32; z += 0.9) {
        const px = x + rng.range(-0.35, 0.35);
        const pz = z + rng.range(-0.35, 0.35);
        // Pure-XZ gates first (pads, channels, clearings): rejected candidates
        // never pay for heightAt. Same AND of predicates as the old order.
        let inPad = false;
        for (const pad of HOUSE_PADS) {
          const nx = (px - pad.x) / pad.rx;
          const nz = (pz - pad.z) / pad.rz;
          if (nx * nx + nz * nz < 1.3225) { inPad = true; break; }
        }
        if (inPad) continue;
        const riverDist = Math.abs(px - this.terrain.riverCenterAt(pz));
        if (riverDist < riverHalf + 0.6) continue;
        if (pz > -26 && pz < 22 && Math.abs(px - this.terrain.creekCenterAt(pz)) < 4.3) continue;
        let inClearing = false;
        for (const c of CLEARINGS) {
          const dx = px - c.x;
          const dz = pz - c.z;
          if (dx * dx + dz * dz < CLEARING_RADIUS * CLEARING_RADIUS) { inClearing = true; break; }
        }
        if (inClearing) continue;
        const py = this.terrain.heightAt(px, pz);
        if (py <= DRY_FLOOR) continue;
        const d2 = px * px + pz * pz;
        if (d2 >= 1156) {
          const roadW = this.terrain.roadWeightAt(px, pz);
          const nearPath = roadW > 0.2 && roadW < 0.92;
          const nearRiverBank = riverDist > riverHalf && riverDist < riverHalf + 4.0;
          if (!nearPath && !nearRiverBank) continue;
        }
        points.push({ x: px, y: py, z: pz, d2 });
      }
    }

    // Nearest-first selection without sorting every accepted point: the specs
    // below consume at most 420+70+260+520 slices off the front. Bucket by
    // whole-metre distance bands (monotonic in d2), sort bands nearest-first,
    // and stop once enough points are served — bands are pushed in scan
    // order, so the stable within-band sort keeps the old full sort's
    // tie-break and the served points are exactly the same.
    const specCounts = [
      Math.min(420, points.length),
      Math.min(70, Math.floor(points.length / 6)),
      Math.min(260, Math.floor(points.length / 2)),
      Math.min(520, points.length),
    ];
    const need = Math.min(points.length, specCounts[0]! + specCounts[1]! + specCounts[2]! + specCounts[3]!);
    const bands: Candidate[][] = Array.from({ length: 64 }, () => []);
    for (const pt of points) bands[Math.min(63, Math.sqrt(pt.d2 ?? 0) | 0)]!.push(pt);
    const selected: Candidate[] = [];
    for (const band of bands) {
      if (selected.length >= need) break;
      band.sort((a, b) => (a.d2 ?? 0) - (b.d2 ?? 0));
      for (const pt of band) {
        if (selected.length >= need) break;
        selected.push(pt);
      }
    }

    // Geometry builders.
    const pebbleGeo = new THREE.IcosahedronGeometry(0.09, 0);
    const rockGeo = new THREE.IcosahedronGeometry(0.18, 0);
    const flowerGeo = (() => {
      const stem = new THREE.ConeGeometry(0.015, 0.22, 4);
      stem.translate(0, 0.11, 0);
      const head = new THREE.SphereGeometry(0.05, 5, 5);
      head.translate(0, 0.24, 0);
      return BufferGeometryUtils.mergeGeometries([stem, head], false) ?? stem;
    })();
    const grassGeo = (() => {
      const geos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) {
        const c = new THREE.ConeGeometry(0.025, 0.35 + (i % 3) * 0.08, 3);
        c.translate((i - 2) * 0.04, (0.35 + (i % 3) * 0.08) / 2, (i % 2 === 0 ? 0.03 : -0.03));
        geos.push(c);
      }
      return BufferGeometryUtils.mergeGeometries(geos, false) ?? geos[0]!;
    })();

    const swayMatFlower = this.swayClone(MAT.flowerPink());
    const swayMatGrass = this.swayClone(MAT.leafMid());

    const specs: Array<{
      geo: THREE.BufferGeometry;
      mat: THREE.Material | THREE.Material[];
      count: number;
      sway: boolean;
      scale: number;
    }> = [
      { geo: pebbleGeo, mat: MAT.stone(), count: specCounts[0]!, sway: false, scale: 1 },
      { geo: rockGeo, mat: MAT.stoneDark(), count: specCounts[1]!, sway: false, scale: 1 },
      { geo: flowerGeo, mat: swayMatFlower, count: specCounts[2]!, sway: true, scale: 1 },
      { geo: grassGeo, mat: swayMatGrass, count: specCounts[3]!, sway: true, scale: 1 },
    ];

    let instanceCount = 0;
    let drawCalls = 0;
    let offset = 0;
    const dummy = new THREE.Object3D();
    for (const spec of specs) {
      const pts = selected.slice(offset, offset + spec.count);
      offset += spec.count;
      if (pts.length === 0) continue;
      const prng = new Rng(seed + spec.count);
      // setMatrixAt copies into the instance buffer, so the per-instance
      // Matrix4 clones the old loop allocated are unnecessary.
      const instanced = new THREE.InstancedMesh(spec.geo, spec.mat, pts.length);
      instanced.name = `village-dressing:${spec.sway ? 'sway' : 'static'}`;
      instanced.matrixAutoUpdate = false;
      for (let k = 0; k < pts.length; k++) {
        const pt = pts[k]!;
        dummy.position.set(pt.x, pt.y, pt.z);
        dummy.rotation.set(0, prng.range(0, Math.PI * 2), 0);
        const j = 0.85 + prng.next() * 0.3;
        dummy.scale.setScalar(spec.scale * j);
        dummy.updateMatrix();
        instanced.setMatrixAt(k, dummy.matrix);
      }
      instanced.instanceMatrix.needsUpdate = true;
      instanced.receiveShadow = true;
      instanced.frustumCulled = true;
      instanced.computeBoundingSphere();
      this.instancedMeshes.push(instanced);
      this.group.add(instanced);
      drawCalls++;
      instanceCount += pts.length;
    }

    return { instanceCount, drawCalls };
  }

  dispose(): void {
    for (const mesh of this.instancedMeshes) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.instancedMeshes.length = 0;
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedMaterials.length = 0;
    this.group.clear();
    this.result = null;
  }

  /**
   * Dry land is everything outside the carved channels. The old check was an
   * absolute height floor (-0.1 m), which silently excluded ~40% of the outer
   * ring — low dry meadows sit down to about -2.4 m — from all ground cover.
   */
  private isDry(x: number, z: number, y: number): boolean {
    if (y <= DRY_FLOOR) return false;
    if (Math.abs(x - this.terrain.riverCenterAt(z)) < this.terrain.opts.riverHalfWidth + 0.6) return false;
    if (z > -26 && z < 22 && Math.abs(x - this.terrain.creekCenterAt(z)) < 4.3) return false;
    return true;
  }

  private buildBands(rng: Rng): Bands {
    const half = this.terrain.opts.size / 2;
    const near: Array<{ x: number; z: number }> = [];
    for (let x = -half; x <= half; x += COARSE_STEP) {
      for (let z = -half; z <= half; z += COARSE_STEP) {
        if (!this.isDry(x, z, this.terrain.heightAt(x, z))) continue;
        if (this.terrain.roadWeightAt(x, z) < 0.995) near.push({ x, z });
      }
    }

    const seen = new Set<string>();
    const edge: Candidate[] = [];
    const margin: Candidate[] = [];
    const verge: Candidate[] = [];
    for (const cell of near) {
      for (let ix = -COARSE_HALF; ix <= COARSE_HALF; ix++) {
        for (let iz = -COARSE_HALF; iz <= COARSE_HALF; iz++) {
          const bx = cell.x + ix * FINE_STEP;
          const bz = cell.z + iz * FINE_STEP;
          const key = `${Math.round(bx / FINE_STEP)}:${Math.round(bz / FINE_STEP)}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const x = bx + rng.range(-FINE_JITTER, FINE_JITTER);
          const z = bz + rng.range(-FINE_JITTER, FINE_JITTER);
          const y = this.terrain.heightAt(x, z);
          if (!this.isDry(x, z, y)) continue;

          // roadWeightAt() is 0 on compacted dirt and 1 in grass, so the
          // paving band sits mid-transition and pebbles stay on the dirt.
          const w = this.terrain.roadWeightAt(x, z);
          const point = { x, y, z };
          if (w >= 0.4 && w <= 0.85) edge.push(point);
          if (w < 0.4) margin.push(point);
          if (w > 0.65) verge.push(point);
        }
      }
    }

    const meadow: Candidate[] = [];
    for (const p of this.terrain.scatter(rng, 1600, 3, 54, true)) {
      if (!this.isDry(p.x, p.z, p.y)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) <= 0.65) continue;
      meadow.push({ x: p.x, y: p.y, z: p.z });
    }
    // The home terrain runs to ±128 m while the inner scatter stops at 54 m:
    // seed the outer ring too so the ground cover (ferns, clover, tall grass)
    // continues past the village edge instead of ending at an invisible circle.
    for (const p of this.terrain.scatter(rng, 3400, 60, 124, true)) {
      if (!this.isDry(p.x, p.z, p.y)) continue;
      if (Math.abs(p.x) > 124 || Math.abs(p.z) > 124) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) <= 0.65) continue;
      meadow.push({ x: p.x, y: p.y, z: p.z });
    }

    return {
      edge: new Band(shuffle(edge, rng)),
      margin: new Band(shuffle(margin, rng)),
      verge: new Band(shuffle(verge, rng)),
      meadow: new Band(shuffle(meadow, rng)),
    };
  }

  private pick(spec: PropSpec, want: number, bands: Bands, rng: Rng): Candidate[] {
    switch (spec.zone) {
      case 'edge':
        return bands.edge.take(want);
      case 'margin':
        return bands.margin.take(want);
      case 'border': {
        const verge = bands.verge.take(Math.ceil(want * 0.5));
        return verge.concat(bands.meadow.take(want - verge.length));
      }
      case 'pad':
        return this.padPoints(rng, want);
      case 'ring':
        return this.ringPoints(rng, want, spec.minRadius ?? 28, spec.maxRadius ?? 55);
    }
  }

  private padPoints(rng: Rng, want: number): Candidate[] {
    const out: Candidate[] = [];
    let attempts = want * 12;
    while (out.length < want && attempts-- > 0) {
      const pad = HOUSE_PADS[out.length % HOUSE_PADS.length]!;
      const angle = rng.range(0, Math.PI * 2);
      const spread = rng.range(1.02, 1.55);
      const x = pad.x + Math.cos(angle) * pad.rx * spread;
      const z = pad.z + Math.sin(angle) * pad.rz * spread;
      const y = this.terrain.heightAt(x, z);
      if (!this.isDry(x, z, y)) continue;
      if (this.terrain.roadWeightAt(x, z) < 0.35) continue;
      out.push({ x, y, z });
    }
    return out;
  }

  private ringPoints(rng: Rng, want: number, minRadius: number, maxRadius: number): Candidate[] {
    const out: Candidate[] = [];
    for (const p of this.terrain.scatter(rng, want * 4, minRadius, maxRadius, true)) {
      if (out.length >= want) break;
      if (!this.isDry(p.x, p.z, p.y)) continue;
      if (CLEARINGS.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < CLEARING_RADIUS)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) < 0.6) continue;
      out.push({ x: p.x, y: p.y, z: p.z });
    }
    return out;
  }

  private instanceMatrices(
    model: LoadedModel,
    spec: PropSpec,
    points: readonly Candidate[],
    rng: Rng,
  ): THREE.Matrix4[] {
    // A flat paving stone has almost no height, so fitting by height alone
    // would stretch its footprint to metres. Whichever fit is tighter wins.
    const heightScale = spec.height / Math.max(0.001, model.size.y);
    const widest = Math.max(model.size.x, model.size.z);
    const spanScale = spec.maxSpan !== undefined && widest > 0.001 ? spec.maxSpan / widest : Infinity;
    const scale = Math.min(heightScale, spanScale);
    const baseY = -model.bounds.min.y * scale;
    const dummy = new THREE.Object3D();
    const out: THREE.Matrix4[] = [];
    for (const p of points) {
      dummy.position.set(p.x, p.y + baseY, p.z);
      dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
      const jitter = 0.86 + rng.next() * 0.28;
      dummy.scale.set(scale * jitter, scale * jitter * (0.9 + rng.next() * 0.2), scale * jitter);
      dummy.updateMatrix();
      out.push(dummy.matrix.clone());
    }
    return out;
  }

  private swayMaterial(source: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
    if (Array.isArray(source)) return source.map((m) => this.swayClone(m));
    return this.swayClone(source);
  }

  private swayClone(source: THREE.Material): THREE.Material {
    const mat = source.clone();
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.swayTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.6 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.5) * 0.14 * max(position.y, 0.0);
         transformed.x += sway;
         transformed.z += sway * 0.5;`,
      );
    };
    mat.customProgramCacheKey = () => 'instanced-props-sway';
    this.ownedMaterials.push(mat);
    return mat;
  }
}
