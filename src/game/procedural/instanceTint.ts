import * as THREE from 'three';
import { hashSeed } from '@/utils/rng';
import { MAT, PALETTE, variantMaterial } from './materials';
import type { Part } from './buildings/mergeParts';

// §7 colour variation: every instance shifts hue ±6° and value ±7% around its
// base hex, keyed on (worldSeed, x, z, partIndex) so a return visit rebuilds the
// same wall. Timber and laterite additionally weather 12–18% toward one of three
// tints, which is what separates an old building from a young one in greyscale.

const HUE_SWING_DEG = 6;
const VALUE_SWING = 0.07;
const WEATHER_MIX_MIN = 0.12;
const WEATHER_MIX_MAX = 0.18;

export const WEATHERING_TINTS = [PALETTE.weatheredGrey, PALETTE.weatheredDark, PALETTE.weatheredTawny] as const;

export interface InstanceVariation {
  /** Hue offset in degrees, ±6. */
  hue: number;
  /** Value multiplier, 1 ± 0.07. */
  value: number;
}

export interface TintScope {
  worldSeed: number;
  x: number;
  z: number;
}

function unit(key: string): number {
  return hashSeed(key) / 0x100000000;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rgb: [number, number, number];
  if (hp < 1) rgb = [c, x, 0];
  else if (hp < 2) rgb = [x, c, 0];
  else if (hp < 3) rgb = [0, c, x];
  else if (hp < 4) rgb = [0, x, c];
  else if (hp < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const m = v - c;
  return [rgb[0] + m, rgb[1] + m, rgb[2] + m];
}

function srgb(color: THREE.Color): [number, number, number] {
  const bright = { r: 0, g: 0, b: 0 };
  color.getRGB(bright, THREE.SRGBColorSpace);
  return [bright.r, bright.g, bright.b];
}

/** The two variation axes for one part of one instance. */
export function instanceVariation(worldSeed: number, x: number, z: number, partIndex: number): InstanceVariation {
  const key = `${worldSeed}|${x.toFixed(3)}|${z.toFixed(3)}|${partIndex}`;
  return {
    hue: (unit(`hue:${key}`) * 2 - 1) * HUE_SWING_DEG,
    value: 1 + (unit(`val:${key}`) * 2 - 1) * VALUE_SWING,
  };
}

/** The multiply factor that turns a base hex into its varied, weathered colour. */
export function variationFactor(base: THREE.Color, variation: InstanceVariation, weather?: { tint: number; mix: number }): THREE.Color {
  const [r, g, b] = srgb(base);
  const [h, s, v] = rgbToHsv(r, g, b);
  let [tr, tg, tb] = hsvToRgb(h + variation.hue, s, Math.min(1, v * variation.value));
  if (weather) {
    const tint = srgb(new THREE.Color(weather.tint));
    tr += (tint[0] - tr) * weather.mix;
    tg += (tint[1] - tg) * weather.mix;
    tb += (tint[2] - tb) * weather.mix;
  }
  // The target is authored in sRGB like the palette hexes, then divided by the
  // base in the renderer's linear working space: the `color` attribute is read
  // as linear, so an sRGB ratio baked straight into it would over-brighten.
  const target = new THREE.Color().setRGB(tr, tg, tb, THREE.SRGBColorSpace);
  // A channel near zero has no meaningful ratio to scale; keep the factor at 1
  // there so blacks stay black instead of picking up a cast.
  const ratio = (targetChannel: number, baseChannel: number): number =>
    baseChannel < 0.02 ? 1 : THREE.MathUtils.clamp(targetChannel / baseChannel, 0.6, 1.4);
  return new THREE.Color(ratio(target.r, base.r), ratio(target.g, base.g), ratio(target.b, base.b));
}

/** Multiply an instance factor into a geometry's `color` attribute (or start one). */
export function bakeInstanceTint(geometry: THREE.BufferGeometry, factorSrgb: readonly [number, number, number]): void {
  const position = geometry.getAttribute('position');
  if (!position) return;
  const existing = geometry.getAttribute('color');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    colors[i * 3] = existing ? existing.getX(i) * factorSrgb[0] : factorSrgb[0];
    colors[i * 3 + 1] = existing ? existing.getY(i) * factorSrgb[1] : factorSrgb[1];
    colors[i * 3 + 2] = existing ? existing.getZ(i) * factorSrgb[2] : factorSrgb[2];
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

let weatherable: Set<string> | null = null;

/** Timber, laterite and unglazed roof cover weather; fired terracotta and brass do not. */
function weathers(material: THREE.Material): boolean {
  if (!weatherable) {
    const list = [
      MAT.bark(),
      MAT.barkDark(),
      MAT.woodPlank(),
      MAT.woodDark(),
      MAT.rafter(),
      MAT.kumiko(),
      MAT.laterite(),
      MAT.lateriteDark(),
      MAT.fascia(),
      MAT.roofLaterite(),
      MAT.roofThatch(),
      MAT.roofThatchDark(),
    ];
    weatherable = new Set(list.map((m) => m.uuid));
  }
  return weatherable.has(material.uuid);
}

/**
 * Bake the §7 instance variation into a building's parts and swap each material
 * for its vertex-coloured twin, so mergeParts still collapses the whole pile to
 * one draw per material.
 */
export function tintParts(parts: readonly Part[], scope: TintScope): void {
  const place = `${scope.worldSeed}|${scope.x.toFixed(3)}|${scope.z.toFixed(3)}`;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const material = part.material as THREE.MeshToonMaterial;
    if (!(material instanceof THREE.MeshToonMaterial)) continue;
    const variation = instanceVariation(scope.worldSeed, scope.x, scope.z, i);
    let weather: { tint: number; mix: number } | undefined;
    if (weathers(material)) {
      const pick = Math.floor(unit(`wear:${place}|${i}`) * WEATHERING_TINTS.length);
      weather = {
        tint: WEATHERING_TINTS[Math.min(pick, WEATHERING_TINTS.length - 1)]!,
        mix: WEATHER_MIX_MIN + unit(`wearmix:${place}|${i}`) * (WEATHER_MIX_MAX - WEATHER_MIX_MIN),
      };
    }
    const factor = variationFactor(material.color, variation, weather);
    // A geometry handed in twice must not be darkened twice.
    if (part.geometry.getAttribute('color')) part.geometry = part.geometry.clone();
    bakeInstanceTint(part.geometry, [factor.r, factor.g, factor.b]);
    part.material = variantMaterial(material);
  }
}
