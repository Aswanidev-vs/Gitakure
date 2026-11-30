import * as THREE from 'three';
import { MAT } from '../materials';
import { box, taperedCylinder, transform } from '../geometry';

export interface HouseParams {
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  roofOverhang: number;
  style: 'japanese' | 'kerala';
  hasSecondFloor?: boolean;
  seed: number;
}

export const DEFAULT_HOUSE: HouseParams = {
  width: 5.5,
  depth: 4.4,
  wallHeight: 2.8,
  roofHeight: 2.2,
  roofOverhang: 0.7,
  style: 'japanese',
  hasSecondFloor: false,
  seed: 9,
};

/**
 * Countryside house generator:
 * Authentic Japanese-Kerala fusion architecture featuring tiered tiled roofs,
 * glowing shoji paper lattice windows, wooden engawa verandas, and corner pillars.
 */
export function createHouse(p: Partial<HouseParams> = {}): THREE.Group {
  const params = { ...DEFAULT_HOUSE, ...p };
  const g = new THREE.Group();
  const w = params.width;
  const d = params.depth;
  const wh = params.wallHeight;
  const ov = params.roofOverhang;

  // Laterite-and-granite masonry foundation (Kerala adhishthana + Japanese stone footing)
  const foundation = new THREE.Mesh(box(w + 0.65, 0.36, d + 0.65), MAT.laterite());
  foundation.position.y = 0.18;
  g.add(foundation);

  // Wooden Engawa (raised veranda on front)
  const veranda = new THREE.Mesh(box(w + 0.85, 0.18, 1.38), MAT.woodPlank());
  veranda.position.set(0, 0.38, d / 2 + 0.68);
  g.add(veranda);

  // Veranda steps + tobi-ishi garden stepping stones leading up to entrance
  const step = new THREE.Mesh(box(1.9, 0.14, 0.55), MAT.stone());
  step.position.set(-0.4, 0.14, d / 2 + 1.52);
  g.add(step);
  for (let s = 0; s < 3; s++) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.09, 7), MAT.stone());
    stone.position.set(-0.4 + (s % 2 === 0 ? -0.15 : 0.15), 0.04, d / 2 + 2.1 + s * 0.65);
    g.add(stone);
  }

  // Kerala Charupadi (slatted built-in leaning porch bench) along the right veranda
  const benchW = Math.min(2.1, w * 0.38);
  const benchX = w * 0.25;
  const benchSeat = new THREE.Mesh(box(benchW, 0.08, 0.44), MAT.woodPlank());
  benchSeat.position.set(benchX, 0.72, d / 2 + 0.98);
  g.add(benchSeat);
  const benchBack = new THREE.Mesh(box(benchW, 0.48, 0.07), MAT.woodDark());
  benchBack.position.set(benchX, 0.96, d / 2 + 1.24);
  benchBack.rotation.x = 0.22; // characteristic outward Kerala charupadi slant
  g.add(benchBack);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(box(0.09, 0.32, 0.42), MAT.woodDark());
    leg.position.set(benchX + sx * (benchW / 2 - 0.12), 0.55, d / 2 + 1.0);
    g.add(leg);
  }

  // Sacred Thulasi Thara / Courtyard Planter Pedestal beside the veranda steps
  const planterX = -w / 2 - 0.4;
  const planterZ = d / 2 + 1.35;
  const tharaBase = new THREE.Mesh(box(0.55, 0.42, 0.55), MAT.laterite());
  tharaBase.position.set(planterX, 0.21, planterZ);
  g.add(tharaBase);
  const tharaPlant = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.38, 6), MAT.leafLight());
  tharaPlant.position.set(planterX, 0.6, planterZ);
  g.add(tharaPlant);

  // Main ground walls: warm plaster panels framed in dark timber, the
  // signature look of the reference village houses.
  const wallMat = params.style === 'japanese' ? MAT.plaster() : MAT.plasterWarm();
  const walls = new THREE.Mesh(box(w, wh, d), wallMat);
  walls.position.y = wh / 2 + 0.35;
  g.add(walls);

  // Corner timber pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(taperedCylinder(0.12, 0.12, wh + 0.35, 6), MAT.woodDark());
      pillar.position.set((sx * w) / 2, 0, (sz * d) / 2);
      g.add(pillar);
    }
  }

  // Timber framing: sill beams, top plates and studs on every facade.
  const timber = MAT.woodDark();
  const frontZ = d / 2 + 0.045;
  const backZ = -d / 2 - 0.045;
  const sideX = w / 2 + 0.045;

  const beam = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(box(bw, bh, bd), timber);
    m.position.set(x, y, z);
    g.add(m);
  };

  // Front + back rails.
  for (const z of [frontZ, backZ]) {
    beam(w + 0.3, 0.13, 0.09, 0, 0.5, z);
    beam(w + 0.3, 0.15, 0.09, 0, wh + 0.2, z);
    for (const x of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) {
      beam(0.12, wh - 0.2, 0.075, x, 0.55, z);
    }
  }
  // Side rails + studs.
  for (const x of [sideX, -sideX]) {
    beam(0.075, 0.13, d + 0.3, x, 0.5, 0);
    beam(0.075, 0.15, d + 0.3, x, wh + 0.2, 0);
    for (const z of [-d / 2 + 0.12, 0, d / 2 - 0.12]) {
      beam(0.075, wh - 0.2, 0.12, x, 0.55, z);
    }
  }

  // Sliding Shoji doors & warm glowing lattice windows (Image 1 & 5 signature)
  const shojiGlowMat = MAT.shojiGlow();

  // Front sliding shoji door
  const doorFrame = new THREE.Mesh(box(1.2, 2.0, 0.08), MAT.woodDark());
  doorFrame.position.set(-0.6, 1.35, d / 2 + 0.04);
  g.add(doorFrame);

  const doorGlow = new THREE.Mesh(box(1.0, 1.8, 0.06), shojiGlowMat);
  doorGlow.position.set(-0.6, 1.35, d / 2 + 0.05);
  g.add(doorGlow);

  // Front glowing lattice windows
  const winFrame = new THREE.Mesh(box(1.4, 1.0, 0.08), MAT.woodDark());
  winFrame.position.set(1.4, 1.65, d / 2 + 0.04);
  g.add(winFrame);

  const winGlow = new THREE.Mesh(box(1.2, 0.8, 0.06), shojiGlowMat);
  winGlow.position.set(1.4, 1.65, d / 2 + 0.05);
  g.add(winGlow);

  // Side glowing window
  const sideWin = new THREE.Mesh(box(0.08, 0.9, 1.2), shojiGlowMat);
  sideWin.position.set(w / 2 + 0.04, 1.65, 0);
  g.add(sideWin);

  const farSideWin = new THREE.Mesh(box(0.08, 0.9, 1.2), shojiGlowMat);
  farSideWin.position.set(-(w / 2 + 0.04), 1.65, 0);
  g.add(farSideWin);

  // Shoji lattice: dark muntins over the glowing paper.
  const muntin = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(box(bw, bh, bd), MAT.woodDark());
    m.position.set(x, y, z);
    g.add(m);
  };
  for (const bx of [-1.05, -0.6, -0.15]) muntin(0.035, 1.7, 0.03, bx, 1.4, d / 2 + 0.095);
  for (const by of [1.6, 2.15, 2.75]) muntin(1.0, 0.035, 0.03, -0.6, by, d / 2 + 0.095);
  for (const bx of [1.05, 1.4, 1.75]) muntin(0.03, 0.8, 0.03, bx, 1.65, d / 2 + 0.095);
  muntin(1.16, 0.035, 0.03, 1.4, 2.02, d / 2 + 0.095);
  for (const sx of [1, -1]) {
    for (const bz of [-0.4, 0, 0.4]) muntin(0.03, 0.8, 0.03, sx * (w / 2 + 0.09), 1.65, bz);
    muntin(0.03, 0.035, 1.12, sx * (w / 2 + 0.09), 2.02, 0);
  }

  // Fusion motif: carved eave brackets (Kerala madam + Japanese kusabi)
  // repeat along both facades and tie the two traditions into one vocabulary.
  const bracketMat = params.style === 'kerala' ? MAT.laterite() : MAT.woodDark();
  for (const sz of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const bx = -w / 2 + (i / 6) * w;
      const arm = new THREE.Mesh(box(0.16, 0.42, 0.16), bracketMat);
      arm.position.set(bx, wh + 0.16, sz * (d / 2 + ov * 0.45));
      arm.rotation.x = sz * 0.45;
      g.add(arm);
      const foot = new THREE.Mesh(box(0.34, 0.1, 0.34), MAT.woodDark());
      foot.position.set(bx, wh + 0.02, sz * (d / 2 + ov * 0.3));
      g.add(foot);
    }
  }

  if (params.style === 'kerala') {
    // Jali-style perforated side screen: a shallow teak lattice in the wall.
    for (const sx of [1, -1]) {
      const jali = new THREE.Mesh(box(0.05, 1.1, 1.5), MAT.woodDark());
      jali.position.set(sx * (w / 2 + 0.06), 1.4, 0);
      g.add(jali);
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(box(0.07, 1.0, 0.05), MAT.woodPlank());
        bar.position.set(sx * (w / 2 + 0.09), 1.4, i * 0.28);
        g.add(bar);
      }
      const cross = new THREE.Mesh(box(0.07, 0.05, 1.4), MAT.woodPlank());
      cross.position.set(sx * (w / 2 + 0.09), 1.4, 0);
      g.add(cross);
    }
    // Veranda rail: simple teak posts and a handrail, shaded by the deep eaves.
    const verandaY = 0.47;
    for (let i = 0; i < 5; i++) {
      const px = -w / 2 + (i / 4) * w;
      const post = new THREE.Mesh(box(0.09, 0.7, 0.09), MAT.woodDark());
      post.position.set(px, verandaY + 0.35, d / 2 + 1.25);
      g.add(post);
    }
    const rail = new THREE.Mesh(box(w + 0.1, 0.09, 0.09), MAT.woodDark());
    rail.position.set(0, verandaY + 0.72, d / 2 + 1.25);
    g.add(rail);
  } else {
    // Indigo noren curtain at the entrance, slit down the middle.
    for (const sx of [-1, 1]) {
      const panel = new THREE.Mesh(box(0.46, 0.62, 0.04), MAT.noren());
      panel.position.set(-0.6 + sx * 0.26, 2.05, d / 2 + 0.11);
      g.add(panel);
    }
  }

  // Low-range warm interior light spilling onto the veranda (spec §4.1).
  const interiorLight = new THREE.PointLight(0xff8822, 8, 6, 2);
  interiorLight.position.set(0, 1.8, d / 2 + 0.8);
  g.add(interiorLight);

  // Roof construction: Swept Curved Roofs (Irimoya + Kerala Padippura eave flare)
  const roofMat = params.style === 'japanese' ? MAT.roofDark() : MAT.roofTerracotta();
  const rh = params.roofHeight;
  const run = d / 2 + ov;
  const roofCurveSegs = 4;

  for (const sign of [1, -1] as const) {
    for (let s = 0; s < roofCurveSegs; s++) {
      const t0 = s / roofCurveSegs;
      const t1 = (s + 1) / roofCurveSegs;
      const z0 = sign * t0 * run;
      const z1 = sign * t1 * run;
      // Exponential curve steep at ridge and flaring gently upward/outward at eaves
      const y0 = wh + 0.35 + rh * Math.pow(1 - t0, 1.35);
      const y1 = wh + 0.35 + rh * Math.pow(1 - t1, 1.35);

      const midZ = (z0 + z1) / 2;
      const midY = (y0 + y1) / 2;
      const dz = z1 - z0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy) * 1.04;
      const tiltX = Math.atan2(-dy * sign, dz * sign);

      const segMesh = new THREE.Mesh(box(w + ov * 2, 0.15, segLen), roofMat);
      segMesh.position.set(0, midY, midZ);
      segMesh.rotation.x = sign === 1 ? tiltX : -tiltX;
      g.add(segMesh);

      // Raised Mangalore / Kawara tile ribs following the curved sweep
      for (let i = 0; i < 8; i++) {
        const sx = -w / 2 - ov + 0.35 + (i / 7) * (w + ov * 2 - 0.7);
        const rib = new THREE.Mesh(box(0.055, 0.19, segLen), MAT.roofTile());
        rib.position.set(sx, midY + 0.03, midZ);
        rib.rotation.x = sign === 1 ? tiltX : -tiltX;
        g.add(rib);
      }
    }
  }

  // Hanging Brass Furin Wind-Chime & Porch Deepam under front eave
  const furinX = -w / 2 - ov * 0.4;
  const furinZ = d / 2 + ov * 0.75;
  const furinBell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), MAT.brass());
  furinBell.position.set(furinX, wh + 0.06, furinZ);
  g.add(furinBell);
  const furinStrip = new THREE.Mesh(box(0.05, 0.24, 0.015), MAT.vermillion());
  furinStrip.position.set(furinX, wh - 0.18, furinZ);
  g.add(furinStrip);

  const ridge = new THREE.Mesh(box(w + ov * 2.1, 0.22, 0.36), MAT.woodDark());
  ridge.position.set(0, wh + 0.35 + rh, 0);
  g.add(ridge);

  // Side Gable Triangles + Carved Kerala Mukhappu / Japanese Gegyo Pendant Ornament
  for (const sx of [-1, 1]) {
    const gablePanel = new THREE.Mesh(new THREE.ConeGeometry(d * 0.5, rh * 0.9, 4), MAT.woodPlank());
    gablePanel.rotation.y = Math.PI / 4;
    gablePanel.scale.set(0.08, 1, 1.35);
    gablePanel.position.set(sx * (w / 2 - 0.02), wh + 0.35 + rh * 0.45, 0);
    g.add(gablePanel);

    const gegyo = new THREE.Mesh(box(0.12, 0.36, 0.22), MAT.brass());
    gegyo.position.set(sx * (w / 2 + ov * 0.75), wh + 0.35 + rh - 0.24, 0);
    g.add(gegyo);
  }

  // Ridge crest: terracotta comb for Kerala, brass finials for Japan.
  if (params.style === 'kerala') {
    const comb = new THREE.Mesh(box(w + ov * 1.6, 0.18, 0.12), MAT.roofTerracotta());
    comb.position.set(0, wh + 0.35 + rh + 0.2, 0);
    g.add(comb);
    for (const sx of [-1, 1]) {
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 4), MAT.roofTerracotta());
      finial.position.set(sx * (w / 2 + ov * 0.8), wh + 0.35 + rh + 0.28, 0);
      g.add(finial);
    }
  } else {
    for (const sx of [-1, 1]) {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 6), MAT.brass());
      finial.position.set(sx * (w / 2 + ov * 0.8), wh + 0.35 + rh + 0.18, 0);
      g.add(finial);
    }
  }

  // Deep eaves: a dark fascia beam plus exposed rafter ends.
  const fasciaFront = new THREE.Mesh(box(w + ov * 2 + 0.1, 0.17, 0.14), MAT.woodDark());
  fasciaFront.position.set(0, wh + 0.2, d / 2 + ov * 0.72);
  g.add(fasciaFront);
  const fasciaBack = new THREE.Mesh(box(w + ov * 2 + 0.1, 0.17, 0.14), MAT.woodDark());
  fasciaBack.position.set(0, wh + 0.2, -(d / 2 + ov * 0.72));
  g.add(fasciaBack);
  for (let i = 0; i < 7; i++) {
    const rx = -w / 2 + (i / 6) * w;
    for (const sz of [1, -1]) {
      const rafter = new THREE.Mesh(box(0.1, 0.1, 0.7), MAT.woodDark());
      rafter.position.set(rx, wh + 0.24, sz * (d / 2 + 0.3));
      g.add(rafter);
    }
  }

  // Optional Second-Story Gable (for the village main manor house)
  if (params.hasSecondFloor) {
    const sW = w * 0.65;
    const sD = d * 0.65;
    const sH = 1.8;
    const upperWall = new THREE.Mesh(box(sW, sH, sD), MAT.woodPlank());
    upperWall.position.set(0, wh + 0.35 + rh * 0.6 + sH / 2, 0);
    g.add(upperWall);

    // Upper shoji window
    const upperWin = new THREE.Mesh(box(1.0, 0.7, 0.08), shojiGlowMat);
    upperWin.position.set(0, wh + 0.35 + rh * 0.6 + 0.9, sD / 2 + 0.04);
    g.add(upperWin);

    // Second-floor balcony with a simple timber railing.
    const balconyY = wh + 0.35 + rh * 0.6;
    const deck = new THREE.Mesh(box(sW + 1.0, 0.14, 0.8), MAT.woodPlank());
    deck.position.set(0, balconyY, sD / 2 + 0.42);
    g.add(deck);
    for (let i = 0; i < 6; i++) {
      const px = -(sW + 0.8) / 2 + (i / 5) * (sW + 0.8);
      const post = new THREE.Mesh(box(0.08, 0.72, 0.08), MAT.woodDark());
      post.position.set(px, balconyY + 0.14, sD / 2 + 0.78);
      g.add(post);
    }
    const rail = new THREE.Mesh(box(sW + 1.0, 0.09, 0.1), MAT.woodDark());
    rail.position.set(0, balconyY + 0.78, sD / 2 + 0.78);
    g.add(rail);

    // Upper side windows.
    for (const sx of [1, -1]) {
      const upperSide = new THREE.Mesh(box(0.06, 0.6, 0.9), shojiGlowMat);
      upperSide.position.set(sx * (sW / 2 + 0.03), balconyY + 0.75, 0);
      g.add(upperSide);
    }

    // Upper Roof
    const uRh = 1.5;
    const uOv = 0.5;
    const uSlope = Math.sqrt(uOv * uOv + uRh * uRh) / 2;
    const uAngle = Math.atan2(uRh, sD / 2 + uOv);

    const uFrontSlope = box(sW + uOv * 2, 0.14, uSlope * 2);
    transform(uFrontSlope, { rotX: -uAngle, y: wh + 0.35 + rh * 0.6 + sH + uRh / 2, z: (sD / 4 + uOv / 2) });
    g.add(new THREE.Mesh(uFrontSlope, roofMat));

    const uBackSlope = box(sW + uOv * 2, 0.14, uSlope * 2);
    transform(uBackSlope, { rotX: uAngle, y: wh + 0.35 + rh * 0.6 + sH + uRh / 2, z: -(sD / 4 + uOv / 2) });
    g.add(new THREE.Mesh(uBackSlope, roofMat));

    const uRidge = new THREE.Mesh(box(sW + uOv * 2, 0.16, 0.28), MAT.woodDark());
    uRidge.position.set(0, wh + 0.35 + rh * 0.6 + sH + uRh, 0);
    g.add(uRidge);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}