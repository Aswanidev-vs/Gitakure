import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { blob, mergeColored } from '../geometry';

// §9 water-edge flora: floating lily pads. One merged, vertex-coloured geometry
// holding a low-poly pad disc with a small six-petal flower sitting at its
// centre. The instancer rotates flowerless pads half a turn about X so the
// bloom hangs beneath the opaque pad (hidden, and below the waterline), which
// keeps every lily in a single instanced draw call. Deterministic per seed.

/** Pad radius in metres before per-instance scaling. */
export const LILY_PAD_RADIUS = 0.42;

/** Lily palette: damp pad green, two petal creams and a warm pollen core. */
export const LILY_COLORS = {
  pad: 0x5a8847,
  petal: 0xf6e8ea,
  petalShade: 0xead2d8,
  core: 0xf2c46b,
} as const;

/** Local Y of the pad top / flower crown, exported for placement comments. */
export const LILY_PAD_Y = 0.025;

/**
 * One lily pad: a flattened circle at y≈0.025 with a small flower blob and
 * pollen core above it (centred slightly off the middle of the pad).
 */
export function createLilyPadGeometry(seed = 5): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];

  const pad = new THREE.CircleGeometry(LILY_PAD_RADIUS, 10);
  pad.rotateX(-Math.PI / 2);
  pad.translate(0, LILY_PAD_Y, 0);
  parts.push({ geometry: pad, color: new THREE.Color(LILY_COLORS.pad) });

  // Slightly off-centre so the bloom reads organic, but kept well inside the
  // pad radius so a flipped (flowerless) pad hides it completely.
  const ox = 0.06;
  const oz = -0.04;
  const petals = 6;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2 + rng.range(-0.12, 0.12);
    const petal = blob(0.078, 0.5, 5);
    petal.scale(1.3, 1, 0.78);
    petal.rotateY(-a);
    petal.translate(ox + Math.cos(a) * 0.085, 0.1 + rng.range(0, 0.015), oz + Math.sin(a) * 0.085);
    parts.push({
      geometry: petal,
      color: new THREE.Color(i % 2 ? LILY_COLORS.petal : LILY_COLORS.petalShade),
    });
  }

  const core = blob(0.05, 0.8, 5);
  core.translate(ox, 0.125, oz);
  parts.push({ geometry: core, color: new THREE.Color(LILY_COLORS.core) });

  return mergeColored(parts);
}
