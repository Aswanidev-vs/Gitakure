import * as THREE from 'three';
import { box, taperedCylinder, blob } from '@/game/procedural/geometry';
import { TOON_GRADIENT_MAP, MAT } from '@/game/procedural/materials';
import { mergeRigPivots } from './mergeRigMeshes';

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

/**
 * One vertex-coloured toon material per rig, shared by every fold strip on
 * that character. The hue lives in the geometry's `color` attribute (see
 * `shaded`), so alternating light/dark cloth panels cost no extra materials.
 */
function foldMaterial(): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_GRADIENT_MAP });
}

/**
 * Bake an alternating-shade cloth gradient into a geometry's `color`
 * attribute: darker at the hem, lighter at the top, with stepped bands along
 * the height so flat panels read as folded fabric at shoulder-camera range.
 */
function shaded(
  geometry: THREE.BufferGeometry,
  hex: number,
  opts: { top?: number; bottom?: number; bands?: number } = {},
): THREE.BufferGeometry {
  const topShade = opts.top ?? 1.0;
  const bottomShade = opts.bottom ?? 0.7;
  const bands = opts.bands ?? 4;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  const span = Math.max(0.0001, bb.max.y - bb.min.y);
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  const base = new THREE.Color(hex);
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((position.getY(i) - bb.min.y) / span, 0, 1);
    const band = Math.floor(t * bands) % 2 === 0 ? 1 : 0.85;
    const shade = THREE.MathUtils.clamp((bottomShade + (topShade - bottomShade) * t) * band, 0, 1);
    colors[i * 3] = base.r * shade;
    colors[i * 3 + 1] = base.g * shade;
    colors[i * 3 + 2] = base.b * shade;
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Add a vertex-shaded cloth panel (see `shaded`) under a parent group. */
function fold(
  parent: THREE.Object3D,
  material: THREE.Material,
  geometry: THREE.BufferGeometry,
  hex: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  return add(parent, shaded(geometry, hex), material, x, y, z, rx, ry, rz);
}

/**
 * A ring of thin pleat strips hugging a cone (skirt, trousers): each strip
 * stands at the cone's base radius and tilts its top inward by `tilt`, so it
 * follows the flare instead of floating off it. Alternate the two hexes for
 * a light/shadow pleat rhythm.
 */
function radialPleats(
  parent: THREE.Object3D,
  material: THREE.Material,
  hexA: number,
  hexB: number,
  count: number,
  radius: number,
  y: number,
  height: number,
  width: number,
  tilt: number,
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const g = new THREE.Group();
    g.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
    g.rotation.y = a;
    parent.add(g);
    fold(g, material, box(width, height, 0.014), i % 2 === 0 ? hexA : hexB, 0, 0, 0, -tilt, 0, 0);
  }
}

/**
 * A tapered hair lock with the thick end at the top and the tip at the
 * bottom (`y` is the tip). The generic taperedCylinder grows upward from
 * its position, so locks are placed by their tip and hang to `y + len`.
 */
function hairLock(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  yTip: number,
  z: number,
  len: number,
  rTop: number,
  tiltX = 0,
  tiltZ = 0,
): THREE.Mesh {
  return add(parent, taperedCylinder(0.012, rTop, len, 6), material, x, yTip, z, tiltX, 0, tiltZ);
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
  // 1024px backing store drawn in 256-unit logical space (scale 4): at the
  // 6.8 m shoulder camera the face fills a few hundred screen pixels, so the
  // extra resolution is what keeps lashes and blush lines crisp up close.
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(4, 4);

  function draw(expr: CharacterExpression) {
    ctx.clearRect(0, 0, 256, 256);

    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, 256, 256);

    const jaw = ctx.createLinearGradient(0, 150, 0, 256);
    jaw.addColorStop(0, 'rgba(150,88,56,0)');
    jaw.addColorStop(1, 'rgba(150,88,56,0.22)');
    ctx.fillStyle = jaw;
    ctx.fillRect(16, 150, 224, 106);

    // Soft shadow cast by the fringe along the hairline.
    const bangShadow = ctx.createLinearGradient(0, 0, 0, 64);
    bangShadow.addColorStop(0, 'rgba(120,72,50,0.20)');
    bangShadow.addColorStop(1, 'rgba(120,72,50,0)');
    ctx.fillStyle = bangShadow;
    ctx.fillRect(0, 0, 256, 64);

    // Gentle cheek light so the cap does not shade as one flat wash.
    for (const bx of [74, 182]) {
      const cheekLight = ctx.createRadialGradient(bx, 126, 2, bx, 126, 28);
      cheekLight.addColorStop(0, 'rgba(255,244,230,0.14)');
      cheekLight.addColorStop(1, 'rgba(255,244,230,0)');
      ctx.fillStyle = cheekLight;
      ctx.fillRect(bx - 30, 98, 60, 56);
    }

    const blushAlpha = gender === 'female' ? 0.4 : 0.35;
    const blushRGB = gender === 'female' ? '236,120,136' : '234,168,136';
    for (const bx of [60, 196]) {
      const blush = ctx.createRadialGradient(bx, 150, 2, bx, 150, 30);
      blush.addColorStop(0, `rgba(${blushRGB},${blushAlpha})`);
      blush.addColorStop(1, `rgba(${blushRGB},0)`);
      ctx.fillStyle = blush;
      ctx.fillRect(bx - 34, 118, 68, 64);
    }
    // Fine hatch lines inside the blush — the hand-drawn anime cue that
    // survives the jump to a large on-screen face.
    if (gender === 'female') {
      ctx.strokeStyle = 'rgba(214,96,116,0.35)';
      ctx.lineWidth = 2;
      for (const bx of [60, 196]) {
        for (const off of [-8, 0, 8]) {
          ctx.beginPath();
          ctx.moveTo(bx + off - 6, 146);
          ctx.lineTo(bx + off + 6, 158);
          ctx.stroke();
        }
      }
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
        // Outer lash flick on the closed happy eye.
        const dir = cx < 128 ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + dir * 19, 114);
        ctx.lineTo(cx + dir * 29, 108);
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
        // Outer-corner lash flick.
        const dir = cx < 128 ? -1 : 1;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx + dir * 20, 108);
        ctx.lineTo(cx + dir * 30, 101);
        ctx.stroke();

        const iris = ctx.createLinearGradient(0, 104, 0, 142);
        iris.addColorStop(0, '#2c1f1c');
        iris.addColorStop(0.55, '#6a4632');
        iris.addColorStop(1, '#b07a4c');
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.ellipse(cx + shift, 126, 15, 18, 0, 0, Math.PI * 2);
        ctx.fill();

        // Warm crescent catching light at the bottom of the iris.
        ctx.fillStyle = 'rgba(255,220,180,0.45)';
        ctx.beginPath();
        ctx.ellipse(cx + shift, 138, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#151011';
        ctx.beginPath();
        ctx.arc(cx + shift, 127, 6.8, 0, Math.PI * 2);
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
    // Nostril shadow curves under the nose bridge.
    ctx.strokeStyle = 'rgba(140,80,58,0.5)';
    ctx.lineWidth = 2;
    for (const nx of [121, 135]) {
      ctx.beginPath();
      ctx.arc(nx, 158, 4, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    // Small mole / beauty mark — a close-up focal detail.
    ctx.fillStyle = gender === 'female' ? 'rgba(90,50,40,0.8)' : 'rgba(90,58,44,0.6)';
    ctx.beginPath();
    ctx.arc(gender === 'female' ? 172 : 150, gender === 'female' ? 168 : 166, gender === 'female' ? 2.2 : 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#a95850';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (expr === 'happy' || expr === 'smile') {
      ctx.arc(128, 174, 16, 0.16, Math.PI - 0.16);
      ctx.fillStyle = '#c86067';
      ctx.fill();
      ctx.stroke();
      // Lower-lip highlight under the smile.
      ctx.strokeStyle = 'rgba(255,190,170,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(128, 186, 10, Math.PI * 0.35, Math.PI * 0.65);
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
  // The face cap is often viewed at a glancing angle from the shoulder cam.
  texture.anisotropy = 4;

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
  const foldMat = foldMaterial();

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
  // Alternating-shade fold strips down the haori front and back. The haori
  // flares upward (0.245 hem → 0.29 shoulders), so front strips tilt their
  // tops outward (+x rotation) and back strips inward, hugging the cone.
  for (const sx of [-1, 1]) {
    fold(torso, foldMat, box(0.03, 0.3, 0.014), 0x546f51, sx * 0.11, -0.09, 0.232, 0.11, 0, sx * -0.06);
    fold(torso, foldMat, box(0.026, 0.28, 0.014), 0x6d8a68, sx * 0.175, -0.08, 0.195, 0.11, sx * 0.3, sx * -0.1);
    fold(torso, foldMat, box(0.03, 0.3, 0.014), 0x546f51, sx * 0.11, -0.09, -0.232, -0.11, 0, sx * -0.06);
    fold(torso, foldMat, box(0.026, 0.28, 0.014), 0x4a6146, sx * 0.175, -0.08, -0.195, -0.11, sx * -0.3, sx * -0.1);
  }
  fold(torso, foldMat, box(0.028, 0.3, 0.014), 0x5f7a5a, 0, -0.09, -0.24, -0.11, 0, 0);
  collarPanel(torso, cream, -0.052, 0.16, 0.232, 0.62, 0.055, 0.2);
  collarPanel(torso, cream, 0.052, 0.16, 0.24, -0.62, 0.055, 0.2);
  // Collar cross-over depth: a shaded under-panel sits just behind each
  // cream collar, and a smaller juban edge layers over the V at the neck.
  fold(torso, foldMat, box(0.062, 0.22, 0.012), 0xcbb28e, -0.056, 0.13, 0.226, 0, 0, 0.62);
  fold(torso, foldMat, box(0.062, 0.22, 0.012), 0xcbb28e, 0.056, 0.13, 0.234, 0, 0, -0.62);
  fold(torso, foldMat, box(0.04, 0.13, 0.012), 0xfaf0dc, -0.032, 0.15, 0.248, 0, 0, 0.55);
  fold(torso, foldMat, box(0.04, 0.13, 0.012), 0xfaf0dc, 0.032, 0.15, 0.256, 0, 0, -0.55);
  add(torso, taperedCylinder(0.245, 0.245, 0.17, 10), obi, 0, -0.2);
  // A compact obi knot with ribbon loops and short tails.
  add(torso, blob(0.055, 0.7, 7), obi, -0.07, -0.115, -0.26);
  add(torso, blob(0.055, 0.7, 7), obi, 0.07, -0.115, -0.26);
  add(torso, blob(0.048, 0.9, 7), redDark, 0, -0.14, -0.28);
  add(torso, blob(0.05, 0.75, 6), obiLight, -0.07, -0.115, -0.29);
  add(torso, blob(0.05, 0.75, 6), obiLight, 0.07, -0.115, -0.29);
  add(torso, box(0.035, 0.14, 0.03), obi, -0.045, -0.25, -0.25, 0, 0, 0.14);
  add(torso, box(0.035, 0.14, 0.03), obi, 0.045, -0.25, -0.25, 0, 0, -0.14);
  // Deepened knot: bright centre over the loops, woven vertical stripes
  // across the obi back, and longer ribbon tails that clear the skirt cone
  // (r ≈ 0.27 at that height) by hanging at z ≈ -0.30.
  add(torso, blob(0.05, 0.8, 7), obiLight, 0, -0.13, -0.29);
  for (const [wx, hex] of [[-0.06, 0x6c6c4a], [0, 0x4f4f38], [0.06, 0x6c6c4a]] as const) {
    fold(torso, foldMat, box(0.024, 0.15, 0.012), hex, wx, -0.28, -0.246, 0, wx * -3.2, 0);
  }
  for (const sx of [-1, 1]) {
    fold(torso, foldMat, box(0.04, 0.2, 0.016), 0x5b5b3f, sx * 0.055, -0.3, -0.3, 0.18, 0, sx * -0.1);
    fold(torso, foldMat, box(0.042, 0.045, 0.018), 0x6c6c4a, sx * 0.055, -0.3, -0.3, 0.18, 0, sx * -0.1);
  }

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
  // Full ring of alternating pleats following the skirt cone (r 0.41 at the
  // hem → 0.22 at the waist over 0.68 m, tilt ≈ 0.29 rad), so the back and
  // sides carry the same fold rhythm as the front panels above.
  radialPleats(torso, foldMat, 0xa53444, 0x7a2130, 12, 0.414, -0.79, 0.56, 0.03, 0.29);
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
  // Flap face with crossed woven straps, brass buckle, side pocket, base
  // band, and a paper scroll riding on top — the satchel is a hero element
  // from the behind-the-shoulder camera, so it gets close-up structure.
  fold(satchel, foldMat, box(0.19, 0.1, 0.016), 0xa8895c, -0.1, 0.02, -0.068, 0, 0, 0.06);
  fold(satchel, foldMat, box(0.17, 0.024, 0.012), 0x8a6a44, -0.1, 0.055, -0.078, 0, 0, 0.55);
  fold(satchel, foldMat, box(0.17, 0.024, 0.012), 0x8a6a44, -0.1, 0.055, -0.078, 0, 0, -0.49);
  add(satchel, box(0.038, 0.03, 0.014), gold, -0.1, 0.04, -0.084);
  fold(satchel, foldMat, box(0.055, 0.09, 0.09), 0xb08d5a, 0.005, -0.02, -0.01, 0, 0, 0.06);
  fold(satchel, foldMat, box(0.205, 0.03, 0.128), 0x9a7a4e, -0.1, -0.02, -0.002, 0, 0, 0.06);
  fold(satchel, foldMat, taperedCylinder(0.021, 0.021, 0.2, 6), 0xe8dcc0, -0.02, 0.08, -0.03);
  add(satchel, blob(0.027, 0.6, 6), wood, -0.02, 0.285, -0.03);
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

  // Layered back-hair panels: tapered locks whose tips emerge below the
  // hair mass and fall over the nape, with thinner highlight strands laid
  // over them. Placed by tip (see hairLock) so the taper points down.
  for (const bx of [-0.13, 0, 0.13]) {
    hairLock(head, hair, bx, -0.5, bx === 0 ? -0.22 : -0.19, 0.48, 0.058, -0.06, bx > 0 ? -0.07 : bx < 0 ? 0.07 : 0);
  }
  for (const bx of [-0.065, 0.065]) {
    hairLock(head, hairLight, bx, -0.42, -0.235, 0.4, 0.032, -0.06, bx > 0 ? -0.04 : 0.04);
  }
  // Fringe strand tips hanging between the bangs, in front of the forehead.
  for (const fx of [-0.12, 0, 0.12]) {
    hairLock(head, hairLight, fx, -0.04, 0.25, 0.2, 0.03, -0.05, fx > 0 ? -0.05 : fx < 0 ? 0.05 : 0);
  }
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
  // Layered inner cuff peeking below the sleeve hem, plus fold strips that
  // follow the sleeve flare (top tilts inward as the cone narrows upward).
  add(armL, taperedCylinder(0.108, 0.1, 0.045, 8), redDark, 0, -0.345);
  fold(armL, foldMat, box(0.035, 0.18, 0.014), 0x8f2f3e, -0.045, -0.3, 0.108, -0.12, 0, 0.05);
  fold(armL, foldMat, box(0.03, 0.15, 0.014), 0xb23c4c, 0.05, -0.29, 0.1, -0.12, 0, -0.04);
  add(armL, blob(0.055, 1, 7), skin, 0, -0.36);
  blossom(armL, pink, cream, -0.04, -0.24, 0.075, 0.55);
  blossom(armL, pink, cream, 0.05, -0.19, 0.07, 0.42);
  torso.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.285, 0.22, 0);
  add(armR, taperedCylinder(0.115, 0.075, 0.32, 8), red, 0, -0.32);
  add(armR, taperedCylinder(0.118, 0.09, 0.03, 8), redDark, 0, -0.32);
  add(armR, taperedCylinder(0.122, 0.1, 0.04, 8), cream, 0, -0.3, 0);
  add(armR, taperedCylinder(0.108, 0.1, 0.045, 8), redDark, 0, -0.345);
  fold(armR, foldMat, box(0.035, 0.18, 0.014), 0x8f2f3e, -0.045, -0.3, 0.108, -0.12, 0, 0.05);
  fold(armR, foldMat, box(0.03, 0.15, 0.014), 0xb23c4c, 0.05, -0.29, 0.1, -0.12, 0, -0.04);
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
  // Tabi toe-split line, lighter sole top, strap knot and a centre geta tooth.
  fold(legL, foldMat, box(0.012, 0.04, 0.012), 0xb9a888, 0, -0.53, 0.075);
  fold(legL, foldMat, box(0.12, 0.014, 0.21), 0x6e4f36, 0, -0.545, 0.04);
  add(legL, blob(0.02, 0.7, 6), redDark, 0, -0.515, 0.1);
  // Geta teeth.
  add(legL, box(0.03, 0.025, 0.03), sandal, -0.035, -0.6, 0.04);
  add(legL, box(0.03, 0.025, 0.03), sandal, 0, -0.6, 0.04);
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
  fold(legR, foldMat, box(0.012, 0.04, 0.012), 0xb9a888, 0, -0.53, 0.075);
  fold(legR, foldMat, box(0.12, 0.014, 0.21), 0x6e4f36, 0, -0.545, 0.04);
  add(legR, blob(0.02, 0.7, 6), redDark, 0, -0.515, 0.1);
  add(legR, box(0.03, 0.025, 0.03), sandal, -0.035, -0.6, 0.04);
  add(legR, box(0.03, 0.025, 0.03), sandal, 0, -0.6, 0.04);
  add(legR, box(0.03, 0.025, 0.03), sandal, 0.035, -0.6, 0.04);
  root.add(legR);

  // Collapse static cloth/hair/accessory meshes within each rig pivot (torso,
  // head, arms, legs, satchel, ponytail) into one mesh per material. Pivots and
  // the first tunic child stay intact for animation and rig contracts.
  mergeRigPivots([torso, head, armL, armR, legL, legR, hairExtra], {
    keepFirstMesh: (g) => g === torso,
  });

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
  const foldMat = foldMaterial();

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
  // Collar cross-over depth: shaded under-panels peeking past the cream
  // collars, with a lighter inner edge layered over the V.
  fold(torso, foldMat, box(0.078, 0.32, 0.012), 0xbfae90, -0.085, 0.13, 0.266, 0, 0, 0.5);
  fold(torso, foldMat, box(0.078, 0.32, 0.012), 0xbfae90, 0.085, 0.13, 0.275, 0, 0, -0.5);
  fold(torso, foldMat, box(0.055, 0.17, 0.012), 0xf2e3c2, -0.04, 0.16, 0.285, 0, 0, 0.5);
  fold(torso, foldMat, box(0.055, 0.17, 0.012), 0xf2e3c2, 0.04, 0.16, 0.294, 0, 0, -0.5);
  add(torso, taperedCylinder(0.255, 0.255, 0.16, 10), sash, 0, -0.22);
  add(torso, box(0.15, 0.3, 0.05), sash, -0.16, -0.36, 0.2, 0, 0, 0.08);
  add(torso, box(0.11, 0.26, 0.05), sash, -0.07, -0.38, 0.2, 0, 0, -0.12);
  for (const [py, pz] of [[-0.30, 0.238], [-0.38, 0.238], [-0.45, 0.238]] as const) {
    add(torso, blob(0.035, 0.55, 6), sashPattern, -0.16, py, pz, 0, 0, 0.5);
  }
  // Sash knot where the tails emerge, woven stripes across both tails, and
  // a longer third tail with a darker tip band hanging below the tunic hem.
  add(torso, blob(0.045, 0.8, 7), sashPattern, -0.14, -0.16, 0.24);
  fold(torso, foldMat, box(0.16, 0.028, 0.012), 0x9a6f3e, -0.155, -0.3, 0.232, 0, 0, 0.08);
  fold(torso, foldMat, box(0.12, 0.028, 0.012), 0x9a6f3e, -0.07, -0.32, 0.232, 0, 0, -0.12);
  fold(torso, foldMat, box(0.085, 0.22, 0.02), 0xc9985f, -0.115, -0.44, 0.225, -0.05, 0, 0.06);
  fold(torso, foldMat, box(0.087, 0.04, 0.022), 0x9a6f3e, -0.115, -0.44, 0.225, -0.05, 0, 0.06);
  // Alternating fold strips on the haori: front pair following the inward
  // upward taper, back trio centred where the shoulder camera looks.
  for (const sx of [-1, 1]) {
    fold(torso, foldMat, box(0.03, 0.3, 0.014), 0x46586a, sx * 0.17, -0.1, 0.25, -0.16, sx * 0.25, sx * -0.05);
    fold(torso, foldMat, box(0.028, 0.3, 0.014), 0x2f3d4c, sx * 0.11, -0.1, -0.282, 0.16, sx * -0.25, sx * -0.05);
  }
  fold(torso, foldMat, box(0.03, 0.3, 0.014), 0x46586a, 0, -0.1, -0.302, 0.16, 0, 0);
  add(torso, box(0.13, 0.26, 0.05), creamShade, 0, -0.03, 0.27);

  // Traveler accessory: satchel/backpack on the back.
  const pack = new THREE.Group();
  pack.position.set(0, -0.1, -0.3);
  add(pack, box(0.22, 0.18, 0.12), woven, 0, 0, 0, 0, 0, 0.05);
  add(pack, box(0.22, 0.09, 0.13), woven, 0, 0.1, -0.01, 0, 0, 0.05);
  add(pack, box(0.2, 0.02, 0.11), wood, 0, 0.15, -0.01);
  add(pack, taperedCylinder(0.018, 0.018, 0.22, 6), strap, 0.16, 0.2, -0.1, 1.0, 0, 0.35);
  add(pack, taperedCylinder(0.018, 0.018, 0.22, 6), strap, -0.16, 0.2, -0.1, 1.0, 0, -0.35);
  // Flap face with crossed straps and buckle, side pocket, base band and a
  // rolled scroll strapped across the top with wooden end caps.
  fold(pack, foldMat, box(0.21, 0.11, 0.016), 0xa8895c, 0, 0.03, -0.068, 0, 0, 0.05);
  fold(pack, foldMat, box(0.2, 0.026, 0.012), 0x8a6a44, 0, 0.06, -0.08, 0, 0, 0.5);
  fold(pack, foldMat, box(0.2, 0.026, 0.012), 0x8a6a44, 0, 0.06, -0.08, 0, 0, -0.4);
  add(pack, box(0.04, 0.032, 0.014), wood, 0, 0.05, -0.086);
  fold(pack, foldMat, box(0.06, 0.1, 0.1), 0xb08d5a, 0.125, -0.01, 0, 0, 0, 0.05);
  fold(pack, foldMat, box(0.225, 0.03, 0.128), 0x9a7a4e, 0, 0, -0.002, 0, 0, 0.05);
  fold(pack, foldMat, taperedCylinder(0.022, 0.022, 0.24, 6), 0xe8dcc0, 0.12, 0.2, 0.01, 0, 0, Math.PI / 2);
  const capL = add(pack, blob(0.026, 1, 6), wood, -0.12, 0.2, 0.01);
  capL.scale.set(0.6, 1, 1);
  const capR = add(pack, blob(0.026, 1, 6), wood, 0.12, 0.2, 0.01);
  capR.scale.set(0.6, 1, 1);
  torso.add(pack);
  // Water gourd hanging at the sash, with a highlight lobe and neck band.
  add(torso, blob(0.06, 0.9, 7), gourd, 0.2, -0.34, 0.22);
  add(torso, taperedCylinder(0.015, 0.015, 0.08, 5), wood, 0.2, -0.28, 0.22);
  fold(torso, foldMat, blob(0.028, 0.9, 6), 0xa98754, 0.185, -0.33, 0.265);
  add(torso, taperedCylinder(0.058, 0.058, 0.022, 7), sashPattern, 0.2, -0.365, 0.22);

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
  // Layered nape panels (tips below the back hair mass) and fringe strand
  // tips hanging in front of the forehead waves.
  for (const bx of [-0.1, 0, 0.1]) {
    hairLock(head, hair, bx, -0.34, bx === 0 ? -0.19 : -0.16, 0.3, 0.05, -0.05, bx > 0 ? -0.05 : bx < 0 ? 0.05 : 0);
  }
  for (const fx of [-0.12, 0, 0.12]) {
    hairLock(head, hairLight, fx, -0.03, 0.245, 0.18, 0.028, -0.04, fx > 0 ? -0.05 : fx < 0 ? 0.05 : 0);
  }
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
  // Layered cuff band proud of the sleeve hem, plus front fold strips
  // following the sleeve taper upward.
  add(armL, taperedCylinder(0.152, 0.138, 0.05, 8), creamShade, 0, -0.275);
  fold(armL, foldMat, box(0.032, 0.17, 0.014), 0xdcc69e, -0.05, -0.25, 0.135, -0.16, 0, 0.04);
  fold(armL, foldMat, box(0.028, 0.15, 0.014), 0xe8d6b2, 0.055, -0.24, 0.128, -0.16, 0, -0.03);
  add(armL, taperedCylinder(0.075, 0.06, 0.3, 7), skin, 0, -0.52);
  add(armL, blob(0.06, 1, 7), skin, 0, -0.58);
  torso.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.32, 0.27, 0);
  add(armR, taperedCylinder(0.145, 0.115, 0.26, 8), cream, 0, -0.26);
  add(armR, taperedCylinder(0.12, 0.1, 0.04, 8), creamShade, 0, -0.24, 0);
  add(armR, taperedCylinder(0.152, 0.138, 0.05, 8), creamShade, 0, -0.275);
  fold(armR, foldMat, box(0.032, 0.17, 0.014), 0xdcc69e, -0.05, -0.25, 0.135, -0.16, 0, 0.04);
  fold(armR, foldMat, box(0.028, 0.15, 0.014), 0xe8d6b2, 0.055, -0.24, 0.128, -0.16, 0, -0.03);
  add(armR, taperedCylinder(0.075, 0.06, 0.3, 7), skin, 0, -0.52);
  add(armR, blob(0.06, 1, 7), skin, 0, -0.58);
  torso.add(armR);

  // Cropped trousers, calves and sandals.
  const legL = new THREE.Group();
  legL.position.set(-0.15, 0.82, 0);
  legL.name = 'legL';
  add(legL, taperedCylinder(0.17, 0.13, 0.5, 8), pants, 0, -0.5);
  add(legL, taperedCylinder(0.135, 0.12, 0.04, 8), pantsDark, 0, -0.48, 0);
  // Trouser fold strips: front pair and an outer-side strip, each tilting
  // inward as the thigh cone narrows upward.
  fold(legL, foldMat, box(0.026, 0.36, 0.014), 0x5d4a38, -0.06, -0.46, 0.155, -0.09, 0, 0.03);
  fold(legL, foldMat, box(0.026, 0.36, 0.014), 0x3a2e24, 0.06, -0.46, 0.155, -0.09, 0, -0.03);
  fold(legL, foldMat, box(0.014, 0.36, 0.03), 0x5d4a38, -0.163, -0.46, 0, 0, 0, -0.09);
  add(legL, taperedCylinder(0.075, 0.055, 0.34, 7), skin, 0, -0.80);
  add(legL, box(0.1, 0.06, 0.12), tabi, 0, -0.78, 0.02);
  add(legL, box(0.13, 0.035, 0.23), sandal, 0, -0.82, 0.04);
  add(legL, box(0.135, 0.018, 0.05), sandal, 0, -0.78, 0.09);
  add(legL, box(0.135, 0.018, 0.05), sandal, 0, -0.775, 0.09, 0, 0.6, 0);
  // Tabi toe-split line, lighter sole top and strap knot.
  fold(legL, foldMat, box(0.012, 0.035, 0.012), 0xcbb99c, 0, -0.79, 0.078);
  fold(legL, foldMat, box(0.13, 0.014, 0.22), 0x5d4630, 0, -0.785, 0.04);
  add(legL, blob(0.018, 0.7, 6), sashPattern, 0, -0.755, 0.1);
  root.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.15, 0.82, 0);
  legR.name = 'legR';
  add(legR, taperedCylinder(0.17, 0.13, 0.5, 8), pants, 0, -0.5);
  add(legR, taperedCylinder(0.135, 0.12, 0.04, 8), pantsDark, 0, -0.48, 0);
  fold(legR, foldMat, box(0.026, 0.36, 0.014), 0x5d4a38, -0.06, -0.46, 0.155, -0.09, 0, 0.03);
  fold(legR, foldMat, box(0.026, 0.36, 0.014), 0x3a2e24, 0.06, -0.46, 0.155, -0.09, 0, -0.03);
  fold(legR, foldMat, box(0.014, 0.36, 0.03), 0x5d4a38, 0.163, -0.46, 0, 0, 0, 0.09);
  add(legR, taperedCylinder(0.075, 0.055, 0.34, 7), skin, 0, -0.80);
  add(legR, box(0.1, 0.06, 0.12), tabi, 0, -0.78, 0.02);
  add(legR, box(0.13, 0.035, 0.23), sandal, 0, -0.82, 0.04);
  add(legR, box(0.135, 0.018, 0.05), sandal, 0, -0.78, 0.09);
  add(legR, box(0.135, 0.018, 0.05), sandal, 0, -0.775, 0.09, 0, -0.6, 0);
  fold(legR, foldMat, box(0.012, 0.035, 0.012), 0xcbb99c, 0, -0.79, 0.078);
  fold(legR, foldMat, box(0.13, 0.014, 0.22), 0x5d4630, 0, -0.785, 0.04);
  add(legR, blob(0.018, 0.7, 6), sashPattern, 0, -0.755, 0.1);
  root.add(legR);

  // Collapse static cloth/hair/accessory meshes within each rig pivot (torso,
  // head, arms, legs, satchel, ponytail) into one mesh per material. Pivots and
  // the first tunic child stay intact for animation and rig contracts.
  mergeRigPivots([torso, head, armL, armR, legL, legR, hairExtra], {
    keepFirstMesh: (g) => g === torso,
  });

  return { root, head, torso, armL, armR, legL, legR, hairExtra, faceMaterial: faceMat, setExpression: updateExpression };
}
