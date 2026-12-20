import * as THREE from 'three';
import { fbm2, clamp, lerp } from '@/utils/math';
import { Rng } from '@/utils/rng';

const GROUND_PALETTE = {
  // Backwater Dusk ground palette (DIRECTION.md §7) plus derived shades:
  // lush paddy greens, wet earth, laterite paths/banks and warm wet sand.
  paddyGreen: new THREE.Color(0x7c9a45), // #7C9A45 base paddy green
  youngPaddy: new THREE.Color(0xa8be62), // #A8BE62 young paddy shoots
  grassShade: new THREE.Color(0x587a30), // #587A30 deeper grass shade
  wetEarth: new THREE.Color(0x6b4a32), // #6B4A32 wet earth / paddy mud / damp bank
  lateritePath: new THREE.Color(0xa55b3e), // #A55B3E laterite path centre & bank band
  lateriteEdge: new THREE.Color(0x8e4a32), // #8E4A32 darker laterite path edge
  sand: new THREE.Color(0xd6c293), // #D6C293 wet waterline sand
  dryGrass: new THREE.Color(0x93a04c), // #93A04C sunlit / dry olive-gold meadow tint
  clearing: new THREE.Color(0x805a3f), // packed earth between wet earth and laterite
  rock: new THREE.Color(0x7c786e),
  rockMoss: new THREE.Color(0x53693c),
};

const CREEK_HALF_WIDTH = 3.8; // matches the creek carve in sampleHeight
const BANK_SPREAD = 2.8; // metres of bank colour beyond the carved channel edge
const TERRACE_STEP = 0.85; // matches the terrace step in sampleHeight

// Procedural terrain heightfield: gentle hills, a river channel carved
// through the middle, and a raised village plateau. Provides a
// `heightAt(x,z)` sampler used by every world system to place objects
// on the ground (spec §8, §10, §18).

export interface TerrainOptions {
  size: number; // world size (square, centered on origin)
  segments: number; // resolution
  seed: number;
  riverHalfWidth: number; // river channel half-width
  riverDepth: number; // how deep the channel is
  hillHeight: number;
}

export const DEFAULT_TERRAIN: TerrainOptions = {
  // The village stays inside a generous home region. The wilderness streamer
  // takes over beyond this square so the player never reaches a visible seam.
  size: 256,
  segments: 96, // 192 is ~74k triangles for a 140m world; 96 is ~18k and is plenty for countryside + a 4.5m river
  seed: 1,
  riverHalfWidth: 7,
  riverDepth: 2.8,
  hillHeight: 6.5,
};

export class TerrainSystem {
  readonly mesh: THREE.Mesh;
  readonly mountainsMesh: THREE.Mesh;
  readonly opts: TerrainOptions;
  readonly mainRoad: THREE.CatmullRomCurve3;
  readonly branchRoad: THREE.CatmullRomCurve3;
  private heights: Float32Array; // (segments+1)^2 grid of heights
  private roadSamples: Float32Array; // flattened (x,z) samples of both roads

  constructor(opts: Partial<TerrainOptions> = {}) {
    this.opts = { ...DEFAULT_TERRAIN, ...opts };

    // Spec §7.1: winding main road and branch to the bridge. Pre-sampling
    // keeps the per-vertex road-distance queries used below cheap.
    this.mainRoad = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 38),
      new THREE.Vector3(2, 0, 18),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-4, 0, -18),
      new THREE.Vector3(-2, 0, -36),
      new THREE.Vector3(0, 0.4, -52),
    ], false, 'centripetal');
    this.branchRoad = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2, 0, 6),
      new THREE.Vector3(12, 0, 2),
      new THREE.Vector3(18, 0.8, -2),
      new THREE.Vector3(28, 0.2, -8),
    ], false, 'centripetal');
    this.roadSamples = this.sampleCurveXZ([this.mainRoad, this.branchRoad], 56);

    const { size, segments } = this.opts;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2); // XZ plane, Y up

    const count = (segments + 1) * (segments + 1);
    this.heights = new Float32Array(count);
    const pos = geo.attributes.position;
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.sampleHeight(x, z);
      this.heights[i] = h;
      pos.setY(i, h);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: false,
    });
    this.paintVertexColors(geo);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';

    // Distant mountain backdrop for Studio Ghibli countryside silhouette
    this.mountainsMesh = this.createMountainBackdrop();
    this.mesh.add(this.mountainsMesh);
  }

  /** Terrain character at a point, used for biome-aware scatter/painting. */
  biomeAt(x: number, z: number): 'meadow' | 'grove' | 'terrace' {
    if (x < -10 && x > -54 && z > -15 && z < 45) return 'terrace';
    return fbm2(x * 0.018 + 31, z * 0.018 + 17, 2, this.opts.seed + 41) > 0.54 ? 'grove' : 'meadow';
  }

  /** Height of the ground at world (x,z). */
  heightAt(x: number, z: number): number {
    const { size, segments } = this.opts;
    if (x < -size / 2 || x > size / 2 || z < -size / 2 || z > size / 2) {
      return this.sampleHeight(x, z);
    }
    // Convert world coords to grid coords.
    const gx = clamp(((x + size / 2) / size) * segments, 0, segments);
    const gz = clamp(((z + size / 2) / size) * segments, 0, segments);
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const x1 = Math.min(x0 + 1, segments);
    const z1 = Math.min(z0 + 1, segments);
    const tx = gx - x0;
    const tz = gz - z0;
    const row = segments + 1;
    const h00 = this.heights[z0 * row + x0]!;
    const h10 = this.heights[z0 * row + x1]!;
    const h01 = this.heights[z1 * row + x0]!;
    const h11 = this.heights[z1 * row + x1]!;
    // PlaneGeometry splits each quad along the b–d diagonal into (a,b,d) and
    // (b,c,d), with a=(x0,z0), b=(x0,z1), c=(x1,z1), d=(x1,z0). Interpolate
    // those same triangles instead of bilinear, which cut corners by up to
    // 2 m on the 96-segment grid and left props floating over the crease.
    if (tx + tz <= 1) {
      return h00 + tx * (h10 - h00) + tz * (h01 - h00);
    }
    return h11 + (1 - tx) * (h01 - h11) + (1 - tz) * (h10 - h11);
  }

  private sampleHeight(x: number, z: number): number {
    const { size, hillHeight, riverHalfWidth, riverDepth } = this.opts;
    // Base rolling hills with multi-octave FBM.
    const nx = x / size;
    const nz = z / size;
    let h = (fbm2(nx * 3.2 + 10, nz * 3.2 + 10, 4, this.opts.seed) - 0.48) * 2 * hillHeight;

    // Distant perimeter rises into dramatic hills.
    const distFromCenter = Math.sqrt(x * x + z * z);
    const perimeterLift = clamp((distFromCenter - size * 0.35) / (size * 0.25), 0, 1.35);
    h += perimeterLift * perimeterLift * 9;

    // Flatten toward a gentle valley floor near the river and village.
    h *= clamp(distFromCenter / (size * 0.45), 0.2, 1);

    // River channel: a gentle sine-winding curve running along Z.
    const riverCenter = this.riverCenterAt(z);
    const dRiver = Math.abs(x - riverCenter);
    if (dRiver < riverHalfWidth) {
      const t = 1 - dRiver / riverHalfWidth; // 1 at center, 0 at bank
      const carve = t * t * riverDepth;
      h -= carve;
    }

    // Terraced stepped hillsides for rice paddies on the southwest flank.
    if (x < -10 && x > -54 && z > -15 && z < 45) {
      const terraceHeight = 0.85;
      const stepped = Math.floor(h / terraceHeight) * terraceHeight;
      const blend = clamp((h - stepped) / terraceHeight, 0, 1);
      h = lerp(stepped, stepped + terraceHeight, Math.pow(blend, 4) * 0.15);
    }

    // Village plateau: raised, gently leveled ground where houses and plaza reside.
    const vx = x - 18;
    const vz = z + 10;
    const dVillage = Math.sqrt(vx * vx + vz * vz);
    const plateau = clamp(1 - dVillage / 24, 0, 1);
    h = lerp(h, Math.max(h, 1.4), plateau * 0.75);

    // Village road leveling: slightly flatten along the village thoroughfare.
    const roadDist = this.roadDistanceAt(x, z);
    if (roadDist < 3.0) {
      const roadBlend = 1 - roadDist / 3.0;
      h = lerp(h, 0.45 + (z * 0.01), roadBlend * 0.25);
    }

    // Eastern Village Creek: carved after plateau/road leveling so real water
    // flows unobstructed beneath the village arch bridge at (18, -2).
    if (z > -26 && z < 22) {
      const creekCenter = this.creekCenterAt(z);
      const dCreek = Math.abs(x - creekCenter);
      const creekHalf = 3.8;
      if (dCreek < creekHalf) {
        const edge = clamp((creekHalf - dCreek) / 2.2, 0, 1);
        const factor = edge * edge * (3 - 2 * edge);
        h = lerp(h, -0.75, factor);
      }
    }

    return h;
  }

  /** Flatten the given curves into interleaved (x,z) samples for fast queries. */
  private sampleCurveXZ(curves: THREE.CatmullRomCurve3[], perCurve: number): Float32Array {
    const out = new Float32Array(curves.length * perCurve * 2);
    const v = new THREE.Vector3();
    let k = 0;
    for (const curve of curves) {
      for (let i = 0; i < perCurve; i++) {
        curve.getPoint(i / (perCurve - 1), v);
        out[k++] = v.x;
        out[k++] = v.z;
      }
    }
    return out;
  }

  /** Distance in meters to the nearest point on the main road or its branch. */
  private roadDistanceAt(x: number, z: number): number {
    let best = Infinity;
    const s = this.roadSamples;
    for (let i = 0; i < s.length; i += 2) {
      const dx = x - s[i]!;
      const dz = z - s[i + 1]!;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  /**
   * Spec §8.2 splat weight: 0 on compacted dirt, 1 in grass, with a noisy
   * ragged edge. Shared by the vertex-color painter and grass placement so
   * tufts never sprout on the road itself.
   */
  roadWeightAt(x: number, z: number): number {
    const dist = this.roadDistanceAt(x, z) + (fbm2(x * 0.09, z * 0.09, 2, this.opts.seed + 17) - 0.5) * 0.8;
    return THREE.MathUtils.smoothstep(dist, 2.2, 3.8);
  }

  /**
   * Lush grass base: low-frequency fbm patchwork drifting between paddy green,
   * young shoots and deeper shade, plus biome tinting. Writes into `color` so
   * the per-vertex caller allocates nothing.
   */
  private grassColorAt(x: number, z: number, color: THREE.Color): void {
    const seed = this.opts.seed;
    // ~30 m swathes decide which green dominates; ~10 m mottling keeps the
    // interior of each swathe from settling into a single flat fill. Weights
    // saturate early so neighbouring swathes read as distinct light/dark fields
    // instead of one average green, especially on the outer hills.
    const patch = fbm2(x * 0.032 + 11.3, z * 0.032 + 7.1, 3, seed + 101);
    const drift = fbm2(x * 0.095 + 4.7, z * 0.095 + 9.2, 2, seed + 211);
    const sun = fbm2(x * 0.04 + 23.9, z * 0.04 + 17.4, 2, seed + 317);
    // Re-centre the patch noise on its actual median (~0.44 at this scale) and
    // gain it so both ends saturate inside the normal [0.28, 0.60] range:
    // otherwise the outer ring skewed dark and only the shade side ever showed.
    const patchT = (patch - 0.44) / 0.16;
    color.copy(GROUND_PALETTE.paddyGreen);
    if (patchT < 0) {
      color.lerp(GROUND_PALETTE.grassShade, THREE.MathUtils.smoothstep(-patchT, 0, 1) * 0.95);
    } else {
      color.lerp(GROUND_PALETTE.youngPaddy, THREE.MathUtils.smoothstep(patchT, 0, 1));
    }
    // Occasional warm, sun-dried meadow patches (olive-gold on high noise) so
    // the hills pick up light, warm fields between the deeper greens.
    if (sun > 0.55) {
      color.lerp(GROUND_PALETTE.dryGrass, THREE.MathUtils.smoothstep(sun, 0.55, 0.7) * 0.75);
    }
    if (drift < 0.5) color.lerp(GROUND_PALETTE.grassShade, (0.5 - drift) * 0.85);
    else color.lerp(GROUND_PALETTE.youngPaddy, (drift - 0.5) * 0.85);

    const biome = this.biomeAt(x, z);
    if (biome === 'grove') color.lerp(GROUND_PALETTE.grassShade, 0.35);
    else if (biome === 'terrace') color.lerp(GROUND_PALETTE.youngPaddy, 0.18);
  }

  /**
   * Ground tint shared by the fixed home mesh and streamed wilderness tiles.
   * Keeping this sampler deterministic and allocation-free (it writes through
   * `target`) makes chunk seams read as one landscape across every vertex.
   */
  groundColorAt(x: number, z: number, h = this.heightAt(x, z), target = new THREE.Color()): THREE.Color {
    const color = target;
    const seed = this.opts.seed;
    const slope = this.slopeAt(x, z);
    const roadW = this.roadWeightAt(x, z);
    const riverDist = Math.abs(x - this.riverCenterAt(z));
    // The creek only exists for z in (-26, 22); elsewhere its distance is unbounded.
    const creekDist = z > -26 && z < 22 ? Math.abs(x - this.creekCenterAt(z)) : Infinity;
    // Distance past the carved channel edge (negative inside the channel),
    // using the exact half-widths sampleHeight carves with so colour and mesh agree.
    const bankOff = Math.min(riverDist - this.opts.riverHalfWidth, creekDist - CREEK_HALF_WIDTH);
    const clearingDist = Math.min(Math.hypot(x - 6, z + 2), Math.hypot(x - 8.5, z + 1));
    const isTerrace = x < -10 && x > -54 && z > -15 && z < 45;

    if (slope > 0.72 && bankOff > BANK_SPREAD && !isTerrace) {
      // Only open hill slopes turn to rock; banks stay laterite and wet earth,
      // and steep paddy risers read as earth bunds rather than stone walls.
      const moss = clamp((fbm2(x * 0.11, z * 0.11, 2, seed + 5) - 0.45) * 2, 0, 0.6);
      color.copy(GROUND_PALETTE.rock).lerp(GROUND_PALETTE.rockMoss, moss);
    } else if (clearingDist < 2.1) {
      const edge = clearingDist / 2.1;
      color.copy(GROUND_PALETTE.clearing).lerp(GROUND_PALETTE.lateritePath, (Math.sin(x * 2.4 + z * 1.7) + 1) * 0.18);
      if (edge > 0.7) color.lerp(GROUND_PALETTE.paddyGreen, (edge - 0.7) / 0.3);
    } else if (roadW < 0.85) {
      // Laterite road: warm centre, darker packed edge, ragged grass fringe.
      // Checked before the channel bed so the road stays continuous across
      // fords and bridges instead of breaking into sand.
      const centerMix = clamp(this.roadDistanceAt(x, z) / 3.4, 0, 1);
      color.copy(GROUND_PALETTE.lateritePath).lerp(GROUND_PALETTE.lateriteEdge, centerMix * 0.85);
      if (roadW > 0) color.lerp(GROUND_PALETTE.paddyGreen, roadW);
    } else if (isTerrace && bankOff > 0.6 && h < 6.5) {
      // Paddy terraces: young shoots with deeper paddy-green drifts and
      // occasional tilled mud; step lips and steep risers stay wet-earth bunds.
      // (The old modulo test never reached the shoot branch on the home mesh:
      // the flattened step ramp tops out at a step fraction of 0.15, and the
      // low level fell below the old sand cutoff, so every terrace vertex
      // painted mud or sand.)
      const field = fbm2(x * 0.06 + 13.1, z * 0.06 + 29.7, 2, seed + 61);
      const tilled = fbm2(x * 0.041 + 41.3, z * 0.041 + 3.7, 2, seed + 67);
      // Normalise the modulo: h is often negative on the terraces, and JS %
      // would return a negative fraction that never reads as a step floor.
      const stepFrac = (((h % TERRACE_STEP) + TERRACE_STEP) % TERRACE_STEP) / TERRACE_STEP;
      const bund = Math.max(
        THREE.MathUtils.smoothstep(stepFrac, 0.095, 0.128),
        THREE.MathUtils.smoothstep(slope, 0.25, 0.6),
      );
      color.copy(GROUND_PALETTE.paddyGreen);
      if (field < 0.5) {
        color.lerp(GROUND_PALETTE.grassShade, THREE.MathUtils.smoothstep(0.5 - field, 0.02, 0.26) * 0.5);
      } else {
        color.lerp(GROUND_PALETTE.youngPaddy, THREE.MathUtils.smoothstep(field - 0.5, 0, 0.22) * 0.95);
      }
      const mud = Math.max(bund, THREE.MathUtils.smoothstep(0.36 - tilled, 0, 0.07));
      color.lerp(GROUND_PALETTE.wetEarth, mud);
    } else if (bankOff < BANK_SPREAD) {
      // River and creek banks and beds: grass gives way to a damp wet-earth
      // halo, a hand-cut laterite band, dark wet earth on low ground, and sand
      // right at the waterline (deepening to damp sand in the submerged bed).
      // Low hollows far from any channel stay grass, not stray sand.
      this.grassColorAt(x, z, color);
      // Ragged, hand-dug edge so the band never reads as a ruled stripe.
      const jitter = (fbm2(x * 0.27 + 2.1, z * 0.27 + 5.3, 2, seed + 307) - 0.5) * 0.8;
      const off = bankOff + jitter;
      // Damp halo bleeding into the grass.
      const halo = 1 - THREE.MathUtils.smoothstep(off, 0.9, BANK_SPREAD);
      color.lerp(GROUND_PALETTE.wetEarth, halo * 0.42);
      // Laterite band: darker shoulder fading out first, warm centre at the cut.
      const shoulder = 1 - THREE.MathUtils.smoothstep(off, 0.25, 1.7);
      color.lerp(GROUND_PALETTE.lateriteEdge, shoulder * 0.92);
      const core = 1 - THREE.MathUtils.smoothstep(off, -0.1, 0.85);
      color.lerp(GROUND_PALETTE.lateritePath, core * 0.72);
      // Low ground near the channel darkens to wet earth...
      const damp = THREE.MathUtils.smoothstep(0.42 - h, 0, 0.7);
      color.lerp(GROUND_PALETTE.wetEarth, damp * 0.86);
      // ...and the last handspan above the water turns to wet sand.
      const waterline = THREE.MathUtils.smoothstep(-0.2 - h, 0, 0.36);
      color.lerp(GROUND_PALETTE.sand, waterline * 0.94);
    } else {
      this.grassColorAt(x, z, color);
    }

    // Subtle deterministic fine grain across every surface so nothing reads as
    // a single flat fill; centred on 1.0 so palette values stay faithful.
    const grain = fbm2(x * 0.5 + 2.3, z * 0.5 + 8.9, 2, seed + 71);
    return color.multiplyScalar(0.965 + grain * 0.07);
  }

  /** Centerline X of the carved river channel at a given Z (kept in sync with WaterSystem). */
  riverCenterAt(z: number): number {
    return Math.sin(z * 0.045) * 7.5;
  }

  /** Centerline X of the eastern village creek beneath the village bridge (18, -2). */
  creekCenterAt(z: number): number {
    return 18 + Math.sin(z * 0.08) * 1.6;
  }

  private paintVertexColors(geo: THREE.PlaneGeometry): void {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();

    // One palette, one sampler: the home mesh paints through the same
    // groundColorAt the wilderness tiles use, so the two can never drift.
    // (This used to re-implement the whole biome ladder with literal copies
    // of GROUND_PALETTE — identical today, a divergence waiting to happen.)
    for (let i = 0; i < pos.count; i++) {
      this.groundColorAt(pos.getX(i), pos.getZ(i), pos.getY(i), tmp);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  /** Generate distant mountain ridge silhouettes for Ghibli background depth */
  private createMountainBackdrop(): THREE.Mesh {
    const segments = 64;
    const radius = 300;
    const geo = new THREE.CylinderGeometry(radius, radius + 20, 34, segments, 4, true);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const mountainTop = new THREE.Color(0x65858f);  // misty slate blue
    const mountainBase = new THREE.Color(0x4a695b); // rich mountain pine green
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = Math.atan2(z, x);

      // Multi-frequency jagged mountain peaks
      const peakNoise = Math.sin(angle * 5) * 8 + Math.sin(angle * 13) * 4 + Math.cos(angle * 3) * 10;
      if (y > 0) {
        pos.setY(i, y + peakNoise);
        tmp.copy(mountainTop);
      } else {
        pos.setY(i, -10);
        tmp.copy(mountainBase);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: true,
      side: THREE.BackSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 3;
    mesh.name = 'mountain-backdrop';
    return mesh;
  }

  private nearRiver(x: number, z: number, pad: number): boolean {
    if (Math.abs(x - this.riverCenterAt(z)) < this.opts.riverHalfWidth + pad) return true;
    if (z > -26 && z < 22 && Math.abs(x - this.creekCenterAt(z)) < 2.8 + pad) return true;
    return false;
  }

  slopeAt(x: number, z: number): number {
    const e = 0.5;
    const hL = this.sampleHeight(x - e, z);
    const hR = this.sampleHeight(x + e, z);
    const hD = this.sampleHeight(x, z - e);
    const hU = this.sampleHeight(x, z + e);
    return Math.sqrt((hR - hL) ** 2 + (hU - hD) ** 2) / (2 * e);
  }

  /** Scatter points on the terrain within a radius, avoiding the river. */
  scatter(rng: Rng, count: number, minR: number, maxR: number, avoidRiver = true): Array<{ x: number; y: number; z: number }> {
    const pts: Array<{ x: number; y: number; z: number }> = [];
    let attempts = 0;
    while (pts.length < count && attempts < count * 10) {
      attempts++;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(minR, maxR);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (avoidRiver && this.nearRiver(x, z, 1.5)) continue;
      pts.push({ x, y: this.heightAt(x, z), z });
    }
    return pts;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mountainsMesh.geometry.dispose();
    (this.mountainsMesh.material as THREE.Material).dispose();
  }
}
