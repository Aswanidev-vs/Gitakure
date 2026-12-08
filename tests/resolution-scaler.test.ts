import { describe, expect, it } from 'vitest';
import {
  RENDER_SCALES,
  ResolutionScaler,
  TARGET_FRAME_MS,
} from '@/game/rendering/ResolutionScaler';

function feed(scaler: ResolutionScaler, frameMs: number, frames: number): number {
  let scale = scaler.scale;
  for (let i = 0; i < frames; i++) scale = scaler.sample(frameMs);
  return scale;
}

function scaler(warmupMs = 0): ResolutionScaler {
  return new ResolutionScaler({ warmupMs });
}

describe('ResolutionScaler', () => {
  it('starts sharp and never spends resolution a fast machine does not need', () => {
    const s = scaler();
    expect(s.scale).toBe(1);
    expect(feed(s, TARGET_FRAME_MS, 600)).toBe(1);
    // A 120 Hz display (8.3 ms frames) must also stay at 1.
    expect(feed(s, 1000 / 120, 600)).toBe(1);
  });

  it('does not react to a short hitch but steps down under sustained slowness', () => {
    const s = scaler();
    expect(feed(s, 33, 20)).toBe(1); // under a second of 30 fps: not a verdict
    expect(feed(s, 33, 200)).toBeLessThan(1);
    expect(feed(s, 33, 1200)).toBe(RENDER_SCALES[0]);
  });

  it('climbs back one rung at a time once there is headroom', () => {
    const s = scaler();
    feed(s, 33, 1200);
    expect(s.scale).toBe(0.6);
    expect(feed(s, 8, 200)).toBeGreaterThan(0.6);
    expect(feed(s, 8, 800)).toBe(1);
  });

  it('sits still at 60 fps instead of oscillating between rungs', () => {
    const s = scaler();
    // Drop to 0.8, then run at a real 60 fps: neither threshold is crossed.
    while (s.scale > 0.8) feed(s, 33, 30);
    expect(s.scale).toBe(0.8);
    expect(feed(s, TARGET_FRAME_MS, 600)).toBe(0.8);
  });

  it('survives one long hitch but still adapts to a sustained slow renderer', () => {
    const s = scaler();
    expect(feed(s, 5000, 1)).toBe(1); // a single stall is clamped, not a step
    expect(feed(s, TARGET_FRAME_MS, 90)).toBe(1);
    expect(feed(s, 0, 30)).toBe(1);
    expect(feed(s, Number.NaN, 30)).toBe(1);
    // SwiftShader/CPU fallback frames can exceed the clamp; they still count.
    expect(feed(s, 250, 120)).toBeLessThan(1);
  });

  it('reaches the floor on a CPU-only fallback with multi-second frames', () => {
    const s = scaler();
    // Wall-clock warmup/windows: ~20 frames at 2 s each, not 20 minutes.
    expect(feed(s, 2000, 30)).toBe(RENDER_SCALES[0]);
  });

  it('ignores the warmup window after startup', () => {
    const warming = new ResolutionScaler({ warmupMs: 1000 });
    expect(feed(warming, 33, 31)).toBe(1);
    expect(feed(warming, 33, 60)).toBeLessThan(1);
  });

  it('returns to full resolution and rewinds the warmup on reset', () => {
    const s = new ResolutionScaler({ warmupMs: 1500 });
    feed(s, 33, 1200);
    expect(s.scale).toBe(0.6);
    s.reset();
    expect(s.scale).toBe(1);
    // The reset re-arms warmup, so an immediate slow frame cannot drop it.
    expect(feed(s, 33, 20)).toBe(1);
  });
});
