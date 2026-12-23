import * as THREE from 'three';

/**
 * Procedural CanvasTexture synthesizer for tactile Kerala-Japanese surfaces.
 * Generates tileable albedo and bump maps offline at startup; safely returns
 * null in headless Node environments without a DOM.
 *
 * The albedo maps are neutral detail maps — seams, pits and grain at a value
 * near 1 — so the material colour is the hue the eye reads and one baked
 * texture can serve any number of §7 palette entries.
 */

export type SurfaceTextureKind =
  | 'laterite'
  | 'woodPlank'
  | 'roofTerracotta'
  | 'roofDark'
  | 'plaster'
  | 'stone'
  | 'shojiGlow'
  | 'grass'
  | 'dirtPath'
  | 'rock'
  | 'sand'
  | 'woodGrain'
  | 'leaf'
  | 'groundDetail';

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * World-aligned tiling for the shared ground detail pair. One UV unit spans a
 * 32 m wilderness chunk (the home terrain rewrites its UVs to the same grid),
 * and the texture repeats 8 times per chunk, i.e. one tile per ~4 m.
 *
 * The repeat stays at 8 even though the map is now 1024 px: 1024 px over a
 * 4 m tile is already 256 px/m (4x the old 256 px tile), so the grain is
 * crisp at the 6.8 m shoulder camera, while a 16x repeat would halve the
 * tiling period to 2 m and let the pebble/tuft clusters visibly repeat
 * across the frame.
 */
export const GROUND_DETAIL_UV_METERS = 32;
export const GROUND_DETAIL_REPEAT = 8;

// 128 px repeated two or three times per wall was visibly soft at the grazing
// angles the third-person camera uses; 256 quadruples the texel density.
const TEXTURE_SIZE = 256;
// Near-camera detail kinds (ground + the six surface detail maps) were the
// blurry ones at 256 px, so they bake at 512 px and the ground at 1024 px.
// The architectural maps stay at 256 px: walls and roofs sit further from
// the camera and keep startup/memory lean.
const DETAIL_SIZE = 512;
const GROUND_DETAIL_SIZE = 1024;
const MAX_ANISOTROPY = 16;

const cache = new Map<SurfaceTextureKind, TexturePair>();
let anisotropy = 1;

/**
 * Set the anisotropy applied to procedural surface textures. Called once the
 * renderer exists; textures already baked are updated in place, so this may be
 * called before or after the first material is built.
 */
export function setSurfaceAnisotropy(value: number): void {
  anisotropy = Math.max(1, Math.min(MAX_ANISOTROPY, Math.floor(value)));
  for (const pair of cache.values()) {
    pair.map.anisotropy = anisotropy;
    pair.bumpMap.anisotropy = anisotropy;
    pair.map.needsUpdate = true;
    pair.bumpMap.needsUpdate = true;
  }
}

function createCanvas(size = TEXTURE_SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function createPair(size = TEXTURE_SIZE): [HTMLCanvasElement, CanvasRenderingContext2D, HTMLCanvasElement, CanvasRenderingContext2D] | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  return [col[0], col[1], bmp[0], bmp[1]];
}

/**
 * Draw a high-resolution detail map in the original 256 px logical space:
 * the canvas CTM scales every path, gradient and line width by
 * `size / TEXTURE_SIZE`, so the painterly composition (feature sizes in
 * world terms, stroke counts, tile seams) is identical to the tuned 256 px
 * maps while rasterisation lands crisp at 512/1024 px. Returns the logical
 * size the builder should keep using for positions and `wrapDraw`.
 */
function detailSpace(
  size: number,
  cCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
): number {
  const s = size / TEXTURE_SIZE;
  if (s !== 1) {
    cCtx.setTransform(s, 0, 0, s, 0, 0);
    bCtx.setTransform(s, 0, 0, s, 0, 0);
  }
  return TEXTURE_SIZE;
}

/**
 * Draw a shape at (x, y) and repeat it across the tile borders when it sits
 * close enough to an edge to cross it, keeping every detail map seamless.
 */
function wrapDraw(size: number, x: number, y: number, radius: number, draw: (px: number, py: number) => void): void {
  const xs = [x];
  const ys = [y];
  if (x < radius) xs.push(x + size);
  else if (x > size - radius) xs.push(x - size);
  if (y < radius) ys.push(y + size);
  else if (y > size - radius) ys.push(y - size);
  for (const px of xs) for (const py of ys) draw(px, py);
}

function buildLaterite(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  cCtx.fillStyle = '#f2f2f2';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (size / 4);
    const y = r * rowH;
    // Mortar line
    cCtx.fillStyle = '#7d7d7d';
    cCtx.fillRect(0, y, size, 3);
    bCtx.fillStyle = '#222222';
    bCtx.fillRect(0, y, size, 3);

    for (let c = 0; c < 3; c++) {
      const x = (c * (size / 2) + offset) % size;
      // Offsetting courses read through value, not hue, so the laterite block
      // can be swapped for a paler wash without rebaking the map.
      cCtx.fillStyle = '#e4e4e4';
      cCtx.fillRect(x, y + 3, 3, rowH - 3);
      bCtx.fillStyle = '#262626';
      bCtx.fillRect(x, y, 3, rowH);
    }
  }

  // Porous ironstone pits characteristic of Kerala laterite
  for (let i = 0; i < 240; i++) {
    const px = hash(i * 3) * size;
    const py = hash(i * 3 + 1) * size;
    const pr = 1 + hash(i * 3 + 2) * 2.5;
    cCtx.fillStyle = i % 3 === 0 ? 'rgba(96, 96, 96, 0.5)' : 'rgba(255, 255, 255, 0.4)';
    cCtx.beginPath();
    cCtx.arc(px, py, pr, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = i % 3 === 0 ? '#303030' : '#a8a8a8';
    bCtx.beginPath();
    bCtx.arc(px, py, pr, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildWoodPlank(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  cCtx.fillStyle = '#f0f0f0';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  const planks = 4;
  const plankW = size / planks;
  for (let p = 0; p < planks; p++) {
    const x = p * plankW;
    const tone = (hash(p * 11) - 0.5) * 16;
    cCtx.fillStyle = `rgb(${240 + tone}, ${240 + tone}, ${240 + tone})`;
    cCtx.fillRect(x, 0, plankW - 2, size);

    // Plank seam
    cCtx.fillStyle = '#7a7a7a';
    cCtx.fillRect(x + plankW - 2, 0, 2, size);
    bCtx.fillStyle = '#252525';
    bCtx.fillRect(x + plankW - 2, 0, 2, size);

    // Subtle wood grain fibers
    for (let g = 0; g < 18; g++) {
      const gx = x + 3 + hash(p * 37 + g) * (plankW - 8);
      cCtx.fillStyle = g % 2 === 0 ? 'rgba(120, 120, 120, 0.32)' : 'rgba(255, 255, 255, 0.3)';
      cCtx.fillRect(gx, 0, 1.5, size);
    }
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildRoofTiles(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  cCtx.fillStyle = '#f0f0f0';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  const cols = 6;
  const rows = 5;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const shade = (hash(r * 19 + c * 7) - 0.5) * 16;
      cCtx.fillStyle = `rgb(${238 + shade}, ${238 + shade}, ${238 + shade})`;
      cCtx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

      // Ridge wave gradient for Mangalore clay / Kawara tile curvature
      const grad = bCtx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0, '#353535');
      grad.addColorStop(0.5, '#d5d5d5');
      grad.addColorStop(1, '#353535');
      bCtx.fillStyle = grad;
      bCtx.fillRect(x, y, cw, rh - 2);

      // Overlap shadow
      cCtx.fillStyle = 'rgba(90, 90, 90, 0.5)';
      cCtx.fillRect(x, y + rh - 4, cw, 4);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(x, y + rh - 3, cw, 3);
    }
  }

  return {
    map: finalizeTexture(cCanvas, 3, 2, true),
    bumpMap: finalizeTexture(bCanvas, 3, 2, false),
  };
}

function buildPlaster(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  cCtx.fillStyle = '#f4f4f4';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const px = hash(i * 5) * size;
    const py = hash(i * 5 + 1) * size;
    const r = 4 + hash(i * 5 + 2) * 10;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(196, 196, 196, 0.35)' : 'rgba(255, 255, 255, 0.4)';
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = i % 2 === 0 ? 'rgba(105,105,105,0.25)' : 'rgba(150,150,150,0.25)';
    bCtx.beginPath();
    bCtx.arc(px, py, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildStone(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  cCtx.fillStyle = '#f0f0f0';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 200; i++) {
    const px = hash(i * 7) * size;
    const py = hash(i * 7 + 1) * size;
    const r = 1.5 + hash(i * 7 + 2) * 4;
    if (i % 7 === 0) {
      // Subtle mossy patina, kept as a slight green tint under the stone colour.
      cCtx.fillStyle = 'rgba(190, 224, 176, 0.4)';
    } else {
      cCtx.fillStyle = i % 2 === 0 ? 'rgba(140, 140, 140, 0.4)' : 'rgba(255, 255, 255, 0.35)';
    }
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = i % 2 === 0 ? '#5a5a5a' : '#a8a8a8';
    bCtx.beginPath();
    bCtx.arc(px, py, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildShojiGlow(size = TEXTURE_SIZE): TexturePair | null {
  const col = createCanvas(size);
  const bmp = createCanvas(size);
  if (!col || !bmp) return null;
  const [cCanvas, cCtx] = col;
  const [bCanvas, bCtx] = bmp;

  const grad = cCtx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.7);
  grad.addColorStop(0, '#fff2c4');
  grad.addColorStop(0.6, '#ffbd66');
  grad.addColorStop(1, '#e8903a');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#b0b0b0';
  bCtx.fillRect(0, 0, size, size);

  // Delicate Kumiko / Shoji paper grid
  cCtx.strokeStyle = '#5c3c24';
  cCtx.lineWidth = 3;
  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 3;
  const step = size / 4;
  for (let i = 0; i <= 4; i++) {
    const pos = i * step;
    cCtx.beginPath();
    cCtx.moveTo(pos, 0);
    cCtx.lineTo(pos, size);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, pos);
    cCtx.lineTo(size, pos);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(pos, 0);
    bCtx.lineTo(pos, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, pos);
    bCtx.lineTo(size, pos);
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(cCanvas, 1, 1, true),
    bumpMap: finalizeTexture(bCanvas, 1, 1, false),
  };
}

function buildGrass(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#eef0e4';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft sunlit / shaded mottles under the blades.
  for (let i = 0; i < 28; i++) {
    const x = hash(i * 9.1 + 1) * size;
    const y = hash(i * 9.1 + 2) * size;
    const r = 22 + hash(i * 9.1 + 3) * 34;
    const light = i % 2 === 0;
    wrapDraw(size, x, y, r, (px, py) => {
      const g = cCtx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, light ? 'rgba(255,252,232,0.34)' : 'rgba(118,140,98,0.22)');
      g.addColorStop(1, light ? 'rgba(255,252,232,0)' : 'rgba(118,140,98,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }

  // Painterly blade strokes, wrapped across tile borders.
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  for (let i = 0; i < 460; i++) {
    const x = hash(i * 13.7 + 5) * size;
    const y = hash(i * 13.7 + 6) * size;
    const len = 8 + hash(i * 13.7 + 7) * 16;
    const lean = (hash(i * 13.7 + 8) - 0.5) * 10;
    const light = i % 3 !== 0;
    const shade = i % 5;
    const col = light
      ? shade === 0
        ? 'rgba(255,253,228,0.55)'
        : 'rgba(244,250,226,0.42)'
      : 'rgba(92,116,74,0.32)';
    const bump = light ? 'rgba(212,212,212,0.5)' : 'rgba(74,74,74,0.45)';
    wrapDraw(size, x, y, len + 8, (px, py) => {
      cCtx.strokeStyle = col;
      cCtx.lineWidth = 1.1 + (i % 3) * 0.5;
      cCtx.beginPath();
      cCtx.moveTo(px, py);
      cCtx.quadraticCurveTo(px + lean * 0.5, py - len * 0.5, px + lean, py - len);
      cCtx.stroke();

      bCtx.strokeStyle = bump;
      bCtx.lineWidth = 1.6;
      bCtx.beginPath();
      bCtx.moveTo(px, py);
      bCtx.quadraticCurveTo(px + lean * 0.5, py - len * 0.5, px + lean, py - len);
      bCtx.stroke();
    });
  }

  // Tiny clover / seed-head flecks catching the sun.
  for (let i = 0; i < 70; i++) {
    const x = hash(i * 4.3 + 77) * size;
    const y = hash(i * 4.3 + 78) * size;
    const r = 0.8 + hash(i * 4.3 + 79) * 1.2;
    wrapDraw(size, x, y, r + 1, (px, py) => {
      cCtx.fillStyle = i % 4 === 0 ? 'rgba(255,238,186,0.5)' : 'rgba(226,244,206,0.45)';
      cCtx.beginPath();
      cCtx.arc(px, py, r, 0, Math.PI * 2);
      cCtx.fill();
      bCtx.fillStyle = 'rgba(190,190,190,0.6)';
      bCtx.beginPath();
      bCtx.arc(px, py, r, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildDirtPath(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#e9e2d8';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Packed-earth blotches: warmer damp patches and pale dusty ones.
  for (let i = 0; i < 30; i++) {
    const x = hash(i * 8.3 + 11) * size;
    const y = hash(i * 8.3 + 12) * size;
    const r = 18 + hash(i * 8.3 + 13) * 30;
    const warm = i % 3 === 0;
    wrapDraw(size, x, y, r, (px, py) => {
      const g = cCtx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, warm ? 'rgba(196,168,132,0.28)' : 'rgba(255,250,238,0.26)');
      g.addColorStop(1, 'rgba(255,250,238,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(px - r, py - r, r * 2, r * 2);

      const bg = bCtx.createRadialGradient(px, py, 0, px, py, r);
      bg.addColorStop(0, warm ? 'rgba(104,104,104,0.24)' : 'rgba(168,168,168,0.22)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      bCtx.fillStyle = bg;
      bCtx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }

  // Embedded pebbles: soft contact shadow, rounded body, highlight and dome bump.
  for (let i = 0; i < 170; i++) {
    const x = hash(i * 6.7 + 21) * size;
    const y = hash(i * 6.7 + 22) * size;
    const r = 1.2 + hash(i * 6.7 + 23) * 3.4;
    const ry = r * (0.65 + hash(i * 6.7 + 24) * 0.35);
    const tone = 190 + Math.floor(hash(i * 6.7 + 25) * 60);
    wrapDraw(size, x, y, r + 4, (px, py) => {
      cCtx.fillStyle = 'rgba(86,74,64,0.38)';
      cCtx.beginPath();
      cCtx.ellipse(px + 0.9, py + 1.0, r, ry, 0, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = `rgb(${tone}, ${tone - 4}, ${tone - 12})`;
      cCtx.beginPath();
      cCtx.ellipse(px, py, r, ry, 0, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = 'rgba(255,252,244,0.55)';
      cCtx.beginPath();
      cCtx.ellipse(px - r * 0.3, py - ry * 0.32, r * 0.38, ry * 0.32, 0, 0, Math.PI * 2);
      cCtx.fill();

      const bg = bCtx.createRadialGradient(px - r * 0.2, py - ry * 0.2, r * 0.1, px, py, r * 1.1);
      bg.addColorStop(0, '#e2e2e2');
      bg.addColorStop(0.7, '#a6a6a6');
      bg.addColorStop(1, '#4a4a4a');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.ellipse(px, py, r * 1.1, ry * 1.15, 0, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  // Fine grit speckling.
  for (let i = 0; i < 520; i++) {
    const x = hash(i * 2.9 + 41) * size;
    const y = hash(i * 2.9 + 42) * size;
    const dark = i % 2 === 0;
    cCtx.fillStyle = dark ? 'rgba(104,88,72,0.3)' : 'rgba(255,250,236,0.34)';
    cCtx.fillRect(x, y, 1.4, 1.4);
    bCtx.fillStyle = dark ? 'rgba(74,74,74,0.4)' : 'rgba(184,184,184,0.4)';
    bCtx.fillRect(x, y, 1.4, 1.4);
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildRock(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#ededed';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Angular facet patches: light catches some planes, shade pools in others.
  for (let i = 0; i < 22; i++) {
    const cx = hash(i * 11.3 + 3) * size;
    const cy = hash(i * 11.3 + 4) * size;
    const rad = 20 + hash(i * 11.3 + 5) * 36;
    const verts = 4 + Math.floor(hash(i * 11.3 + 6) * 3);
    const light = i % 2 === 0;
    wrapDraw(size, cx, cy, rad + 8, (px, py) => {
      cCtx.beginPath();
      bCtx.beginPath();
      for (let v = 0; v < verts; v++) {
        const a = (v / verts) * Math.PI * 2 + i * 0.7;
        const rr = rad * (0.62 + hash(i * 17.1 + v * 3.3) * 0.5);
        const vx = px + Math.cos(a) * rr;
        const vy = py + Math.sin(a) * rr * 0.82;
        if (v === 0) {
          cCtx.moveTo(vx, vy);
          bCtx.moveTo(vx, vy);
        } else {
          cCtx.lineTo(vx, vy);
          bCtx.lineTo(vx, vy);
        }
      }
      cCtx.closePath();
      bCtx.closePath();
      cCtx.fillStyle = light ? 'rgba(255,255,255,0.22)' : 'rgba(112,112,118,0.2)';
      cCtx.fill();
      bCtx.fillStyle = light ? 'rgba(176,176,176,0.28)' : 'rgba(92,92,92,0.26)';
      bCtx.fill();
    });
  }

  // Jagged fracture cracks with a thin lit lip.
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    let x = hash(i * 19.3 + 7) * size;
    let y = hash(i * 19.3 + 8) * size;
    let a = hash(i * 19.3 + 9) * Math.PI * 2;
    const segs = 4 + Math.floor(hash(i * 19.3 + 10) * 4);
    const pts: Array<{ x: number; y: number }> = [{ x, y }];
    for (let s = 0; s < segs; s++) {
      a += (hash(i * 19.3 + 11 + s) - 0.5) * 1.5;
      const step = 8 + hash(i * 19.3 + 31 + s) * 12;
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
      pts.push({ x, y });
    }
    const mid = pts[Math.floor(pts.length / 2)]!;
    wrapDraw(size, mid.x, mid.y, 76, (px, py) => {
      const ox = px - mid.x;
      const oy = py - mid.y;
      cCtx.strokeStyle = 'rgba(68,68,74,0.55)';
      cCtx.lineWidth = 1.1 + hash(i * 19.3 + 12) * 0.9;
      cCtx.beginPath();
      for (let p = 0; p < pts.length; p++) {
        const pt = pts[p]!;
        if (p === 0) cCtx.moveTo(pt.x + ox, pt.y + oy);
        else cCtx.lineTo(pt.x + ox, pt.y + oy);
      }
      cCtx.stroke();

      cCtx.strokeStyle = 'rgba(255,255,255,0.22)';
      cCtx.lineWidth = 0.8;
      cCtx.beginPath();
      for (let p = 0; p < pts.length; p++) {
        const pt = pts[p]!;
        if (p === 0) cCtx.moveTo(pt.x + ox + 1.3, pt.y + oy + 1.3);
        else cCtx.lineTo(pt.x + ox + 1.3, pt.y + oy + 1.3);
      }
      cCtx.stroke();

      bCtx.strokeStyle = 'rgba(38,38,38,0.7)';
      bCtx.lineWidth = 1.6;
      bCtx.beginPath();
      for (let p = 0; p < pts.length; p++) {
        const pt = pts[p]!;
        if (p === 0) bCtx.moveTo(pt.x + ox, pt.y + oy);
        else bCtx.lineTo(pt.x + ox, pt.y + oy);
      }
      bCtx.stroke();
    });
  }

  // Pits and tiny moss flecks.
  for (let i = 0; i < 150; i++) {
    const x = hash(i * 5.1 + 51) * size;
    const y = hash(i * 5.1 + 52) * size;
    const r = 0.9 + hash(i * 5.1 + 53) * 3;
    const moss = i % 9 === 0;
    wrapDraw(size, x, y, r + 2, (px, py) => {
      cCtx.fillStyle = moss
        ? 'rgba(150,188,128,0.35)'
        : i % 2 === 0
          ? 'rgba(96,96,100,0.38)'
          : 'rgba(255,255,255,0.32)';
      cCtx.beginPath();
      cCtx.arc(px, py, r, 0, Math.PI * 2);
      cCtx.fill();

      bCtx.fillStyle = moss
        ? 'rgba(150,150,150,0.35)'
        : i % 2 === 0
          ? 'rgba(58,58,58,0.55)'
          : 'rgba(176,176,176,0.45)';
      bCtx.beginPath();
      bCtx.arc(px, py, r, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildSandDetail(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#efe8da';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft tonal drifts.
  for (let i = 0; i < 22; i++) {
    const x = hash(i * 8.9 + 3) * size;
    const y = hash(i * 8.9 + 4) * size;
    const r = 26 + hash(i * 8.9 + 5) * 40;
    const pale = i % 2 === 0;
    wrapDraw(size, x, y, r, (px, py) => {
      const g = cCtx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, pale ? 'rgba(255,252,240,0.34)' : 'rgba(196,172,132,0.24)');
      g.addColorStop(1, 'rgba(255,252,240,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }

  // Wavy pebble-ripple bands: integer cycles across width + three vertical
  // copies make the sine bands tile seamlessly in both axes.
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  const bands = 18;
  for (let b = 0; b < bands; b++) {
    const baseY = (b / bands) * size;
    const phase = hash(b * 3.1 + 4) * Math.PI * 2;
    const waves = 2 + (b % 2);
    const amp = 2.5 + hash(b * 3.1 + 5) * 3;
    const light = b % 2 === 0;
    for (const oy of [-size, 0, size]) {
      for (const ctx of [cCtx, bCtx]) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 4) {
          const t = (x / size) * Math.PI * 2;
          const y = baseY + oy + Math.sin(t * waves + phase) * amp + Math.sin(t * (waves + 2) + phase * 1.7) * amp * 0.4;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          ctx === cCtx
            ? light
              ? 'rgba(255,252,240,0.42)'
              : 'rgba(170,150,118,0.26)'
            : light
              ? 'rgba(196,196,196,0.55)'
              : 'rgba(88,88,88,0.5)';
        ctx.lineWidth = ctx === cCtx ? 2.2 : 2.0;
        ctx.stroke();
      }
    }
  }

  // Scattered shell-pebbles.
  for (let i = 0; i < 56; i++) {
    const x = hash(i * 7.1 + 31) * size;
    const y = hash(i * 7.1 + 32) * size;
    const r = 1.2 + hash(i * 7.1 + 33) * 2.8;
    const tone = 196 + Math.floor(hash(i * 7.1 + 34) * 52);
    wrapDraw(size, x, y, r + 4, (px, py) => {
      cCtx.fillStyle = 'rgba(120,100,76,0.34)';
      cCtx.beginPath();
      cCtx.ellipse(px + 0.8, py + 0.9, r, r * 0.76, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.fillStyle = `rgb(${tone}, ${tone - 6}, ${tone - 18})`;
      cCtx.beginPath();
      cCtx.ellipse(px, py, r, r * 0.76, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.fillStyle = 'rgba(255,252,240,0.55)';
      cCtx.beginPath();
      cCtx.arc(px - r * 0.28, py - r * 0.26, Math.max(0.5, r * 0.3), 0, Math.PI * 2);
      cCtx.fill();

      const bg = bCtx.createRadialGradient(px - r * 0.2, py - r * 0.2, 0.2, px, py, r * 1.15);
      bg.addColorStop(0, '#d6d6d6');
      bg.addColorStop(0.7, '#a0a0a0');
      bg.addColorStop(1, '#505050');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.ellipse(px, py, r * 1.1, r * 0.9, 0, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  // Fine sand grain.
  for (let i = 0; i < 460; i++) {
    const x = hash(i * 3.3 + 61) * size;
    const y = hash(i * 3.3 + 62) * size;
    const dark = i % 2 === 0;
    cCtx.fillStyle = dark ? 'rgba(150,128,96,0.22)' : 'rgba(255,252,238,0.32)';
    cCtx.fillRect(x, y, 1.3, 1.3);
    bCtx.fillStyle = dark ? 'rgba(72,72,72,0.32)' : 'rgba(180,180,180,0.32)';
    bCtx.fillRect(x, y, 1.3, 1.3);
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildWoodGrain(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#efefef';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Vertical grain fibers: integer sine cycles along Y tile vertically, and
  // wrapDraw repeats the fiber horizontally when it sits near an edge.
  for (let i = 0; i < 84; i++) {
    const baseX = hash(i * 7.3 + 3) * size;
    const amp = 1.5 + hash(i * 7.3 + 4) * 4;
    const cycles = 1 + (i % 3);
    const phase = hash(i * 7.3 + 5) * Math.PI * 2;
    const dark = i % 3 !== 0;
    const width = 1 + hash(i * 7.3 + 6) * 1.4;
    wrapDraw(size, baseX, size / 2, amp + 8, (px) => {
      cCtx.strokeStyle = dark ? 'rgba(112,104,96,0.34)' : 'rgba(255,255,255,0.35)';
      cCtx.lineWidth = width;
      cCtx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = px + Math.sin((y / size) * Math.PI * 2 * cycles + phase) * amp;
        if (y === 0) cCtx.moveTo(x, y);
        else cCtx.lineTo(x, y);
      }
      cCtx.stroke();

      bCtx.strokeStyle = dark ? 'rgba(74,74,74,0.45)' : 'rgba(184,184,184,0.4)';
      bCtx.lineWidth = width + 0.3;
      bCtx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = px + Math.sin((y / size) * Math.PI * 2 * cycles + phase) * amp;
        if (y === 0) bCtx.moveTo(x, y);
        else bCtx.lineTo(x, y);
      }
      bCtx.stroke();
    });
  }

  // Knots with concentric growth rings.
  for (let k = 0; k < 3; k++) {
    const kx = (0.2 + 0.3 * k + hash(k * 5.5) * 0.15) * size;
    const ky = hash(k * 9.7 + 2) * size;
    wrapDraw(size, kx, ky, 50, (px, py) => {
      for (let r = 0; r < 5; r++) {
        const rx = 6 + r * 4.2;
        const ry = 10 + r * 7.5;
        cCtx.beginPath();
        cCtx.ellipse(px, py, rx, ry, 0.2, 0, Math.PI * 2);
        cCtx.strokeStyle = r % 2 === 0 ? 'rgba(104,94,84,0.42)' : 'rgba(255,255,255,0.28)';
        cCtx.lineWidth = 1.6;
        cCtx.stroke();

        bCtx.beginPath();
        bCtx.ellipse(px, py, rx, ry, 0.2, 0, Math.PI * 2);
        bCtx.strokeStyle = r % 2 === 0 ? 'rgba(60,60,60,0.6)' : 'rgba(176,176,176,0.45)';
        bCtx.lineWidth = 1.6;
        bCtx.stroke();
      }
      cCtx.fillStyle = 'rgba(98,86,76,0.5)';
      cCtx.beginPath();
      cCtx.ellipse(px, py, 4.5, 7, 0.2, 0, Math.PI * 2);
      cCtx.fill();
      bCtx.fillStyle = 'rgba(48,48,48,0.75)';
      bCtx.beginPath();
      bCtx.ellipse(px, py, 4.5, 7, 0.2, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  // Fine vertical pores.
  for (let i = 0; i < 260; i++) {
    const x = hash(i * 4.9 + 71) * size;
    const y = hash(i * 4.9 + 72) * size;
    const len = 3 + hash(i * 4.9 + 73) * 7;
    const dark = i % 3 === 0;
    cCtx.fillStyle = dark ? 'rgba(108,98,88,0.3)' : 'rgba(255,255,255,0.26)';
    cCtx.fillRect(x, y, 1, len);
    bCtx.fillStyle = dark ? 'rgba(84,84,84,0.4)' : 'rgba(168,168,168,0.32)';
    bCtx.fillRect(x, y, 1, len);
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildLeaf(size = DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  cCtx.fillStyle = '#edf0e6';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft cellular mottling.
  for (let i = 0; i < 44; i++) {
    const x = hash(i * 7.9 + 2) * size;
    const y = hash(i * 7.9 + 3) * size;
    const r = 12 + hash(i * 7.9 + 4) * 26;
    const light = i % 3 !== 0;
    wrapDraw(size, x, y, r, (px, py) => {
      const g = cCtx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, light ? 'rgba(255,255,238,0.3)' : 'rgba(128,148,104,0.24)');
      g.addColorStop(1, 'rgba(255,255,238,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }

  // Parallel wavy midribs (integer Y cycles → tile vertically, wrapDraw → horizontally).
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  const veins = 12;
  for (let i = 0; i < veins; i++) {
    const baseX = ((i + 0.5) / veins) * size + (hash(i * 6.3 + 1) - 0.5) * 8;
    const amp = 3 + hash(i * 6.3 + 2) * 5;
    const cycles = 1 + (i % 2);
    const phase = hash(i * 6.3 + 3) * Math.PI * 2;
    wrapDraw(size, baseX, size / 2, amp + 10, (px) => {
      cCtx.strokeStyle = 'rgba(255,255,244,0.42)';
      cCtx.lineWidth = 2.0;
      cCtx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = px + Math.sin((y / size) * Math.PI * 2 * cycles + phase) * amp;
        if (y === 0) cCtx.moveTo(x, y);
        else cCtx.lineTo(x, y);
      }
      cCtx.stroke();

      cCtx.strokeStyle = 'rgba(104,128,88,0.22)';
      cCtx.lineWidth = 1.2;
      cCtx.stroke();

      bCtx.strokeStyle = 'rgba(196,196,196,0.5)';
      bCtx.lineWidth = 2.6;
      bCtx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = px + Math.sin((y / size) * Math.PI * 2 * cycles + phase) * amp - 2.2;
        if (y === 0) bCtx.moveTo(x, y);
        else bCtx.lineTo(x, y);
      }
      bCtx.stroke();
    });
  }

  // Short lateral veinlets.
  for (let i = 0; i < 96; i++) {
    const x = hash(i * 5.7 + 21) * size;
    const y = hash(i * 5.7 + 22) * size;
    const len = 8 + hash(i * 5.7 + 23) * 12;
    const dir = i % 2 === 0 ? 1 : -1;
    const lx = dir * len * 0.35;
    const ly = -len * 0.94;
    wrapDraw(size, x, y, len + 6, (px, py) => {
      cCtx.strokeStyle = 'rgba(250,252,236,0.32)';
      cCtx.lineWidth = 1.2;
      cCtx.beginPath();
      cCtx.moveTo(px, py);
      cCtx.quadraticCurveTo(px + lx * 0.3, py + ly * 0.5, px + lx, py + ly);
      cCtx.stroke();

      bCtx.strokeStyle = 'rgba(176,176,176,0.38)';
      bCtx.lineWidth = 1.8;
      bCtx.beginPath();
      bCtx.moveTo(px, py);
      bCtx.quadraticCurveTo(px + lx * 0.3, py + ly * 0.5, px + lx, py + ly);
      bCtx.stroke();
    });
  }

  return {
    map: finalizeTexture(cCanvas, 2, 2, true),
    bumpMap: finalizeTexture(bCanvas, 2, 2, false),
  };
}

function buildGroundDetail(size = GROUND_DETAIL_SIZE): TexturePair | null {
  const pair = createPair(size);
  if (!pair) return null;
  const [cCanvas, cCtx, bCanvas, bCtx] = pair;
  size = detailSpace(size, cCtx, bCtx);
  // Bright base + light-touch darks: the map multiplies the vertex-coloured
  // ground, so its average stays near 0.93 sRGB and the palette keeps its hue
  // and value while grain, tufts and pebbles read as tactile detail.
  cCtx.fillStyle = '#f7f5ec';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // 1) Painterly dapple: warm sun pools, cool leaf-shadow pools, golden straw.
  for (let i = 0; i < 40; i++) {
    const x = hash(i * 12.1 + 1) * size;
    const y = hash(i * 12.1 + 2) * size;
    const r = 20 + hash(i * 12.1 + 3) * 42;
    const kind = i % 3;
    wrapDraw(size, x, y, r, (px, py) => {
      const g = cCtx.createRadialGradient(px, py, 0, px, py, r);
      if (kind === 0) {
        g.addColorStop(0, 'rgba(255,246,220,0.3)');
        g.addColorStop(1, 'rgba(255,246,220,0)');
      } else if (kind === 1) {
        g.addColorStop(0, 'rgba(104,130,98,0.17)');
        g.addColorStop(1, 'rgba(104,130,98,0)');
      } else {
        g.addColorStop(0, 'rgba(240,224,160,0.2)');
        g.addColorStop(1, 'rgba(240,224,160,0)');
      }
      cCtx.fillStyle = g;
      cCtx.fillRect(px - r, py - r, r * 2, r * 2);

      const bg = bCtx.createRadialGradient(px, py, 0, px, py, r);
      const bumpTone = kind === 0 ? 'rgba(160,160,160,0.26)' : 'rgba(96,96,96,0.22)';
      const bumpFade = kind === 0 ? 'rgba(160,160,160,0)' : 'rgba(96,96,96,0)';
      bg.addColorStop(0, bumpTone);
      bg.addColorStop(1, bumpFade);
      bCtx.fillStyle = bg;
      bCtx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }

  // 2) Grass-tuft strokes and warm/cool brush dabs. These read as blade
  //    texture on painted meadow greens and as dry stubble on earth tones.
  cCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  for (let i = 0; i < 320; i++) {
    const x = hash(i * 15.3 + 31) * size;
    const y = hash(i * 15.3 + 32) * size;
    const len = 7 + hash(i * 15.3 + 33) * 14;
    const lean = (hash(i * 15.3 + 34) - 0.5) * 9;
    const paletteIdx = i % 5;
    const col =
      paletteIdx === 0
        ? 'rgba(255,252,228,0.46)'
        : paletteIdx === 1
          ? 'rgba(206,232,160,0.34)'
          : paletteIdx === 2
            ? 'rgba(244,236,176,0.28)'
            : paletteIdx === 3
              ? 'rgba(92,120,78,0.22)'
              : 'rgba(128,152,104,0.18)';
    const raised = paletteIdx < 3;
    wrapDraw(size, x, y, len + 8, (px, py) => {
      cCtx.strokeStyle = col;
      cCtx.lineWidth = 1.1 + (i % 3) * 0.45;
      cCtx.beginPath();
      cCtx.moveTo(px, py);
      cCtx.quadraticCurveTo(px + lean * 0.5, py - len * 0.5, px + lean, py - len);
      cCtx.stroke();

      bCtx.strokeStyle = raised ? 'rgba(196,196,196,0.45)' : 'rgba(66,66,66,0.4)';
      bCtx.lineWidth = 2.0;
      bCtx.beginPath();
      bCtx.moveTo(px, py);
      bCtx.quadraticCurveTo(px + lean * 0.5, py - len * 0.5, px + lean, py - len);
      bCtx.stroke();
    });
  }

  // 3) Small pebbles and soil grit: pebbles on the packed path, stray stones
  //    in the meadow, each with shadow, body, highlight and dome bump.
  for (let i = 0; i < 110; i++) {
    const x = hash(i * 9.7 + 61) * size;
    const y = hash(i * 9.7 + 62) * size;
    const r = 1.0 + hash(i * 9.7 + 63) * 2.6;
    const tone = 178 + Math.floor(hash(i * 9.7 + 64) * 62);
    const warm = i % 3 === 0;
    wrapDraw(size, x, y, r + 4, (px, py) => {
      cCtx.fillStyle = 'rgba(92,78,64,0.34)';
      cCtx.beginPath();
      cCtx.ellipse(px + 0.8, py + 0.9, r, r * 0.8, 0, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = warm
        ? `rgb(${tone}, ${Math.max(0, tone - 12)}, ${Math.max(0, tone - 30)})`
        : `rgb(${tone}, ${tone - 3}, ${tone - 10})`;
      cCtx.beginPath();
      cCtx.ellipse(px, py, r, r * 0.8, 0, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = 'rgba(255,252,240,0.5)';
      cCtx.beginPath();
      cCtx.arc(px - r * 0.32, py - r * 0.3, Math.max(0.5, r * 0.3), 0, Math.PI * 2);
      cCtx.fill();

      const bg = bCtx.createRadialGradient(px - r * 0.2, py - r * 0.2, 0.2, px, py, r * 1.15);
      bg.addColorStop(0, '#d8d8d8');
      bg.addColorStop(0.7, '#a0a0a0');
      bg.addColorStop(1, '#4e4e4e');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.ellipse(px, py, r * 1.12, r * 0.94, 0, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  // 4) Fine painterly stipple.
  for (let i = 0; i < 420; i++) {
    const x = hash(i * 3.7 + 91) * size;
    const y = hash(i * 3.7 + 92) * size;
    const light = i % 2 === 0;
    cCtx.fillStyle = light ? 'rgba(255,253,240,0.24)' : 'rgba(92,104,82,0.14)';
    cCtx.fillRect(x, y, 1.6, 1.6);
  }

  return {
    map: finalizeTexture(cCanvas, 1, 1, true),
    bumpMap: finalizeTexture(bCanvas, 1, 1, false),
  };
}

/**
 * Shared painterly ground detail pair for the terrain material and streamed
 * wilderness tiles. Applies the world-aligned repeat (8 tiles per 32 m chunk)
 * so both surfaces sample one continuous 4 m tiling grid.
 */
export function getGroundDetailTextures(): TexturePair | null {
  const pair = getSurfaceTextures('groundDetail');
  if (!pair) return null;
  pair.map.repeat.set(GROUND_DETAIL_REPEAT, GROUND_DETAIL_REPEAT);
  pair.bumpMap.repeat.set(GROUND_DETAIL_REPEAT, GROUND_DETAIL_REPEAT);
  return pair;
}

export function getSurfaceTextures(kind: SurfaceTextureKind): TexturePair | null {
  const existing = cache.get(kind);
  if (existing) return existing;

  let pair: TexturePair | null = null;
  switch (kind) {
    case 'laterite':
      pair = buildLaterite();
      break;
    case 'woodPlank':
      pair = buildWoodPlank();
      break;
    case 'roofTerracotta':
      pair = buildRoofTiles();
      break;
    case 'roofDark':
      pair = buildRoofTiles();
      break;
    case 'plaster':
      pair = buildPlaster();
      break;
    case 'stone':
      pair = buildStone();
      break;
    case 'shojiGlow':
      pair = buildShojiGlow();
      break;
    case 'grass':
      pair = buildGrass();
      break;
    case 'dirtPath':
      pair = buildDirtPath();
      break;
    case 'rock':
      pair = buildRock();
      break;
    case 'sand':
      pair = buildSandDetail();
      break;
    case 'woodGrain':
      pair = buildWoodGrain();
      break;
    case 'leaf':
      pair = buildLeaf();
      break;
    case 'groundDetail':
      pair = buildGroundDetail();
      break;
  }

  if (pair) cache.set(kind, pair);
  return pair;
}

export function disposeSurfaceTextures(): void {
  for (const pair of cache.values()) {
    pair.map.dispose();
    pair.bumpMap.dispose();
  }
  cache.clear();
}
