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
const { buildMaleCharacter } = await import('@/game/entities/CharacterFactory');

describe('Male character rig matches male.md', () => {
  function rig() {
    const r = buildMaleCharacter();
    r.root.updateMatrixWorld(true);
    return r;
  }

  it('stands with the soles on y = 0, not sunk into the ground', () => {
    const r = rig();
    const box = new THREE.Box3().setFromObject(r.root);
    // The rig contract is explicit: "Ground plane at y = 0; soles sit on y = 0".
    // This was -0.040 (4 cm underground) before the leg chain was corrected.
    expect(box.min.y).toBeGreaterThan(-0.005);
    expect(box.min.y).toBeLessThan(0.005);
  });

  it('tapers the tunic 0.24 at the chest to 0.28 at the hem, per spec', () => {
    const r = rig();
    const tunic = r.torso.children[0] as THREE.Mesh;
    const params = (tunic.geometry as THREE.CylinderGeometry).parameters;
    expect(params.radiusTop).toBeCloseTo(0.24, 5);
    expect(params.radiusBottom).toBeCloseTo(0.28, 5);
  });

  it('keeps the spec rig pivots', () => {
    const r = rig();
    expect(r.torso.position.y).toBeCloseTo(1.2, 5);
    expect(r.head.position.y).toBeCloseTo(0.62, 5);
    expect(r.head.scale.x).toBeCloseTo(0.7, 5);
    expect(r.armL.position.x).toBeCloseTo(-0.32, 5);
    expect(r.armR.position.x).toBeCloseTo(0.32, 5);
    expect(r.legL.position.x).toBeCloseTo(-0.15, 5);
    expect(r.legR.position.x).toBeCloseTo(0.15, 5);
  });
});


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

  it('drives the seated pose from setAnimState("sit")', () => {
    const player = new Player('female');
    player.setAnimState('sit');
    expect(player.currentAnim).toBe('sit');
    for (let i = 0; i < 40; i++) player.update(0.02, 0); // settle the blend
    player.group.updateMatrixWorld(true);

    const legL = player.group.getObjectByName('legL')!;
    const z = SANDAL_SOCKET.clone().applyMatrix4(legL.matrixWorld).z;
    expect(z).toBeGreaterThan(0.2);
  });

  it('returns to idle from setAnimState("idle") after sitting', () => {
    const player = new Player('female');
    player.setAnimState('sit');
    player.update(0.02, 0);
    expect(player.currentAnim).toBe('sit');

    player.setAnimState('idle');
    expect(player.currentAnim).toBe('idle');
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

describe('Player run and landing', () => {
  it('promotes a walk to a run from speed alone', () => {
    const player = new Player();
    player.setAnim('walk');
    player.update(1 / 60, 6);
    expect(player.currentAnim).toBe('run');
  });

  it('falls back to a walk once the speed drops (hysteresis)', () => {
    const player = new Player();
    player.setAnim('walk');
    player.update(1 / 60, 6);
    expect(player.currentAnim).toBe('run');
    player.update(1 / 60, 1);
    expect(player.currentAnim).toBe('walk');
  });

  it('bends the knees on a landing and eases them back out', () => {
    const player = new Player('female');
    player.setAnim('idle');
    player.update(1 / 60, 0);
    const legL = player.group.getObjectByName('legL')!;
    const before = legL.rotation.x;

    player.triggerLand();
    player.update(1 / 60, 0);
    expect(legL.rotation.x).toBeLessThan(before - 0.05);

    for (let i = 0; i < 30; i++) player.update(1 / 60, 0);
    expect(legL.rotation.x).toBeCloseTo(0, 2);
  });

  it('keeps the turn lean inside its clamp', () => {
    const player = new Player();
    player.setAnim('walk');
    let previous = 0;
    for (let i = 0; i < 40; i++) {
      player.setFacing(i * 0.35);
      player.update(1 / 60, 3);
      const rig = player.group.children.find((c) => c.name.startsWith('character-'))!;
      expect(Math.abs(rig.rotation.z)).toBeLessThanOrEqual(0.1201);
      previous = rig.rotation.z;
    }
    expect(Number.isFinite(previous)).toBe(true);
  });
});
