import * as THREE from 'three';
import { MAT } from '../materials';
import { box } from '../geometry';

export interface GhibliCottageParams {
  width?: number;
  depth?: number;
  height?: number;
}

/**
 * Cozy Artisan / Tea-House Cottage:
 * Blends warm lime-plaster timber framing with a flared terracotta & slate
 * hipped roof, stone chimney, window flower boxes, and recessed porch steps.
 * Note: geometry.box() has its pivot at bottom y=0 (height 0..h).
 */
export function createGhibliCottage(p: Partial<GhibliCottageParams> = {}): THREE.Group {
  const params: GhibliCottageParams = { width: 3.6, depth: 2.9, height: 2.2, ...p };
  const g = new THREE.Group();
  g.name = 'ghibli-cottage';

  const w = params.width ?? 3.6;
  const d = params.depth ?? 2.9;
  const h = params.height ?? 2.2;
  const plinthH = 0.28;

  // Laterite stone plinth (y = 0 .. 0.28)
  const plinth = new THREE.Mesh(box(w + 0.35, plinthH, d + 0.35), MAT.laterite());
  plinth.position.y = 0;
  g.add(plinth);

  // Limewash plaster walls sitting cleanly on plinth (y = 0.28 .. 0.28 + h)
  const walls = new THREE.Mesh(box(w, h, d), MAT.plasterWarm());
  walls.position.y = plinthH;
  walls.castShadow = true;
  g.add(walls);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(box(0.13, h + plinthH, 0.13), MAT.woodDark());
      post.position.set((sx * w) / 2, 0, (sz * d) / 2);
      g.add(post);
    }
  }

  // Timber door + stone stoop
  const door = new THREE.Mesh(box(0.8, 1.45, 0.1), MAT.woodDark());
  door.position.set(0, plinthH, d / 2 + 0.03);
  g.add(door);

  const stoop = new THREE.Mesh(box(1.15, 0.16, 0.55), MAT.stone());
  stoop.position.set(0, 0, d / 2 + 0.34);
  g.add(stoop);

  // Glowing lattice windows + wooden window flower boxes
  const winBaseY = plinthH + h * 0.42;
  for (const sx of [-1.05, 1.05]) {
    const winFrame = new THREE.Mesh(box(0.62, 0.62, 0.08), MAT.woodDark());
    winFrame.position.set(sx, winBaseY, d / 2 + 0.03);
    g.add(winFrame);

    const win = new THREE.Mesh(box(0.5, 0.5, 0.06), MAT.shojiGlow());
    win.position.set(sx, winBaseY + 0.06, d / 2 + 0.05);
    g.add(win);

    const flowerBox = new THREE.Mesh(box(0.66, 0.16, 0.22), MAT.woodPlank());
    flowerBox.position.set(sx, winBaseY - 0.16, d / 2 + 0.14);
    g.add(flowerBox);

    for (let f = -1; f <= 1; f++) {
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 5, 5),
        f === 0 ? MAT.flowerPink() : MAT.flowerYellow(),
      );
      bloom.position.set(sx + f * 0.16, winBaseY + 0.06, d / 2 + 0.16);
      g.add(bloom);
    }
  }

  // Two-tier flared hipped roof (lower wide eave skirt + upper pitched cap)
  const wallTop = plinthH + h;
  const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.88, h * 0.55, 4), MAT.roofTerracotta());
  lowerRoof.position.y = wallTop + h * 0.22;
  lowerRoof.rotation.y = Math.PI / 4;
  g.add(lowerRoof);

  const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.68, 4), MAT.roofTerracotta());
  upperRoof.position.y = wallTop + h * 0.52;
  upperRoof.rotation.y = Math.PI / 4;
  g.add(upperRoof);

  // Stone hearth chimney + terracotta pot
  const chimney = new THREE.Mesh(box(0.4, 1.15, 0.4), MAT.stoneDark());
  chimney.position.set(w * 0.28, wallTop + 0.2, -d * 0.18);
  g.add(chimney);

  const chimneyPot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 6), MAT.laterite());
  chimneyPot.position.set(w * 0.28, wallTop + 1.46, -d * 0.18);
  g.add(chimneyPot);

  // Hanging lantern under eaves
  const porchLantern = new THREE.Mesh(box(0.2, 0.26, 0.2), MAT.shojiGlow());
  porchLantern.position.set(0.55, wallTop - 0.34, d / 2 + 0.35);
  g.add(porchLantern);
  const lanternLight = new THREE.PointLight(0xff9b35, 3.2, 5.5, 2);
  lanternLight.position.set(0.55, wallTop - 0.22, d / 2 + 0.35);
  g.add(lanternLight);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return g;
}
