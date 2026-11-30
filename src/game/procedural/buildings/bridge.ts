import * as THREE from 'three';
import { MAT } from '../materials';
import { box } from '../geometry';

export interface BridgeParams {
  length: number;
  width: number;
  arch: number;
  seed: number;
}

export const DEFAULT_BRIDGE: BridgeParams = {
  length: 11,
  width: 2.6,
  arch: 1.2,
  seed: 11,
};

/**
 * "Kavu-bashi" Sacred Monsoon Arch Bridge:
 * Integrates a smooth Japanese Taiko-bashi cambered wooden arch, swept tubular
 * kōran handrails, brass giboshi finials, and catenary shimenawa/coir rope
 * swags with stepped Kerala laterite masonry abutments and hanging Nilavilakku-
 * style bridge oil lanterns.
 */
export function createBridge(p: Partial<BridgeParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BRIDGE, ...p };
  const g = new THREE.Group();
  g.name = 'bridge';
  const len = params.length;
  const w = params.width;
  const arch = params.arch;
  const segments = 16;

  // 1. Kerala laterite masonry abutments + granite coping + approach steps
  for (const sx of [-1, 1]) {
    const abutment = new THREE.Mesh(box(1.15, 1.25, w + 0.65), MAT.laterite());
    abutment.position.set(sx * (len / 2 + 0.3), -0.35, 0);
    g.add(abutment);

    const coping = new THREE.Mesh(box(1.3, 0.14, w + 0.8), MAT.stone());
    coping.position.set(sx * (len / 2 + 0.3), 0.34, 0);
    g.add(coping);

    // Stepped stone approach ramp so players walk cleanly onto the bridge
    for (let s = 1; s <= 2; s++) {
      const step = new THREE.Mesh(box(0.55, 0.14, w + 0.1), MAT.stone());
      step.position.set(sx * (len / 2 + 0.85 + s * 0.42), 0.22 - s * 0.11, 0);
      g.add(step);
    }
  }

  // 2. Smooth 16-segment curved plank deck + chamfered side kōran stringers
  const segLen = (len / segments) * 1.04;
  const railCurvesL: THREE.Vector3[] = [];
  const railCurvesR: THREE.Vector3[] = [];
  const postPositions: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * 2 - 1;
    const x = t * (len / 2);
    const y = Math.cos(t * Math.PI * 0.45) * arch;
    railCurvesL.push(new THREE.Vector3(x, y + 0.72, -(w - 0.16) / 2));
    railCurvesR.push(new THREE.Vector3(x, y + 0.72, (w - 0.16) / 2));
  }

  for (let i = 0; i < segments; i++) {
    const t0 = (i / segments) * 2 - 1;
    const t1 = ((i + 1) / segments) * 2 - 1;
    const x0 = t0 * (len / 2);
    const x1 = t1 * (len / 2);
    const y0 = Math.cos(t0 * Math.PI * 0.45) * arch;
    const y1 = Math.cos(t1 * Math.PI * 0.45) * arch;

    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;
    const angle = Math.atan2(y1 - y0, x1 - x0);

    // Slightly spaced planks give visible rhythm along the deck
    const plankMesh = new THREE.Mesh(box(segLen * 0.94, 0.15, w - 0.06), MAT.woodPlank());
    plankMesh.position.set(midX, midY, 0);
    plankMesh.rotation.z = angle;
    g.add(plankMesh);

    // Curved teak side girder / skirt beam along both edges
    for (const sz of [-1, 1]) {
      const girder = new THREE.Mesh(box(segLen * 1.04, 0.24, 0.14), MAT.woodDark());
      girder.position.set(midX, midY - 0.06, (sz * w) / 2);
      girder.rotation.z = angle;
      g.add(girder);
    }

    if (i % 3 === 0 || i === segments - 1) {
      postPositions.push({ x: x0, y: y0 });
    }
  }
  postPositions.push({ x: len / 2, y: Math.cos(Math.PI * 0.45) * arch });

  // 3. Swept continuous tubular handrails along the exact arch curve
  for (const pts of [railCurvesL, railCurvesR]) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const railGeo = new THREE.TubeGeometry(curve, 24, 0.055, 7, false);
    g.add(new THREE.Mesh(railGeo, MAT.woodDark()));

    // Lower mid-rail
    const midPts = pts.map((pt) => new THREE.Vector3(pt.x, pt.y - 0.34, pt.z));
    const midCurve = new THREE.CatmullRomCurve3(midPts);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(midCurve, 24, 0.032, 6, false), MAT.woodPlank()));
  }

  // 4. Balusters, vermilion/brass giboshi finials, and catenary coir/shimenawa rope swags
  for (let idx = 0; idx < postPositions.length; idx++) {
    const pos = postPositions[idx]!;
    const isEnd = idx === 0 || idx === postPositions.length - 1;
    const postH = isEnd ? 0.95 : 0.78;
    const postW = isEnd ? 0.15 : 0.11;

    for (const sz of [-1, 1]) {
      const railZ = (sz * (w - 0.16)) / 2;
      const postMesh = new THREE.Mesh(box(postW, postH, postW), MAT.woodDark());
      postMesh.position.set(pos.x, pos.y + postH / 2 - 0.05, railZ);
      g.add(postMesh);

      // Stepped brass & vermilion giboshi finial cap
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(postW * 0.65, postW * 0.75, 0.06, 8), MAT.brass());
      collar.position.set(pos.x, pos.y + postH - 0.02, railZ);
      g.add(collar);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(isEnd ? 0.1 : 0.075, 8, 8),
        isEnd ? MAT.brass() : MAT.vermillion(),
      );
      cap.position.set(pos.x, pos.y + postH + (isEnd ? 0.07 : 0.04), railZ);
      g.add(cap);

      if (isEnd) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 6), MAT.brass());
        tip.position.set(pos.x, pos.y + postH + 0.18, railZ);
        g.add(tip);
      }

      // Catenary braided coir/shimenawa rope swag to next baluster post
      if (idx < postPositions.length - 1) {
        const next = postPositions[idx + 1]!;
        const midX = (pos.x + next.x) / 2;
        const midY = (pos.y + next.y) / 2;
        const swagCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pos.x, pos.y + 0.56, railZ),
          new THREE.Vector3(midX, midY + 0.42, railZ),
          new THREE.Vector3(next.x, next.y + 0.56, railZ),
        ]);
        const swag = new THREE.Mesh(new THREE.TubeGeometry(swagCurve, 8, 0.024, 5, false), MAT.rope());
        g.add(swag);
      }
    }
  }

  // 5. Timber river pilings and submerged cross-beams anchored in the channel
  for (const frac of [-0.28, 0.28]) {
    const px = frac * len;
    const py = Math.cos(frac * 2 * Math.PI * 0.45) * arch;
    for (const pz of [-(w - 0.36) / 2, (w - 0.36) / 2]) {
      const pilingMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), MAT.woodDark());
      pilingMesh.position.set(px, py - 1.65, pz);
      g.add(pilingMesh);
    }
    const beamMesh = new THREE.Mesh(box(0.24, 0.22, w + 0.25), MAT.woodDark());
    beamMesh.position.set(px, py - 0.22, 0);
    g.add(beamMesh);
  }

  // 6. Hanging Nilavilakku-inspired amber brass lamps at bridge entrances
  for (const sx of [-1, 1]) {
    const bx = sx * (len / 2 - 0.35);
    const by = Math.cos(sx * Math.PI * 0.45) * arch;
    const lz = w / 2 + 0.34;

    const lampPost = new THREE.Mesh(box(0.14, 1.35, 0.14), MAT.woodDark());
    lampPost.position.set(bx, by + 0.65, lz);
    g.add(lampPost);

    const arm = new THREE.Mesh(box(0.26, 0.08, 0.08), MAT.brass());
    arm.position.set(bx - sx * 0.06, by + 1.34, lz);
    g.add(arm);

    const lampBox = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.32, 6), MAT.shojiGlow());
    lampBox.position.set(bx - sx * 0.14, by + 1.14, lz);
    g.add(lampBox);

    const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.18, 6), MAT.roofDark());
    lampCap.position.set(bx - sx * 0.14, by + 1.36, lz);
    g.add(lampCap);

    const lampLight = new THREE.PointLight(0xff9a38, 4.5, 6.5, 2);
    lampLight.position.set(bx - sx * 0.14, by + 1.14, lz);
    g.add(lampLight);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}
