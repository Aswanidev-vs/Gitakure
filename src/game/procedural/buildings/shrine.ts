import * as THREE from 'three';
import { MAT } from '../materials';
import { box, cone, contactPatchMesh, footprintPatchRadius, taperedCylinder, type BoxOptions } from '../geometry';
import { mergeParts, type Part } from './mergeParts';
import { roofKit, roofKindForBuilding } from './roofGrammar';
import { eaveRing, orientedBoxPart } from './eave';
import { tintParts } from '../instanceTint';

export interface ShrineParams {
  scale?: number;
  seed?: number;
  regionKey?: string;
  hamletKey?: string;
  worldSeed?: number;
  x?: number;
  z?: number;
  /** 'hero' raises segment counts and adds close-range lattice/railing detail
   *  inside the same footprint and authored height. Default 'standard'. */
  detail?: 'standard' | 'hero';
}

/**
 * "Kavu-Jinja" Sacred Sanctuary Pavilion: stepped laterite courtyard with a
 * painted kolam, vermilion columns on stone bases, side railings, a glowing
 * inner sanctum with brass mirror, shimenawa rope and shide streamers, suzu
 * bell and saisen box, tsukubai basin with bamboo fence, ema rack, flanking
 * stone lanterns and a swept two-tier roof with hip ridges and brass finial.
 * Note: geometry.box() and taperedCylinder() start at y=0 (height 0..h).
 * Authored height with scale 1: 5.93 m to the finial tip (kept exact).
 */
export function createShrineSanctuary(p: Partial<ShrineParams> = {}): THREE.Group {
  const s = p.scale ?? 1;
  const seed = p.seed ?? 21;
  const hero = p.detail === 'hero';
  const kit = roofKit(roofKindForBuilding(p.regionKey ?? 'shrine-sanctuary', p.hamletKey ?? 'gitakure'));
  const g = new THREE.Group();
  g.name = 'shrine-sanctuary';

  const laterite = MAT.laterite();
  const stone = MAT.stone();
  const stoneDark = MAT.stoneDark();
  const plaster = MAT.plaster();
  const vermilion = MAT.vermillion();
  const limePlaster = MAT.limePlaster();
  const glow = MAT.shojiGlow();
  const brass = MAT.brass();
  const woodDark = MAT.woodDark();
  const woodPlank = MAT.woodPlank();
  const rope = MAT.rope();
  const water = MAT.water();
  const bamboo = MAT.bamboo();
  const roofDark = MAT.roofDark();
  const grounded: BoxOptions = { groundShade: true };

  const parts: Part[] = [];
  const at = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: readonly [number, number, number],
  ) => parts.push({ geometry, material, position: [x, y, z], rotation });

  // 1. Stepped Laterite Courtyard Plinth (y = 0 .. 0.34) + Inner Plinth (0.34 .. 0.58)
  at(box(6.4, 0.34, 6.2, grounded), laterite, 0, 0, 0);
  at(box(4.8, 0.24, 4.4), stone, 0, 0.34, -0.35);

  // Corner quoin stones, edge kerbs flanking the steps and ground approach slabs.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      at(box(0.42, 0.4, 0.42, grounded), stoneDark, sx * 3.02, 0, sz * 2.92);
    }
  }
  at(box(1.55, 0.14, 0.26), stoneDark, -2.25, 0.34, 2.95);
  at(box(1.55, 0.14, 0.26), stoneDark, 2.25, 0.34, 2.95);
  at(box(1.8, 0.1, 0.5, grounded), stone, 0, 0, 3.38);
  at(box(2.0, 0.08, 0.5, grounded), stoneDark, 0, 0, 3.95);

  // Approach steps
  at(box(2.6, 0.17, 0.55), stone, 0, 0, 2.75);
  at(box(2.4, 0.17, 0.45), stone, 0, 0.17, 2.35);

  // Pale stone Kolam / Sacred Mandala floral ring inlaid on outer plinth (y = 0.35)
  at(new THREE.RingGeometry(0.75, 0.92, 16), plaster, 0, 0.35, 1.95, [-Math.PI / 2, 0, 0]);
  at(new THREE.RingGeometry(0.28, 0.4, 8), plaster, 0, 0.35, 1.95, [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    at(new THREE.CircleGeometry(0.1, 6), plaster, Math.cos(a) * 0.58, 0.35, 1.95 + Math.sin(a) * 0.58, [-Math.PI / 2, 0, a]);
  }

  // 2. Open-Air Pavilion Columns resting flush on innerPlinth (y = 0.58)
  const colPositions: Array<[number, number]> = [
    [-1.85, -2.0],
    [1.85, -2.0],
    [-1.85, 1.2],
    [1.85, 1.2],
  ];
  for (const [cx, cz] of colPositions) {
    at(box(0.42, 0.14, 0.42), stoneDark, cx, 0.58, cz);
    at(taperedCylinder(0.14, 0.12, 2.7, hero ? 12 : 8), vermilion, cx, 0.72, cz);
    at(new THREE.CylinderGeometry(0.17, 0.19, 0.08, hero ? 12 : 8), brass, cx, 0.76, cz);
    at(new THREE.CylinderGeometry(0.17, 0.16, 0.08, hero ? 12 : 8), brass, cx, 3.37, cz);
    if (hero) {
      // Brass studs around the upper collar for close-range sparkle.
      for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        at(new THREE.SphereGeometry(0.022, 8, 6), brass, cx + Math.cos(ang) * 0.17, 3.41, cz + Math.sin(ang) * 0.17);
      }
    }
    // Carved bracket cluster under the eave.
    at(box(0.62, 0.11, 0.15), vermilion, cx, 3.13, cz);
    at(box(0.15, 0.11, 0.62), vermilion, cx, 3.13, cz);
    at(box(0.22, 0.1, 0.22), woodDark, cx, 3.23, cz);
  }

  // Rear sanctuary wall with glowing inner sanctum, vermilion frame & brass mirror
  at(box(3.5, 2.65, 0.2, grounded), limePlaster, 0, 0.58, -2.05);
  at(box(1.6, 1.85, 0.14), glow, 0, 0.85, -1.94);
  at(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), brass, 0, 1.9, -1.84, [Math.PI / 2, 0, 0]);
  for (const sx of [-1, 1]) {
    at(box(0.13, 2.66, 0.16), vermilion, sx * 1.72, 0.58, -1.92);
  }
  at(box(3.58, 0.14, 0.16), vermilion, 0, 3.1, -1.92);
  at(box(0.08, 1.92, 0.1), vermilion, -0.84, 0.82, -1.87);
  at(box(0.08, 1.92, 0.1), vermilion, 0.84, 0.82, -1.87);
  at(box(1.76, 0.1, 0.1), vermilion, 0, 2.68, -1.87);
  at(box(0.05, 1.86, 0.08), vermilion, 0, 0.85, -1.86);
  if (hero) {
    // Finer inner sanctum lattice inside the vermilion frame.
    for (const bx of [-0.42, 0.42]) at(box(0.045, 1.86, 0.07), vermilion, bx, 0.85, -1.86);
    for (const by of [1.38, 2.12]) at(box(1.68, 0.05, 0.07), vermilion, 0, by, -1.86);
    // Brass rivet row across the offering-box apron.
    for (let i = -2; i <= 2; i++) {
      at(new THREE.SphereGeometry(0.024, 8, 6), brass, i * 0.2, 1.07, 1.42);
    }
  }

  // 3. Swept Two-Tiered Roof + Golden Kalasham / Hoju Spire. Both tiers take the
  // hamlet's roof material and the shared eave silhouette rather than a
  // hand-picked colour.
  const lowerR = 3.85;
  const lowerH = 1.15;
  const lowerY = 3.85;
  at(new THREE.ConeGeometry(lowerR, lowerH, 4), kit.deck, 0, lowerY, -0.4, [0, Math.PI / 4, 0]);
  at(new THREE.ConeGeometry(2.35, 1.1, 4), kit.course, 0, 4.6, -0.4, [0, Math.PI / 4, 0]);
  for (const part of eaveRing({
    halfSpan: lowerR / Math.SQRT2,
    eaveY: lowerY - lowerH / 2,
    overhang: 0.5,
    seed: seed + 53,
    rafterBonus: hero ? 2 : 0,
  })) {
    // The eave ring is authored around the roof's own centre.
    parts.push({ ...part, position: [(part.position?.[0] ?? 0), part.position?.[1] ?? 0, (part.position?.[2] ?? 0) - 0.4] });
  }
  // Hip ridges sweeping down both tiers, with upturned corner horns.
  const lowerHalf = lowerR / Math.SQRT2;
  const lowerBase = lowerY - lowerH / 2;
  const upperHalf = 2.35 / Math.SQRT2;
  const upperBase = 4.6 - 0.55;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(
        orientedBoxPart(
          [sx * lowerHalf, lowerBase + 0.05, sz * lowerHalf - 0.4],
          [sx * upperHalf * 0.75, 4.12, sz * upperHalf * 0.75 - 0.4],
          0.09,
          0.075,
          kit.ridge,
        ),
      );
      parts.push(
        orientedBoxPart(
          [sx * (lowerHalf + 0.06), lowerBase + 0.05, sz * (lowerHalf + 0.06) - 0.4],
          [sx * (lowerHalf + 0.4), lowerBase + 0.27, sz * (lowerHalf + 0.4) - 0.4],
          0.09,
          0.065,
          kit.ridge,
        ),
      );
      parts.push(
        orientedBoxPart(
          [sx * upperHalf, upperBase + 0.03, sz * upperHalf - 0.4],
          [0, 5.06, -0.4],
          0.065,
          0.065,
          kit.ridge,
        ),
      );
    }
  }
  // Ridge collar under the upper tier.
  at(box(upperHalf * 2 + 0.3, 0.1, 0.12), kit.ridge, 0, upperBase - 0.05, upperHalf + 0.04 - 0.4);
  at(box(upperHalf * 2 + 0.3, 0.1, 0.12), kit.ridge, 0, upperBase - 0.05, -upperHalf - 0.04 - 0.4);
  at(box(0.12, 0.1, upperHalf * 2 + 0.3), kit.ridge, upperHalf + 0.04, upperBase - 0.05, -0.4);
  at(box(0.12, 0.1, upperHalf * 2 + 0.3), kit.ridge, -upperHalf - 0.04, upperBase - 0.05, -0.4);
  // Finial base collar, then the exact authored brass finial stack.
  at(new THREE.CylinderGeometry(0.42, 0.5, 0.1, hero ? 14 : 10), brass, 0, 5.07, -0.4);
  at(new THREE.CylinderGeometry(0.28, 0.36, 0.2, hero ? 12 : 8), brass, 0, 5.15, -0.4);
  at(new THREE.SphereGeometry(0.22, hero ? 16 : 10, hero ? 12 : 10), brass, 0, 5.38, -0.4);
  at(new THREE.ConeGeometry(0.1, 0.42, hero ? 12 : 8), brass, 0, 5.72, -0.4);

  // 4. Hanging Paper Lanterns, Shimenawa, Suzu Bell & Saisen Offering Box -------
  for (const sx of [-1, 1]) {
    const lx = sx * 1.5;
    at(box(0.022, 0.32, 0.022), rope, lx, 2.86, 1.28);
    at(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 8), woodDark, lx, 2.86, 1.28);
    at(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 8), glow, lx, 2.69, 1.28);
    at(new THREE.CylinderGeometry(0.12, 0.11, 0.04, 8), woodDark, lx, 2.53, 1.28);
    at(cone(0.16, 0.1, 4), roofDark, lx, 2.9, 1.28, [0, Math.PI / 4, 0]);
    at(new THREE.CylinderGeometry(0.022, 0.016, 0.14, 5), MAT.clayPot(), lx, 2.44, 1.28);
  }

  const shimenawaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.82, 2.98, 1.26),
    new THREE.Vector3(-0.95, 2.74, 1.33),
    new THREE.Vector3(0, 2.63, 1.37),
    new THREE.Vector3(0.95, 2.74, 1.33),
    new THREE.Vector3(1.82, 2.98, 1.26),
  ]);
  at(new THREE.TubeGeometry(shimenawaCurve, hero ? 28 : 18, 0.075, hero ? 9 : 7, false), rope, 0, 0, 0);
  for (const tx of [-1.0, 0, 1.0]) {
    const baseY = tx === 0 ? 2.63 : 2.74;
    at(new THREE.CylinderGeometry(0.05, 0.025, 0.34, 6), rope, tx, baseY - 0.2, 1.37);
    for (let f = 0; f < 2; f++) {
      at(
        box(0.13, 0.26, 0.03, { plain: true }),
        plaster,
        tx + (f === 0 ? 0.08 : -0.07),
        baseY - 0.56 - f * 0.22,
        1.39,
        [0, 0, f === 0 ? 0.22 : -0.22],
      );
    }
  }

  // Side railings in vermilion between the front and back columns.
  for (const sx of [-1, 1]) {
    const rx = sx * 1.85;
    at(box(0.09, 0.09, 3.2), vermilion, rx, 1.25, -0.4);
    at(box(0.08, 0.08, 3.2), vermilion, rx, 0.78, -0.4);
    const balusters = hero ? 9 : 7;
    for (let i = 0; i < balusters; i++) {
      at(box(0.065, 0.44, 0.065), vermilion, rx, 0.8, -1.92 + (i / (balusters - 1)) * 3.04);
    }
    at(box(0.13, 0.15, 3.36), vermilion, rx, 2.95, -0.4);
  }

  at(box(3.8, 0.16, 0.18), woodDark, 0, 3.22, 1.2);
  at(new THREE.SphereGeometry(0.24, hero ? 14 : 10, hero ? 12 : 10), brass, 0, 2.92, 1.2);
  at(new THREE.SphereGeometry(0.07, hero ? 8 : 6, hero ? 8 : 6), MAT.iron(), 0, 2.65, 1.2);
  at(new THREE.CylinderGeometry(0.055, 0.065, 1.35, hero ? 10 : 8), rope, 0, 2.1, 1.2);
  at(new THREE.CylinderGeometry(0.05, 0.03, 0.22, hero ? 8 : 6), rope, 0, 1.34, 1.2);

  at(box(1.15, 0.58, 0.72), woodDark, 0, 0.58, 1.0);
  at(box(1.23, 0.08, 0.8), woodPlank, 0, 1.14, 1.0);
  for (let i = -2; i <= 2; i++) {
    at(box(0.08, 0.04, 0.64), woodPlank, i * 0.19, 1.16, 1.0);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      at(box(0.07, 0.62, 0.07), brass, sx * 0.58, 0.58, 1.0 + sz * 0.35);
    }
  }

  // Flanking stone lanterns on the outer courtyard.
  for (const sx of [-1, 1]) {
    const lx = sx * 2.38;
    const lz = 2.3;
    at(box(0.3, 0.12, 0.3), stoneDark, lx, 0.34, lz);
    at(box(0.14, 0.3, 0.14), stone, lx, 0.46, lz);
    at(box(0.26, 0.06, 0.26), stone, lx, 0.76, lz);
    at(box(0.2, 0.2, 0.2), glow, lx, 0.82, lz);
    at(cone(0.26, 0.18, 4), stoneDark, lx, 1.02, lz, [0, Math.PI / 4, 0]);
    at(new THREE.SphereGeometry(0.05, 6, 6), stone, lx, 1.22, lz);
  }

  // 5. Bamboo Tsukubai Purification Water Basin on the right courtyard
  const tsukubaiX = 2.65;
  const tsukubaiZ = 1.6;
  at(new THREE.CylinderGeometry(0.46, 0.52, 0.54, hero ? 16 : 10), stone, tsukubaiX, 0.61, tsukubaiZ);
  at(new THREE.CylinderGeometry(0.32, 0.32, 0.05, hero ? 16 : 10), water, tsukubaiX, 0.87, tsukubaiZ);
  at(new THREE.CylinderGeometry(0.06, 0.065, 0.85, 7), bamboo, tsukubaiX + 0.46, 0.76, tsukubaiZ - 0.15);
  at(
    new THREE.CylinderGeometry(0.04, 0.04, 0.48, 7),
    bamboo,
    tsukubaiX + 0.25,
    1.05,
    tsukubaiZ - 0.08,
    [0, 0, Math.PI / 2.4],
  );
  // Bamboo screen behind the basin and a resting ladle.
  for (const px of [2.12, 3.14]) {
    at(new THREE.CylinderGeometry(0.04, 0.045, 0.92, 6), bamboo, px, 0.34 + 0.46, 2.42);
  }
  for (const py of [0.62, 0.94]) {
    const rail = new THREE.CylinderGeometry(0.035, 0.035, 1.18, 6);
    rail.rotateZ(Math.PI / 2);
    at(rail, bamboo, 2.63, py, 2.42);
  }
  const ladle = new THREE.CylinderGeometry(0.022, 0.022, 0.58, 6);
  ladle.rotateZ(Math.PI / 2.2);
  at(ladle, bamboo, tsukubaiX - 0.08, 0.95, tsukubaiZ - 0.04);
  at(new THREE.CylinderGeometry(0.075, 0.065, 0.07, 8), woodPlank, tsukubaiX - 0.34, 0.93, tsukubaiZ - 0.04);

  // 6. Ema votive rack on the left courtyard (wishing plaques on a little roofed frame).
  for (const pz of [0.25, 1.15]) {
    at(box(0.07, 1.25, 0.07), woodDark, -2.78, 0.34, pz);
  }
  at(box(0.05, 0.05, 0.98), woodDark, -2.78, 1.0, 0.7);
  at(box(0.05, 0.05, 0.98), woodDark, -2.78, 1.3, 0.7);
  at(box(0.36, 0.07, 1.2), kit.ridge, -2.78, 1.65, 0.7);
  for (let i = 0; i < 6; i++) {
    at(
      box(0.035, 0.15, 0.12, { plain: true }),
      woodPlank,
      -2.73,
      i % 2 === 0 ? 1.04 : 0.82,
      0.3 + i * 0.145,
    );
  }

  const shrineLight = new THREE.PointLight(0xffa442, 6, 9, 2);
  shrineLight.position.set(0, 2.3, 0.2);
  g.add(shrineLight);

  g.scale.setScalar(s);
  tintParts(parts, {
    worldSeed: p.worldSeed ?? 0,
    x: p.x ?? (seed % 97) - 48,
    z: p.z ?? ((seed * 7) % 89) - 44,
  });
  for (const mesh of mergeParts(parts, 'shrine')) g.add(mesh);
  for (const part of parts) part.geometry.dispose();
  g.add(contactPatchMesh(footprintPatchRadius(6.4, 6.2, 1.06)));
  return g;
}
