import * as THREE from 'three';
import type { Weather } from '@/types';
import { sunDirection } from './sunMath';

// The one atmosphere clock. Sky gradient, sun/moon, key light, ambient,
// clouds and water mood all read from a single sampled state, so the sky can
// never say "sunset" while the light says "night" again. Weather dims and
// greys the same state instead of only touching fog density.

export interface AtmosphereSample {
  /** Shared sun direction (also drives the key light, clamped at night). */
  sunDir: THREE.Vector3;
  /** 0 at night, 1 at noon — drives stars, sun disc and fog warmth. */
  sunStrength: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  skySun: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiColor: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  cloudColor: THREE.Color;
  cloudOpacity: number;
}

interface Key {
  t: number;
  skyTop: number; skyHorizon: number; skySun: number; strength: number;
  sun: number; sunInt: number;
  hemi: number; hemiGround: number; hemiInt: number;
  fill: number; fillInt: number;
  cloud: number; cloudOpacity: number;
}

// One merged keyframe table: the old sky keys, the old light bands (now
// interpolated instead of stepped) and the old cloud keys, aligned on the
// same breakpoints so every consumer crosses thresholds together.
//
// Palette intent (golden-hour cozy village):
// - 0.25–0.30 sunrise/morning: warm gold light, saturated blue overhead,
//   peach horizon and rose-cream clouds — never pastel grey.
// - 0.72–0.74 golden hour (journey start + menu vista): peach-gold horizon
//   melting into soft periwinkle/teal-blue, pink/lavender clouds, and a strong
//   amber key light against a lower, cooler ambient so shadows model form.
// - 0.80–0.86 sunset/twilight and 0.00 night stay deep and cool.
const KEYS: Key[] = [
  { t: 0.00, skyTop: 0x0f1830, skyHorizon: 0x2f3a5c, skySun: 0x9fb4d8, strength: 0,
    sun: 0x9bbcff, sunInt: 0.72, hemi: 0x566fa6, hemiGround: 0x263640, hemiInt: 0.56,
    fill: 0x7894c2, fillInt: 0.28, cloud: 0x5c6a94, cloudOpacity: 0.32 },
  { t: 0.20, skyTop: 0x344a82, skyHorizon: 0xe58e72, skySun: 0xffc284, strength: 0.55,
    sun: 0xffc07a, sunInt: 2.5, hemi: 0x8ea2d8, hemiGround: 0x5c4a44, hemiInt: 0.86,
    fill: 0xffd2b8, fillInt: 0.36, cloud: 0xffbeb0, cloudOpacity: 0.62 },
  { t: 0.25, skyTop: 0x4a82c8, skyHorizon: 0xffb378, skySun: 0xffd48e, strength: 0.84,
    sun: 0xffc788, sunInt: 2.8, hemi: 0xa2c2f0, hemiGround: 0x6b6a3e, hemiInt: 0.94,
    fill: 0xffd8b6, fillInt: 0.42, cloud: 0xffd0bc, cloudOpacity: 0.74 },
  { t: 0.30, skyTop: 0x3d8cd2, skyHorizon: 0xffd399, skySun: 0xffe0a4, strength: 0.93,
    sun: 0xffe2b6, sunInt: 2.75, hemi: 0xa8d2ff, hemiGround: 0x77994c, hemiInt: 1.0,
    fill: 0xffdab4, fillInt: 0.42, cloud: 0xffe4ce, cloudOpacity: 0.8 },
  { t: 0.50, skyTop: 0x2f84d0, skyHorizon: 0xc4e4dc, skySun: 0xfff4d6, strength: 1,
    sun: 0xfff1d2, sunInt: 2.65, hemi: 0xb4dcff, hemiGround: 0x70964e, hemiInt: 1.0,
    fill: 0xffe4c6, fillInt: 0.4, cloud: 0xfff4e8, cloudOpacity: 0.72 },
  { t: 0.66, skyTop: 0x4e86ce, skyHorizon: 0xffcd94, skySun: 0xffe2ae, strength: 1,
    sun: 0xffd898, sunInt: 2.9, hemi: 0xa6c4f0, hemiGround: 0x708c4a, hemiInt: 0.94,
    fill: 0xffd4ac, fillInt: 0.44, cloud: 0xffd6bc, cloudOpacity: 0.74 },
  { t: 0.72, skyTop: 0x5e79c6, skyHorizon: 0xffb870, skySun: 0xffd18a, strength: 1,
    sun: 0xffbe6e, sunInt: 3.05, hemi: 0x98afdf, hemiGround: 0x75553a, hemiInt: 0.8,
    fill: 0xffc292, fillInt: 0.5, cloud: 0xffb4c2, cloudOpacity: 0.84 },
  { t: 0.74, skyTop: 0x6674c2, skyHorizon: 0xffaa64, skySun: 0xffca82, strength: 1,
    sun: 0xffb66a, sunInt: 3.15, hemi: 0x90a4da, hemiGround: 0x6a4a38, hemiInt: 0.78,
    fill: 0xffbe90, fillInt: 0.52, cloud: 0xffa4b6, cloudOpacity: 0.86 },
  { t: 0.80, skyTop: 0x3c4688, skyHorizon: 0xf2784e, skySun: 0xff9a5a, strength: 0.9,
    sun: 0xd06a52, sunInt: 1.05, hemi: 0x7a5c88, hemiGround: 0x2e2638, hemiInt: 0.68,
    fill: 0x9a6f9a, fillInt: 0.42, cloud: 0xc08aa6, cloudOpacity: 0.56 },
  { t: 0.86, skyTop: 0x26325e, skyHorizon: 0x93606e, skySun: 0xd98a78, strength: 0.35,
    sun: 0x9bbcff, sunInt: 0.8, hemi: 0x5e76a8, hemiGround: 0x273840, hemiInt: 0.56,
    fill: 0x7894c2, fillInt: 0.3, cloud: 0x6e6f94, cloudOpacity: 0.38 },
  { t: 1.00, skyTop: 0x0f1830, skyHorizon: 0x2f3a5c, skySun: 0x9fb4d8, strength: 0,
    sun: 0x9bbcff, sunInt: 0.72, hemi: 0x566fa6, hemiGround: 0x263640, hemiInt: 0.56,
    fill: 0x7894c2, fillInt: 0.28, cloud: 0x5c6a94, cloudOpacity: 0.32 },
];

/** How much direct light survives each weather. */
const WEATHER_DIM: Record<Weather, number> = {
  clear: 1,
  cloudy: 0.82,
  lightRain: 0.64,
  heavyRain: 0.46,
  mist: 0.9,
};

const WEATHER_GREY = new THREE.Color(0x8a94a0);
const scratch = new THREE.Color();

function lerpKeyColor(out: THREE.Color, a: number, b: number, k: number): THREE.Color {
  return out.copy(scratch.setHex(a)).lerp(scratch.setHex(b), k);
}

export class AtmosphereClock {
  readonly sample: AtmosphereSample = {
    sunDir: new THREE.Vector3(0, 1, 0),
    sunStrength: 1,
    skyTop: new THREE.Color(),
    skyHorizon: new THREE.Color(),
    skySun: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 2,
    hemiColor: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0.9,
    fillColor: new THREE.Color(),
    fillIntensity: 0.35,
    cloudColor: new THREE.Color(),
    cloudOpacity: 0.7,
  };

  /** Sample the atmosphere for a day fraction + weather. Reuses one object. */
  update(t: number, weather: Weather): AtmosphereSample {
    let a = KEYS[0]!;
    let b = KEYS[KEYS.length - 1]!;
    for (let i = 0; i < KEYS.length - 1; i++) {
      if (t >= KEYS[i]!.t && t <= KEYS[i + 1]!.t) {
        a = KEYS[i]!;
        b = KEYS[i + 1]!;
        break;
      }
    }
    const span = b.t - a.t || 1;
    const k = THREE.MathUtils.clamp((t - a.t) / span, 0, 1);
    const lerp = (x: number, y: number) => THREE.MathUtils.lerp(x, y, k);

    const s = this.sample;
    sunDirection(t, s.sunDir);
    const dim = WEATHER_DIM[weather] ?? 1;
    const grey = (1 - dim) * 0.55;

    lerpKeyColor(s.skyTop, a.skyTop, b.skyTop, k).lerp(WEATHER_GREY, grey);
    lerpKeyColor(s.skyHorizon, a.skyHorizon, b.skyHorizon, k).lerp(WEATHER_GREY, grey * 0.7);
    lerpKeyColor(s.skySun, a.skySun, b.skySun, k).lerp(WEATHER_GREY, grey);
    s.sunStrength = THREE.MathUtils.clamp(lerp(a.strength, b.strength), 0, 1) * (0.35 + 0.65 * dim);

    lerpKeyColor(s.sunColor, a.sun, b.sun, k).lerp(WEATHER_GREY, grey * 0.6);
    s.sunIntensity = lerp(a.sunInt, b.sunInt) * dim;
    lerpKeyColor(s.hemiColor, a.hemi, b.hemi, k).lerp(WEATHER_GREY, grey * 0.4);
    lerpKeyColor(s.hemiGround, a.hemiGround, b.hemiGround, k);
    s.hemiIntensity = lerp(a.hemiInt, b.hemiInt) * (0.55 + 0.45 * dim);
    lerpKeyColor(s.fillColor, a.fill, b.fill, k);
    s.fillIntensity = lerp(a.fillInt, b.fillInt) * dim;

    lerpKeyColor(s.cloudColor, a.cloud, b.cloud, k).lerp(WEATHER_GREY, grey * 0.8);
    s.cloudOpacity = Math.min(0.95, lerp(a.cloudOpacity, b.cloudOpacity) + (1 - dim) * 0.3);
    return s;
  }
}
