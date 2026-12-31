import type { SetPieceContext, SetPieceInteractResult, SetPiecePhase } from './FoxDen';

export type ShrineOfferingId = 'calm' | 'harvest' | 'rain';

export interface ShrineSetPieceSnapshot {
  id: string;
  phase: SetPiecePhase;
  title: string;
  hint: string;
  offeringsMade: number;
  activeBlessing: ShrineOfferingId | null;
}

export interface ShrineSetPieceSerialized {
  phase: SetPiecePhase;
  offeringsMade: number;
  activeBlessing: ShrineOfferingId | null;
}

const OFFERING_CYCLE: readonly ShrineOfferingId[] = ['calm', 'harvest', 'rain'];

export class ShrineSetPiece {
  readonly id = 'hillside-shrine';
  readonly title = 'The Banyan & Torii Shrine';
  phase: SetPiecePhase = 'available';
  hint = 'A brass bell hangs beneath cedar eaves and a stone lamp.';
  offeringsMade = 0;
  activeBlessing: ShrineOfferingId | null = null;

  readonly X = 8;
  readonly Z = -34;

  static readonly X = 8;
  static readonly Z = -34;

  update(dt: number, ctx: SetPieceContext): void {
    void dt;
    const dist = Math.hypot(ctx.playerX - ShrineSetPiece.X, ctx.playerZ - ShrineSetPiece.Z);
    if (dist <= 7 && this.phase === 'undiscovered') {
      this.phase = 'available';
    }
  }

  pray(offering: ShrineOfferingId, ctx?: SetPieceContext): SetPieceInteractResult {
    this.activeBlessing = offering;
    this.offeringsMade += 1;
    this.phase = 'completed';
    if (this.offeringsMade === 1) {
      ctx?.grantReward?.('shrine_bell_charm', 1);
    }
    const messages: Record<ShrineOfferingId, string> = {
      calm: 'The brass bell rings once. The valley grows quiet around you.',
      harvest: 'Incense curls over the stone. Tomorrow’s beds will answer kindly.',
      rain: 'Cool wind brushes the lanterns. The river welcomes soft rain.',
    };
    this.hint = messages[offering];
    return { ok: true, message: messages[offering] };
  }

  interact(ctx: SetPieceContext): SetPieceInteractResult {
    const next = OFFERING_CYCLE[this.offeringsMade % OFFERING_CYCLE.length]!;
    return this.pray(next, ctx);
  }

  snapshot(): ShrineSetPieceSnapshot {
    return {
      id: this.id,
      phase: this.phase,
      title: this.title,
      hint: this.hint,
      offeringsMade: this.offeringsMade,
      activeBlessing: this.activeBlessing,
    };
  }

  serialize(): ShrineSetPieceSerialized {
    return {
      phase: this.phase,
      offeringsMade: this.offeringsMade,
      activeBlessing: this.activeBlessing,
    };
  }

  load(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const d = data as Record<string, unknown>;
    if (d.phase === 'undiscovered' || d.phase === 'available' || d.phase === 'active' || d.phase === 'completed') {
      this.phase = d.phase;
    }
    if (typeof d.offeringsMade === 'number' && Number.isFinite(d.offeringsMade)) {
      this.offeringsMade = Math.max(0, Math.floor(d.offeringsMade));
    }
    if (d.activeBlessing === 'calm' || d.activeBlessing === 'harvest' || d.activeBlessing === 'rain' || d.activeBlessing === null) {
      this.activeBlessing = d.activeBlessing;
    }
  }
}
