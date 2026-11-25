// A tiny timing minigame, Stardew-style: cast, wait for a bite, then reel
// inside the bite window. Pure logic driven by elapsed seconds so it is
// deterministic and testable without a renderer.

export type FishingPhase = 'idle' | 'waiting' | 'bite' | 'caught' | 'missed';

const WAIT_SECONDS = 1.6;
const BITE_WINDOW = 0.9;

export class FishingSystem {
  phase: FishingPhase = 'idle';
  private timer = 0;

  get progress(): number {
    if (this.phase === 'waiting') return Math.min(1, this.timer / WAIT_SECONDS);
    if (this.phase === 'bite') return Math.min(1, this.timer / BITE_WINDOW);
    return 0;
  }

  cast(): boolean {
    if (this.phase !== 'idle') return false;
    this.phase = 'waiting';
    this.timer = 0;
    return true;
  }

  /** Reel in. Returns the catch id on success, null otherwise. */
  reel(): string | null {
    if (this.phase === 'bite') {
      this.phase = 'caught';
      return 'fish';
    }
    if (this.phase === 'waiting') this.phase = 'missed';
    return null;
  }

  reset(): void {
    this.phase = 'idle';
    this.timer = 0;
  }

  update(dt: number): void {
    if (this.phase === 'waiting') {
      this.timer += dt;
      if (this.timer >= WAIT_SECONDS) {
        this.phase = 'bite';
        this.timer = 0;
      }
    } else if (this.phase === 'bite') {
      this.timer += dt;
      if (this.timer >= BITE_WINDOW) this.phase = 'missed';
    }
  }
}
