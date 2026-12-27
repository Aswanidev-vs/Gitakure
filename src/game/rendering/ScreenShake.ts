// Screen shake / camera punch helper. Pure, dependency-free, allocation-free
// per frame: a single reusable offset object is mutated in place.
export class ScreenShake {
  private trauma = 0;
  private decayRate = 4; // 1 / duration (default 0.25s)
  private time = 0;
  private readonly _offset = { x: 0, y: 0 };
  private readonly maxTrauma = 1;

  punch(amount: number, duration = 0.25): void {
    const a = Number.isFinite(amount) ? amount : 0;
    const clamped = Math.max(0, Math.min(1, a));
    this.trauma = Math.min(this.maxTrauma, this.trauma + clamped);
    const d = Number.isFinite(duration) && duration > 0 ? duration : 0.25;
    this.decayRate = 1 / d;
    // Advance phase a touch so a fresh punch never lands on a zero crossing.
    this.time += 0.0001;
    this.recompute();
  }

  update(dt: number): { x: number; y: number } {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.trauma = Math.max(0, this.trauma - step * this.decayRate);
    this.time += step;
    this.recompute();
    return this._offset;
  }

  get offset(): { x: number; y: number } {
    return this._offset;
  }

  reset(): void {
    this.trauma = 0;
    this.time = 0;
    this.decayRate = 4;
    this._offset.x = 0;
    this._offset.y = 0;
  }

  private recompute(): void {
    const t = this.trauma;
    if (t <= 0) {
      this._offset.x = 0;
      this._offset.y = 0;
      return;
    }
    // Sine-based circular offset; magnitude equals trauma (0..1).
    this._offset.x = t * Math.cos(this.time * 23);
    this._offset.y = t * Math.sin(this.time * 23);
  }
}
