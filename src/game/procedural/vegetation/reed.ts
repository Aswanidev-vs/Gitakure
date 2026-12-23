import * as THREE from 'three';
import { Rng } from '@/utils/rng';
import { cone, mergeColored, transform } from '../geometry';

// §9 water-edge flora: riverbank reeds. One merged, vertex-coloured clump of
// tall thin blades in 2–3 greens, built at ~1 m and scaled 0.7–1.3× per
// instance so a stand reads ragged instead of hedged. Deterministic per seed.

/** Base height of the clump geometry in metres; the instancer scales it 0.7–1.3. */
export const REED_BASE_HEIGHT = 1;

/** Final in-world reed height band in metres (after instance scaling). */
export const REED_HEIGHT_BAND = { min: 0.7, max: 1.3 } as const;

/** Two-to-three greens for the blades: damp olive, mid reed, sunlit tip. */
export const REED_GREENS = [0x5c7d38, 0x779845, 0x90aa52] as const;

/**
 * One reed clump as a single merged geometry: a full ring of slender 3-sided
 * blades leaning outward from a small root crown. Tallest blade reaches 1 m.
 */
export function createReedClumpGeometry(seed = 7): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: THREE.Color }> = [];
  const blades = 9;

  for (let i = 0; i < blades; i++) {
    const angle = (i / blades) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const radius = rng.range(0.03, 0.17);
    // Blade 0 is the tall leader; the rest fan lower so the clump is ~1 m tall.
    const h = (i === 0 ? 1 : rng.range(0.62, 0.94)) * REED_BASE_HEIGHT;
    const blade = cone(rng.range(0.022, 0.034), h, 3);
    const lean = rng.range(0.05, 0.2);
    transform(blade, {
      rotZ: Math.cos(angle) * lean,
      rotX: Math.sin(angle) * lean,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
    });
    parts.push({
      geometry: blade,
      color: new THREE.Color(REED_GREENS[i % REED_GREENS.length]!),
    });
  }

  return mergeColored(parts);
}
