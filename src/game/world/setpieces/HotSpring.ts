export type SetPiecePhase = 'undiscovered' | 'available' | 'active' | 'completed';

export interface SetPieceContext {
  playerX: number;
  playerZ: number;
  time: number;
  hasItem?: (id: string) => boolean;
  consumeItem?: (id: string, n?: number) => boolean;
  grantReward?: (id: string, n?: number) => void;
}

export type HotSpringContext = SetPieceContext;

export interface SetPieceInteractResult {
  ok: boolean;
  message: string;
}

export type HotSpringInteractResult = SetPieceInteractResult;

export interface HotSpringSnapshot {
  id: string;
  phase: SetPiecePhase;
  title: string;
  hint: string;
  soakSeconds: number;
  buffActive: boolean;
  buffRemaining: number;
  visitedCount: number;
}

export interface HotSpringSerialized {
  phase: SetPiecePhase;
  soakSeconds: number;
  buffActive: boolean;
  buffRemaining: number;
  visitedCount: number;
}

export class HotSpring {
  readonly id = 'hot-spring';
  readonly title = 'The Warm Spring';
  phase: SetPiecePhase = 'undiscovered';
  soakSeconds = 0;
  buffActive = false;
  buffRemaining = 0;
  visitedCount = 0;

  readonly X = 58;
  readonly Z = 18;

  static readonly X = 58;
  static readonly Z = 18;

  private soaking = false;
  private buffGranted = false;
  private hint = '';

  setSoaking(v: boolean): void {
    this.soaking = !!v;
  }

  isSoaking(): boolean {
    return this.soaking;
  }

  update(dt: number, ctx: SetPieceContext): void {
    void ctx;
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

    if (this.phase === 'active' && this.soaking) {
      this.soakSeconds = Math.min(20, this.soakSeconds + step);
      if (!this.buffGranted && this.soakSeconds >= 8) {
        this.buffGranted = true;
        this.buffActive = true;
        this.buffRemaining = 120;
        this.visitedCount += 1;
        this.phase = 'completed';
        this.hint = 'The warmth stays with you.';
      }
    }

    if (this.buffActive && this.buffRemaining > 0) {
      this.buffRemaining = Math.max(0, this.buffRemaining - step);
      if (this.buffRemaining <= 0) {
        this.buffActive = false;
        this.buffRemaining = 0;
      }
    }
  }

  interact(ctx: SetPieceContext): SetPieceInteractResult {
    void ctx;
    switch (this.phase) {
      case 'undiscovered':
      case 'available':
        this.phase = 'active';
        this.hint = 'The water is warm. Rest here to ease your bones.';
        return { ok: true, message: 'The water is warm. Rest here to ease your bones.' };
      case 'active':
        return { ok: true, message: 'The water is warm. Rest here to ease your bones.' };
      case 'completed':
        return { ok: true, message: 'The warmth stays with you.' };
      default:
        return { ok: false, message: 'Nothing here yet.' };
    }
  }

  getBuffMultiplier(): number {
    return this.buffActive ? 1.25 : 1;
  }

  snapshot(): HotSpringSnapshot {
    return {
      id: this.id,
      phase: this.phase,
      title: this.title,
      hint: this.hint,
      soakSeconds: this.soakSeconds,
      buffActive: this.buffActive,
      buffRemaining: this.buffRemaining,
      visitedCount: this.visitedCount,
    };
  }

  serialize(): HotSpringSerialized {
    return {
      phase: this.phase,
      soakSeconds: this.soakSeconds,
      buffActive: this.buffActive,
      buffRemaining: this.buffRemaining,
      visitedCount: this.visitedCount,
    };
  }

  load(data: unknown): void {
    if (typeof data === 'string') {
      if (data === 'undiscovered' || data === 'available' || data === 'active' || data === 'completed') {
        this.phase = data as SetPiecePhase;
      }
      return;
    }
    if (!data || typeof data !== 'object') return;
    const d = data as Record<string, unknown>;
    if (d.phase === 'undiscovered' || d.phase === 'available' || d.phase === 'active' || d.phase === 'completed') {
      this.phase = d.phase as SetPiecePhase;
    }
    if (typeof d.soakSeconds === 'number' && Number.isFinite(d.soakSeconds)) {
      this.soakSeconds = Math.min(20, Math.max(0, d.soakSeconds));
    }
    if (typeof d.buffRemaining === 'number' && Number.isFinite(d.buffRemaining)) {
      this.buffRemaining = Math.max(0, d.buffRemaining);
    }
    if (typeof d.visitedCount === 'number' && Number.isFinite(d.visitedCount)) {
      this.visitedCount = Math.max(0, Math.floor(d.visitedCount));
    }
    if (typeof d.buffActive === 'boolean') {
      this.buffActive = d.buffActive;
    } else {
      this.buffActive = this.buffRemaining > 0;
    }
    // keep buffActive consistent with remaining
    if (this.buffRemaining <= 0) this.buffActive = false;
    this.buffGranted = this.phase === 'completed' || this.soakSeconds >= 8;
  }
}