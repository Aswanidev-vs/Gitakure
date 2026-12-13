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
const KEYS: Key[] = [
  { t: 0.00, skyTop: 0x101a33, skyHorizon: 0x35415f, skySun: 0x9fb4d8, strength: 0,
    sun: 0x9bbcff, sunInt: 0.72, hemi: 0x6079ab, hemiGround: 0x293b40, hemiInt: 0.58,
    fill: 0x7894c2, fillInt: 0.3, cloud: 0x6b769c, cloudOpacity: 0.3 },
  { t: 0.22, skyTop: 0x3f5a86, skyHorizon: 0xe6a07a, skySun: 0xffc98a, strength: 0.55,
    sun: 0xffcc88, sunInt: 2.6, hemi: 0x8faadc, hemiGround: 0x5e5240, hemiInt: 0.9,
    fill: 0xffdfc6, fillInt: 0.32, cloud: 0xffc9b0, cloudOpacity: 0.62 },
  { t: 0.30, skyTop: 0x6fa0c4, skyHorizon: 0xe8d9b8, skySun: 0xffe6b0, strength: 0.85,
    sun: 0xfff5dd, sunInt: 2.15, hemi: 0xc8e4ff, hemiGround: 0x6d8a52, hemiInt: 0.92,
    fill: 0xffe4c8, fillInt: 0.36, cloud: 0xfff3e4, cloudOpacity: 0.78 },
  { t: 0.50, skyTop: 0x5d96c2, skyHorizon: 0xdbe5da, skySun: 0xfff3d0, strength: 1,
    sun: 0xfff5dd, sunInt: 2.15, hemi: 0xc8e4ff, hemiGround: 0x6d8a52, hemiInt: 0.92,
    fill: 0xffe4c8, fillInt: 0.36, cloud: 0xfff6ea, cloudOpacity: 0.7 },
  { t: 0.68, skyTop: 0x6b9ed9, skyHorizon: 0xffd7a8, skySun: 0xfff3d6, strength: 1,
    sun: 0xfff5dd, sunInt: 2.3, hemi: 0xc8e4ff, hemiGround: 0x6d8a52, hemiInt: 0.92,
    fill: 0xffe4c8, fillInt: 0.36, cloud: 0xffd2b8, cloudOpacity: 0.68 },
  { t: 0.74, skyTop: 0x6b9ed9, skyHorizon: 0xffd7a8, skySun: 0xfff3d6, strength: 1,
    sun: 0xffcc88, sunInt: 2.6, hemi: 0x8faadc, hemiGround: 0x5e5240, hemiInt: 0.9,
    fill: 0xffdfc6, fillInt: 0.32, cloud: 0xffb9ae, cloudOpacity: 0.78 },
  { t: 0.80, skyTop: 0x394a86, skyHorizon: 0xe8734a, skySun: 0xffa05c, strength: 0.9,
    sun: 0xcc6655, sunInt: 0.95, hemi: 0x755885, hemiGround: 0x2a2536, hemiInt: 0.7,
    fill: 0x8a6f9a, fillInt: 0.4, cloud: 0xb98ba3, cloudOpacity: 0.5 },
  { t: 0.86, skyTop: 0x27335c, skyHorizon: 0x8d5f6a, skySun: 0xd78a78, strength: 0.35,
    sun: 0x9bbcff, sunInt: 0.72, hemi: 0x6079ab, hemiGround: 0x293b40, hemiInt: 0.58,
    fill: 0x7894c2, fillInt: 0.3, cloud: 0x707092, cloudOpacity: 0.36 },
  { t: 1.00, skyTop: 0x101a33, skyHorizon: 0x35415f, skySun: 0x9fb4d8, strength: 0,
    sun: 0x9bbcff, sunInt: 0.72, hemi: 0x6079ab, hemiGround: 0x293b40, hemiInt: 0.58,
    fill: 0x7894c2, fillInt: 0.3, cloud: 0x6b769c, cloudOpacity: 0.3 },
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
