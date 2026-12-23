import * as THREE from 'three';
import { getSurfaceTextures, disposeSurfaceTextures, type SurfaceTextureKind } from './textures';

// DIRECTION §7 palette, kept in one place so every generator draws from a single
// dye lot: Kerala laterite and terracotta under a Japanese cedar roof.
export const PALETTE = {
  // Roofs
  roofTerracotta: 0xb25b3c,
  roofTileBleached: 0xc97a50,
  roofLaterite: 0x8e3f2f,
  roofRidge: 0x6e3524,
  roofThatch: 0xa8926a,
  roofThatchDark: 0x7e6b4a,
  // Walls
  limePlaster: 0xe8dfc9,
  ochreWash: 0xd9c49a,
  lateriteBlock: 0x9c5f42,
  lateriteCourse: 0x7e4730,
  // Timber
  paleCedar: 0x8a6440,
  timber: 0x5c3f28,
  rafterEnd: 0x3e2a1c,
  shojiPaper: 0xf0e6cf,
  kumiko: 0x4a3324,
  // Iron and brass
  brass: 0xd9a441,
  brassWorn: 0xb4872f,
  iron: 0x3e4a50,
  // Ground — slightly richer, warmer greens so the meadow reads lush and
  // sunlit under the golden-hour haze (all keys kept recognisable).
  paddyGreen: 0x7fa246,
  youngPaddy: 0xb0c668,
  wetEarth: 0x6c4a31,
  lateritePath: 0xb06644,
  backwater: 0x3e767c,
  deepChannel: 0x2a5760,
  sand: 0xdcc998,
  // Planting
  elephantEar: 0x3e7f5e,
  bamboo: 0x8fb34a,
  bambooNode: 0x6b7f3a,
  // Dressing
  clayPot: 0xa55b3e,
  clothWhite: 0xede7d6,
  coir: 0xc0a574,
  boatHull: 0x4a4036,
  // Weathering tints for timber and laterite
  weatheredGrey: 0x8e8a7e,
  weatheredDark: 0x6e6a5e,
  weatheredTawny: 0xa08c6a,
  // Baked occlusion
  groundShade: 0x2a3a3e,
  contactPatch: 0x26363a,
} as const;

const gradientMap = (() => {
  // Soft painterly shading ramp: 32 smooth samples floored at 126/255 instead
  // of a handful of hard cel bands. A LinearFilter, 32-step DataTexture keeps
  // the form readable (nothing turns black on the shade side) while replacing
  // the hard toon terminator with a gentle watercolour-like roll-off. The
  // ramp is still a 1D DataTexture sampled on the red channel by Three's toon
  // lighting chunk, so every MeshToonMaterial sharing it keeps working.
  const steps = 32;
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const smooth = t * t * (3 - 2 * t);
    const v = Math.round(126 + (255 - 126) * (smooth * 0.55 + t * 0.45));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
})();

// Shared soft shading ramp, also used by character and crop materials.
export const TOON_GRADIENT_MAP = gradientMap;

const palette: Record<string, THREE.MeshToonMaterial> = {};
const variants = new Map<string, THREE.MeshToonMaterial>();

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
  const key = `${color}-${opts.roughness ?? 0.9}-${opts.flat ?? true}-${opts.emissive ?? 0}-${opts.emissiveIntensity ?? 0}-${opts.texture ?? 'none'}-${opts.bumpScale ?? ''}-${opts.side ?? 0}`;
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
      // The surface maps are neutral detail maps: seams, pits and grain at a
      // value near 1, so the material colour is the hue the eye reads.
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

/**
 * A vertex-coloured twin of a shared material. Per-instance colour variation and
 * the baked ground darkening both ride the `color` attribute, and a twin per base
 * material keeps mergeParts collapsing a whole village to one draw per bucket.
 */
export function variantMaterial(base: THREE.Material): THREE.Material {
  if (!(base instanceof THREE.MeshToonMaterial)) return base;
  if (base.vertexColors) return base;
  const cached = variants.get(base.uuid);
  if (cached) return cached;
  const twin = base.clone();
  twin.vertexColors = true;
  variants.set(base.uuid, twin);
  return twin;
}

let contactPatch: THREE.MeshBasicMaterial | null = null;

export const MAT = {
  // Foliage
  leafDark: () => mat(0x3a6b3a),
  leafMid: () => mat(0x4f8f4f),
  leafLight: () => mat(0x6fb56a),
  leafAutumn: () => mat(0xd2743a),
  leafSakura: () => mat(0xe87a90, { emissive: 0x30121c }), // mid pink
  leafSakuraLight: () => mat(0xffb7c5, { emissive: 0x14080c }), // sun-facing highlight
  leafSakuraDeep: () => mat(0xb84a62, { emissive: 0x5a2236 }), // shaded underside
  palmFrond: () => mat(0x3f8f5a),
  // Elephant ear (kerai / plantain-relative understory): broad 1.8 m paddles.
  elephantEar: () => mat(PALETTE.elephantEar, { side: THREE.DoubleSide }),
  elephantEarLight: () => mat(0x4f9573, { side: THREE.DoubleSide }),
  bamboo: () => mat(PALETTE.bamboo),
  bambooNode: () => mat(PALETTE.bambooNode),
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

  // Wood / bark (§7 timber: pale cedar, structural, exposed rafter end).
  // Foliage textures stay neutral detail maps so the palette hue still leads.
  bark: () => mat(PALETTE.paleCedar, { roughness: 1, texture: 'woodGrain', bumpScale: 0.06 }),
  barkDark: () => mat(PALETTE.timber, { roughness: 1, texture: 'woodGrain', bumpScale: 0.06 }),
  woodPlank: () => mat(PALETTE.paleCedar, { roughness: 0.85, texture: 'woodPlank', bumpScale: 0.045 }),
  woodDark: () => mat(PALETTE.timber, { roughness: 0.9, texture: 'woodPlank', bumpScale: 0.035 }),
  rafter: () => mat(PALETTE.rafterEnd, { roughness: 0.95 }),
  kumiko: () => mat(PALETTE.kumiko, { roughness: 1 }),
  shojiPaper: () => mat(PALETTE.shojiPaper, { roughness: 1 }),

  // Stone / ground
  stone: () => mat(0x8c887e, { roughness: 1, texture: 'rock', bumpScale: 0.06 }),
  stoneDark: () => mat(0x59554f, { roughness: 1, texture: 'rock', bumpScale: 0.06 }),
  groundGrass: () => mat(PALETTE.paddyGreen, { roughness: 1, texture: 'grass', bumpScale: 0.035 }),
  youngPaddy: () => mat(PALETTE.youngPaddy, { roughness: 1, texture: 'grass', bumpScale: 0.035 }),
  dirt: () => mat(PALETTE.wetEarth, { roughness: 1, texture: 'dirtPath', bumpScale: 0.045 }),
  lateritePath: () => mat(PALETTE.lateritePath, { roughness: 1, texture: 'dirtPath', bumpScale: 0.045 }),
  sand: () => mat(PALETTE.sand, { roughness: 1, texture: 'sand', bumpScale: 0.035 }),

  // Plaster / walls
  // `plaster` is the near-white used for shide paper and kolam inlay; walls use
  // the §7 lime plaster and ochre wash instead.
  plaster: () => mat(0xf2e8d5, { roughness: 0.95, texture: 'plaster', bumpScale: 0.02 }),
  limePlaster: () => mat(PALETTE.limePlaster, { roughness: 0.95, texture: 'plaster', bumpScale: 0.02 }),
  ochreWash: () => mat(PALETTE.ochreWash, { roughness: 0.95, texture: 'plaster', bumpScale: 0.025 }),

  // Roofs. Three materials, one grammar: terracotta tile, laterite slate, thatch.
  roofTerracotta: () => mat(PALETTE.roofTerracotta, { roughness: 0.85, texture: 'roofTerracotta', bumpScale: 0.065 }),
  roofTerracottaSun: () => mat(PALETTE.roofTileBleached, { roughness: 0.8, texture: 'roofTerracotta', bumpScale: 0.05 }),
  roofLaterite: () => mat(PALETTE.roofLaterite, { roughness: 0.85, texture: 'roofDark', bumpScale: 0.06 }),
  roofThatch: () => mat(PALETTE.roofThatch, { roughness: 1 }),
  roofThatchDark: () => mat(PALETTE.roofThatchDark, { roughness: 1 }),
  roofRidge: () => mat(PALETTE.roofRidge, { roughness: 0.9 }),
  // Continuous fascia board under every eave — the signature laterite rule.
  fascia: () => mat(PALETTE.roofLaterite, { roughness: 0.9 }),
  // Distant kawara silhouette and its tile edge (pagoda, torii cap, bridge lamps).
  roofDark: () => mat(0x3a3d45, { roughness: 0.8, texture: 'roofDark', bumpScale: 0.06 }),
  roofTile: () => mat(0x5a606e, { roughness: 0.75, texture: 'roofDark', bumpScale: 0.05 }),

  // Brass, rope and laterite tie the Japanese/Kerala fusion details together.
  brass: () => mat(0xd8a94a, { emissive: 0x6b4712, emissiveIntensity: 0.18 }),
  // §7 brass for lamps: #D9A441 lit from inside at 0.2.
  brassLamp: () => mat(PALETTE.brass, { emissive: PALETTE.brass, emissiveIntensity: 0.2 }),
  brassWorn: () => mat(PALETTE.brassWorn, { roughness: 0.8 }),
  iron: () => mat(PALETTE.iron, { roughness: 0.9 }),
  rope: () => mat(0xd9c49a, {}),
  coir: () => mat(PALETTE.coir, { roughness: 1 }),
  clayPot: () => mat(PALETTE.clayPot, { roughness: 0.95 }),
  clothWhite: () => mat(PALETTE.clothWhite, { roughness: 1 }),
  boatHull: () => mat(PALETTE.boatHull, { roughness: 0.95 }),
  tarp: () => mat(PALETTE.weatheredDark, { roughness: 1 }),
  vermillion: () => mat(0xc83e2b, { roughness: 0.7 }),
  laterite: () => mat(PALETTE.lateriteBlock, { roughness: 1, texture: 'laterite', bumpScale: 0.07 }),
  lateriteDark: () => mat(PALETTE.lateriteCourse, { roughness: 1, texture: 'laterite', bumpScale: 0.07 }),
  noren: () => mat(0x344c66, { roughness: 1 }),

  // Cozy amber interior glow for shoji screens and stone lantern chambers.
  // Below the bloom threshold at typical exposure so paper glows amber
  // instead of clipping to white (reference lanterns stay honey-coloured).
  shojiGlow: () => mat(0xffaa44, { emissive: 0xffaa44, emissiveIntensity: 0.42, flat: false, texture: 'shojiGlow' }),

  // Water — one colour, two states (§7): backwater and the deep channel.
  water: () => mat(PALETTE.backwater, { roughness: 0.2, flat: false }),
  deepWater: () => mat(PALETTE.deepChannel, { roughness: 0.2, flat: false }),

  // Fire
  flame: () => mat(0xff8a2a, { emissive: 0xff5a1a, emissiveIntensity: 1.4, flat: false }),

  // Flowers
  flowerPink: () => mat(0xf2a0c0),
  flowerYellow: () => mat(0xf2d44a),
  flowerWhite: () => mat(0xf0f0f0),

  // Baked occlusion decal (§7 fill and occlusion) — not part of the dye lot
  // proper, so it lives at the end of the table.
  contactPatch: (): THREE.MeshBasicMaterial => {
    if (!contactPatch) {
      contactPatch = new THREE.MeshBasicMaterial({
        color: PALETTE.contactPatch,
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
      });
    }
    return contactPatch;
  },
} as const;

export function disposePalette(): void {
  for (const m of Object.values(palette)) m.dispose();
  for (const k of Object.keys(palette)) delete palette[k];
  for (const m of variants.values()) m.dispose();
  variants.clear();
  contactPatch?.dispose();
  contactPatch = null;
  disposeSurfaceTextures();
}
