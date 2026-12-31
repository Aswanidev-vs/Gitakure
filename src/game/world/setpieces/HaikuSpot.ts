import type { SetPieceContext, SetPieceInteractResult, SetPiecePhase } from './FoxDen';

export interface HaikuEntry {
  lines: [string, string, string];
  composedAt: number;
}

export interface HaikuSpotSnapshot {
  id: string;
  phase: SetPiecePhase;
  title: string;
  hint: string;
  composedCount: number;
  lastPoem: HaikuEntry | null;
}

export interface HaikuSpotSerialized {
  phase: SetPiecePhase;
  poems: HaikuEntry[];
}

export const HAIKU_PROMPTS = {
  opening: [
    'Silver mist on reeds',
    'Warm stones hold the sun',
    'Lanterns drift downstream',
  ],
  middle: [
    'the backwater breathes and stills',
    'herons wait without a sound',
    'monsoon clouds fold through the palms',
  ],
  closing: [
    'home remembers me',
    'dusk forgets to rush',
    'quiet stays behind',
  ],
} as const;

export class HaikuSpot {
  readonly id = 'haiku-spot';
  readonly title = 'The Cedar Vista';
  phase: SetPiecePhase = 'undiscovered';
  hint = '';
  poems: HaikuEntry[] = [];

  readonly X = -14;
  readonly Z = -46;

  static readonly X = -14;
  static readonly Z = -46;

  update(dt: number, ctx: SetPieceContext): void {
    void dt;
    const dist = Math.hypot(ctx.playerX - HaikuSpot.X, ctx.playerZ - HaikuSpot.Z);
    if (this.phase === 'undiscovered' && dist <= 7) {
      this.phase = 'available';
      this.hint = 'A flat cedar bench overlooks the whole valley.';
    }
  }

  compose(
    openingIdx: number,
    middleIdx: number,
    closingIdx: number,
    ctx?: SetPieceContext,
  ): SetPieceInteractResult {
    const o = HAIKU_PROMPTS.opening[Math.abs(openingIdx) % HAIKU_PROMPTS.opening.length]!;
    const m = HAIKU_PROMPTS.middle[Math.abs(middleIdx) % HAIKU_PROMPTS.middle.length]!;
    const c = HAIKU_PROMPTS.closing[Math.abs(closingIdx) % HAIKU_PROMPTS.closing.length]!;

    const entry: HaikuEntry = {
      lines: [o, m, c],
      composedAt: ctx?.time ?? 0,
    };
    this.poems.push(entry);

    const first = this.phase !== 'completed';
    this.phase = 'completed';
    this.hint = 'Your verse is kept beside the cedar bench.';
    if (first) {
      ctx?.grantReward?.('valley_keepsake_haiku', 1);
    }

    return {
      ok: true,
      message: `${o} / ${m} / ${c}`,
    };
  }

  interact(ctx: SetPieceContext): SetPieceInteractResult {
    if (this.phase === 'undiscovered') {
      this.phase = 'available';
    }
    if (this.phase === 'completed' && this.poems.length > 0) {
      const last = this.poems[this.poems.length - 1]!;
      return {
        ok: true,
        message: `You recall your verse: ${last.lines.join(' / ')}`,
      };
    }
    this.phase = 'active';
    const seed = Math.floor(Math.abs(ctx.time ?? 0));
    return this.compose(seed, seed + 1, seed + 2, ctx);
  }

  snapshot(): HaikuSpotSnapshot {
    return {
      id: this.id,
      phase: this.phase,
      title: this.title,
      hint: this.hint,
      composedCount: this.poems.length,
      lastPoem: this.poems.length > 0 ? this.poems[this.poems.length - 1]! : null,
    };
  }

  serialize(): HaikuSpotSerialized {
    return {
      phase: this.phase,
      poems: this.poems.map((p) => ({ lines: [...p.lines] as [string, string, string], composedAt: p.composedAt })),
    };
  }

  load(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const d = data as Record<string, unknown>;
    if (d.phase === 'undiscovered' || d.phase === 'available' || d.phase === 'active' || d.phase === 'completed') {
      this.phase = d.phase;
    }
    if (Array.isArray(d.poems)) {
      this.poems = d.poems
        .filter((p): p is HaikuEntry => !!p && Array.isArray((p as HaikuEntry).lines) && (p as HaikuEntry).lines.length === 3)
        .map((p) => ({
          lines: [String(p.lines[0]), String(p.lines[1]), String(p.lines[2])],
          composedAt: typeof p.composedAt === 'number' && Number.isFinite(p.composedAt) ? p.composedAt : 0,
        }));
    }
  }
}
