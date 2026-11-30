import * as THREE from 'three';
import { taperedCylinder, box, transform } from '../geometry';
import { MAT } from '../materials';

export interface ToriiParams {
  width: number;
  height: number;
  postThickness: number;
  seed: number;
}

export const DEFAULT_TORII: ToriiParams = {
  width: 4,
  height: 4,
  postThickness: 0.25,
  seed: 10,
};

/**
 * Hybrid Myōjin Torii & Kerala Kavu Gate:
 * Features upturned curved kasagi wing lintels (sori), central inscribed
 * gakuzuka plaque, sagging catenary shimenawa straw rope with shide papers,
 * dark stone kamebara pedestals, and twin carved laterite Deepastambham
 * multi-tiered oil-lamp pillars.
 */
export function createTorii(p: Partial<ToriiParams> = {}): THREE.Group {
  const params = { ...DEFAULT_TORII, ...p };
  const g = new THREE.Group();
  g.name = 'torii';
  const w = params.width;
  const h = params.height;
  const r = params.postThickness;

  const vermilion = MAT.vermillion();

  // 1. Tapered vermilion hashira pillars resting on carved dark granite kamebara bases
  for (const sx of [-1, 1]) {
    const basePlinth = new THREE.Mesh(box(r * 2.8, 0.22, r * 2.8), MAT.laterite());
    basePlinth.position.set((sx * w) / 2, 0.11, 0);
    g.add(basePlinth);

    const pedestal = new THREE.Mesh(box(r * 2.3, 0.28, r * 2.3), MAT.stoneDark());
    pedestal.position.set((sx * w) / 2, 0.36, 0);
    g.add(pedestal);

    const post = taperedCylinder(r, r * 0.88, h, 10);
    transform(post, { x: (sx * w) / 2, y: 0.45 });
    const m = new THREE.Mesh(post, vermilion);
    m.castShadow = true;
    g.add(m);
  }

  // 2. Nuki (lower tie beam) with protruding wedge pins (kusabi)
  const nuki = box(w + r * 3.2, r * 1.1, r * 0.72);
  transform(nuki, { y: h * 0.74 });
  g.add(new THREE.Mesh(nuki, vermilion));

  // 3. Curved Myōjin Kasagi (swept upturned top lintel + dark slate cap)
  const lintelSegments = 7;
  const totalSpan = w + r * 5.2;
  const segW = totalSpan / lintelSegments;
  for (let i = 0; i < lintelSegments; i++) {
    const t = (i / (lintelSegments - 1)) * 2 - 1; // -1..1
    const lx = t * (totalSpan / 2 - segW * 0.2);
    const lift = Math.pow(Math.abs(t), 2.1) * (r * 1.35);
    const tilt = Math.sign(t) * Math.abs(t) * 0.24;

    const beamSeg = new THREE.Mesh(box(segW * 1.08, r * 1.25, r * 1.25), vermilion);
    beamSeg.position.set(lx, h + 0.12 + lift, 0);
    beamSeg.rotation.z = tilt;
    g.add(beamSeg);

    const capSeg = new THREE.Mesh(box(segW * 1.12, r * 0.55, r * 1.5), MAT.roofDark());
    capSeg.position.set(lx, h + r * 1.15 + lift, 0);
    capSeg.rotation.z = tilt;
    g.add(capSeg);
  }

  // 4. Central Gakuzuka (framed nameplate tablet between kasagi and nuki)
  const plaqueFrame = new THREE.Mesh(box(r * 2.2, h * 0.24, r * 0.9), MAT.woodDark());
  plaqueFrame.position.set(0, h * 0.88, 0);
  g.add(plaqueFrame);
  const plaqueGold = new THREE.Mesh(box(r * 1.6, h * 0.17, r * 0.96), MAT.brass());
  plaqueGold.position.set(0, h * 0.88, 0);
  g.add(plaqueGold);

  // 5. Braided catenary Shimenawa rope slung below nuki + zigzag Shide streamers
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(w / 2 - r * 0.3), h * 0.7, 0),
    new THREE.Vector3(-(w / 4), h * 0.58, r * 0.12),
    new THREE.Vector3(0, h * 0.53, r * 0.16),
    new THREE.Vector3(w / 4, h * 0.58, r * 0.12),
    new THREE.Vector3(w / 2 - r * 0.3, h * 0.7, 0),
  ]);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 16, r * 0.34, 7, false), MAT.rope());
  g.add(rope);

  for (let i = -1; i <= 1; i++) {
    const shideX = i * (w / 4.8);
    const shideY = h * (i === 0 ? 0.52 : 0.57);
    const shideTop = new THREE.Mesh(box(r * 0.38, r * 0.85, r * 0.1), MAT.plaster());
    shideTop.position.set(shideX, shideY - r * 0.55, r * 0.28);
    shideTop.rotation.z = 0.22;
    g.add(shideTop);

    const shideBot = new THREE.Mesh(box(r * 0.34, r * 0.85, r * 0.1), MAT.plaster());
    shideBot.position.set(shideX + r * 0.14, shideY - r * 1.25, r * 0.28);
    shideBot.rotation.z = -0.22;
    g.add(shideBot);
  }

  // 6. Kerala Deepastambham: multi-tier carved laterite + brass oil-lamp pillars
  for (const sx of [-1, 1]) {
    const lx = sx * (w / 2 + r * 2.1);
    const lz = r * 0.85;

    const plinth = new THREE.Mesh(box(r * 2.2, 0.28, r * 2.2), MAT.stoneDark());
    plinth.position.set(lx, 0.14, lz);
    g.add(plinth);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.65, r * 0.95, r * 3.4, 8),
      MAT.laterite(),
    );
    shaft.position.set(lx, r * 1.7 + 0.28, lz);
    g.add(shaft);

    // Tiered brass oil bowls (Deepastambham tiers)
    for (let t = 0; t < 2; t++) {
      const bowlY = 0.28 + r * (2.4 + t * 1.1);
      const bowlR = r * (1.15 - t * 0.25);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(bowlR, bowlR * 0.45, r * 0.4, 10), MAT.brass());
      bowl.position.set(lx, bowlY, lz);
      g.add(bowl);
    }

    const flame = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 7, 7), MAT.shojiGlow());
    flame.position.set(lx, 0.28 + r * 3.85, lz);
    g.add(flame);

    const glow = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
    glow.position.set(lx, 0.28 + r * 3.9, lz);
    g.add(glow);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}
