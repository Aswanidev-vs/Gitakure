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
 * Traditional Japanese curved wooden river bridge:
 * Segmented curved deck spanning the river, supported by water pilings,
 * with curved wooden handrails and baluster posts (Images 1, 5, 6).
 */
export function createBridge(p: Partial<BridgeParams> = {}): THREE.Group {
  const params = { ...DEFAULT_BRIDGE, ...p };
  const g = new THREE.Group();
  const len = params.length;
  const w = params.width;
  const arch = params.arch;
  const segments = 12;

  // Stone abutments anchor the span into both banks — laterite-faced piers
  // are a Kerala river-bridge detail that pairs with the Japanese arch.
  for (const sx of [-1, 1]) {
    const abutment = new THREE.Mesh(box(0.9, 1.1, w + 0.5), MAT.laterite());
    abutment.position.set(sx * (len / 2 + 0.2), -0.25, 0);
    g.add(abutment);
    const coping = new THREE.Mesh(box(1.05, 0.14, w + 0.65), MAT.stone());
    coping.position.set(sx * (len / 2 + 0.2), 0.37, 0);
    g.add(coping);
  }

  // Segmented arched deck planks
  const segLen = (len / segments) * 1.05;
  for (let i = 0; i < segments; i++) {
    const t0 = (i / segments) * 2 - 1; // -1 to 1
    const t1 = ((i + 1) / segments) * 2 - 1;
    const x0 = t0 * (len / 2);
    const x1 = t1 * (len / 2);
    const y0 = Math.cos(t0 * Math.PI * 0.45) * arch;
    const y1 = Math.cos(t1 * Math.PI * 0.45) * arch;

    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;
    const angle = Math.atan2(y1 - y0, x1 - x0);

    const plankMesh = new THREE.Mesh(box(segLen, 0.16, w), MAT.woodPlank());
    plankMesh.position.set(midX, midY, 0);
    plankMesh.rotation.z = angle;
    g.add(plankMesh);

    // Side handrail segments
    for (const sz of [-1, 1]) {
      const railZ = (sz * (w - 0.15)) / 2;
      const railMesh = new THREE.Mesh(box(segLen, 0.1, 0.1), MAT.woodDark());
      railMesh.position.set(midX, midY + 0.65, railZ);
      railMesh.rotation.z = angle;
      g.add(railMesh);

      // Baluster post at each joint
      if (i % 2 === 0 || i === segments - 1) {
        const postMesh = new THREE.Mesh(box(0.12, 0.75, 0.12), MAT.woodDark());
        postMesh.position.set(x0, y0 + 0.35, railZ);
        g.add(postMesh);

        // Ornamental post cap (giboshi) in shrine vermillion.
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), MAT.vermillion());
        cap.position.set(x0, y0 + 0.78, railZ);
        g.add(cap);

        // Rope lashing at each joint — the shared Kerala/Japanese motif.
        const lashing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 5, 8), MAT.rope());
        lashing.rotation.x = Math.PI / 2;
        lashing.position.set(x0, y0 + 0.58, railZ);
        g.add(lashing);
      }
    }
  }

  // Wooden support pilings extending into the riverbed
  for (const frac of [-0.3, 0.3]) {
    const px = frac * len;
    const py = Math.cos(frac * 2 * Math.PI * 0.45) * arch;
    for (const pz of [-(w - 0.4) / 2, (w - 0.4) / 2]) {
      const pilingMesh = new THREE.Mesh(box(0.2, 3.5, 0.2), MAT.woodDark());
      pilingMesh.position.set(px, py - 1.6, pz);
      g.add(pilingMesh);
    }
    // Horizontal cross-beam connecting pilings under deck
    const beamMesh = new THREE.Mesh(box(0.22, 0.22, w + 0.2), MAT.woodDark());
    beamMesh.position.set(px, py - 0.2, 0);
    g.add(beamMesh);
  }

  // Small amber bridge lamps at both ends: a rest-point landmark at dusk.
  for (const sx of [-1, 1]) {
    const bx = sx * (len / 2 - 0.4);
    const by = Math.cos(sx * Math.PI * 0.45) * arch;
    const lampPost = new THREE.Mesh(box(0.14, 1.1, 0.14), MAT.woodDark());
    lampPost.position.set(bx, by + 0.55, w / 2 + 0.35);
    g.add(lampPost);
    const lampBox = new THREE.Mesh(box(0.28, 0.34, 0.28), MAT.shojiGlow());
    lampBox.position.set(bx, by + 1.28, w / 2 + 0.35);
    g.add(lampBox);
    const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.2, 4), MAT.roofDark());
    lampCap.rotation.y = Math.PI / 4;
    lampCap.position.set(bx, by + 1.55, w / 2 + 0.35);
    g.add(lampCap);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}