// The tug-of-war behind the reeling minigame, plus the river's loot roll.
//
// Kept free of scene objects and of the GameplayContext so the numbers can be
// reasoned about — and tested — on their own. FishingSystem owns the bodies,
// the bobber and the UI; this file owns only the arithmetic of a hooked fish.

export interface ReelState {
  /** Line tension, 0..1. Above the snap threshold the line is on borrowed time. */
  tension: number;
  /** Reel progress, 0..1. Reaching 1 lands the fish. */
  progress: number;
  /** Seconds tension has stayed above the snap threshold without a breather. */
  highFor: number;
}

/** Per-second rates. Holding the reel winds tension faster than it pays out. */
export const REEL_RATES = {
  tensionRise: 0.55,
  tensionFall: 0.7,
  progressRise: 0.32,
  progressFall: 0.12,
} as const;

/** Tension above this counts toward snapping the line. */
export const SNAP_TENSION = 0.95;
/** How long tension may sit above the threshold before the line parts. */
export const SNAP_HOLD_SECONDS = 0.25;

export type ReelOutcome = 'caught' | 'snapped' | 'fishing';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function createReel(): ReelState {
  return { tension: 0, progress: 0, highFor: 0 };
}

/** Advance the tug-of-war by one step. Pure: returns a new state. */
export function stepReel(state: ReelState, dt: number, holding: boolean): ReelState {
  if (!(dt > 0)) return state;
  const tension = clamp01(
    state.tension + (holding ? REEL_RATES.tensionRise : -REEL_RATES.tensionFall) * dt,
  );
  const progress = clamp01(
    state.progress + (holding ? REEL_RATES.progressRise : -REEL_RATES.progressFall) * dt,
  );
  const highFor = tension > SNAP_TENSION ? state.highFor + dt : 0;
  return { tension, progress, highFor };
}

/** How the fight is going. A snap loses even if the reel had just filled. */
export function reelOutcome(state: ReelState): ReelOutcome {
  if (state.highFor > SNAP_HOLD_SECONDS) return 'snapped';
  if (state.progress >= 1) return 'caught';
  return 'fishing';
}

/**
 * Cumulative loot thresholds for a landed fish. Anything past the last rung
 * still lands a fish: the river is generous before it is strange.
 */
export const LOOT_ROLLS: readonly { upTo: number; id: string }[] = [
  { upTo: 0.7, id: 'fish' },
  { upTo: 0.8, id: 'stone' },
  { upTo: 0.85, id: 'feather' },
  { upTo: 0.87, id: 'keepsake' },
];

/** Item id for a uniform random value in [0, 1). */
export function rollLoot(rand: number): string {
  if (!Number.isFinite(rand)) return 'fish';
  for (const row of LOOT_ROLLS) if (rand < row.upTo) return row.id;
  return 'fish';
}
