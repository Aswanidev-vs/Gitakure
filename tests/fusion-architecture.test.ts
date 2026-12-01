import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBridge } from '@/game/procedural/buildings/bridge';
import { createGhibliCottage } from '@/game/procedural/buildings/ghibliCottage';
import { createHouse } from '@/game/procedural/buildings/house';
import { createShrineSanctuary } from '@/game/procedural/buildings/shrine';
import { createTorii } from '@/game/procedural/buildings/torii';
import { createPagoda, createStoneLantern } from '@/game/procedural/props';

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

const meshesOf = (group: THREE.Group): THREE.Mesh[] => {
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  return meshes;
};

const vertexCount = (group: THREE.Group): number =>
  meshesOf(group).reduce((sum, mesh) => sum + mesh.geometry.getAttribute('position').count, 0);

describe('Kerala–Japanese fusion architecture', () => {
  it('gives the bridge stone abutments, rope lashings and amber lamps', () => {
    const bridge = createBridge({ seed: 5 });
    // Merged to one draw per material, but every plank and lashing is baked in.
    expect(meshesOf(bridge).length).toBeLessThanOrEqual(12);
    expect(vertexCount(bridge)).toBeGreaterThan(2000);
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
    expect(vertexCount(kerala)).toBeGreaterThan(vertexCount(japanese)); // jali + veranda rail
    expect(hasColor(japanese, 0x344c66)).toBe(true); // indigo noren
    expect(hasColor(japanese, 0xd8a94a)).toBe(true); // brass finials
  });

  it('adds upturned eaves and brass rings to the pagoda', () => {
    const pagoda = createPagoda({ tiers: 3, height: 10 });
    expect(hasColor(pagoda, 0xd8a94a)).toBe(true);
    expect(hasColor(pagoda, 0xffaa44)).toBe(true); // warm slit windows
  });

  it('keeps merged buildings on their authored footprint and height', () => {
    // Heights are the authored stacks: plinth + walls + roof tiers. They only hold
    // if every merged part kept its own pivot and transform.
    const expectations: Array<[THREE.Group, number]> = [
      [createGhibliCottage(), 4.372],
      [createShrineSanctuary({ scale: 1 }), 5.93],
      [createPagoda({ tiers: 4, height: 14 }), 11.658],
      [createStoneLantern({ withLight: false }), 1.66],
    ];
    for (const [group, top] of expectations) {
      const bounds = new THREE.Box3().setFromObject(group);
      expect(bounds.min.y).toBeCloseTo(0, 5);
      expect(bounds.max.y).toBeCloseTo(top, 2);
    }
  });
});
