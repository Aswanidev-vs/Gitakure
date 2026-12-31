import type { SetPieceContext, SetPieceInteractResult, SetPiecePhase } from './FoxDen';

export interface BambooStrikeSnapshot {
  id: string;
  phase: SetPiecePhase;
  title: string;
  hint: string;
  round: number;
  maxRounds: number;
  bestStreak: number;
  sequence: string[];
  rewardClaimed: boolean;
}

export interface BambooStrikeSerialized {
  phase: SetPiecePhase;
  round: number;
  bestStreak: number;
  rewardClaimed: boolean;
}

const SEQUENCE_STEPS = ['left', 'right', 'up', 'down'] as const;

export class BambooStrike {
  readonly id = 'bamboo-strike';
  readonly title = 'The Bamboo Stand';
  phase: SetPiecePhase = 'undiscovered';
  hint = '';
  round = 0;
  readonly maxRounds = 3;
  bestStreak = 0;
  rewardClaimed = false;
  sequence: string[] = [];

  readonly X = -28;
  readonly Z = 26;

  static readonly X = -28;
  static readonly Z = 26;

  update(dt: number, ctx: SetPieceContext): void {
    void dt;
    const dist = Math.hypot(ctx.playerX - BambooStrike.X, ctx.playerZ - BambooStrike.Z);
    if (this.phase === 'undiscovered' && dist <= 8) {
      this.phase = 'available';
      this.hint = 'Fresh bamboo culms stand bound for a single clean cut.';
    }
  }

  startRound(): string[] {
    const length = 3 + this.round;
    const seq: string[] = [];
    for (let i = 0; i < length; i++) {
      seq.push(SEQUENCE_STEPS[(this.round + i) % SEQUENCE_STEPS.length]!);
    }
    this.sequence = seq;
    this.phase = 'active';
    return [...seq];
  }

  submitSequence(inputs: string[], ctx?: SetPieceContext): SetPieceInteractResult {
    if (this.phase !== 'active' && this.phase !== 'available') {
      return { ok: false, message: 'The stand is quiet.' };
    }
    if (this.sequence.length === 0) {
      this.startRound();
    }
    const matched =
      inputs.length === this.sequence.length &&
      inputs.every((step, idx) => step === this.sequence[idx]);

    if (!matched) {
      this.bestStreak = Math.max(this.bestStreak, this.round);
      this.round = 0;
      this.sequence = [];
      this.phase = 'available';
      return { ok: false, message: 'The blade slips. Breathe and try the cut again.' };
    }

    this.round += 1;
    this.bestStreak = Math.max(this.bestStreak, this.round);
    this.sequence = [];

    if (this.round >= this.maxRounds) {
      this.phase = 'completed';
      this.hint = 'Every culm stands cleanly parted.';
      if (!this.rewardClaimed) {
        this.rewardClaimed = true;
        ctx?.grantReward?.('bamboo_tool_mastery', 1);
      }
      return { ok: true, message: 'All three stands part at once. Your hands remember the rhythm.' };
    }

    this.phase = 'available';
    return { ok: true, message: `Clean cut (${this.round}/${this.maxRounds}). Ready the next stand.` };
  }

  interact(ctx: SetPieceContext): SetPieceInteractResult {
    if (this.phase === 'completed') {
      return { ok: true, message: 'Fresh shoots are already rising from the cut stalks.' };
    }
    if (this.phase === 'undiscovered') {
      this.phase = 'available';
    }
    const seq = this.startRound();
    void ctx;
    return {
      ok: true,
      message: `Strike in rhythm: ${seq.join(' → ')}.`,
    };
  }

  snapshot(): BambooStrikeSnapshot {
    return {
      id: this.id,
      phase: this.phase,
      title: this.title,
      hint: this.hint,
      round: this.round,
      maxRounds: this.maxRounds,
      bestStreak: this.bestStreak,
      sequence: [...this.sequence],
      rewardClaimed: this.rewardClaimed,
    };
  }

  serialize(): BambooStrikeSerialized {
    return {
      phase: this.phase,
      round: this.round,
      bestStreak: this.bestStreak,
      rewardClaimed: this.rewardClaimed,
    };
  }

  load(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const d = data as Record<string, unknown>;
    if (d.phase === 'undiscovered' || d.phase === 'available' || d.phase === 'active' || d.phase === 'completed') {
      this.phase = d.phase;
    }
    if (typeof d.round === 'number' && Number.isFinite(d.round)) {
      this.round = Math.max(0, Math.min(this.maxRounds, Math.floor(d.round)));
    }
    if (typeof d.bestStreak === 'number' && Number.isFinite(d.bestStreak)) {
      this.bestStreak = Math.max(0, Math.floor(d.bestStreak));
    }
    if (typeof d.rewardClaimed === 'boolean') {
      this.rewardClaimed = d.rewardClaimed;
    }
  }
}
