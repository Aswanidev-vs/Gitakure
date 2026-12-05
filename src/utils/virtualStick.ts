// Pure math for the on-screen movement stick. Kept out of the Vue component so
// the clamping and the run threshold can be unit-tested without a DOM.

export interface StickVector {
  /** Normalized -1..1 horizontal push (screen right is positive). */
  x: number;
  /** Normalized -1..1 vertical push (screen down is positive). */
  y: number;
  /** 0 at rest, 1 at the edge of the ring. */
  magnitude: number;
  /** Knob offset in pixels, clamped to the ring radius. */
  offsetX: number;
  offsetY: number;
}

export interface StickMove {
  /** World-relative input: x = right, z = forward (screen up is -z). */
  x: number;
  z: number;
  run: boolean;
}

/** Fraction of the ring that counts as a deliberate run push. */
export const STICK_RUN_THRESHOLD = 0.85;

/**
 * Clamp a pointer offset to the stick ring and normalize it. A zero or negative
 * radius degrades to rest instead of dividing by zero.
 */
export function clampStick(dx: number, dy: number, radius: number): StickVector {
  const length = Math.hypot(dx, dy);
  if (radius <= 0 || length === 0) {
    return { x: 0, y: 0, magnitude: 0, offsetX: 0, offsetY: 0 };
  }
  const magnitude = Math.min(1, length / radius);
  const x = (dx / length) * magnitude;
  const y = (dy / length) * magnitude;
  return { x, y, magnitude, offsetX: x * radius, offsetY: y * radius };
}

/** Convert the stick vector to the same axes MovementSystem reads from WASD. */
export function stickToMove(stick: StickVector, runToggle = false): StickMove {
  const moving = stick.magnitude > 0;
  return {
    x: moving ? stick.x : 0,
    z: moving ? stick.y : 0,
    run: runToggle || stick.magnitude >= STICK_RUN_THRESHOLD,
  };
}
