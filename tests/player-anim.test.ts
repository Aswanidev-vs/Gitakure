import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';

// Minimal canvas stub: the character rigs paint face/shadow textures on
// construction, which needs a DOM in the browser but not in Node tests.
beforeAll(() => {
  const gradient = { addColorStop: () => {} };
  const ctx: Record<string, unknown> = new Proxy({}, {
    get: (target, prop) => prop in target ? target[prop as string] : () => gradient,
    set: (target, prop, value) => { target[prop as string] = value; return true; },
  });
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  });
});

const { Player } = await import('@/game/entities/Player');

describe('Player one-shot animations', () => {
  it('plays a harvest action and protects it from locomotion overrides', () => {
    const player = new Player();
    player.playAction('harvest', 0.9);
    player.setAnim('walk');
    player.update(0.016, 1);
    expect(player.currentAnim).toBe('harvest');
  });

  it('returns to idle after the action timer expires', () => {
    const player = new Player();
    player.playAction('wave', 0.5);
    for (let i = 0; i < 40; i++) player.update(0.02, 0);
    expect(player.currentAnim).toBe('idle');
  });
});

describe('Player seated pose', () => {
  // The rig faces +Z (the face quad sits at z=+0.22) and the legs hang -Y from
  // the hip, so a seated foot must land FORWARD of the hip. A positive hip
  // rotation puts both feet behind the seat, which is the bug this covers.
  const SANDAL_SOCKET = new THREE.Vector3(0, -0.56, 0.04);

  function seatedFootZ(gender: 'female' | 'male'): number {
    const player = new Player(gender);
    player.setAnim('sit');
    for (let i = 0; i < 40; i++) player.update(0.02, 0); // settle the blend
    player.group.updateMatrixWorld(true);

    const legL = player.group.getObjectByName('legL');
    expect(legL).toBeDefined();
    return SANDAL_SOCKET.clone().applyMatrix4(legL!.matrixWorld).z;
  }

  it('swings the legs forward, not behind, for the female rig', () => {
    expect(seatedFootZ('female')).toBeGreaterThan(0.2);
  });

  it('swings the legs forward, not behind, for the male rig', () => {
    expect(seatedFootZ('male')).toBeGreaterThan(0.2);
  });

  it('leaves the legs straight down when not seated', () => {
    const player = new Player('female');
    player.setAnim('idle');
    player.update(0.02, 0);
    player.group.updateMatrixWorld(true);
    const legL = player.group.getObjectByName('legL')!;
    const z = SANDAL_SOCKET.clone().applyMatrix4(legL.matrixWorld).z;
    expect(z).toBeCloseTo(0.04, 2);
  });
});
