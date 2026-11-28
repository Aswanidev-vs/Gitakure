import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import {
  MovementSystem,
  moveInputToDir,
  createJumpState,
  startJump,
  stepJump,
  GRAVITY,
  JUMP_VELOCITY,
} from '@/game/systems/MovementSystem';

function simulate(seconds: number, dt = 1 / 60) {
  const state = createJumpState();
  startJump(state);
  let apex = 0;
  let landedAt = -1;
  for (let t = 0; t < seconds; t += dt) {
    stepJump(state, dt);
    apex = Math.max(apex, state.offset);
    if (!state.airborne && landedAt < 0) landedAt = t + dt;
  }
  return { state, apex, landedAt };
}

describe('jump physics', () => {
  it('is grounded and inert until launched', () => {
    const state = createJumpState();
    expect(state.airborne).toBe(false);
    stepJump(state, 1 / 60);
    expect(state.offset).toBe(0);
    expect(state.velocity).toBe(0);
  });

  it('rises, reaches a sensible apex, and lands back on the ground', () => {
    const { state, apex, landedAt } = simulate(2);

    // v^2 / 2g for the configured launch speed.
    const expectedApex = (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * Math.abs(GRAVITY));
    expect(apex).toBeGreaterThan(expectedApex * 0.9);
    expect(apex).toBeLessThan(expectedApex * 1.1);
    expect(apex).toBeGreaterThan(0.5); // clears a low garden wall
    expect(apex).toBeLessThan(2); // never floats

    expect(landedAt).toBeGreaterThan(0.4);
    expect(landedAt).toBeLessThan(1.2);
    expect(state.airborne).toBe(false);
    expect(state.offset).toBe(0);
  });

  it('ignores a second launch while already airborne (no double jump)', () => {
    const state = createJumpState();
    expect(startJump(state)).toBe(true);
    const afterFirst = state.velocity;
    stepJump(state, 0.1);
    expect(startJump(state)).toBe(false);
    expect(state.velocity).toBeLessThan(afterFirst);
  });

  it('can launch again once it has landed', () => {
    const state = createJumpState();
    startJump(state);
    for (let i = 0; i < 200 && state.airborne; i++) stepJump(state, 1 / 60);
    expect(state.airborne).toBe(false);
    expect(startJump(state)).toBe(true);
  });
});

describe('moveInputToDir (camera-relative movement)', () => {
  it('matches world-axis WASD at yaw 0', () => {
    expect(moveInputToDir(0, -1, 0)).toEqual({ x: 0, z: -1 }); // W => -Z
    expect(moveInputToDir(0, 1, 0)).toEqual({ x: 0, z: 1 }); // S => +Z
    expect(moveInputToDir(-1, 0, 0)).toEqual({ x: -1, z: 0 }); // A => -X
    expect(moveInputToDir(1, 0, 0)).toEqual({ x: 1, z: 0 }); // D => +X
  });

  it('keeps W pointing away from the camera after a 90° orbit', () => {
    // Camera orbited to +X looking toward -X: forward (W) is -X, right (D) is -Z.
    const w = moveInputToDir(0, -1, Math.PI / 2);
    expect(w.x).toBeCloseTo(-1, 6);
    expect(w.z).toBeCloseTo(0, 6);
    const d = moveInputToDir(1, 0, Math.PI / 2);
    expect(d.x).toBeCloseTo(0, 6);
    expect(d.z).toBeCloseTo(-1, 6);
  });

  it('is orthonormal at arbitrary yaw (unit length, perpendicular)', () => {
    const yaw = 0.7;
    const w = moveInputToDir(0, -1, yaw);
    const d = moveInputToDir(1, 0, yaw);
    expect(Math.hypot(w.x, w.z)).toBeCloseTo(1, 6);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1, 6);
    expect(w.x * d.x + w.z * d.z).toBeCloseTo(0, 6);
  });
});
describe('MovementSystem jump wiring', () => {
  // MovementSystem.adds window keydown listeners in enable(), so stub a minimal
  // window and drive the real handler rather than re-testing the pure maths.
  function stubWindow() {
    const handlers: Record<string, Array<(e: unknown) => void>> = {};
    const win = {
      addEventListener: (t: string, fn: (e: unknown) => void) => {
        (handlers[t] ??= []).push(fn);
      },
      removeEventListener: (t: string, fn: (e: unknown) => void) => {
        const list = handlers[t];
        if (!list) return;
        const i = list.indexOf(fn);
        if (i !== -1) list.splice(i, 1);
      },
    };
    return { handlers, win };
  }

  function press(handlers: Record<string, Array<(e: unknown) => void>>, code: string, shiftKey = false) {
    for (const fn of handlers.keydown ?? []) {
      fn({ code, repeat: false, shiftKey, preventDefault() {} });
    }
  }

  function run(shiftKey: boolean) {
    const { handlers, win } = stubWindow();
    const scope = globalThis as unknown as { window?: unknown };
    const previous = scope.window;
    scope.window = win;
    try {
      const terrain = new TerrainSystem({ segments: 12 });
      const movement = new MovementSystem(terrain);
      movement.enable();

      const position = new THREE.Vector3(0, terrain.heightAt(0, 0), 0);
      const groundY = position.y;

      press(handlers, 'Space', shiftKey);
      const airborneAfterOnePress = movement.isAirborne;

      for (let i = 0; i < 8; i++) movement.update(1 / 60, position, 0);
      const rise = position.y - groundY;

      movement.disable();
      terrain.dispose();
      return { airborneAfterOnePress, rise };
    } finally {
      scope.window = previous;
    }
  }

  it('leaves the ground on ONE Space press', () => {
    const { airborneAfterOnePress, rise } = run(false);
    expect(airborneAfterOnePress).toBe(true);
    expect(rise).toBeGreaterThan(0.2);
  });

  it('also jumps on one Space press while Shift (run) is held', () => {
    // Shift+Space used to be bound to pause in App.vue, which stopped the loop
    // before the jump could integrate - the jump then only appeared on the
    // second press. Jump must work with Shift held.
    const { airborneAfterOnePress, rise } = run(true);
    expect(airborneAfterOnePress).toBe(true);
    expect(rise).toBeGreaterThan(0.2);
  });

  it('drops a queued jump when the loop pauses mid-air', () => {
    const { handlers, win } = stubWindow();
    const scope = globalThis as unknown as { window?: unknown };
    const previous = scope.window;
    scope.window = win;
    try {
      const terrain = new TerrainSystem({ segments: 12 });
      const movement = new MovementSystem(terrain);
      movement.enable();
      const position = new THREE.Vector3(0, terrain.heightAt(0, 0), 0);

      press(handlers, 'Space');
      expect(movement.isAirborne).toBe(true);

      // Pause stops the loop; the jump must not stay armed forever.
      movement.cancelJump();
      expect(movement.isAirborne).toBe(false);
      expect(movement.jumpOffset).toBe(0);

      movement.disable();
      terrain.dispose();
    } finally {
      scope.window = previous;
    }
  });
});
