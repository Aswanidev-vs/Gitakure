import type { Season } from '@/types';

export type SurgeState = 'idle' | 'active' | 'victory' | 'defeat';

export interface SurgeContext {
  timeOfDay: number;
  season: string | Season;
  day: number;
  intensity: number;
  litHearths: number;
  playerX: number;
  playerZ: number;
  threatsSpawned(threats: Array<{ kind: 'hollow' | 'rooter' | 'drifter'; id: string; x: number; z: number }>): void;
  onVictory(): void;
  onDefeat(): void;
  onTick(secondsLeft: number, progress: number): void;
}

export interface SurgeSaved {
  state?: SurgeState;
  secondsLeft?: number;
  progress?: number;
  relit?: number;
  targetLanterns?: number;
  tickAccum?: number;
}

export class ThinningSurge {
  state: SurgeState = 'idle';
  secondsLeft: number = 0;
  progress: number = 0;
  targetLanterns: number = 3;
  relit: number = 0;

  private tickAccum: number = 0;
  private ctx: SurgeContext | null = null;

  shouldTrigger(day: number, timeOfDay: number, season: Season | string, intensity: number): boolean {
    void season;
    if (this.state !== 'idle') return false;
    if (!Number.isFinite(day) || day < 2) return false;
    if (!Number.isFinite(intensity) || intensity < 0.55) return false;
    if (!Number.isFinite(timeOfDay) || timeOfDay < 0.72 || timeOfDay > 0.85) return false;
    return true;
  }

  begin(ctx: SurgeContext): void {
    this.state = 'active';
    this.secondsLeft = 90;
    this.relit = 0;
    this.progress = 0;
    this.tickAccum = 0;
    this.ctx = ctx;

    const px = Number.isFinite(ctx.playerX) ? ctx.playerX : 0;
    const pz = Number.isFinite(ctx.playerZ) ? ctx.playerZ : 0;

    const threats: Array<{ kind: 'hollow' | 'rooter' | 'drifter'; id: string; x: number; z: number }> = [
      { kind: 'hollow', id: 'surge-champion', x: px + 14, z: pz },
      { kind: 'rooter', id: 'surge-rooter-1', x: px + 8, z: pz + 4 },
      { kind: 'rooter', id: 'surge-rooter-2', x: px + 8, z: pz - 4 },
      { kind: 'drifter', id: 'surge-drifter-1', x: px + 4, z: pz + 2 },
    ];

    if (typeof ctx.threatsSpawned === 'function') ctx.threatsSpawned(threats);
    if (typeof ctx.onTick === 'function') ctx.onTick(this.secondsLeft, this.progress);
  }

  update(dt: number, ctx: SurgeContext): void {
    this.ctx = ctx;
    if (this.state !== 'active') return;

    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this.secondsLeft = Math.max(0, this.secondsLeft - step);
    this.progress = this.targetLanterns > 0 ? Math.min(1, Math.max(0, this.relit / this.targetLanterns)) : 1;

    // victory check
    if (this.relit >= this.targetLanterns) {
      this.progress = 1;
      this.state = 'victory';
      if (typeof ctx.onVictory === 'function') ctx.onVictory();
      if (typeof ctx.onTick === 'function') ctx.onTick(this.secondsLeft, this.progress);
      return;
    }

    // defeat check
    if (this.secondsLeft <= 0) {
      this.secondsLeft = 0;
      this.state = 'defeat';
      if (typeof ctx.onDefeat === 'function') ctx.onDefeat();
      if (typeof ctx.onTick === 'function') ctx.onTick(this.secondsLeft, this.progress);
      return;
    }

    // throttled onTick (~0.5s)
    this.tickAccum += step;
    if (this.tickAccum >= 0.5) {
      this.tickAccum -= 0.5;
      if (this.tickAccum > 0.5) this.tickAccum = 0;
      if (typeof ctx.onTick === 'function') ctx.onTick(this.secondsLeft, this.progress);
    }
  }

  relightLantern(): void {
    if (this.state !== 'active') return;
    if (this.relit < this.targetLanterns) this.relit += 1;
    if (this.relit > this.targetLanterns) this.relit = this.targetLanterns;
    this.progress = this.targetLanterns > 0 ? Math.min(1, this.relit / this.targetLanterns) : 1;
    if (this.relit >= this.targetLanterns) {
      this.progress = 1;
      this.state = 'victory';
      const c = this.ctx;
      if (c && typeof c.onVictory === 'function') c.onVictory();
    }
  }

  reset(): void {
    this.state = 'idle';
    this.secondsLeft = 0;
    this.progress = 0;
    this.relit = 0;
    this.tickAccum = 0;
  }

  serialize(): { state: SurgeState; secondsLeft: number; progress: number; relit: number; targetLanterns: number; tickAccum: number } {
    return {
      state: this.state,
      secondsLeft: this.secondsLeft,
      progress: this.progress,
      relit: this.relit,
      targetLanterns: this.targetLanterns,
      tickAccum: this.tickAccum,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;
    if (d.state === 'idle' || d.state === 'active' || d.state === 'victory' || d.state === 'defeat') {
      this.state = d.state as SurgeState;
    }
    if (typeof d.secondsLeft === 'number' && Number.isFinite(d.secondsLeft)) {
      this.secondsLeft = Math.max(0, d.secondsLeft);
    }
    if (typeof d.relit === 'number' && Number.isFinite(d.relit)) {
      this.relit = Math.max(0, Math.min(this.targetLanterns, Math.floor(d.relit)));
    }
    if (typeof d.targetLanterns === 'number' && Number.isFinite(d.targetLanterns) && d.targetLanterns > 0) {
      this.targetLanterns = Math.floor(d.targetLanterns);
      if (this.targetLanterns < 1) this.targetLanterns = 1;
    }
    if (typeof d.progress === 'number' && Number.isFinite(d.progress)) {
      this.progress = Math.min(1, Math.max(0, d.progress));
    } else {
      this.progress = this.targetLanterns > 0 ? Math.min(1, this.relit / this.targetLanterns) : 0;
    }
    if (typeof d.tickAccum === 'number' && Number.isFinite(d.tickAccum)) {
      this.tickAccum = Math.max(0, d.tickAccum);
    }
  }
}