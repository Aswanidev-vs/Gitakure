import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { blob, icoRock, mergeColored, transform } from '../geometry';
import { mergeColoredSmooth, openCone } from './foliage';

// Low-poly, vertex-coloured understory props that the VegetationSystem draws
// as GPU instances (one draw call per family): ferns, tall grass clumps,
// flowering shrubs, mossy rocks and fallen petals.

/** Arching fern clump: 6 serrated fronds in deep→sunlit greens, ~0.6 m tall. */
export function createFernClumpGeometry(seed = 11): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const positions: number[] = [];
  const colors: number[] = [];
  const fronds = 6;
  const cBase = new THREE.Color(0x376130);
  const cMid = new THREE.Color(0x4d843a);
  const cTip = new THREE.Color(0x82ad4e);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const lift = new THREE.Vector3(0, 0.018, 0);

  for (let f = 0; f < fronds; f++) {
    const az = (f / fronds) * Math.PI * 2 + rng.range(-0.32, 0.32);
    const tilt = rng.range(0.58, 1.04);
    const len = rng.range(0.52, 0.8);
    const droop = rng.range(0.34, 0.68);
    const width = rng.range(0.1, 0.16);
    const stations = 4;

    const centers: THREE.Vector3[] = [];
    const halfWidths: number[] = [];
    const stationColors: THREE.Color[] = [];
    for (let s = 0; s <= stations; s++) {
      const t = s / stations;
      const y = len * t * (1 - 0.24 * droop * t * t);
      const z = len * droop * t * t * 0.5;
      const profile =
        Math.pow(Math.sin(Math.PI * (0.08 + 0.9 * t)), 0.7) * (0.3 + 0.7 * Math.min(1, t * 2.6));
      const notch = 1 - 0.28 * Math.pow(Math.abs(Math.sin(t * Math.PI * 3)), 2);
      centers.push(new THREE.Vector3(0, y, z));
      halfWidths.push(width * profile * notch);
      const c = cBase
        .clone()
        .lerp(cMid, Math.min(1, t * 2))
        .lerp(cTip, Math.max(0, Math.min(1, t * 1.25 - 0.45)));
      stationColors.push(c);
    }

    // Tilt the frond out from the crown, spin it to its azimuth, lift off ground.
    const quat = new THREE.Quaternion()
      .setFromAxisAngle(yAxis, az)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt));
    const place = (x: number, y: number, z: number): THREE.Vector3 =>
      new THREE.Vector3(x, y, z).applyQuaternion(quat).add(lift);

    const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cc: THREE.Color): void => {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    };

    for (let s = 0; s < stations; s++) {
      const p0 = centers[s]!;
      const p1 = centers[s + 1]!;
      const w0 = halfWidths[s]!;
      const w1 = halfWidths[s + 1]!;
      const l0 = place(-w0, p0.y, p0.z);
      const r0 = place(w0, p0.y, p0.z);
      const l1 = place(-w1, p1.y, p1.z);
      const r1 = place(w1, p1.y, p1.z);
      const c0 = stationColors[s]!;
      const c1 = stationColors[s + 1]!;
      // Front face.
      pushTri(l0, r0, r1, c0, c0, c1);
      pushTri(l0, r1, l1, c0, c1, c1);
      // Back face (double-sided without DoubleSide material, so the parent
      // grass wind material stays FrontSide and cheap).
      pushTri(l0, r1, r0, c0, c1, c0);
      pushTri(l0, l1, r1, c0, c1, c1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Tall meadow/riverbank grass clump: 8 open-cone blades in layered greens. */
export function createTallGrassClumpGeometry(seed = 23): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
  const palette = [0x557d31, 0x66903c, 0x7da34a, 0x4a6f2c];
  const blades = 8;
  for (let i = 0; i < blades; i++) {
    const angle = (i / blades) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const radius = rng.range(0.05, 0.2);
    const h = rng.range(0.44, 0.86);
    const blade = openCone(rng.range(0.026, 0.042), h, 3);
    const lean = rng.range(0.06, 0.24);
    transform(blade, {
      rotZ: Math.cos(angle) * lean,
      rotX: Math.sin(angle) * lean,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
    });
    parts.push({ geometry: blade, color: new THREE.Color(palette[i % palette.length]!) });
  }
  return mergeColoredSmooth(parts);
}

/** Flowering garden shrub: layered green lobes studded with 8 blossoms. */
export function createFloweringShrubGeometry(seed = 37): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
  const greens = [0x3d6b3a, 0x4d8243, 0x5e964b];
  const blooms = [0xf2a0c0, 0xf6db58, 0xf4efe0, 0xc7a6e8, 0xffa27a];

  const lobes = 5;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const r = rng.range(0.12, 0.32);
    const rad = rng.range(0.34, 0.48);
    const lobe = blob(rad, 0.82, 5);
    const cy = rad * 0.82 + rng.range(0.02, 0.14);
    lobe.translate(Math.cos(a) * r, cy, Math.sin(a) * r);
    parts.push({ geometry: lobe, color: new THREE.Color(greens[i % greens.length]!) });
  }
  const crown = blob(0.44, 0.85, 5);
  crown.translate(0, 0.4, 0);
  parts.push({ geometry: crown, color: new THREE.Color(greens[1]!) });

  const bloomCount = 8;
  for (let i = 0; i < bloomCount; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.12, 0.52);
    const y = rng.range(0.42, 0.82);
    const flower = blob(rng.range(0.055, 0.082), 0.75, 4);
    flower.translate(Math.cos(a) * r, y, Math.sin(a) * r);
    parts.push({ geometry: flower, color: new THREE.Color(blooms[i % blooms.length]!) });
  }
  return mergeColored(parts);
}

/** Low mossy river/path stone: grey faceted rock with two moss caps. */
export function createMossyRockGeometry(seed = 53): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
  const rock = icoRock(0.34, 0);
  rock.scale(rng.range(1.04, 1.22), rng.range(0.54, 0.68), rng.range(0.86, 1.04));
  rock.rotateY(rng.range(0, Math.PI * 2));
  rock.translate(0, 0.2, 0);
  parts.push({ geometry: rock, color: new THREE.Color(0x86837a) });

  for (let i = 0; i < 2; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0.06, 0.14);
    const moss = blob(rng.range(0.18, 0.26), 0.34, 5);
    moss.translate(Math.cos(a) * r, 0.3 + i * 0.03, Math.sin(a) * r);
    parts.push({ geometry: moss, color: new THREE.Color(i === 0 ? 0x557840 : 0x648a4a) });
  }
  return mergeColored(parts);
}

/** A single fallen sakura petal: small cupped diamond, 2 triangles. */
export function createPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, -0.075,
    0.042, 0, -0.012,
    0, 0.014, 0.062,
    -0.042, 0, -0.012,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
