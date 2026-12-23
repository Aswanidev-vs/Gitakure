import * as THREE from 'three';
import { box, taperedCylinder, blob } from '@/game/procedural/geometry';
import { TOON_GRADIENT_MAP, MAT } from '@/game/procedural/materials';

export type CharacterGender = 'female' | 'male';
export type CharacterExpression = 'neutral' | 'happy' | 'smile' | 'side';

export interface CharacterRig {
  root: THREE.Group;
  head: THREE.Object3D;
  torso: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  hairExtra?: THREE.Object3D;
  faceMaterial: THREE.MeshToonMaterial | THREE.MeshBasicMaterial;
  setExpression: (expr: CharacterExpression) => void;
}

function toon(color: number): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: TOON_GRADIENT_MAP });
}

function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** A soft collar panel — a thin, slightly tilted slab. */
function collarPanel(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  tilt: number,
  width = 0.085,
  height = 0.28,
): void {
  add(parent, box(width, height, 0.035), material, x, y, z, 0, 0, tilt);
}

/** Five-petal blossom used as a hairpin. */
function blossom(parent: THREE.Object3D, pink: THREE.Material, gold: THREE.Material, x: number, y: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const petal = add(g, blob(0.055, 0.55, 7), pink, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0);
    petal.rotation.z = a;
  }
  add(g, blob(0.028, 1, 6), gold, 0, 0, 0.02);
  parent.add(g);
  return g;
}

/**
 * A curved face patch that hugs the head sphere. Flat quads poke out past the
 * head silhouette from behind; this cap wraps the front and disappears cleanly
 * under the hair.
 */
export function createFaceCap(radius: number): THREE.SphereGeometry {
  const cap = new THREE.SphereGeometry(radius, 28, 20, Math.PI / 2 - 0.82, 1.64, 0.9, 1.3);
  const uv = cap.attributes.uv!;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = maxU - minU || 1;
  const spanV = maxV - minV || 1;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) - minU) / spanU, (uv.getY(i) - minV) / spanV);
  }
  uv.needsUpdate = true;
  return cap;
}

export function createAnimeFaceTexture(
  gender: CharacterGender,
  expression: CharacterExpression = 'neutral',
  skin = '#f6cba8',
): { texture: THREE.CanvasTexture; updateExpression: (expr: CharacterExpression) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);

  function draw(expr: CharacterExpression) {
    ctx.clearRect(0, 0, 256, 256);

    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, 256, 256);

    const jaw = ctx.createLinearGradient(0, 150, 0, 256);
    jaw.addColorStop(0, 'rgba(150,88,56,0)');
    jaw.addColorStop(1, 'rgba(150,88,56,0.22)');
    ctx.fillStyle = jaw;
    ctx.fillRect(16, 150, 224, 106);

    const blushAlpha = gender === 'female' ? 0.4 : 0.35;
    const blushRGB = gender === 'female' ? '236,120,136' : '234,168,136';
    for (const bx of [60, 196]) {
      const blush = ctx.createRadialGradient(bx, 150, 2, bx, 150, 30);
      blush.addColorStop(0, `rgba(${blushRGB},${blushAlpha})`);
      blush.addColorStop(1, `rgba(${blushRGB},0)`);
      ctx.fillStyle = blush;
      ctx.fillRect(bx - 34, 118, 68, 64);
    }

    ctx.strokeStyle = gender === 'male' ? 'rgba(48,34,26,0.85)' : 'rgba(58,40,32,0.78)';
    ctx.lineWidth = gender === 'male' ? 5 : 4;
    ctx.lineCap = 'round';
    for (const [cx, flip] of [[80, 1], [176, -1]] as const) {
      ctx.beginPath();
      if (expr === 'happy') {
        ctx.arc(cx, 92, 21, Math.PI * 1.15, Math.PI * 1.85);
      } else {
        ctx.moveTo(cx - 20, 96);
        ctx.quadraticCurveTo(cx, 86, cx + 20, 96 - flip * 3);
      }
      ctx.stroke();
    }

    if (expr === 'happy') {
      ctx.strokeStyle = '#2a1e18';
      ctx.lineWidth = 6;
      for (const cx of [80, 176]) {
        ctx.beginPath();
        ctx.arc(cx, 126, 22, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else {
      const shift = expr === 'side' ? 7 : 0;
      for (const cx of [82, 174]) {
        ctx.fillStyle = '#fdf7ef';
        ctx.beginPath();
        ctx.ellipse(cx, 124, 20, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(58,40,30,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.strokeStyle = '#241a15';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(cx, 117, 22.5, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();

        const iris = ctx.createLinearGradient(0, 104, 0, 142);
        iris.addColorStop(0, '#2c1f1c');
        iris.addColorStop(0.55, '#6a4632');
        iris.addColorStop(1, '#b07a4c');
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.ellipse(cx + shift, 126, 15, 18, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#151011';
        ctx.beginPath();
        ctx.arc(cx + shift, 127, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + shift - 4.8, 118, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + shift + 4.8, 134, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(90,52,40,0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, 130, 17, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    }

    ctx.fillStyle = 'rgba(158,98,70,0.32)';
    ctx.beginPath();
    ctx.ellipse(128, 152, 3.4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#a95850';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (expr === 'happy' || expr === 'smile') {
      ctx.arc(128, 174, 16, 0.16, Math.PI - 0.16);
      ctx.fillStyle = '#c86067';
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.moveTo(116, 178);
      ctx.quadraticCurveTo(128, 182, 140, 178);
      ctx.stroke();
    }
  }

  draw(expression);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  function updateExpression(nextExpr: CharacterExpression) {
    draw(nextExpr);
    texture.needsUpdate = true;
  }

  return { texture, updateExpression };
}

/** Mika — red kimono, cream floral skirt, tied dark hair with a blossom. */
export function buildFemaleCharacter(): CharacterRig {
  const root = new THREE.Group();
  root.name = 'character-female';

  const skin = toon(0xf6cba8);
  const red = toon(0xa83443);
  const redDark = toon(0x852631);
  const cream = toon(0xf4e7d0);
  const skirtRed = toon(0x9b2d3c);
  const skirtDark = toon(0x7a2130);
  const obi = toon(0x5b5b3f);
  const obiLight = toon(0x6c6c4a);
  const hair = toon(0x2b2223);
  const hairLight = toon(0x3d2e2e);
  const pink = toon(0xf2a2b8);
  const gold = toon(0xf2c85a);
  const sandal = toon(0x5a3f2b);
  const haori = toon(0x5f7a5a);
  const haoriDark = toon(0x4a6146);
  const tabi = toon(0xfaf4e8);
  const woven = MAT.coir();
  const strap = MAT.rope();
  const wood = MAT.woodDark();

  const { texture: faceTex, updateExpression } = createAnimeFaceTexture('female', 'neutral', '#f6cba8');
  const faceMat = new THREE.MeshToonMaterial({ map: faceTex });

  // Torso: tapered kimono body, crossed collar, obi with back bow.
  const torso = new THREE.Group();
  torso.position.y = 1.16;
  add(torso, taperedCylinder(0.22, 0.27, 0.46, 10), red, 0, -0.16);
  add(torso, taperedCylinder(0.235, 0.235, 0.055, 10), redDark, 0, -0.19);
  // Layered haori over the kimono: open front, slightly larger silhouette.
  add(torso, taperedCylinder(0.245, 0.29, 0.4, 10), haori, 0, -0.12);
  add(torso, box(0.05, 0.34, 0.03), haoriDark, -0.13, -0.08, 0.22, 0, 0, -0.12);
  add(torso, box(0.05, 0.34, 0.03), haoriDark, 0.13, -0.08, 0.22, 0, 0, 0.12);
  collarPanel(torso, cream, -0.052, 0.16, 0.232, 0.62, 0.055, 0.2);
  collarPanel(torso, cream, 0.052, 0.16, 0.24, -0.62, 0.055, 0.2);
  add(torso, taperedCylinder(0.245, 0.245, 0.17, 10), obi, 0, -0.2);
  // A compact obi knot with ribbon loops and short tails.
  add(torso, blob(0.055, 0.7, 7), obi, -0.07, -0.115, -0.26);
  add(torso, blob(0.055, 0.7, 7), obi, 0.07, -0.115, -0.26);
  add(torso, blob(0.048, 0.9, 7), redDark, 0, -0.14, -0.28);
  add(torso, blob(0.05, 0.75, 6), obiLight, -0.07, -0.115, -0.29);
  add(torso, blob(0.05, 0.75, 6), obiLight, 0.07, -0.115, -0.29);
  add(torso, box(0.035, 0.14, 0.03), obi, -0.045, -0.25, -0.25, 0, 0, 0.14);
  add(torso, box(0.035, 0.14, 0.03), obi, 0.045, -0.25, -0.25, 0, 0, -0.14);

  // Pleated A-line skirt in the same crimson as the kimono top.
  add(torso, taperedCylinder(0.41, 0.22, 0.68, 12), skirtRed, 0, -0.8);
  add(torso, taperedCylinder(0.415, 0.415, 0.07, 12), skirtDark, 0, -0.8);
  for (const px of [-0.24, -0.12, 0.12, 0.24]) {
    add(torso, box(0.02, 0.42, 0.02), skirtDark, px, -0.78, 0.3);
  }
  // Extra fold panels and side pleats for richer silhouette.
  for (const px of [-0.3, -0.18, 0.18, 0.3]) {
    add(torso, box(0.015, 0.5, 0.015), skirtDark, px, -0.82, 0.18, 0, 0, 0.08);
  }
  for (const [fx, fy] of [[-0.24, -1.02], [-0.06, -0.96], [0.14, -1.0], [0.28, -0.94]] as const) {
    blossom(torso, pink, cream, fx, fy, 0.26, 0.5);
  }

  // Traveler accessory: woven satchel on the back with shoulder strap.
  const satchel = new THREE.Group();
  satchel.position.set(0, -0.05, -0.27);
  add(satchel, box(0.2, 0.16, 0.12), woven, -0.1, -0.02, 0, 0, 0, 0.06);
  add(satchel, box(0.2, 0.08, 0.13), woven, -0.1, 0.07, -0.01, 0, 0, 0.06);
  add(satchel, box(0.18, 0.02, 0.11), wood, -0.1, 0.12, -0.01);
  add(satchel, taperedCylinder(0.018, 0.018, 0.18, 6), strap, 0.0, 0.18, -0.12, 1.1, 0, 0.3);
  add(satchel, taperedCylinder(0.018, 0.018, 0.18, 6), strap, 0.0, 0.18, -0.12, 1.1, 0, -0.3);
  torso.add(satchel);
  // Small scroll tucked at the sash.
  add(torso, taperedCylinder(0.025, 0.025, 0.12, 6), wood, 0.16, -0.22, 0.2, 0, 0, 1.2);

  root.add(torso);

  // Neck.
  add(torso, taperedCylinder(0.085, 0.095, 0.34, 8), skin, 0, 0.06);

  // Head.
  const head = new THREE.Group();
  head.position.y = 0.56;
  head.scale.setScalar(0.7);
  add(head, blob(0.285, 1, 12), skin);
  const face = new THREE.Mesh(createFaceCap(0.291), faceMat);
  face.name = 'face';
  head.add(face);

  // Crown and back volume.
  add(head, blob(0.305, 0.74, 12), hair, 0, 0.1, -0.04);
  add(head, blob(0.26, 0.95, 10), hair, 0, 0.0, -0.11);
  add(head, blob(0.17, 0.9, 9), hair, 0, -0.16, -0.16);
  add(head, blob(0.16, 0.9, 9), hair, 0, -0.21, -0.15);
  for (const sx of [-1, 1]) {
    add(head, blob(0.1, 1, 8), hair, sx * 0.235, -0.03, -0.02);
  }
  // Long side locks.
  for (const sx of [-0.25, 0.25]) {
    add(head, taperedCylinder(0.055, 0.02, 0.5, 7), hair, sx, -0.32, 0.1, 0, 0, sx > 0 ? -0.08 : 0.08);
  }

  // Fringe.
  const bangs = [
    { x: -0.19, y: 0.165, rz: 0.3, r: 0.064 },
    { x: -0.1, y: 0.205, rz: 0.16, r: 0.072 },
    { x: 0.0, y: 0.22, rz: 0, r: 0.075 },
    { x: 0.1, y: 0.205, rz: -0.16, r: 0.072 },
    { x: 0.19, y: 0.165, rz: -0.3, r: 0.064 },
  ];
  for (const b of bangs) {
    const strand = add(head, blob(b.r, 0.52, 7), b.r > 0.07 ? hair : hairLight, b.x, b.y, 0.2);
    strand.rotation.z = b.rz;
  }
  for (const sx of [-0.235, 0.235]) {
    const lock = add(head, taperedCylinder(0.062, 0.028, 0.4, 7), hair, sx, -0.3, 0.12, 0, 0, sx > 0 ? -0.06 : 0.06);
    lock.castShadow = true;
  }

  // Low bun at the back with sakura hairpin.
  const bun = new THREE.Group();
  bun.position.set(0.0, -0.05, -0.24);
  add(bun, blob(0.12, 0.85, 9), hair, 0, 0, 0);
  add(bun, blob(0.09, 0.9, 8), hairLight, 0.02, -0.02, 0.05);
  blossom(bun, pink, gold, 0.1, 0.08, 0.06, 0.7);
  head.add(bun);

  // Low side ponytail with a red tie, draped over the right shoulder.
  const ponytail = new THREE.Group();
  ponytail.position.set(0.14, -0.02, -0.25);
  add(ponytail, blob(0.105, 0.9, 9), hair, 0, 0.0, -0.02);
  add(ponytail, taperedCylinder(0.075, 0.028, 0.3, 7), hair, 0.02, -0.29, 0.01, 0.14, 0, -0.1);
  add(ponytail, blob(0.075, 0.7, 7), hairLight, 0.03, -0.2, 0.035);
  add(ponytail, blob(0.05, 0.75, 6), redDark, -0.06, 0.015, 0.035);
  add(ponytail, blob(0.05, 0.75, 6), redDark, 0.03, 0.015, 0.035);
  add(ponytail, taperedCylinder(0.028, 0.012, 0.13, 5), redDark, 0.04, -0.02, 0.05, 0.25, 0, -0.55);
  blossom(ponytail, pink, gold, 0.09, 0.13, 0.01, 0.95);
  head.add(ponytail);
  const hairExtra: THREE.Object3D = ponytail;
  torso.add(head);

  // Rounded shoulders.
  for (const sx of [-0.245, 0.245]) {
    add(torso, blob(0.11, 1, 8), red, sx, 0.19, 0);
  }

  // Arms: gently flared kimono sleeves with visible hands.
  const armL = new THREE.Group();
  armL.position.set(-0.285, 0.22, 0);
  add(armL, taperedCylinder(0.115, 0.075, 0.32, 8), red, 0, -0.32);
  add(armL, taperedCylinder(0.118, 0.09, 0.03, 8), redDark, 0, -0.32);
  // Cream cuff.
  add(armL, taperedCylinder(0.122, 0.1, 0.04, 8), cream, 0, -0.3, 0);
  add(armL, blob(0.055, 1, 7), skin, 0, -0.36);
  blossom(armL, pink, cream, -0.04, -0.24, 0.075, 0.55);
  blossom(armL, pink, cream, 0.05, -0.19, 0.07, 0.42);
  torso.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.285, 0.22, 0);
  add(armR, taperedCylinder(0.115, 0.075, 0.32, 8), red, 0, -0.32);
  add(armR, taperedCylinder(0.118, 0.09, 0.03, 8), redDark, 0, -0.32);
  add(armR, taperedCylinder(0.122, 0.1, 0.04, 8), cream, 0, -0.3, 0);
  add(armR, blob(0.055, 1, 7), skin, 0, -0.36);
  blossom(armR, pink, cream, -0.04, -0.24, 0.075, 0.55);
  blossom(armR, pink, cream, 0.05, -0.19, 0.07, 0.42);
  torso.add(armR);

  // Legs with strapped sandals and tabi.
  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.6, 0);
  legL.name = 'legL';
  add(legL, taperedCylinder(0.075, 0.055, 0.56, 7), skin, 0, -0.56);
  // Tabi ankle wrap.
  add(legL, box(0.1, 0.08, 0.12), tabi, 0, -0.5, 0.02);
  add(legL, box(0.12, 0.035, 0.22), sandal, 0, -0.58, 0.04);
  add(legL, box(0.125, 0.018, 0.05), sandal, 0, -0.54, 0.09);
  add(legL, box(0.125, 0.018, 0.05), sandal, 0, -0.535, 0.09, 0, 0.6, 0);
  // Geta teeth.
  add(legL, box(0.03, 0.025, 0.03), sandal, -0.035, -0.6, 0.04);
  add(legL, box(0.03, 0.025, 0.03), sandal, 0.035, -0.6, 0.04);
  root.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.13, 0.6, 0);
  legR.name = 'legR';
  add(legR, taperedCylinder(0.075, 0.055, 0.56, 7), skin, 0, -0.56);
  add(legR, box(0.1, 0.08, 0.12), tabi, 0, -0.5, 0.02);
  add(legR, box(0.12, 0.035, 0.22), sandal, 0, -0.58, 0.04);
  add(legR, box(0.125, 0.018, 0.05), sandal, 0, -0.54, 0.09);
  add(legR, box(0.125, 0.018, 0.05), sandal, 0, -0.535, 0.09, 0, -0.6, 0);
  add(legR, box(0.03, 0.025, 0.03), sandal, -0.035, -0.6, 0.04);
  add(legR, box(0.03, 0.025, 0.03), sandal, 0.035, -0.6, 0.04);
  root.add(legR);

  return { root, head, torso, armL, armR, legL, legR, hairExtra, faceMaterial: faceMat, setExpression: updateExpression };
}

/** Traveler — cream tunic, brown sash, cropped trousers, short wavy hair. */
export function buildMaleCharacter(): CharacterRig {
  const root = new THREE.Group();
  root.name = 'character-male';

  const skin = toon(0xf2c4a0);
  const cream = toon(0xe8d6b2);
  const creamShade = toon(0xd4bd96);
  const inner = toon(0x38332f);
  const sash = toon(0xc9985f);
  const sashPattern = toon(0x9a6f3e);
  const pants = toon(0x4d3d30);
  const pantsDark = toon(0x3a2e24);
  const hair = toon(0x2a2321);
  const hairLight = toon(0x3e312c);
  const sandal = toon(0x4a3829);
  const tabi = toon(0xf0e6d8);
  const haori = toon(0x3a4a5a);
  const woven = MAT.coir();
  const strap = MAT.rope();
  const wood = MAT.woodDark();
  const gourd = toon(0x8b6a3f);

  const { texture: faceTex, updateExpression } = createAnimeFaceTexture('male', 'neutral', '#f2c4a0');
  const faceMat = new THREE.MeshToonMaterial({ map: faceTex });

  // Tunic body (first child must stay the spec tunic cylinder).
  const torso = new THREE.Group();
  torso.position.y = 1.2;
  add(torso, taperedCylinder(0.28, 0.24, 0.5, 10), cream, 0, -0.18);
  // Layered haori / short jacket over the tunic.
  add(torso, taperedCylinder(0.3, 0.26, 0.44, 10), haori, 0, -0.12);
  add(torso, box(0.2, 0.44, 0.03), inner, 0, 0.02, 0.25);
  collarPanel(torso, cream, -0.08, 0.14, 0.27, 0.5, 0.07, 0.3);
  collarPanel(torso, cream, 0.08, 0.14, 0.28, -0.5, 0.07, 0.3);
  add(torso, taperedCylinder(0.255, 0.255, 0.16, 10), sash, 0, -0.22);
  add(torso, box(0.15, 0.3, 0.05), sash, -0.16, -0.36, 0.2, 0, 0, 0.08);
  add(torso, box(0.11, 0.26, 0.05), sash, -0.07, -0.38, 0.2, 0, 0, -0.12);
  for (const [py, pz] of [[-0.30, 0.238], [-0.38, 0.238], [-0.45, 0.238]] as const) {
    add(torso, blob(0.035, 0.55, 6), sashPattern, -0.16, py, pz, 0, 0, 0.5);
  }
  add(torso, box(0.13, 0.26, 0.05), creamShade, 0, -0.03, 0.27);

  // Traveler accessory: satchel/backpack on the back.
  const pack = new THREE.Group();
  pack.position.set(0, -0.1, -0.3);
  add(pack, box(0.22, 0.18, 0.12), woven, 0, 0, 0, 0, 0, 0.05);
  add(pack, box(0.22, 0.09, 0.13), woven, 0, 0.1, -0.01, 0, 0, 0.05);
  add(pack, box(0.2, 0.02, 0.11), wood, 0, 0.15, -0.01);
  add(pack, taperedCylinder(0.018, 0.018, 0.22, 6), strap, 0.16, 0.2, -0.1, 1.0, 0, 0.35);
  add(pack, taperedCylinder(0.018, 0.018, 0.22, 6), strap, -0.16, 0.2, -0.1, 1.0, 0, -0.35);
  torso.add(pack);
  // Water gourd hanging at the sash.
  add(torso, blob(0.06, 0.9, 7), gourd, 0.2, -0.34, 0.22);
  add(torso, taperedCylinder(0.015, 0.015, 0.08, 5), wood, 0.2, -0.28, 0.22);

  root.add(torso);

  // Neck.
  add(torso, taperedCylinder(0.095, 0.105, 0.44, 8), skin, 0, 0.05);

  // Head.
  const head = new THREE.Group();
  head.position.y = 0.62;
  head.scale.setScalar(0.7);
  add(head, blob(0.275, 1, 12), skin);
  const face = new THREE.Mesh(createFaceCap(0.281), faceMat);
  face.name = 'face';
  head.add(face);
  add(head, blob(0.29, 0.78, 12), hair, 0, 0.11, -0.04);
  add(head, blob(0.2, 0.9, 10), hair, 0, -0.02, -0.14);
  const waveSpots = [
    { x: -0.19, y: 0.18, z: 0.18, rz: 0.55 },
    { x: -0.1, y: 0.23, z: 0.21, rz: 0.28 },
    { x: 0.0, y: 0.26, z: 0.22, rz: 0 },
    { x: 0.1, y: 0.23, z: 0.21, rz: -0.28 },
    { x: 0.19, y: 0.18, z: 0.18, rz: -0.55 },
  ];
  for (let i = 0; i < waveSpots.length; i++) {
    const w = waveSpots[i]!;
    const lock = add(head, blob(0.085, 0.72, 7), i % 2 === 0 ? hair : hairLight, w.x, w.y, w.z);
    lock.rotation.z = w.rz;
  }
  const spikes = [
    { x: -0.15, y: 0.30, rz: 0.28 },
    { x: -0.05, y: 0.33, rz: 0.12 },
    { x: 0.06, y: 0.33, rz: -0.14 },
    { x: 0.16, y: 0.29, rz: -0.28 },
  ];
  for (const s of spikes) {
    add(head, taperedCylinder(0.055, 0.012, 0.1, 5), hair, s.x, s.y, 0.02, 0, 0, s.rz);
  }
  add(head, taperedCylinder(0.06, 0.03, 0.24, 6), hair, -0.24, -0.24, 0.11, 0, 0, 0.1);
  add(head, taperedCylinder(0.06, 0.03, 0.24, 6), hair, 0.24, -0.24, 0.11, 0, 0, -0.1);
  // Side locks.
  add(head, taperedCylinder(0.05, 0.025, 0.3, 6), hair, -0.24, -0.28, 0.1, 0, 0, 0.12);
  add(head, taperedCylinder(0.05, 0.025, 0.3, 6), hair, 0.24, -0.28, 0.1, 0, 0, -0.12);
  const hairExtraGroup = new THREE.Group();
  hairExtraGroup.position.set(0, 0.1, -0.05);
  add(hairExtraGroup, blob(0.12, 0.7, 8), hair, 0, 0, -0.12);
  head.add(hairExtraGroup);
  const hairExtra: THREE.Object3D = hairExtraGroup;
  torso.add(head);

  // Arms: short sleeves, bare forearms, hands.
  const armL = new THREE.Group();
  armL.position.set(-0.32, 0.27, 0);
  add(armL, taperedCylinder(0.145, 0.115, 0.26, 8), cream, 0, -0.26);
  // Cuff.
  add(armL, taperedCylinder(0.12, 0.1, 0.04, 8), creamShade, 0, -0.24, 0);
  add(armL, taperedCylinder(0.075, 0.06, 0.3, 7), skin, 0, -0.52);
  add(armL, blob(0.06, 1, 7), skin, 0, -0.58);
  torso.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.32, 0.27, 0);
  add(armR, taperedCylinder(0.145, 0.115, 0.26, 8), cream, 0, -0.26);
  add(armR, taperedCylinder(0.12, 0.1, 0.04, 8), creamShade, 0, -0.24, 0);
  add(armR, taperedCylinder(0.075, 0.06, 0.3, 7), skin, 0, -0.52);
  add(armR, blob(0.06, 1, 7), skin, 0, -0.58);
  torso.add(armR);

  // Cropped trousers, calves and sandals.
  const legL = new THREE.Group();
  legL.position.set(-0.15, 0.82, 0);
  legL.name = 'legL';
  add(legL, taperedCylinder(0.17, 0.13, 0.5, 8), pants, 0, -0.5);
  add(legL, taperedCylinder(0.135, 0.12, 0.04, 8), pantsDark, 0, -0.48, 0);
  add(legL, taperedCylinder(0.075, 0.055, 0.34, 7), skin, 0, -0.80);
  add(legL, box(0.1, 0.06, 0.12), tabi, 0, -0.78, 0.02);
  add(legL, box(0.13, 0.035, 0.23), sandal, 0, -0.82, 0.04);
  add(legL, box(0.135, 0.018, 0.05), sandal, 0, -0.78, 0.09);
  add(legL, box(0.135, 0.018, 0.05), sandal, 0, -0.775, 0.09, 0, 0.6, 0);
  root.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.15, 0.82, 0);
  legR.name = 'legR';
  add(legR, taperedCylinder(0.17, 0.13, 0.5, 8), pants, 0, -0.5);
  add(legR, taperedCylinder(0.135, 0.12, 0.04, 8), pantsDark, 0, -0.48, 0);
  add(legR, taperedCylinder(0.075, 0.055, 0.34, 7), skin, 0, -0.80);
  add(legR, box(0.1, 0.06, 0.12), tabi, 0, -0.78, 0.02);
  add(legR, box(0.13, 0.035, 0.23), sandal, 0, -0.82, 0.04);
  add(legR, box(0.135, 0.018, 0.05), sandal, 0, -0.78, 0.09);
  add(legR, box(0.135, 0.018, 0.05), sandal, 0, -0.775, 0.09, 0, -0.6, 0);
  root.add(legR);

  return { root, head, torso, armL, armR, legL, legR, hairExtra, faceMaterial: faceMat, setExpression: updateExpression };
}
