import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { Rng } from '@/utils/rng';
import { createCoconutPalm } from '@/game/procedural/vegetation/palm';
import { createBamboo } from '@/game/procedural/vegetation/bamboo';
import { createSakura } from '@/game/procedural/vegetation/sakura';
import { createPine } from '@/game/procedural/vegetation/pine';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createBush, createRock } from '@/game/procedural/props';
import { MAT } from '@/game/procedural/materials';
import { cone, transform, mergeColored, vertexColorMaterial, blob } from '@/game/procedural/geometry';
import { loadModel, instantiate } from '@/game/assets/AssetManager';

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
  private petalTime = { value: 0 };
  private petalPoints: THREE.Points | null = null;
  private glbGroup = new THREE.Group();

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
    this.buildInstancedFlowers(rng, 640);

    // 2b. GENTLE FALLING SAKURA PETALS (GPU points, updated via uTime).
    this.buildFallingPetals(rng, 520);

    // 3. HERO SAKURA BLOSSOMS (Japanese village & riverside vista)
    // Iconic large riverside sakura framing the village street.
    const heroSakura = createSakura({ height: 7.2, canopyRadius: 1.7, canopyClusters: 14, seed: 101 });
    const hsX = -13;
    const hsZ = -4;
    heroSakura.position.set(hsX, this.terrain.heightAt(hsX, hsZ), hsZ);
    this.group.add(heroSakura);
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
      tree.position.set(spot.x, Math.max(spot.y, this.terrain.heightAt(spot.x, spot.z)), spot.z);
      this.group.add(tree);
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 28);
    }

    // Village entrance sakura grove
    const villageSakuras = [
      { x: 7, z: -14, s: 1.05 },
      { x: 23, z: 5, s: 1.1 },
      { x: 14, z: 13, s: 0.9 },
      { x: 3, z: -16, s: 0.9 },
      { x: -9, z: 6, s: 1.0 },
      { x: 19, z: 2, s: 0.95 },
    ];
    for (const spot of villageSakuras) {
      const s = createSakura({ height: 5.4 * spot.s, seed: (spot.x * 19 + spot.z) | 0 });
      s.position.set(spot.x, this.terrain.heightAt(spot.x, spot.z), spot.z);
      this.group.add(s);
      this.buildSakuraPetalCarpet(rng, spot.x, spot.z, 18);
    }

    // 4. LUSH GHIBLI BROADLEAF TREES (fluffy round green canopies)
    const ghibliTreeSpots = [
      { x: 24, z: -6, h: 4.2 },
      { x: 28, z: -12, h: 4.8 },
      { x: 14, z: -26, h: 3.8 },
      { x: -16, z: -18, h: 4.5 },
      { x: -22, z: -8, h: 4.0 },
      { x: -12, z: 28, h: 3.6 },
    ];
    for (let i = 0; i < ghibliTreeSpots.length; i++) {
      const spot = ghibliTreeSpots[i]!;
      const tree = createGhibliTree({ height: spot.h, canopy: spot.h * 0.45, seed: 200 + i });
      tree.position.set(spot.x, this.terrain.heightAt(spot.x, spot.z), spot.z);
      this.group.add(tree);
    }

    // 5. KERALA TROPICAL PALMS (along the winding riverbanks)
    const palmPts = this.terrain.scatter(rng, 14, 10, 52);
    for (const p of palmPts) {
      const curvature = rng.range(0.15, 0.45);
      const scale = 0.85 + rng.next() * 0.35;
      // Favor riverside planting, but keep the bench vista clear of trunks.
      if (Math.abs(p.x - Math.sin(p.z * 0.045) * 7.5) >= 18) continue;
      if (p.x > -6 && p.x < 14 && p.z > -18 && p.z < 9) continue;
      const palm = createCoconutPalm({ seed: (p.x * 7) | 0, curvature });
      palm.position.set(p.x, p.y, p.z);
      palm.scale.setScalar(scale);
      this.group.add(palm);
    }

    // 6. BAMBOO GROVES (dense clumping near village margins)
    const bambooClusterCenters = [
      { cx: -14, cz: -12 },
      { cx: 22, cz: 16 },
      { cx: -8, cz: -24 },
    ];
    for (const cluster of bambooClusterCenters) {
      for (let i = 0; i < 4; i++) {
        const bx = cluster.cx + rng.range(-2.5, 2.5);
        const bz = cluster.cz + rng.range(-2.5, 2.5);
        const b = createBamboo({ seed: (bx * 13 + bz) | 0 });
        b.position.set(bx, this.terrain.heightAt(bx, bz), bz);
        b.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(b);
      }
    }

    // 7. MOUNTAIN PINES (ridge elevations and valley fringes)
    const pinePts = this.terrain.scatter(rng, 10, 20, 55);
    for (const p of pinePts) {
      const pine = createPine({ seed: (p.x * 3 + p.z) | 0 });
      pine.position.set(p.x, p.y, p.z);
      pine.scale.setScalar(0.9 + rng.next() * 0.4);
      this.group.add(pine);
    }

    // 8. ROCKS & RIVERBANK BOULDERS
    const rockPts = this.terrain.scatter(rng, 22, 4, 48, false);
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
    const bushPts = this.terrain.scatter(rng, 30, 5, 35);
    for (const p of bushPts) {
      const b = createBush({ seed: (p.z * 17 + p.x) | 0 });
      b.position.set(p.x, p.y, p.z);
      this.group.add(b);
    }

    // §9: a tasteful handful of the shipped GLB props near roads/banks/foundations.
    await this.buildGlbScatter(rng);

    this.loaded = this.group.children.length + 4200 + 640;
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
      const h = 0.17 + rng.next() * 0.18;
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
         float sway = sin(uTime * 1.8 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.5) * 0.12 * position.y;
         transformed.x += sway;
         transformed.z += sway * 0.5;`,
      );
    };
    mat.customProgramCacheKey = () => 'grass-wind';
    this.ownedMaterials.push(mat);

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

    // Scatter across the meadows, then reinforce the village clearings and
    // doorstep borders so the streets feel planted rather than empty.
    const points = this.terrain.scatter(rng, Math.round(count * 0.55), 4, 50, true);
    const patches = [
      { x: 8.5, z: -1 },
      { x: 13, z: -6 },
      { x: 19, z: -1 },
      { x: 23.5, z: -10 },
      { x: 12, z: -16 },
      { x: 18, z: 6 },
      // Roadside beds along the bridge -> village thoroughfare.
      { x: 3.5, z: 3.6 },
      { x: 6.5, z: 5.6 },
      { x: 9.5, z: 8.2 },
      { x: 13, z: 8.0 },
      { x: 16, z: 4.4 },
      { x: 16.5, z: -1 },
      { x: 16, z: -6.5 },
      { x: 11.5, z: -12 },
      { x: 10.5, z: 2.5 },
      { x: 5.5, z: -4 },
    ];
    const perPatch = Math.round((count * 0.45) / patches.length);
    for (const patch of patches) {
      for (let i = 0; i < perPatch; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(0.6, 2.6);
        const px = patch.x + Math.cos(a) * r;
        const pz = patch.z + Math.sin(a) * r;
        points.push({ x: px, y: this.terrain.heightAt(px, pz), z: pz });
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

  /** GPU points drifting down and diagonally beneath the sakura canopies. */
  private buildFallingPetals(rng: Rng, count: number): void {
    const positions = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const speed = new Float32Array(count);
    const size = new Float32Array(count);
    const tint = new Float32Array(count);
    const anchors = [[22, -10], [-18, -26], [16, -32], [-13, -4]] as const;

    for (let i = 0; i < count; i++) {
      const a = anchors[i % anchors.length]!;
      const px = a[0] + rng.range(-7, 7);
      const pz = a[1] + rng.range(-7, 7);
      positions[i * 3] = px;
      positions[i * 3 + 1] = this.terrain.heightAt(px, pz) + rng.range(3.2, 6.8);
      positions[i * 3 + 2] = pz;
      phase[i] = rng.range(0, 100);
      speed[i] = rng.range(0.45, 0.95);
      size[i] = rng.range(2.5, 5.5);
      tint[i] = rng.next();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.petalTime },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aSize;
        attribute float aTint;
        varying float vTint;
        varying float vFade;
        void main() {
          float t = uTime * aSpeed + aPhase;
          float fall = mod(t, 6.0);
          vec3 p = position;
          p.y -= fall * 0.55;
          p.x += sin(t * 0.9) * 0.7 + mod(t, 4.0) * 0.12;
          p.z += cos(t * 0.7) * 0.45;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * (60.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
          vTint = aTint;
          vFade = smoothstep(0.0, 0.6, fall) * (1.0 - smoothstep(4.6, 6.0, fall));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vTint;
        varying float vFade;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(vec2(c.x * 1.4, c.y));
          float a = smoothstep(0.5, 0.12, d) * vFade;
          if (a < 0.01) discard;
          vec3 col = mix(vec3(1.0, 0.72, 0.82), vec3(0.72, 0.29, 0.38), vTint);
          gl_FragColor = vec4(col, a * 0.85);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    const pts = new THREE.Points(geo, mat);
    pts.name = 'falling-sakura-petals';
    pts.frustumCulled = false; // petals wander outside the source bounds
    this.petalPoints = pts;
    this.ownedMaterials.push(mat);
    this.group.add(pts);
  }

  /** §9: sprinkle a few shipped GLB props near banks, road edges and foundations. */
  private async buildGlbScatter(rng: Rng): Promise<void> {
    type Spot = { x: number; z: number; height?: number; yOffset?: number };
    const bank = (z: number, side: number): Spot => ({
      x: this.terrain.riverCenterAt(z) + side * (this.terrain.opts.riverHalfWidth + 0.6),
      z,
    });
    const specs: Array<{ url: string; height: number; spots: Spot[] }> = [
      {
        url: '/glb/Rock%20Medium.glb',
        height: 0.8,
        spots: [bank(14, 1), bank(6, -1), bank(-2, 1), bank(-12, -1), bank(-24, 1)],
      },
      {
        url: '/glb/Pebble%20Round.glb',
        height: 0.22,
        spots: [
          { x: 2, z: 14 }, { x: -2.5, z: -6 }, { x: -3.5, z: -28 },
          { x: 8, z: 4 }, { x: 15, z: -1 },
        ],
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
      {
        url: '/glb/Pine.glb',
        height: 6,
        spots: [
          { x: 34, z: 10 }, { x: -34, z: -18 }, { x: 30, z: -36 },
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

  /** Advance grass-wind and petal-drift shaders (called from WorldManager.update). */
  update(elapsed: number): void {
    this.grassTime.value = elapsed;
    this.petalTime.value = elapsed;
  }

  get count(): number {
    return this.loaded;
  }

  dispose(): void {
    // GLB clones share geometry/materials owned by the AssetManager cache.
    this.group.remove(this.glbGroup);
    this.glbGroup.clear();

    if (this.petalPoints) {
      this.petalPoints.geometry.dispose();
      this.petalPoints = null;
    }
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedMaterials = [];

    for (const mesh of this.instancedMeshes) {
      mesh.geometry?.dispose();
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