// Adaptive render resolution — the fill-rate lever for integrated GPUs and
// software rasterisers.
//
// The device's CSS canvas never changes size. Only the internal drawing buffer
// is stepped down while frames are slow, then stepped back up once there is
// headroom. Effects, lights, shadows and the post chain are untouched: the
// scene is rendered exactly the same way, at fewer pixels. A machine that
// already holds the target frame time never leaves the top rung, so a fast GPU
// pays nothing for this.
//
// Pure and deterministic, so the policy is unit-tested without a browser.

/** Render scales, sharpest first. Each rung is ~20% fewer pixels than the last. */
export const RENDER_SCALES = [0.6, 0.7, 0.8, 0.9, 1] as const;

/** 60 fps is the frame budget; displays faster than that simply stay at 1. */
export const TARGET_FRAME_MS = 1000 / 60;
/** Give up pixels only below ~50 fps... */
const DOWN_RATIO = 1.2;
/** ...and take them back only above ~70 fps, so 60 fps sits in a dead band. */
const UP_RATIO = 0.85;
/** Decide on roughly half a second of frames. */
const WINDOW_MS = 500;
/** Stay below 50 fps for this long before giving up pixels, so a streaming
 * hitch cannot permanently lower the resolution of a machine that is fine. */
const DOWN_HOLD_MS = 1500;
/** Let the render targets settle (and the average recover) between steps. */
const COOLDOWN_MS = 1000;
/** Startup is shader compiles and the first chunk build, not steady state. */
const WARMUP_MS = 3000;
/** One very long frame is a hitch, not a slow GPU; clamp it into the average. */
const MAX_SAMPLE_MS = 200;
/** Exponential smoothing of the frame time, so one hitch cannot trigger a step. */
const SMOOTHING = 0.15;

export interface ResolutionScalerOptions {
  targetFrameMs?: number;
  warmupMs?: number;
}

export class ResolutionScaler {
  private index = RENDER_SCALES.length - 1;
  private ema = TARGET_FRAME_MS;
  private hasSample = false;
  private windowMs = 0;
  private cooldownMs = 0;
  private slowMs = 0;
  private warmupMs: number;
  private readonly warmupBudget: number;
  private readonly targetFrameMs: number;

  constructor(options: ResolutionScalerOptions = {}) {
    this.targetFrameMs = options.targetFrameMs ?? TARGET_FRAME_MS;
    this.warmupBudget = options.warmupMs ?? WARMUP_MS;
    this.warmupMs = this.warmupBudget;
    this.ema = this.targetFrameMs;
  }

  /** Current render scale in (0, 1]. */
  get scale(): number {
    return RENDER_SCALES[this.index]!;
  }

  /** Back to full resolution and a fresh warmup after a pipeline change. */
  reset(): void {
    this.index = RENDER_SCALES.length - 1;
    this.ema = this.targetFrameMs;
    this.hasSample = false;
    this.windowMs = 0;
    this.cooldownMs = 0;
    this.slowMs = 0;
    this.warmupMs = this.warmupBudget;
  }

  /**
   * Feed one rendered frame's wall time in milliseconds and get the scale to
   * use next. Callers apply it only when the value changes.
   */
  sample(frameMs: number): number {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return this.scale;

    if (this.warmupMs > 0) {
      // Real elapsed time, not clamped: a 4 fps fallback must not stretch the
      // warmup to minutes.
      this.warmupMs -= frameMs;
      return this.scale;
    }

    // Clamp only the average: a tab stall or a debugger pause must not be read
    // as "this GPU needs 5 s per frame", but a genuinely slow CPU-only fallback
    // (frames well over 200 ms) still counts as slow.
    const frame = Math.min(frameMs, MAX_SAMPLE_MS);
    this.ema = this.hasSample ? this.ema + (frame - this.ema) * SMOOTHING : frame;
    this.hasSample = true;
    this.windowMs += frameMs;
    if (this.windowMs < WINDOW_MS) return this.scale;
    this.windowMs = 0;
    if (this.cooldownMs > 0) {
      this.cooldownMs -= WINDOW_MS;
      return this.scale;
    }

    const slow = this.ema > this.targetFrameMs * DOWN_RATIO;
    this.slowMs = slow ? this.slowMs + WINDOW_MS : 0;

    if (this.slowMs >= DOWN_HOLD_MS && this.index > 0) {
      this.index -= 1;
      this.slowMs = 0;
      this.cooldownMs = COOLDOWN_MS;
    } else if (this.ema < this.targetFrameMs * UP_RATIO && this.index < RENDER_SCALES.length - 1) {
      this.index += 1;
      this.cooldownMs = COOLDOWN_MS;
    }
    return this.scale;
  }
}
