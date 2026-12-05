import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { MovementSystem, applyDeadzone, STICK_DEADZONE } from '@/game/systems/MovementSystem';
import { clampStick, stickToMove, STICK_RUN_THRESHOLD } from '@/utils/virtualStick';

function stubWindow() {
  const win = {
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  return win;
}

function withWindow<T>(fn: () => T): T {
  const scope = globalThis as unknown as { window?: unknown };
  const previous = scope.window;
  scope.window = stubWindow();
  try {
    return fn();
  } finally {
    scope.window = previous;
  }
}

describe('gamepad dead zone', () => {
  it('reads rest inside the dead zone', () => {
    expect(applyDeadzone(0)).toBe(0);
    expect(applyDeadzone(STICK_DEADZONE * 0.9)).toBe(0);
    expect(applyDeadzone(-STICK_DEADZONE)).toBe(0);
  });

  it('rescales the remaining travel to a full 0..1 range without flipping sign', () => {
    expect(applyDeadzone(1)).toBeCloseTo(1, 6);
    expect(applyDeadzone(-1)).toBeCloseTo(-1, 6);
    const mid = applyDeadzone((1 + STICK_DEADZONE) / 2);
    expect(mid).toBeCloseTo(0.5, 6);
  });
});

describe('on-screen stick math', () => {
  it('clamps a drag beyond the ring to the ring edge, keeping direction', () => {
    const stick = clampStick(300, 0, 50);
    expect(stick.magnitude).toBe(1);
    expect(stick.x).toBeCloseTo(1, 6);
    expect(stick.y).toBeCloseTo(0, 6);
    expect(stick.offsetX).toBeCloseTo(50, 6);
  });

  it('is linear inside the ring', () => {
    const stick = clampStick(0, -25, 50);
    expect(stick.magnitude).toBeCloseTo(0.5, 6);
    expect(stick.x).toBeCloseTo(0, 6);
    expect(stick.y).toBeCloseTo(-0.5, 6);
  });

  it('degrades to rest for a zero or negative radius instead of dividing by zero', () => {
    expect(clampStick(10, 10, 0).magnitude).toBe(0);
    expect(clampStick(10, 10, -5).magnitude).toBe(0);
    expect(clampStick(0, 0, 50).magnitude).toBe(0);
  });

  it('maps screen-up to forward (-z), matching W', () => {
    const move = stickToMove(clampStick(0, -50, 50));
    expect(move.x).toBeCloseTo(0, 6);
    expect(move.z).toBeCloseTo(-1, 6);
    expect(move.run).toBe(true); // full push runs
  });

  it('keeps a gentle push at walking pace and honours the run toggle', () => {
    const gentle = stickToMove(clampStick(0, -10, 50));
    expect(gentle.run).toBe(false);
    expect(stickToMove(clampStick(0, -10, 50), true).run).toBe(true);
    expect(stickToMove(clampStick(0, -10, 50)).run).toBe(
      clampStick(0, -10, 50).magnitude >= STICK_RUN_THRESHOLD,
    );
  });

  it('reports no movement at rest', () => {
    expect(stickToMove(clampStick(0, 0, 50))).toEqual({ x: 0, z: 0, run: false });
  });
});

describe('MovementSystem virtual input', () => {
  it('moves the player in the same direction as the keyboard and stops on release', () =>
    withWindow(() => {
      const terrain = new TerrainSystem({ segments: 12 });
      const movement = new MovementSystem(terrain);
      movement.enable();
      const position = new THREE.Vector3(0, terrain.heightAt(0, 0), 0);
      const startZ = position.z;

      movement.setVirtualInput(0, -1);
      for (let i = 0; i < 30; i++) movement.update(1 / 60, position, 0);
      expect(position.z).toBeLessThan(startZ - 0.5);

      movement.setVirtualInput(0, 0);
      // Deceleration is damped, so let the slide settle before checking rest.
      for (let i = 0; i < 120; i++) movement.update(1 / 60, position, 0);
      const stoppedZ = position.z;
      for (let i = 0; i < 30; i++) movement.update(1 / 60, position, 0);
      expect(position.z).toBeCloseTo(stoppedZ, 3);
      expect(movement.speed).toBeLessThan(0.05);

      movement.disable();
      terrain.dispose();
    }));

  it('clamps a diagonal push to the unit circle so it is not faster than a straight line', () =>
    withWindow(() => {
      const terrain = new TerrainSystem({ segments: 12 });
      const movement = new MovementSystem(terrain);
      movement.enable();
      const position = new THREE.Vector3(0, terrain.heightAt(0, 0), 0);

      movement.setVirtualInput(1, 1);
      for (let i = 0; i < 60; i++) movement.update(1 / 60, position, 0);
      expect(movement.speed).toBeLessThanOrEqual(3.21); // diagonal is not faster than walk speed

      movement.disable();
      terrain.dispose();
    }));

  it('turns to face an interactable', () =>
    withWindow(() => {
      const terrain = new TerrainSystem({ segments: 12 });
      const movement = new MovementSystem(terrain);
      movement.enable();

      movement.faceToward(0, 0, 0, -5); // target straight ahead on -Z
      expect(movement.facingYaw).toBeCloseTo(Math.PI, 6);

      movement.disable();
      terrain.dispose();
    }));
});
