import * as THREE from 'three';
import { getSurfaceTextures, disposeSurfaceTextures, type SurfaceTextureKind } from './textures';

// Reusable stylized Ghibli-ish toon material palette. Shared across procedural
// assets to keep draw calls down and the look cohesive (spec §8, §18).
// MeshToonMaterial gives cel-shaded bands; a shared gradient map keeps the
// bands consistent across all materials.

const gradientMap = (() => {
  // Eight-band toon ramp. The old three-band ramp jumped from 80/255 straight
  // to full sun, so a shadowed wall had one flat value to model with. The extra
  // bands plus a darker floor (40/255) let form read on the shadow side while
  // still keeping local colour — the bands only shape the terminator.
  const data = new Uint8Array([
    40, 40, 40, 255,
    76, 76, 76, 255,
    110, 110, 110, 255,
    142, 142, 142, 255,
    172, 172, 172, 255,
    202, 202, 202, 255,
    230, 230, 230, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 8, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  return tex;
})();

// Shared toon ramp, also used by character materials (kept a NearestFilter
// DataTexture per three.js guidance; colour space is non-color data).
export const TOON_GRADIENT_MAP = gradientMap;

const palette: Record<string, THREE.MeshToonMaterial> = {};

function mat(
  color: number,
  opts: {
    roughness?: number;
    flat?: boolean;
    emissive?: number;
    emissiveIntensity?: number;
    texture?: SurfaceTextureKind;
    bumpScale?: number;
    side?: THREE.Side;
  } = {},
): THREE.MeshToonMaterial {
  const key = `${color}-${opts.roughness ?? 0.9}-${opts.flat ?? true}-${opts.emissive ?? 0}-${opts.emissiveIntensity ?? 0}-${opts.texture ?? 'none'}-${opts.side ?? 0}`;
  const existing = palette[key];
  if (existing) return existing;
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap,
  });
  if (opts.side !== undefined) m.side = opts.side;
  if (opts.texture) {
    const pair = getSurfaceTextures(opts.texture);
    if (pair) {
      m.map = pair.map;
      m.bumpMap = pair.bumpMap;
      m.bumpScale = opts.bumpScale ?? 0.04;
    }
  }
  if (opts.emissive !== undefined) {
    m.emissive = new THREE.Color(opts.emissive);
    m.emissiveIntensity = opts.emissiveIntensity ?? 1;
  }
  palette[key] = m;
  return m;
}

export const MAT = {
  // Foliage
  leafDark: () => mat(0x3a6b3a),
  leafMid: () => mat(0x4f8f4f),
  leafLight: () => mat(0x6fb56a),
  leafAutumn: () => mat(0xd2743a),
  leafSakura: () => mat(0xe87a90, { emissive: 0x30121c }),  // mid pink
  leafSakuraLight: () => mat(0xffb7c5, { emissive: 0x14080c }), // sun-facing highlight
  leafSakuraDeep: () => mat(0xb84a62, { emissive: 0x5a2236 }), // shaded underside
  palmFrond: () => mat(0x3f8f5a),
  bamboo: () => mat(0x8fb34a),
  bambooNode: () => mat(0x6b8f3a),
  // Banana (Kerala vazha): pale pseudostem, broad deep-green paddles, dry skirt.
  // Leaves are bent planes seen from both sides, hence DoubleSide.
  bananaStem: () => mat(0x7d9a58, { roughness: 0.9 }),
  bananaLeaf: () => mat(0x3e8f47, { side: THREE.DoubleSide }),
  bananaLeafLight: () => mat(0x57a84e, { side: THREE.DoubleSide }),
  bananaDry: () => mat(0x8a7a4a, { roughness: 1 }),
  bananaFruit: () => mat(0xe8c93f, { roughness: 0.7 }),
  // Momiji maple: layered vermilion-to-amber canopy, slight emissive so it
  // glows backlit like the sakura set.
  leafMaple: () => mat(0xc23b2a, { emissive: 0x2a0a08 }),
  leafMapleLight: () => mat(0xe06a3a, { emissive: 0x331108 }),
  leafMapleDeep: () => mat(0x9e2b25, { emissive: 0x1c0605 }),

  // Wood / bark
  bark: () => mat(0x7a5236, { roughness: 1, texture: 'woodPlank', bumpScale: 0.05 }),
  barkDark: () => mat(0x4a352a, { roughness: 1, texture: 'woodPlank', bumpScale: 0.05 }),
  woodPlank: () => mat(0x9a6d48, { roughness: 0.85, texture: 'woodPlank', bumpScale: 0.045 }),
  woodDark: () => mat(0x5a3d29, { roughness: 0.9, texture: 'woodPlank', bumpScale: 0.035 }),

  // Stone / ground
  stone: () => mat(0x8c887e, { roughness: 1, texture: 'stone', bumpScale: 0.05 }),
  stoneDark: () => mat(0x59554f, { roughness: 1, texture: 'stone', bumpScale: 0.05 }),
  groundGrass: () => mat(0x6b8e3d, { roughness: 1 }),
  dirt: () => mat(0x9e7850, { roughness: 1 }),
  sand: () => mat(0xd9c79a, { roughness: 1 }),

  // Plaster / walls
  plaster: () => mat(0xf2e8d5, { roughness: 0.95, texture: 'plaster', bumpScale: 0.02 }),
  plasterWarm: () => mat(0xe9dcc0, { roughness: 0.95, texture: 'plaster', bumpScale: 0.025 }),

  // Roof tiles (spec §1.1: dark slate kawara & Kerala Mangalore terracotta).
  roofDark: () => mat(0x3a3d45, { roughness: 0.8, texture: 'roofDark', bumpScale: 0.06 }),
  roofTile: () => mat(0x5a606e, { roughness: 0.75, texture: 'roofDark', bumpScale: 0.05 }),
  roofTerracotta: () => mat(0xb5643f, { roughness: 0.85, texture: 'roofTerracotta', bumpScale: 0.065 }),

  // Brass, rope and laterite tie the Japanese/Kerala fusion details together.
  brass: () => mat(0xd8a94a, { emissive: 0x6b4712, emissiveIntensity: 0.18 }),
  rope: () => mat(0xd9c49a, {}),
  vermillion: () => mat(0xc83e2b, { roughness: 0.7 }),
  laterite: () => mat(0x9c5f42, { roughness: 1, texture: 'laterite', bumpScale: 0.07 }),
  noren: () => mat(0x344c66, { roughness: 1 }),

  // Cozy amber interior glow for shoji screens and stone lantern chambers.
  // Below the bloom threshold at typical exposure so paper glows amber
  // instead of clipping to white (reference lanterns stay honey-coloured).
  shojiGlow: () => mat(0xffaa44, { emissive: 0xffaa44, emissiveIntensity: 0.95, flat: false, texture: 'shojiGlow' }),

  // Water
  water: () => mat(0x3a7fb5, { roughness: 0.15, flat: false }),

  // Fire
  flame: () => mat(0xff8a2a, { emissive: 0xff5a1a, emissiveIntensity: 1.4, flat: false }),

  // Flowers
  flowerPink: () => mat(0xf2a0c0),
  flowerYellow: () => mat(0xf2d44a),
  flowerWhite: () => mat(0xf0f0f0),
} as const;

export function disposePalette(): void {
  for (const m of Object.values(palette)) m.dispose();
  for (const k of Object.keys(palette)) delete palette[k];
  disposeSurfaceTextures();
}