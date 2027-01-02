// Fixed-timestep game loop with delta clamping and an accumulator.

export type UpdateFn = (dt: number, elapsed: number) => void;

export class GameLoop {
  private readonly fixedStep = 1 / 60;
  private readonly maxFrameTime = 0.25; // clamp to avoid spiral of death
  // Replaying a long backlog makes one rendered frame cost dozens of full sim
  // ticks, which lengthens the very stall that caused it. Keep the fixed step,
  // but drop the surplus instead of chasing it.
  private readonly maxCatchUpTicks = 2;
  private accumulator = 0;
  private lastTime = 0;
  private running = false;
  private rafId = 0;
  private readonly tickHandlers = new Set<UpdateFn>();
  private readonly renderHandlers = new Set<() => void>();
  private elapsed = 0;
  private tickCountTotal = 0;

  onTick(fn: UpdateFn): () => void {
    this.tickHandlers.add(fn);
    return () => this.tickHandlers.delete(fn);
  }

  onRender(fn: () => void): () => void {
    this.renderHandlers.add(fn);
    return () => this.renderHandlers.delete(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  get isRunning(): boolean {
    return this.running;
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (dt > this.maxFrameTime) dt = this.maxFrameTime;
    this.accumulator += dt;

    let ticks = 0;
    while (this.accumulator >= this.fixedStep) {
      if (ticks === this.maxCatchUpTicks) {
        this.accumulator = 0;
        break;
      }
      this.elapsed += this.fixedStep;
      this.tickCountTotal++;
      for (const fn of this.tickHandlers) fn(this.fixedStep, this.elapsed);
      this.accumulator -= this.fixedStep;
      ticks++;
    }

    for (const fn of this.renderHandlers) fn();
  };

  get tickCount(): number {
    return this.tickCountTotal;
  }

  get fixedTps(): number {
    return 1 / this.fixedStep;
  }
}
