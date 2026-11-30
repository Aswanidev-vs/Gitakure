import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBridge } from '@/game/procedural/buildings/bridge';
import { createHouse } from '@/game/procedural/buildings/house';
import { createTorii } from '@/game/procedural/buildings/torii';
import { createPagoda } from '@/game/procedural/props';

const hasColor = (group: THREE.Group, hex: number): boolean => {
  let found = false;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (material.color?.getHex() === hex) found = true;
    }
  });
  return found;
};

describe('Kerala–Japanese fusion architecture', () => {
  it('gives the bridge stone abutments, rope lashings and amber lamps', () => {
    const bridge = createBridge({ seed: 5 });
    expect(bridge.children.length).toBeGreaterThan(70);
    expect(hasColor(bridge, 0xd9c49a)).toBe(true); // rope lashings
    expect(hasColor(bridge, 0x9c5f42)).toBe(true); // laterite abutments
    expect(hasColor(bridge, 0xffaa44)).toBe(true); // shoji-glow bridge lamps
  });

  it('gives the shrine shimenawa rope, shide and laterite lamps', () => {
    const torii = createTorii({ seed: 3 });
    expect(hasColor(torii, 0xd9c49a)).toBe(true); // shimenawa
    expect(hasColor(torii, 0xf2e8d5)).toBe(true); // shide
    expect(hasColor(torii, 0x9c5f42)).toBe(true); // oil-lamp pedestals
  });

  it('uses jali screens and laterite brackets on Kerala houses, noren on Japanese houses', () => {
    const kerala = createHouse({ style: 'kerala', seed: 2 });
    const japanese = createHouse({ style: 'japanese', seed: 2 });
    expect(hasColor(kerala, 0x9c5f42)).toBe(true); // carved brackets
    expect(kerala.children.length).toBeGreaterThan(japanese.children.length); // jali + veranda rail
    expect(hasColor(japanese, 0x344c66)).toBe(true); // indigo noren
    expect(hasColor(japanese, 0xd8a94a)).toBe(true); // brass finials
  });

  it('adds upturned eaves and brass rings to the pagoda', () => {
    const pagoda = createPagoda({ tiers: 3, height: 10 });
    expect(hasColor(pagoda, 0xd8a94a)).toBe(true);
    expect(hasColor(pagoda, 0xffaa44)).toBe(true); // warm slit windows
  });
});
