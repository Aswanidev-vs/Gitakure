import * as THREE from 'three';
import { MAT } from '../materials';
import { box, taperedCylinder } from '../geometry';

export interface ShrineParams {
  scale?: number;
  seed?: number;
}

/**
 * "Kavu-Jinja" Sacred Sanctuary Pavilion:
 * A spiritual synthesis of a Kerala Sacred Grove (Kavu Mandapam) and Japanese
 * Shinto Haiden:
 * - Stepped laterite & granite courtyard with an inlaid pale Kolam/Mandala ring
 * - Open-air carved timber pavilion with swept upturned roof + golden Kalasham spire
 * - Hanging brass Suzu temple bell + braided bell rope above a Saisen offering box
 * - Carved mossy stone Tsukubai water basin fed by a hollowed green bamboo spout
 */
export function createShrineSanctuary(p: Partial<ShrineParams> = {}): THREE.Group {
  const s = p.scale ?? 1;
  const g = new THREE.Group();
  g.name = 'shrine-sanctuary';

  // 1. Stepped Laterite Courtyard Plinth + Inlaid Kolam Mandala Ring
  const outerPlinth = new THREE.Mesh(box(6.4, 0.34, 6.2), MAT.laterite());
  outerPlinth.position.y = 0.17;
  g.add(outerPlinth);

  const innerPlinth = new THREE.Mesh(box(4.8, 0.24, 4.4), MAT.stone());
  innerPlinth.position.set(0, 0.46, -0.35);
  g.add(innerPlinth);

  // Approach steps
  for (let i = 0; i < 2; i++) {
    const step = new THREE.Mesh(box(2.6, 0.17, 0.55), MAT.stone());
    step.position.set(0, 0.16 + i * 0.17, 2.75 - i * 0.42);
    g.add(step);
  }

  // Pale stone Kolam / Sacred Mandala floral ring inlaid at the forecourt
  const kolamRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.92, 16), MAT.plaster());
  kolamRing.rotation.x = -Math.PI / 2;
  kolamRing.position.set(0, 0.36, 1.85);
  g.add(kolamRing);
  const kolamInner = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 8), MAT.plaster());
  kolamInner.rotation.x = -Math.PI / 2;
  kolamInner.position.set(0, 0.36, 1.85);
  g.add(kolamInner);

  // 2. Open-Air Pavilion Columns (Japanese cedar + Kerala carved stone footings)
  const colPositions: Array<[number, number]> = [
    [-1.85, -2.0],
    [1.85, -2.0],
    [-1.85, 1.2],
    [1.85, 1.2],
  ];
  for (const [cx, cz] of colPositions) {
    const pad = new THREE.Mesh(box(0.42, 0.14, 0.42), MAT.stoneDark());
    pad.position.set(cx, 0.65, cz);
    g.add(pad);

    const col = new THREE.Mesh(taperedCylinder(0.14, 0.12, 2.7, 8), MAT.vermillion());
    col.position.set(cx, 0.72, cz);
    g.add(col);
  }

  // Rear sanctuary wall with warm glowing lattice window & brass emblem
  const backWall = new THREE.Mesh(box(3.5, 2.5, 0.2), MAT.plasterWarm());
  backWall.position.set(0, 1.85, -2.05);
  g.add(backWall);

  const innerSanctum = new THREE.Mesh(box(1.6, 1.8, 0.14), MAT.shojiGlow());
  innerSanctum.position.set(0, 1.7, -1.94);
  g.add(innerSanctum);

  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), MAT.brass());
  mirror.rotation.x = Math.PI / 2;
  mirror.position.set(0, 2.1, -1.84);
  g.add(mirror);

  // 3. Swept Two-Tiered Roof + Upturned Eaves + Golden Kalasham / Hoju Spire
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(3.85, 1.15, 4), MAT.roofDark());
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.set(0, 3.85, -0.4);
  g.add(roofLower);

  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.1, 4), MAT.roofTerracotta());
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.set(0, 4.55, -0.4);
  g.add(roofUpper);

  // Golden Kalasham / Hoju crown finial
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.2, 8), MAT.brass());
  spireBase.position.set(0, 5.1, -0.4);
  g.add(spireBase);
  const spireOrb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), MAT.brass());
  spireOrb.position.set(0, 5.34, -0.4);
  g.add(spireOrb);
  const spireTip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 8), MAT.brass());
  spireTip.position.set(0, 5.68, -0.4);
  g.add(spireTip);

  // 4. Hanging Brass Suzu Temple Bell & Braided Rope + Wooden Saisen Offering Box
  const bellTieBeam = new THREE.Mesh(box(3.8, 0.16, 0.18), MAT.woodDark());
  bellTieBeam.position.set(0, 3.2, 1.2);
  g.add(bellTieBeam);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), MAT.brass());
  bell.position.set(0, 2.85, 1.2);
  g.add(bell);

  const bellRope = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 8), MAT.rope());
  bellRope.position.set(0, 2.05, 1.2);
  g.add(bellRope);

  const saisenBox = new THREE.Mesh(box(1.15, 0.58, 0.72), MAT.woodDark());
  saisenBox.position.set(0, 0.87, 1.0);
  g.add(saisenBox);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(box(0.08, 0.04, 0.64), MAT.woodPlank());
    slat.position.set(i * 0.19, 1.17, 1.0);
    g.add(slat);
  }

  // 5. Bamboo Tsukubai Purification Water Basin on the right approach corner
  const tsukubaiX = 2.65;
  const tsukubaiZ = 1.6;
  const basinStone = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.54, 10), MAT.stone());
  basinStone.position.set(tsukubaiX, 0.45, tsukubaiZ);
  g.add(basinStone);

  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10), MAT.water());
  basinWater.position.set(tsukubaiX, 0.71, tsukubaiZ);
  g.add(basinWater);

  const bambooPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.85, 7), MAT.bamboo());
  bambooPost.position.set(tsukubaiX + 0.46, 0.65, tsukubaiZ - 0.15);
  g.add(bambooPost);

  const bambooSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 7), MAT.bamboo());
  bambooSpout.rotation.z = Math.PI / 2.4;
  bambooSpout.position.set(tsukubaiX + 0.25, 0.94, tsukubaiZ - 0.08);
  g.add(bambooSpout);

  // Warm sanctuary glow light
  const shrineLight = new THREE.PointLight(0xffa442, 6, 9, 2);
  shrineLight.position.set(0, 2.3, 0.2);
  g.add(shrineLight);

  g.scale.setScalar(s);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}
