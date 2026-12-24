import type { CultureId } from '@/game/world/BasinSystem';

// The Gentle Melody: river, breeze, village and journey compose the world's
// living soundtrack. Fixed voice budget, deterministic phrases, no score.

export const MAX_MELODY_VOICES = 8;
export type MelodyLayer = 'river' | 'breeze' | 'village' | 'journey';

export interface MelodyNote {
  layer: MelodyLayer;
  /** Pentatonic/modal scale degree (0..4). */
  degree: number;
  octave: number;
  /** Seconds. */
  duration: number;
  gain: number;
  voice: number;
  /** Frequency in Hz, derived from the culture's mode. */
  hz: number;
}

/** Each culture owns a distinct five-note mode so the valley sounds like itself. */
export const CULTURE_MODES: Readonly<Record<CultureId, readonly number[]>> = {
  surali: [0, 2, 4, 7, 9],   // udava-like pentatonic, luminous
  vayara: [0, 2, 3, 7, 10],  // open, unresolved
  niruna: [0, 3, 5, 7, 10],  // quiet, spacious
  arvale: [0, 2, 5, 7, 9],   // grounded, stern-warm
  elyra: [0, 2, 4, 7, 11],   // measured, lyre-like
};

const ROOT_HZ = 220; // A3
const VERB_INTERVALS: Readonly<Record<string, readonly number[]>> = {
  bridge: [0, 4, 7],
  meal: [0, 2, 4],
  child: [0, 4, 7, 9],
  lantern: [2, 4, 7],
  hearth: [0, 7],
  gift: [0, 2],
  chart: [0, 3, 7],
  calm: [0, 5],
};

export interface MelodyContext {
  /** 0..1 water level/current. */
  river: number;
  /** 0..1 wind strength. */
  breeze: number;
  culture: CultureId;
  litHearths: number;
}

export class MelodySystem {
  private voiceCursor = 0;
  private dayPhrase: number[] = [];
  private lastCulture: CultureId = 'surali';

  constructor(private readonly seed = 1) {}

  /** Deterministic ambient phrase for the current basin; never above the voice cap. */
  ambientPhrase(ctx: MelodyContext, timeOfDay: number): MelodyNote[] {
    this.lastCulture = ctx.culture;
    const mode = CULTURE_MODES[ctx.culture];
    const notes: MelodyNote[] = [];
    const riverDegree = Math.min(mode.length - 1, Math.floor(ctx.river * (mode.length - 1)));
    notes.push(this.note('river', riverDegree, 2, 2.4, 0.12 + ctx.river * 0.08, 0));
    if (ctx.breeze > 0.2) {
      notes.push(this.note('breeze', (riverDegree + 2) % mode.length, 4, 1.2, 0.05 + ctx.breeze * 0.06, 1));
    }
    if (ctx.litHearths > 0) {
      const villageDegree = Math.min(mode.length - 1, ctx.litHearths);
      notes.push(this.note('village', villageDegree, 3, 1.6, 0.08, 2));
    }
    // One journey note at golden hour or dusk, never a constant drone.
    // Derived from the time bucket rather than mutable state so revisiting a
    // basin at the same hour plays the same phrase.
    if (timeOfDay >= 0.65 && timeOfDay <= 0.88) {
      const bucket = Math.floor(timeOfDay * 48);
      notes.push(this.note('journey', (bucket + this.seed) % mode.length, 4, 1.8, 0.07, notes.length));
    }
    return notes.slice(0, MAX_MELODY_VOICES);
  }

  /** Turn a real verb from the Living Ledger into a short melodic phrase. */
  recordVerb(verb: string, culture: CultureId = this.lastCulture): MelodyNote[] {
    const intervals = VERB_INTERVALS[verb];
    if (!intervals) return [];
    const mode = CULTURE_MODES[culture];
    const notes: MelodyNote[] = [];
    for (const interval of intervals.slice(0, 4)) {
      const degree = mode.indexOf(interval) >= 0 ? mode.indexOf(interval) : interval % mode.length;
      notes.push(this.note('journey', degree, 4, 0.55, 0.11));
    }
    this.dayPhrase.push(...notes.map((n) => n.degree));
    if (this.dayPhrase.length > 12) this.dayPhrase.splice(0, this.dayPhrase.length - 12);
    return notes.slice(0, MAX_MELODY_VOICES);
  }

  /** Small integer sequence (0..4) for the hand-drawn melodic day-line in the Ledger. */
  dayLine(verbs: readonly string[] = []): number[] {
    for (const verb of verbs) {
      const intervals = VERB_INTERVALS[verb];
      if (intervals) this.dayPhrase.push(intervals[0]! % 5);
    }
    if (this.dayPhrase.length > 12) this.dayPhrase.splice(0, this.dayPhrase.length - 12);
    return [...this.dayPhrase];
  }

  clearDay(): void {
    this.dayPhrase.length = 0;
  }

  serialize(): { dayPhrase: number[]; lastCulture: CultureId } {
    return { dayPhrase: [...this.dayPhrase], lastCulture: this.lastCulture };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const data = saved as { dayPhrase?: number[]; lastCulture?: CultureId };
    this.dayPhrase = Array.isArray(data.dayPhrase) ? data.dayPhrase.slice(0, 12) : [];
    if (data.lastCulture && data.lastCulture in CULTURE_MODES) this.lastCulture = data.lastCulture;
  }

  private note(
    layer: MelodyLayer,
    degree: number,
    octave: number,
    duration: number,
    gain: number,
    fixedVoice?: number,
  ): MelodyNote {
    const mode = CULTURE_MODES[this.lastCulture];
    const semitone = mode[degree % mode.length]!;
    const hz = ROOT_HZ * Math.pow(2, (semitone + (octave - 3) * 12) / 12);
    const voice = fixedVoice ?? this.voiceCursor++ % MAX_MELODY_VOICES;
    return { layer, degree, octave, duration, gain, voice, hz };
  }
}
