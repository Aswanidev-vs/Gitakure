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
  | 'shojiGlow';

interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

// 128 px repeated two or three times per wall was visibly soft at the grazing
// angles the third-person camera uses; 256 quadruples the texel density.
const TEXTURE_SIZE = 256;
const MAX_ANISOTROPY = 8;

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
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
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
