import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { Rng } from '@/utils/rng';
import { createCoconutPalm } from '@/game/procedural/vegetation/palm';
import { createBamboo } from '@/game/procedural/vegetation/bamboo';
import { createSakura } from '@/game/procedural/vegetation/sakura';
import { createPine } from '@/game/procedural/vegetation/pine';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createBanana } from '@/game/procedural/vegetation/banana';
import { createMaple } from '@/game/procedural/vegetation/maple';
import { createBush, createRock } from '@/game/procedural/props';
import { MAT } from '@/game/procedural/materials';
import { cone, transform, mergeColored, vertexColorMaterial, blob } from '@/game/procedural/geometry';
import { loadModel, instantiate } from '@/game/assets/AssetManager';
import { HOUSE_PADS } from './InstancedProps';

// Overhauled vegetation layer for lush Studio Ghibli landscape:
// Uses GPU InstancedMesh for thousands of grass blades and wildflower meadows
// in 2 draw calls, plus multi-tiered hero trees (Sakura, Ghibli broadleaf,
// Kerala palms, Bamboo groves, Mountain pines, River reeds).

export interface VegetationResult {
  group: THREE.Group;
  instanceCount: number;
}

export class VegetationSystem {
  readonly group = new THREE.Group();
  private loaded = 0;
  private instancedMeshes: THREE.InstancedMesh[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private grassTime = { value: 0 };
  private grassSwayMaterial: THREE.MeshStandardMaterial | null = null;
  private daylight = 1;
  private butterflies: Array<{
    group: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    center: THREE.Vector3;
    phase: number;
    radius: number;
    speed: number;
  }> = [];
  private glbGroup = new THREE.Group();
  /** Upright trunk colliders, handed to MovementSystem so trees are solid. */
  readonly trunks: Array<{ x: number; z: number; radius: number; top: number }> = [];

  constructor(private terrain: TerrainSystem) {
    this.group.name = 'vegetation';
    this.glbGroup.name = 'glb-scatter';
    this.group.add(this.glbGroup);
  }

  /** Build the full vegetation layer. */
  async build(): Promise<VegetationResult> {
    const rng = new Rng(this.terrain.opts.seed + 999);

    // 1. DENSE INSTANCED MEADOW GRASS (1 draw call)
    this.buildInstancedGrass(rng, 4200);

    // 2. DENSE INSTANCED WILDFLOWERS (1 draw call)
    this.buildInstancedFlowers(rng, 650);

    // 3. HERO SAKURA BLOSSOMS (Japanese village & riverside vista)
    // Iconic large riverside sakura framing the village street.
    const heroSakura = createSakura({ height: 7.2, canopyRadius: 1.7, canopyClusters: 14, seed: 101 });
    const hsX = -13;
    const hsZ = -4;
    const hsY = this.terrain.heightAt(hsX, hsZ);
    heroSakura.position.set(hsX, hsY, hsZ);
    this.group.add(heroSakura);
    this.trunks.push({ x: hsX, z: hsZ, radius: 0.26, top: hsY + 7.2 });
    this.buildSakuraPetalCarpet(rng, hsX, hsZ, 45);

    // Spec §7.3 hero trees: tall, wide-canopied anchors at the exact map spots.
    const docHeroSakura = [
      { x: 22, z: -10, y: 0.2, h: 8.4 },
      { x: -18, z: -26, y: 0.3, h: 8.8 },
      { x: 16, z: -32, y: 0.2, h: 7.6 },
    ];
    for (let i = 0; i < docHeroSakura.length; i++) {
      const spot = docHeroSakura[i]!;
      const tree = createSakura({
        height: spot.h,
        canopyRadius: 1.9,
        canopyClusters: 16,
        seed: 700 + i,
      });
      const ty = Math.max(spot.y, this.terrain.heightAt(spot.x, spot.z));
      tree.position.set(spot.x, ty, spot.z);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.24, top: ty + spot.h });
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 28);
    }

    // Village entrance sakura grove
    const villageSakuras = [
      { x: 7, z: -14, s: 1.05 },
      { x: 23, z: 5, s: 1.1 },
      { x: 14, z: 13, s: 0.9 },
      { x: 3, z: -16, s: 0.9 },
    ];
    for (const spot of villageSakuras) {
      const s = createSakura({ height: 5.4 * spot.s, seed: (spot.x * 19 + spot.z) | 0 });
      const sy = this.terrain.heightAt(spot.x, spot.z);
      s.position.set(spot.x, sy, spot.z);
      this.group.add(s);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.2, top: sy + 5.4 * spot.s });
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 18);
    }

    // 4. LUSH GHIBLI BROADLEAF TREES (fluffy round green canopies)
    const ghibliTreeSpots = [
      { x: 24, z: -6, h: 4.2 },
      { x: 28, z: -12, h: 4.8 },
      { x: 14, z: -26, h: 3.8 },
      { x: -16, z: -18, h: 4.5 },
    ];
    for (let i = 0; i < ghibliTreeSpots.length; i++) {
      const spot = ghibliTreeSpots[i]!;
      const tree = createGhibliTree({ height: spot.h, canopy: spot.h * 0.45, seed: 200 + i });
      const ty = this.terrain.heightAt(spot.x, spot.z);
      tree.position.set(spot.x, ty, spot.z);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.28, top: ty + spot.h });
    }

    // 5. KERALA TROPICAL PALMS (along the winding riverbanks)
    // Palms belong on the ~9 m bank band, which uniform disc scatter almost
    // never hits, so walk the centreline and step out to either bank.
    for (let i = 0; i < 12; i++) {
      const pz = rng.range(-64, 64);
      const side = rng.chance(0.5) ? 1 : -1;
      const px = this.terrain.riverCenterAt(pz) + side * (this.terrain.opts.riverHalfWidth + rng.range(0.5, 2.5));
      const py = this.terrain.heightAt(px, pz);
      if (py < -0.2) continue; // still in the wet channel
      // Favor riverside planting, but keep the bench vista clear of trunks.
      if (Math.abs(px - this.terrain.riverCenterAt(pz)) > 9) continue;
      if (px > -6 && px < 14 && pz > -18 && pz < 9) continue;
      const curvature = rng.range(0.15, 0.45);
      const scale = 0.85 + rng.next() * 0.35;
      const palm = createCoconutPalm({ seed: (px * 7) | 0, curvature });
      palm.position.set(px, py, pz);
      palm.scale.setScalar(scale);
      this.group.add(palm);
      this.trunks.push({ x: px, z: pz, radius: 0.22, top: py + 4.5 * scale });
    }

    // 6. BAMBOO GROVES (dense clumping near village margins)
    const bambooClusterCenters = [
      { cx: -14, cz: -12 },
      { cx: 22, cz: 16 },
    ];
    for (const cluster of bambooClusterCenters) {
      for (let i = 0; i < 4; i++) {
        let bx = 0;
        let bz = 0;
        let by = 0;
        let placed = false;
        for (let attempt = 0; attempt < 12 && !placed; attempt++) {
          bx = cluster.cx + rng.range(-2.5, 2.5);
          bz = cluster.cz + rng.range(-2.5, 2.5);
          by = this.terrain.heightAt(bx, bz);
          // Never root a grove in a house or in the creek/river bed.
          placed = by > -0.2 && !this.inHousePad(bx, bz) && !this.inWater(bx, bz);
        }
        if (!placed) continue;
        const b = createBamboo({ seed: (bx * 13 + bz) | 0 });
        b.position.set(bx, by, bz);
        b.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(b);
        this.trunks.push({ x: bx, z: bz, radius: 0.36, top: by + 4.8 });
      }
    }

    // 7. MOUNTAIN PINES (ridge elevations and valley fringes)
    const pinePts = this.terrain.scatter(rng, 13, 20, 66);
    for (const p of pinePts) {
      const pine = createPine({ seed: (p.x * 3 + p.z) | 0 });
      pine.position.set(p.x, p.y, p.z);
      const pineScale = 0.9 + rng.next() * 0.4;
      pine.scale.setScalar(pineScale);
      this.group.add(pine);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.26, top: p.y + 5 * pineScale });
    }

    // 8. ROCKS & RIVERBANK BOULDERS
    const rockPts = this.terrain.scatter(rng, 18, 4, 64, false);
    for (const p of rockPts) {
      // Keep the menu vista (bench + campfire clearing) free of large boulders
      // that would block the seated character and the view down the valley.
      if (Math.hypot(p.x - 8.5, p.z + 1) < 4.2) continue;
      if (Math.hypot(p.x - 6, p.z + 2) < 3.2) continue;
      const r = createRock({ seed: (p.x * 13 + p.z) | 0, radius: 0.25 + rng.next() * 0.5 });
      r.position.set(p.x, p.y + 0.08, p.z);
      r.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(r);
    }

    // 9. LUSH FLOWERING BUSHES
    const bushPts = this.terrain.scatter(rng, 28, 5, 60);
    for (const p of bushPts) {
      const b = createBush({ seed: (p.z * 17 + p.x) | 0 });
      b.position.set(p.x, p.y, p.z);
      this.group.add(b);
    }
    // Foundation shrubs tucked against the house pads, like planted borders.
    for (const pad of HOUSE_PADS) {
      for (const side of [-1, 1]) {
        const bx = pad.x + side * (pad.rx + rng.range(0.7, 1.4));
        const bz = pad.z + rng.range(-pad.rz * 0.5, pad.rz * 0.5);
        const by = this.terrain.heightAt(bx, bz);
        if (by <= -0.2 || this.inWater(bx, bz)) continue;
        const b = createBush({ seed: (bx * 7 + bz) | 0 });
        b.position.set(bx, by, bz);
        b.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(b);
      }
    }

    // 10. BUTTERFLIES drifting over the flower patches (daylight only).
    this.buildButterflies(rng);

    // 11. KERALA BANANA MATS at the homesteads and moist field margins.
    // Homestead mats ring each house pad; probe outward until dry ground is
    // found (the river's 7 m half-width swallows several fixed guesses).
    const placeBanana = (x: number, z: number, hMin = 2.3, hMax = 4.3): boolean => {
      const y = this.terrain.heightAt(x, z);
      if (y <= -0.1 || this.inWater(x, z) || this.inHousePad(x, z)) return false;
      if (this.terrain.roadWeightAt(x, z) < 0.45) return false;
      // Skewed short: most plants stay low, a few shoot tall (t² of uniform).
      const t = rng.next();
      const h = hMin + (hMax - hMin) * t * t;
      const plant = createBanana({ height: h, seed: (x * 11 + z) | 0 });
      plant.position.set(x, y, z);
      plant.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(plant);
      this.trunks.push({ x, z, radius: 0.3, top: y + h * 0.7 });
      return true;
    };
    for (const pad of HOUSE_PADS) {
      let placed = 0;
      for (let attempt = 0; attempt < 16 && placed < 2; attempt++) {
        const a = rng.range(0, Math.PI * 2);
        const x = pad.x + Math.cos(a) * (pad.rx + rng.range(0.8, 2.8));
        const z = pad.z + Math.sin(a) * (pad.rz + rng.range(0.8, 2.8));
        // First plant of the mat is the tall mother; the second stays low.
        const ok = placed === 0 ? placeBanana(x, z, 3.2, 4.4) : placeBanana(x, z, 2.2, 3.0);
        if (ok) placed += 1;
      }
    }
    for (const spot of [{ x: -8, z: 26 }, { x: -10.5, z: 30 }, { x: 20, z: 22 }]) {
      placeBanana(spot.x, spot.z);
    }
    // One loose cluster in the southern fields beyond the pads.
    for (const p of this.terrain.scatter(rng, 6, 14, 48, true)) {
      if (p.y <= -0.1 || this.inWater(p.x, p.z) || this.inHousePad(p.x, p.z)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) < 0.5) continue;
      if (p.z < 10) continue; // keep the north village street Japanese in feel
      const t = rng.next();
      const h = 2.3 + 2.0 * t * t;
      const plant = createBanana({ height: h, seed: (p.x * 5 + p.z) | 0 });
      plant.position.set(p.x, p.y, p.z);
      plant.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(plant);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.3, top: p.y + h * 0.7 });
    }

    // 12. JAPAN MOMIJI MAPLES flanking the torii approach, plus colour
    // accents where the sakura grove turns north.
    const mapleSpots: Array<{ x: number; z: number; h: number }> = [
      { x: -16, z: -38, h: 4.8 },
      { x: 3.2, z: -40.5, h: 4.4 },
      { x: 5, z: -46, h: 5.2 },
      { x: -16, z: -20, h: 4.6 },
    ];
    for (const spot of mapleSpots) {
      const y = this.terrain.heightAt(spot.x, spot.z);
      if (y <= -0.2 || this.inWater(spot.x, spot.z)) continue;
      const tree = createMaple({ height: spot.h, seed: (spot.x * 17 + spot.z) | 0 });
      tree.position.set(spot.x, y, spot.z);
      tree.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(tree);
      this.trunks.push({ x: spot.x, z: spot.z, radius: 0.22, top: y + spot.h * 0.85 });
    }
    for (const p of this.terrain.scatter(rng, 16, 14, 52, true)) {
      if (p.y <= 0 || this.inWater(p.x, p.z) || this.inHousePad(p.x, p.z)) continue;
      if (this.terrain.roadWeightAt(p.x, p.z) < 0.55) continue;
      if (p.z > 8) continue; // maples belong to the north/street side
      const h = rng.range(3.8, 5.2);
      const tree = createMaple({ height: h, seed: (p.x * 7 + p.z) | 0 });
      tree.position.set(p.x, p.y, p.z);
      tree.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(tree);
      this.trunks.push({ x: p.x, z: p.z, radius: 0.22, top: p.y + h * 0.85 });
    }

    // §9: a tasteful handful of the shipped GLB props near roads/banks/foundations.
    await this.buildGlbScatter(rng);

    this.loaded = this.group.children.length + 8400 + 1300;
    return { group: this.group, instanceCount: this.loaded };
  }

  /** Efficient GPU Instanced grass clusters across meadows */
  private buildInstancedGrass(rng: Rng, count: number): void {
    // 5-blade grass cluster geometry with vertex coloring
    const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
    const colors = [new THREE.Color(0x6b8e3d), new THREE.Color(0x789b46), new THREE.Color(0x587a30)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const r = 0.08 + rng.next() * 0.08;
      const h = 0.22 + rng.next() * 0.22;
      const blade = cone(0.026, h, 3);
      transform(blade, { rotZ: rng.range(-0.35, 0.35), x: Math.cos(a) * r, z: Math.sin(a) * r });
      parts.push({ geometry: blade, color: colors[i % colors.length]! });
    }
    const tuftGeo = mergeColored(parts);

    // Dedicated material so the wind injection never touches the shared
    // vertex-color material used by flowers/other props (spec §8.4).
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.8 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.5) * 0.2 * position.y;
         transformed.x += sway;
         transformed.z += sway * 0.5;`,
      );
    };
    mat.customProgramCacheKey = () => 'grass-wind';
    this.ownedMaterials.push(mat);
    this.grassSwayMaterial = mat;

    // Only plant where the terrain splat says "grass" and above water —
    // never on the dirt road or in the stream (spec §8.4).
    const candidates = this.terrain.scatter(rng, Math.round(count * 1.6), 3, 58, true);
    const points = candidates.filter((p) => p.y > -0.1 && this.terrain.roadWeightAt(p.x, p.z) > 0.65).slice(0, count);

    const instancedGrass = new THREE.InstancedMesh(tuftGeo, mat, points.length);
    instancedGrass.name = 'instanced-grass';
    instancedGrass.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      const s = 0.65 + rng.next() * 0.45;
      dummy.scale.set(s, s * (0.8 + rng.next() * 0.4), s);
      dummy.updateMatrix();
      instancedGrass.setMatrixAt(i, dummy.matrix);
    }
    instancedGrass.instanceMatrix.needsUpdate = true;
    this.instancedMeshes.push(instancedGrass);
    this.group.add(instancedGrass);

    // Verge tufts along the road edges: the ragged grass/dirt boundary is
    // where a lane reads as trodden rather than painted.
    const vergePoints = this.roadEdgePoints(rng, 220, 2.1, 3.3).filter(
      (p) => p.y > -0.1 && !this.inWater(p.x, p.z) && !this.inHousePad(p.x, p.z)
        && this.terrain.roadWeightAt(p.x, p.z) > 0.12,
    );
    const vergeGrass = new THREE.InstancedMesh(tuftGeo, mat, vergePoints.length);
    vergeGrass.name = 'instanced-grass-verge';
    vergeGrass.receiveShadow = true;
    for (let i = 0; i < vergePoints.length; i++) {
      const p = vergePoints[i]!;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      const s = 0.55 + rng.next() * 0.45;
      dummy.scale.set(s, s * (0.8 + rng.next() * 0.4), s);
      dummy.updateMatrix();
      vergeGrass.setMatrixAt(i, dummy.matrix);
    }
    vergeGrass.instanceMatrix.needsUpdate = true;
    this.instancedMeshes.push(vergeGrass);
    this.group.add(vergeGrass);

    // Stepping stones edging the lanes, instanced in one draw.
    this.buildPathStones(rng);
  }

  /** Points offset perpendicular from both road curves, seated on the terrain. */
  private roadEdgePoints(rng: Rng, samplesPerCurve: number, offsetMin: number, offsetMax: number) {
    const points: Array<{ x: number; y: number; z: number }> = [];
    const p = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    for (const curve of [this.terrain.mainRoad, this.terrain.branchRoad]) {
      for (let i = 0; i <= samplesPerCurve; i++) {
        const t = i / samplesPerCurve;
        curve.getPoint(t, p);
        curve.getPoint(Math.min(1, t + 0.01), ahead);
        let dx = ahead.x - p.x;
        let dz = ahead.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const off = rng.range(offsetMin, offsetMax) * (rng.chance(0.5) ? 1 : -1);
        const x = p.x - dz * off;
        const z = p.z + dx * off;
        points.push({ x, y: this.terrain.heightAt(x, z), z });
      }
    }
    return points;
  }

  /** Flattened stones scattered along the road edges (one InstancedMesh). */
  private buildPathStones(rng: Rng): void {
    const points = this.roadEdgePoints(rng, 300, 2.5, 3.0).filter(
      (p) => rng.next() > 0.3 && p.y > -0.15 && !this.inWater(p.x, p.z) && !this.inHousePad(p.x, p.z),
    );
    const geo = blob(0.3, 0.65, 5);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
    this.ownedMaterials.push(mat);
    const stones = new THREE.InstancedMesh(geo, mat, points.length);
    stones.name = 'path-stones';
    stones.receiveShadow = true;
    stones.castShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const s = rng.range(0.5, 1.1);
      dummy.position.set(p.x, p.y + 0.3 * 0.65 * s * 0.55, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      dummy.scale.set(s, s * 0.55, s * rng.range(0.7, 1.2));
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.09, rng.range(0.04, 0.12), rng.range(0.28, 0.45));
      stones.setColorAt(i, color);
    }
    stones.instanceMatrix.needsUpdate = true;
    if (stones.instanceColor) stones.instanceColor.needsUpdate = true;
    this.instancedMeshes.push(stones);
    this.group.add(stones);
  }

  /** Efficient GPU Instanced wildflowers across countryside */
  private buildInstancedFlowers(rng: Rng, count: number): void {
    // 3-flower cluster geometry with colorful petals and green stems
    const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
    const stemColor = new THREE.Color(0x568c3a);
    const petalColors = [new THREE.Color(0xf2a0c0), new THREE.Color(0xf6db58), new THREE.Color(0xffffff)];

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const r = 0.1;
      const h = 0.16 + (i * 0.035);
      const stem = cone(0.016, h, 3);
      transform(stem, { x: Math.cos(a) * r, z: Math.sin(a) * r });
      parts.push({ geometry: stem, color: stemColor });

      const flowerHead = blob(0.048, 0.6, 5);
      transform(flowerHead, { x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
      parts.push({ geometry: flowerHead, color: petalColors[i]! });
    }
    const flowerGeo = mergeColored(parts);
    const mat = vertexColorMaterial();

    // Scatter across the meadows (never on dirt roads, water beds, or bridges),
    // then reinforce planted verge borders around village paths.
    const rawScatter = this.terrain.scatter(rng, Math.round(count * 0.9), 4, 52, true);
    const points = rawScatter
      .filter((p) => p.y > 0.05 && this.terrain.roadWeightAt(p.x, p.z) > 0.65)
      .slice(0, Math.round(count * 0.55));
    const patches = [
      { x: 8.5, z: -1 },
      { x: 13, z: -6 },
      { x: 23.5, z: -10 },
      { x: 12, z: -16 },
      { x: 18, z: 6 },
      // Roadside beds along the bridge -> village thoroughfare.
      { x: 3.5, z: 3.6 },
      { x: 6.5, z: 5.6 },
      { x: 9.5, z: 8.2 },
      { x: 13, z: 8.0 },
      { x: 14.5, z: 4.4 },
      { x: 14.5, z: -6.5 },
      { x: 11.5, z: -12 },
      { x: 10.5, z: 2.5 },
      { x: 5.5, z: -4 },
    ];
    const perPatch = Math.round((count * 0.45) / patches.length);
    for (const patch of patches) {
      for (let i = 0; i < perPatch; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(0.6, 2.4);
        const px = patch.x + Math.cos(a) * r;
        const pz = patch.z + Math.sin(a) * r;
        const py = this.terrain.heightAt(px, pz);
        if (py > 0.05 && this.terrain.roadWeightAt(px, pz) > 0.48 && Math.hypot(px - 18, pz + 2) > 4.2) {
          points.push({ x: px, y: py, z: pz });
        }
      }
    }

    const instancedFlowers = new THREE.InstancedMesh(flowerGeo, mat, points.length);
    instancedFlowers.name = 'instanced-flowers';
    instancedFlowers.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = rng.range(0, Math.PI * 2);
      const s = 0.7 + rng.next() * 0.35;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      instancedFlowers.setMatrixAt(i, dummy.matrix);
    }
    instancedFlowers.instanceMatrix.needsUpdate = true;
    this.instancedMeshes.push(instancedFlowers);
    this.group.add(instancedFlowers);
  }

  /** Scatter fallen sakura petals on the grass beneath cherry trees */
  private buildSakuraPetalCarpet(rng: Rng, cx: number, cz: number, count: number): void {
    const petalMat = MAT.leafSakura();
    const petalGeo = new THREE.CircleGeometry(0.06, 4);
    petalGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.4, 3.8);
      const px = cx + Math.cos(a) * r;
      const pz = cz + Math.sin(a) * r;
      const py = this.terrain.heightAt(px, pz) + 0.015;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(px, py, pz);
      petal.rotation.y = rng.range(0, Math.PI * 2);
      this.group.add(petal);
    }
  }

  /** §9: sprinkle a few shipped GLB props near banks, road edges and foundations. */
  private async buildGlbScatter(rng: Rng): Promise<void> {
    type Spot = { x: number; z: number; height?: number; yOffset?: number };
    const bank = (z: number, side: number): Spot => ({
      x: this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + 0.6),
      z,
    });
    // Only the prototypes InstancedProps does not cover live here; pebbles,
    // pines and the tree species are instanced by that system instead.
    const specs: Array<{ url: string; height: number; spots: Spot[] }> = [
      {
        url: '/glb/Rock%20Medium.glb',
        height: 0.8,
        spots: [bank(14, 1), bank(6, -1), bank(-2, 1), bank(-12, -1), bank(-24, 1)],
      },
      {
        url: '/glb/Bush%20with%20Flowers.glb',
        height: 0.6,
        spots: [
          { x: -13, z: 5 }, { x: 12, z: 14 }, { x: -16, z: -12 }, { x: 13, z: -20 },
        ],
      },
      {
        url: '/glb/Flower%20Group.glb',
        height: 0.45,
        spots: [
          { x: -2.5, z: -35 }, { x: 3, z: -35 }, { x: 20, z: -2 }, { x: 16.5, z: -4 },
        ],
      },
    ];

    // Fire all prototype loads at once so the handful of GLBs does not add
    // five serial round-trips to the world build.
    await Promise.all(specs.map(async (spec) => {
      try {
        const model = await loadModel(spec.url);
        const unit = Math.max(0.001, model.size.y);
        for (const spot of spec.spots) {
          const clone = instantiate(model);
          const s = spec.height / unit;
          clone.scale.setScalar(s);
          clone.position.set(
            spot.x,
            this.terrain.heightAt(spot.x, spot.z) - model.bounds.min.y * s + (spot.yOffset ?? 0),
            spot.z,
          );
          clone.rotation.y = rng.range(0, Math.PI * 2);
          this.glbGroup.add(clone);
        }
      } catch {
        // GLB props are optional set dressing; a missing/failed load must
        // never break the procedural world build.
      }
    }));
  }

  /** Daylight share (0 night, 1 noon) from the atmosphere clock; drives butterflies. */
  setDaylight(v: number): void {
    this.daylight = THREE.MathUtils.clamp(v, 0, 1);
  }

  /** Advance the grass-wind shader (called from WorldManager.update). */
  update(elapsed: number): void {
    this.grassTime.value = elapsed;
    const visible = this.daylight > 0.06;
    for (const b of this.butterflies) {
      b.group.visible = visible;
      if (!visible) continue;
      const t = elapsed * b.speed + b.phase;
      const x = b.center.x + Math.cos(t) * b.radius;
      const z = b.center.z + Math.sin(t * 0.8) * b.radius;
      const y = b.center.y + 0.75 + Math.sin(elapsed * 0.9 + b.phase) * 0.3;
      // Face along the (analytic) direction of travel.
      const dx = -Math.sin(t) * b.radius;
      const dz = Math.cos(t * 0.8) * 0.8 * b.radius;
      b.group.position.set(x, y, z);
      b.group.rotation.y = Math.atan2(dx, dz);
      const flap = 0.25 + Math.abs(Math.sin(elapsed * 14 + b.phase)) * 0.95;
      b.wingR.rotation.z = flap;
      b.wingL.rotation.z = -flap;
      b.material.opacity = 0.9 * this.daylight;
    }
  }

  /** A few two-winged butterflies wandering the flower beds and clearing. */
  private buildButterflies(rng: Rng): void {
    const centers = [
      { x: 8.5, z: -1 }, { x: 13, z: -6 }, { x: 12, z: -16 },
      { x: 3.5, z: 3.6 }, { x: 6.5, z: 5.6 }, { x: 10.5, z: 2.5 },
      { x: 18, z: 6 }, { x: 5.5, z: -4 }, { x: -2, z: 10 }, { x: 23.5, z: -10 },
    ];
    const wingColors = [0xf2a65a, 0xf6db58, 0xffffff, 0x8fb8dd, 0xf2a0c0];
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x2b211a });
    this.ownedMaterials.push(bodyMat);
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i]!;
      const group = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({
        color: wingColors[i % wingColors.length]!,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      this.ownedMaterials.push(material);

      const wingGeoR = new THREE.PlaneGeometry(0.11, 0.09);
      wingGeoR.rotateX(-Math.PI / 2);
      wingGeoR.translate(0.055, 0, 0);
      const wingR = new THREE.Mesh(wingGeoR, material);
      const wingGeoL = new THREE.PlaneGeometry(0.11, 0.09);
      wingGeoL.rotateX(-Math.PI / 2);
      wingGeoL.translate(-0.055, 0, 0);
      const wingL = new THREE.Mesh(wingGeoL, material);
      group.add(wingR, wingL);

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.07), bodyMat);
      group.add(body);

      const centerY = this.terrain.heightAt(c.x, c.z);
      group.position.set(c.x, centerY + 0.75, c.z);
      this.group.add(group);
      this.butterflies.push({
        group,
        wingL,
        wingR,
        material,
        center: new THREE.Vector3(c.x, centerY, c.z),
        phase: rng.range(0, Math.PI * 2),
        radius: rng.range(1.2, 2.6),
        speed: rng.range(0.25, 0.45),
      });
    }
  }

  /** The instanced grass material, so the seasonal tint can register against it. */
  get grassMaterial(): THREE.MeshStandardMaterial | null {
    return this.grassSwayMaterial;
  }

  get count(): number {
    return this.loaded;
  }

  /** True when (x,z) falls inside one of the authored house pads. */
  private inHousePad(x: number, z: number): boolean {
    return HOUSE_PADS.some(
      (pad) => Math.abs(x - pad.x) < pad.rx + 0.6 && Math.abs(z - pad.z) < pad.rz + 0.6,
    );
  }

  /** True inside the carved main river or the village creek channel. */
  private inWater(x: number, z: number): boolean {
    if (Math.abs(x - this.terrain.riverCenterAt(z)) < this.terrain.opts.riverHalfWidth + 0.5) return true;
    return z > -26 && z < 22 && Math.abs(x - this.terrain.creekCenterAt(z)) < 3.8 + 0.5;
  }

  dispose(): void {
    // GLB clones share geometry/materials owned by the AssetManager cache.
    this.group.remove(this.glbGroup);
    this.glbGroup.clear();

    for (const m of this.ownedMaterials) m.dispose();
    this.ownedMaterials = [];

    for (const mesh of this.instancedMeshes) {
      // InstancedMesh.dispose() releases the instance matrix buffer; geometry
      // is disposed by the traversal below.
      mesh.dispose();
    }
    this.instancedMeshes = [];
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
      }
    });
    this.group.clear();
  }
}
