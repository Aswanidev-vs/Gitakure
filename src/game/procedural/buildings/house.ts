import * as THREE from 'three';
import { MAT } from '../materials';
import { box, taperedCylinder } from '../geometry';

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
 * Countryside house generator ("Nalukettu-Machiya" Fusion Residence):
 * Authentic Japanese-Kerala architecture featuring swept curved tiled roofs,
 * glowing shoji paper lattice windows, teak engawa verandas with Kerala
 * charupadi bench, laterite stone masonry plinth, and stepping stones.
 * Note: geometry.box() has its pivot at bottom y=0 (height 0..h).
 */
export function createHouse(p: Partial<HouseParams> = {}): THREE.Group {
  const params = { ...DEFAULT_HOUSE, ...p };
  const g = new THREE.Group();
  const w = params.width;
  const d = params.depth;
  const wh = params.wallHeight;
  const ov = params.roofOverhang;
  const baseTop = 0.36;

  // 1. Kerala laterite stone masonry plinth (y = 0 .. 0.36)
  const foundation = new THREE.Mesh(box(w + 0.65, baseTop, d + 0.65), MAT.laterite());
  foundation.position.y = 0;
  g.add(foundation);

  // 2. Wooden Engawa (raised veranda on front, y = 0.30 .. 0.48)
  const verandaTop = 0.48;
  const veranda = new THREE.Mesh(box(w + 0.85, 0.18, 1.38), MAT.woodPlank());
  veranda.position.set(0, 0.3, d / 2 + 0.68);
  g.add(veranda);

  // Veranda steps + tobi-ishi garden stepping stones leading up to entrance
  const stepLow = new THREE.Mesh(box(1.9, 0.15, 0.55), MAT.stone());
  stepLow.position.set(-0.4, 0, d / 2 + 1.56);
  g.add(stepLow);
  const stepHigh = new THREE.Mesh(box(1.7, 0.15, 0.4), MAT.stone());
  stepHigh.position.set(-0.4, 0.15, d / 2 + 1.38);
  g.add(stepHigh);
  for (let s = 0; s < 3; s++) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.09, 7), MAT.stone());
    stone.position.set(-0.4 + (s % 2 === 0 ? -0.15 : 0.15), 0.045, d / 2 + 2.15 + s * 0.65);
    g.add(stone);
  }

  // 3. Kerala Charupadi (slatted built-in leaning porch bench) along the right veranda
  const benchW = Math.min(2.1, w * 0.38);
  const benchX = w * 0.25;
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(box(0.09, 0.32, 0.42), MAT.woodDark());
    leg.position.set(benchX + sx * (benchW / 2 - 0.12), verandaTop, d / 2 + 1.0);
    g.add(leg);
  }
  const benchSeat = new THREE.Mesh(box(benchW, 0.08, 0.44), MAT.woodPlank());
  benchSeat.position.set(benchX, verandaTop + 0.3, d / 2 + 0.98);
  g.add(benchSeat);
  const benchBack = new THREE.Mesh(box(benchW, 0.48, 0.07), MAT.woodDark());
  benchBack.position.set(benchX, verandaTop + 0.36, d / 2 + 1.2);
  benchBack.rotation.x = 0.22; // characteristic outward Kerala charupadi slant
  g.add(benchBack);

  // 4. Sacred Thulasi Thara / Courtyard Planter Pedestal beside the veranda steps
  const planterX = -w / 2 - 0.42;
  const planterZ = d / 2 + 1.35;
  const tharaBase = new THREE.Mesh(box(0.55, 0.42, 0.55), MAT.laterite());
  tharaBase.position.set(planterX, 0, planterZ);
  g.add(tharaBase);
  const tharaPlant = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.38, 6), MAT.leafLight());
  tharaPlant.position.set(planterX, 0.61, planterZ);
  g.add(tharaPlant);

  // 5. Main ground walls sitting squarely on baseTop (y = 0.36 .. 0.36 + wh)
  const wallMat = params.style === 'japanese' ? MAT.plaster() : MAT.plasterWarm();
  const walls = new THREE.Mesh(box(w, wh, d), wallMat);
  walls.position.y = baseTop;
  g.add(walls);

  // Corner timber pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(taperedCylinder(0.12, 0.12, wh + baseTop, 6), MAT.woodDark());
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

  for (const z of [frontZ, backZ]) {
    beam(w + 0.3, 0.13, 0.09, 0, baseTop + 0.05, z);
    beam(w + 0.3, 0.15, 0.09, 0, baseTop + wh - 0.15, z);
    for (const x of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) {
      beam(0.12, wh - 0.15, 0.075, x, baseTop + 0.08, z);
    }
  }
  for (const x of [sideX, -sideX]) {
    beam(0.075, 0.13, d + 0.3, x, baseTop + 0.05, 0);
    beam(0.075, 0.15, d + 0.3, x, baseTop + wh - 0.15, 0);
    for (const z of [-d / 2 + 0.12, 0, d / 2 - 0.12]) {
      beam(0.075, wh - 0.15, 0.12, x, baseTop + 0.08, z);
    }
  }

  // 6. Sliding Shoji doors & warm glowing lattice windows
  const shojiGlowMat = MAT.shojiGlow();

  const doorFrame = new THREE.Mesh(box(1.2, 2.0, 0.08), MAT.woodDark());
  doorFrame.position.set(-0.6, verandaTop, d / 2 + 0.04);
  g.add(doorFrame);

  const doorGlow = new THREE.Mesh(box(1.0, 1.82, 0.06), shojiGlowMat);
  doorGlow.position.set(-0.6, verandaTop + 0.08, d / 2 + 0.055);
  g.add(doorGlow);

  const winFrame = new THREE.Mesh(box(1.4, 1.0, 0.08), MAT.woodDark());
  winFrame.position.set(1.4, baseTop + 1.05, d / 2 + 0.04);
  g.add(winFrame);

  const winGlow = new THREE.Mesh(box(1.2, 0.82, 0.06), shojiGlowMat);
  winGlow.position.set(1.4, baseTop + 1.14, d / 2 + 0.055);
  g.add(winGlow);

  const sideWin = new THREE.Mesh(box(0.08, 0.9, 1.2), shojiGlowMat);
  sideWin.position.set(w / 2 + 0.04, baseTop + 1.1, 0);
  g.add(sideWin);

  const farSideWin = new THREE.Mesh(box(0.08, 0.9, 1.2), shojiGlowMat);
  farSideWin.position.set(-(w / 2 + 0.04), baseTop + 1.1, 0);
  g.add(farSideWin);

  // Shoji lattice muntins
  const muntin = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(box(bw, bh, bd), MAT.woodDark());
    m.position.set(x, y, z);
    g.add(m);
  };
  for (const bx of [-1.05, -0.6, -0.15]) muntin(0.035, 1.78, 0.03, bx, verandaTop + 0.1, d / 2 + 0.095);
  for (const by of [verandaTop + 0.55, verandaTop + 1.0, verandaTop + 1.45]) {
    muntin(1.0, 0.035, 0.03, -0.6, by, d / 2 + 0.095);
  }
  for (const bx of [1.05, 1.4, 1.75]) muntin(0.03, 0.82, 0.03, bx, baseTop + 1.14, d / 2 + 0.095);
  muntin(1.18, 0.035, 0.03, 1.4, baseTop + 1.54, d / 2 + 0.095);
  for (const sx of [1, -1]) {
    for (const bz of [-0.4, 0, 0.4]) muntin(0.03, 0.85, 0.03, sx * (w / 2 + 0.09), baseTop + 1.12, bz);
    muntin(0.03, 0.035, 1.14, sx * (w / 2 + 0.09), baseTop + 1.54, 0);
  }

  // 7. Fusion motif: carved eave brackets (Kerala madam + Japanese kusabi)
  const bracketMat = params.style === 'kerala' ? MAT.laterite() : MAT.woodDark();
  const wallTop = baseTop + wh;
  for (const sz of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const bx = -w / 2 + (i / 6) * w;
      const arm = new THREE.Mesh(box(0.16, 0.42, 0.16), bracketMat);
      arm.position.set(bx, wallTop - 0.25, sz * (d / 2 + ov * 0.35));
      arm.rotation.x = sz * 0.45;
      g.add(arm);
      const foot = new THREE.Mesh(box(0.34, 0.1, 0.34), MAT.woodDark());
      foot.position.set(bx, wallTop - 0.3, sz * (d / 2 + ov * 0.22));
      g.add(foot);
    }
  }

  if (params.style === 'kerala') {
    // Jali-style perforated side screen
    for (const sx of [1, -1]) {
      const jali = new THREE.Mesh(box(0.05, 1.1, 1.5), MAT.woodDark());
      jali.position.set(sx * (w / 2 + 0.06), baseTop + 1.0, 0);
      g.add(jali);
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(box(0.07, 1.0, 0.05), MAT.woodPlank());
        bar.position.set(sx * (w / 2 + 0.09), baseTop + 1.05, i * 0.28);
        g.add(bar);
      }
      const cross = new THREE.Mesh(box(0.07, 0.05, 1.4), MAT.woodPlank());
      cross.position.set(sx * (w / 2 + 0.09), baseTop + 1.52, 0);
      g.add(cross);
    }
    // Veranda rail posts
    for (let i = 0; i < 5; i++) {
      const px = -w / 2 + (i / 4) * w;
      const post = new THREE.Mesh(box(0.09, 0.72, 0.09), MAT.woodDark());
      post.position.set(px, verandaTop, d / 2 + 1.28);
      g.add(post);
    }
    const rail = new THREE.Mesh(box(w + 0.1, 0.09, 0.09), MAT.woodDark());
    rail.position.set(0, verandaTop + 0.7, d / 2 + 1.28);
    g.add(rail);
  } else {
    // Indigo noren curtain at the entrance
    for (const sx of [-1, 1]) {
      const panel = new THREE.Mesh(box(0.46, 0.62, 0.04), MAT.noren());
      panel.position.set(-0.6 + sx * 0.26, verandaTop + 1.4, d / 2 + 0.12);
      g.add(panel);
    }
  }

  // Warm interior spill light onto the veranda
  const interiorLight = new THREE.PointLight(0xff8822, 8, 6, 2);
  interiorLight.position.set(0, 1.8, d / 2 + 0.8);
  g.add(interiorLight);

  // 8. Roof construction: Swept Curved Roofs (Irimoya + Kerala Padippura eave flare)
  const roofMat = params.style === 'japanese' ? MAT.roofDark() : MAT.roofTerracotta();
  const rh = params.roofHeight;
  const run = d / 2 + ov;
  const roofCurveSegs = 4;

  const addCurvedRoof = (roofW: number, roofRun: number, roofH: number, baseY: number) => {
    for (const sign of [1, -1] as const) {
      for (let s = 0; s < roofCurveSegs; s++) {
        const t0 = s / roofCurveSegs;
        const t1 = (s + 1) / roofCurveSegs;
        const z0 = sign * t0 * roofRun;
        const z1 = sign * t1 * roofRun;
        const y0 = baseY + roofH * Math.pow(1 - t0, 1.35);
        const y1 = baseY + roofH * Math.pow(1 - t1, 1.35);

        const midZ = (z0 + z1) / 2;
        const midY = (y0 + y1) / 2;
        const dz = z1 - z0;
        const dy = y1 - y0;
        const segLen = Math.hypot(dz, dy) * 1.06;
        const tiltX = Math.atan2(-dy * sign, dz * sign);

        const segMesh = new THREE.Mesh(box(roofW, 0.15, segLen), roofMat);
        segMesh.position.set(0, midY - 0.07, midZ);
        segMesh.rotation.x = sign === 1 ? tiltX : -tiltX;
        g.add(segMesh);

        for (let i = 0; i < 8; i++) {
          const sx = -roofW / 2 + 0.35 + (i / 7) * (roofW - 0.7);
          const rib = new THREE.Mesh(box(0.055, 0.18, segLen), MAT.roofTile());
          rib.position.set(sx, midY - 0.04, midZ);
          rib.rotation.x = sign === 1 ? tiltX : -tiltX;
          g.add(rib);
        }
      }
    }
  };

  addCurvedRoof(w + ov * 2, run, rh, wallTop - 0.05);

  // Hanging Brass Furin Wind-Chime under front eave
  const furinX = -w / 2 - ov * 0.4;
  const furinZ = d / 2 + ov * 0.75;
  const furinBell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), MAT.brass());
  furinBell.position.set(furinX, wallTop - 0.16, furinZ);
  g.add(furinBell);
  const furinStrip = new THREE.Mesh(box(0.05, 0.24, 0.015), MAT.vermillion());
  furinStrip.position.set(furinX, wallTop - 0.5, furinZ);
  g.add(furinStrip);

  const ridge = new THREE.Mesh(box(w + ov * 2.1, 0.22, 0.36), MAT.woodDark());
  ridge.position.set(0, wallTop - 0.08 + rh, 0);
  g.add(ridge);

  // Side Gable Triangles + Carved Kerala Mukhappu / Japanese Gegyo Pendant Ornament
  for (const sx of [-1, 1]) {
    const gablePanel = new THREE.Mesh(new THREE.ConeGeometry(d * 0.5, rh * 0.9, 4), MAT.woodPlank());
    gablePanel.rotation.y = Math.PI / 4;
    gablePanel.scale.set(0.08, 1, 1.35);
    gablePanel.position.set(sx * (w / 2 - 0.02), wallTop + rh * 0.42, 0);
    g.add(gablePanel);

    const gegyo = new THREE.Mesh(box(0.12, 0.36, 0.22), MAT.brass());
    gegyo.position.set(sx * (w / 2 + ov * 0.75), wallTop + rh - 0.38, 0);
    g.add(gegyo);
  }

  // Ridge crest: terracotta comb for Kerala, brass finials for Japan.
  if (params.style === 'kerala') {
    const comb = new THREE.Mesh(box(w + ov * 1.6, 0.18, 0.12), MAT.roofTerracotta());
    comb.position.set(0, wallTop + rh + 0.12, 0);
    g.add(comb);
    for (const sx of [-1, 1]) {
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 4), MAT.roofTerracotta());
      finial.position.set(sx * (w / 2 + ov * 0.8), wallTop + rh + 0.28, 0);
      g.add(finial);
    }
  } else {
    for (const sx of [-1, 1]) {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 6), MAT.brass());
      finial.position.set(sx * (w / 2 + ov * 0.8), wallTop + rh + 0.18, 0);
      g.add(finial);
    }
  }

  // Deep eaves fascia + exposed rafter ends
  const fasciaFront = new THREE.Mesh(box(w + ov * 2 + 0.1, 0.16, 0.14), MAT.woodDark());
  fasciaFront.position.set(0, wallTop - 0.12, d / 2 + ov * 0.75);
  g.add(fasciaFront);
  const fasciaBack = new THREE.Mesh(box(w + ov * 2 + 0.1, 0.16, 0.14), MAT.woodDark());
  fasciaBack.position.set(0, wallTop - 0.12, -(d / 2 + ov * 0.75));
  g.add(fasciaBack);
  for (let i = 0; i < 7; i++) {
    const rx = -w / 2 + (i / 6) * w;
    for (const sz of [1, -1]) {
      const rafter = new THREE.Mesh(box(0.1, 0.1, 0.7), MAT.woodDark());
      rafter.position.set(rx, wallTop - 0.12, sz * (d / 2 + 0.3));
      g.add(rafter);
    }
  }

  // 9. Optional Second-Story Gable (Manor House) sitting flush on balcony
  if (params.hasSecondFloor) {
    const sW = w * 0.65;
    const sD = d * 0.65;
    const sH = 1.8;
    const balconyY = wallTop + rh * 0.52;

    const upperWall = new THREE.Mesh(box(sW, sH, sD), MAT.woodPlank());
    upperWall.position.set(0, balconyY, 0);
    g.add(upperWall);

    const upperWin = new THREE.Mesh(box(1.0, 0.7, 0.08), shojiGlowMat);
    upperWin.position.set(0, balconyY + 0.55, sD / 2 + 0.04);
    g.add(upperWin);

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
    rail.position.set(0, balconyY + 0.82, sD / 2 + 0.78);
    g.add(rail);

    for (const sx of [1, -1]) {
      const upperSide = new THREE.Mesh(box(0.06, 0.6, 0.9), shojiGlowMat);
      upperSide.position.set(sx * (sW / 2 + 0.03), balconyY + 0.55, 0);
      g.add(upperSide);
    }

    const uRh = 1.5;
    const uOv = 0.5;
    const upperTop = balconyY + sH;
    addCurvedRoof(sW + uOv * 2, sD / 2 + uOv, uRh, upperTop - 0.05);

    const uRidge = new THREE.Mesh(box(sW + uOv * 2.1, 0.16, 0.28), MAT.woodDark());
    uRidge.position.set(0, upperTop - 0.08 + uRh, 0);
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
