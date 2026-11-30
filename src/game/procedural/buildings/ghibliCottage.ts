import * as THREE from 'three';
import { MAT } from '../materials';
import { box, transform } from '../geometry';

export interface GhibliCottageParams {
  width?: number;
  depth?: number;
  height?: number;
}

/**
 * Cozy Artisan / Tea-House Cottage:
 * Blends warm lime-plaster timber framing with a flared terracotta & slate
 * hipped roof, stone chimney, window flower boxes, and recessed porch steps.
 */
export function createGhibliCottage(p: Partial<GhibliCottageParams> = {}): THREE.Group {
  const params: GhibliCottageParams = { width: 3.6, depth: 2.9, height: 2.2, ...p };
  const g = new THREE.Group();
  g.name = 'ghibli-cottage';

  const w = params.width ?? 3.6;
  const d = params.depth ?? 2.9;
  const h = params.height ?? 2.2;

  // Laterite stone plinth
  const plinth = new THREE.Mesh(box(w + 0.35, 0.28, d + 0.35), MAT.laterite());
  plinth.position.y = 0.14;
  g.add(plinth);

  // Limewash plaster walls framed in dark teak posts
  const walls = new THREE.Mesh(box(w, h, d), MAT.plasterWarm());
  walls.position.y = h / 2 + 0.28;
  walls.castShadow = true;
  g.add(walls);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(box(0.13, h + 0.05, 0.13), MAT.woodDark());
      post.position.set((sx * w) / 2, h / 2 + 0.28, (sz * d) / 2);
      g.add(post);
    }
  }

  // Timber door + stone stoop
  const door = new THREE.Mesh(box(0.8, 1.35, 0.1), MAT.woodDark());
  door.position.set(0, 0.95, d / 2 + 0.03);
  g.add(door);

  const stoop = new THREE.Mesh(box(1.15, 0.14, 0.55), MAT.stone());
  stoop.position.set(0, 0.14, d / 2 + 0.32);
  g.add(stoop);

  // Glowing lattice windows + wooden window flower boxes
  for (const sx of [-1.05, 1.05]) {
    const winFrame = new THREE.Mesh(box(0.62, 0.62, 0.08), MAT.woodDark());
    winFrame.position.set(sx, h * 0.58 + 0.28, d / 2 + 0.03);
    g.add(winFrame);

    const win = new THREE.Mesh(box(0.5, 0.5, 0.06), MAT.shojiGlow());
    win.position.set(sx, h * 0.58 + 0.28, d / 2 + 0.05);
    g.add(win);

    const flowerBox = new THREE.Mesh(box(0.66, 0.16, 0.22), MAT.woodPlank());
    flowerBox.position.set(sx, h * 0.58 - 0.08, d / 2 + 0.14);
    g.add(flowerBox);

    for (let f = -1; f <= 1; f++) {
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 5, 5),
        f === 0 ? MAT.flowerPink() : MAT.flowerYellow(),
      );
      bloom.position.set(sx + f * 0.16, h * 0.58 + 0.04, d / 2 + 0.16);
      g.add(bloom);
    }
  }

  // Two-tier flared hipped roof (lower wide eave skirt + upper pitched cap)
  const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.86, h * 0.55, 4), MAT.roofTerracotta());
  lowerRoof.position.y = h + 0.28 + h * 0.24;
  lowerRoof.rotation.y = Math.PI / 4;
  g.add(lowerRoof);

  const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.68, 4), MAT.roofTerracotta());
  upperRoof.position.y = h + 0.28 + h * 0.52;
  upperRoof.rotation.y = Math.PI / 4;
  g.add(upperRoof);

  // Brass chimney / finial accent + stone hearth chimney
  const chimney = new THREE.Mesh(box(0.4, 1.15, 0.4), MAT.stoneDark());
  chimney.position.set(w * 0.28, h + 0.9, -d * 0.18);
  g.add(chimney);

  const chimneyPot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 6), MAT.laterite());
  chimneyPot.position.set(w * 0.28, h + 1.56, -d * 0.18);
  g.add(chimneyPot);

  // Hanging lantern under eaves
  const porchLantern = new THREE.Mesh(box(0.2, 0.26, 0.2), MAT.shojiGlow());
  porchLantern.position.set(0.55, h + 0.04, d / 2 + 0.35);
  g.add(porchLantern);
  const lanternLight = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
  lanternLight.position.set(0.55, h, d / 2 + 0.35);
  g.add(lanternLight);

  // Unused import helper keep-clean
  void transform;

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}
