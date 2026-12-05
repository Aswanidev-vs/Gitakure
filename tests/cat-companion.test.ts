import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Cat } from '@/game/entities/Cat';

function run(cat: Cat, player: THREE.Vector3, seconds = 1, ground = 0) {
  for (let i = 0; i < seconds * 60; i++) {
    cat.update(1 / 60, player, () => ground);
  }
}

describe('cat companion', () => {
  it('pads toward the player and settles at a companion distance', () => {
    const cat = new Cat();
    cat.group.position.set(0, 0, 0);
    const player = new THREE.Vector3(10, 0, 0);

    run(cat, player, 4);

    expect(cat.group.position.x).toBeGreaterThan(1);
    const distance = Math.hypot(
      player.x - cat.group.position.x,
      player.z - cat.group.position.z,
    );
    expect(distance).toBeGreaterThan(1.4);
    expect(distance).toBeLessThan(2.2);
  });

  it('follows the terrain sampler instead of floating or sinking', () => {
    const cat = new Cat();
    cat.group.position.set(0, 0, 0);
    run(cat, new THREE.Vector3(8, 0, 0), 1, 2.4);
    expect(cat.group.position.y).toBeCloseTo(2.4, 1);
  });

  it('stays put when the player is already close', () => {
    const cat = new Cat();
    cat.group.position.set(0, 0, 0);
    run(cat, new THREE.Vector3(1, 0, 0), 1);
    expect(cat.group.position.x).toBeCloseTo(0, 5);
    expect(cat.group.position.z).toBeCloseTo(0, 5);
  });

  it('keeps idling at the bench when no player is passed', () => {
    const cat = new Cat();
    cat.group.position.set(4, 0.5, -2);
    for (let i = 0; i < 60; i++) cat.update(1 / 60);
    expect(cat.group.position.x).toBe(4);
    expect(cat.group.position.z).toBe(-2);
  });

  it('accepts a pet without throwing', () => {
    const cat = new Cat();
    expect(() => {
      cat.pet();
      cat.update(1 / 60, new THREE.Vector3(1, 0, 0), () => 0);
    }).not.toThrow();
  });
});
