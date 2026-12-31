export type SetPiecePhase = 'undiscovered' | 'available' | 'active' | 'completed';

export interface SetPieceContext {
  playerX: number;
  playerZ: number;
  time: number;
  hasItem?: (id: string) => boolean;
  consumeItem?: (id: string, n?: number) => boolean;
  grantReward?: (id: string, n?: number) => void;
}

export interface SetPieceInteractResult {
  ok: boolean;
  message: string;
}

export interface FoxDenSnapshot {
  id: string;
  phase: SetPiecePhase;
  progress: number;
  title: string;
  hint: string;
}

export interface FoxDenSerialized {
  phase: SetPiecePhase;
  progress: number;
}

export class FoxDen {
  readonly id = 'fox-den';
  readonly title = 'The Fox Behind the Falls';
  phase: SetPiecePhase = 'undiscovered';
  progress = 0;
  hint = '';

  readonly DEN_X = 42;
  readonly DEN_Z = -30;
  readonly TRACK_X = 30;
  readonly TRACK_Z = -18;

  static readonly DEN_X = 42;
  static readonly DEN_Z = -30;
  static readonly TRACK_X = 30;
  static readonly TRACK_Z = -18;

  update(dt: number, ctx: SetPieceContext): void {
    void dt;
    const trackDist = Math.hypot(ctx.playerX - FoxDen.TRACK_X, ctx.playerZ - FoxDen.TRACK_Z);
    const denDist = Math.hypot(ctx.playerX - FoxDen.DEN_X, ctx.playerZ - FoxDen.DEN_Z);

    if (this.phase === 'undiscovered' && trackDist <= 6) {
      this.phase = 'available';
      this.hint = 'Fox tracks lead behind the waterfall.';
    } else if (this.phase === 'available' && denDist <= 5) {
      this.phase = 'active';
      this.hint = 'A fox watches from the den.';
    }
  }

  interact(ctx: SetPieceContext): SetPieceInteractResult {
    switch (this.phase) {
      case 'completed':
        return { ok: true, message: 'The fox curls beside you.' };
      case 'active': {
        if (ctx.hasItem?.('fish')) {
          ctx.consumeItem?.('fish', 1);
          ctx.grantReward?.('fox_companion', 1);
          this.phase = 'completed';
          this.progress = 1;
          this.hint = 'The fox follows you.';
          return { ok: true, message: 'A small fox takes the fish and follows you.' };
        }
        return { ok: false, message: 'A fox watches from the den. It seems hungry.' };
      }
      case 'available':
        return { ok: false, message: 'Follow the fox tracks behind the waterfall.' };
      default:
        return { ok: false, message: 'Nothing here yet.' };
    }
  }

  snapshot(): FoxDenSnapshot {
    return { id: this.id, phase: this.phase, progress: this.progress, title: this.title, hint: this.hint };
  }

  serialize(): FoxDenSerialized {
    return { phase: this.phase, progress: this.progress };
  }

  load(data: SetPiecePhase | { phase?: SetPiecePhase; progress?: number }): void {
    if (typeof data === 'string') {
      this.phase = data;
      return;
    }
    if (data && (data.phase === 'undiscovered' || data.phase === 'available' || data.phase === 'active' || data.phase === 'completed')) {
      this.phase = data.phase;
    }
    if (data && typeof data.progress === 'number') {
      this.progress = data.progress;
    }
  }
}
