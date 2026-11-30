import * as THREE from 'three';
import { MAT } from '../materials';
import { box, taperedCylinder } from '../geometry';

export interface ShrineParams {
  scale?: number;
  seed?: number;
}

/**
 * "Kavu-Jinja" Sacred Sanctuary Pavilion:
 * Note: geometry.box() and taperedCylinder() start at y=0 (height 0..h).
 */
export function createShrineSanctuary(p: Partial<ShrineParams> = {}): THREE.Group {
  const s = p.scale ?? 1;
  const g = new THREE.Group();
  g.name = 'shrine-sanctuary';

  // 1. Stepped Laterite Courtyard Plinth (y = 0 .. 0.34) + Inner Plinth (0.34 .. 0.58)
  const outerPlinth = new THREE.Mesh(box(6.4, 0.34, 6.2), MAT.laterite());
  outerPlinth.position.y = 0;
  g.add(outerPlinth);

  const innerPlinth = new THREE.Mesh(box(4.8, 0.24, 4.4), MAT.stone());
  innerPlinth.position.set(0, 0.34, -0.35);
  g.add(innerPlinth);

  // Approach steps
  const step1 = new THREE.Mesh(box(2.6, 0.17, 0.55), MAT.stone());
  step1.position.set(0, 0, 2.75);
  g.add(step1);
  const step2 = new THREE.Mesh(box(2.4, 0.17, 0.45), MAT.stone());
  step2.position.set(0, 0.17, 2.35);
  g.add(step2);

  // Pale stone Kolam / Sacred Mandala floral ring inlaid on outer plinth (y = 0.35)
  const kolamRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.92, 16), MAT.plaster());
  kolamRing.rotation.x = -Math.PI / 2;
  kolamRing.position.set(0, 0.35, 1.95);
  g.add(kolamRing);
  const kolamInner = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 8), MAT.plaster());
  kolamInner.rotation.x = -Math.PI / 2;
  kolamInner.position.set(0, 0.35, 1.95);
  g.add(kolamInner);

  // 2. Open-Air Pavilion Columns resting flush on innerPlinth (y = 0.58)
  const colPositions: Array<[number, number]> = [
    [-1.85, -2.0],
    [1.85, -2.0],
    [-1.85, 1.2],
    [1.85, 1.2],
  ];
  for (const [cx, cz] of colPositions) {
    const pad = new THREE.Mesh(box(0.42, 0.14, 0.42), MAT.stoneDark());
    pad.position.set(cx, 0.58, cz);
    g.add(pad);

    const col = new THREE.Mesh(taperedCylinder(0.14, 0.12, 2.7, 8), MAT.vermillion());
    col.position.set(cx, 0.72, cz);
    g.add(col);
  }

  // Rear sanctuary wall with glowing inner sanctum & brass mirror
  const backWall = new THREE.Mesh(box(3.5, 2.65, 0.2), MAT.plasterWarm());
  backWall.position.set(0, 0.58, -2.05);
  g.add(backWall);

  const innerSanctum = new THREE.Mesh(box(1.6, 1.85, 0.14), MAT.shojiGlow());
  innerSanctum.position.set(0, 0.85, -1.94);
  g.add(innerSanctum);

  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), MAT.brass());
  mirror.rotation.x = Math.PI / 2;
  mirror.position.set(0, 1.9, -1.84);
  g.add(mirror);

  // 3. Swept Two-Tiered Roof + Golden Kalasham / Hoju Spire
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(3.85, 1.15, 4), MAT.roofDark());
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.set(0, 3.85, -0.4);
  g.add(roofLower);

  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.1, 4), MAT.roofTerracotta());
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.set(0, 4.6, -0.4);
  g.add(roofUpper);

  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.2, 8), MAT.brass());
  spireBase.position.set(0, 5.15, -0.4);
  g.add(spireBase);
  const spireOrb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), MAT.brass());
  spireOrb.position.set(0, 5.38, -0.4);
  g.add(spireOrb);
  const spireTip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 8), MAT.brass());
  spireTip.position.set(0, 5.72, -0.4);
  g.add(spireTip);

  // 4. Hanging Brass Suzu Temple Bell & Braided Rope + Saisen Offering Box
  const bellTieBeam = new THREE.Mesh(box(3.8, 0.16, 0.18), MAT.woodDark());
  bellTieBeam.position.set(0, 3.22, 1.2);
  g.add(bellTieBeam);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), MAT.brass());
  bell.position.set(0, 2.92, 1.2);
  g.add(bell);

  const bellRope = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 8), MAT.rope());
  bellRope.position.set(0, 2.1, 1.2);
  g.add(bellRope);

  const saisenBox = new THREE.Mesh(box(1.15, 0.58, 0.72), MAT.woodDark());
  saisenBox.position.set(0, 0.58, 1.0);
  g.add(saisenBox);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(box(0.08, 0.04, 0.64), MAT.woodPlank());
    slat.position.set(i * 0.19, 1.16, 1.0);
    g.add(slat);
  }

  // 5. Bamboo Tsukubai Purification Water Basin on the right courtyard
  const tsukubaiX = 2.65;
  const tsukubaiZ = 1.6;
  const basinStone = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.54, 10), MAT.stone());
  basinStone.position.set(tsukubaiX, 0.61, tsukubaiZ);
  g.add(basinStone);

  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10), MAT.water());
  basinWater.position.set(tsukubaiX, 0.87, tsukubaiZ);
  g.add(basinWater);

  const bambooPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.85, 7), MAT.bamboo());
  bambooPost.position.set(tsukubaiX + 0.46, 0.76, tsukubaiZ - 0.15);
  g.add(bambooPost);

  const bambooSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 7), MAT.bamboo());
  bambooSpout.rotation.z = Math.PI / 2.4;
  bambooSpout.position.set(tsukubaiX + 0.25, 1.05, tsukubaiZ - 0.08);
  g.add(bambooSpout);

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
