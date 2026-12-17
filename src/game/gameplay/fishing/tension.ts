// The line model behind the reeling minigame.
//
// Kept free of scene objects and of the GameplayContext so the numbers can be
// reasoned about — and tested — on their own. FishingSystem owns the bodies,
// the float and the UI; this file owns only the arithmetic of a hooked fish:
// the fish's own rhythm (it sulks, it runs, it tires), the tension the reel
// puts on the line, and how much line is actually back in hand.

export type FishState = 'running' | 'tiring' | 'sulking';

export interface FightProfile {
  /** Multiplies every tension gain. A heavy fish draws the line tight fast. */
  pull: number;
  /** Runs the fish has in it before it lies tired. */
  runs: number;
  /** Seconds in one run. */
  burst: number;
  /** Seconds sulking between runs. */
  sulk: number;
}

/** A fish with nothing special about it: the neutral profile, and the default. */
export const CALM_FIGHT: FightProfile = { pull: 1, runs: 3, burst: 1.3, sulk: 1.1 };

export interface ReelState {
  /** Line tension, 0..1. Above SNAP_TENSION the line is on borrowed time. */
  tension: number;
  /** Line back in hand, 0..1. Reaching 1 lands the fish. */
  progress: number;
  /** Fight left in the fish, 0..1. At zero it lies tired and stays tired. */
  stamina: number;
  /** Seconds tension has sat above the snap threshold. */
  highFor: number;
  /** Seconds the line has hung loose while the fish was not pulling. */
  slackFor: number;
  /** What the fish is doing right now, in a word. */
  fish: FishState;
  /** Seconds left in the current run or sulk. */
  phaseLeft: number;
}

/** Per-second rates, before the fish's own pull is factored in. */
export const REEL_RATES = {
  /** Tension gained while the reel is held and the fish is sulking. */
  tensionRise: 0.45,
  /** Tension gained while the reel is held and the fish is running. */
  runRise: 0.95,
  /** Tension gained while the reel is held and the fish is tired. */
  tireRise: 0.3,
  /** Tension shed while the reel is let go. */
  tensionFall: 0.7,
  /** Line gained per second with the reel held. */
  progressRise: 0.3,
  /** Line lost per second to a running fish on a free spool. */
  progressFall: 0.11,
  /** Line lost per second to the weight of the line while the fish sulks. */
  driftFall: 0.03,
} as const;

/** Tension above this counts toward parting the line. */
export const SNAP_TENSION = 0.95;
/** How long tension may sit above the threshold before the line parts. */
export const SNAP_HOLD_SECONDS = 0.4;
/** Below this the line is hanging loose. */
export const SLACK_TENSION = 0.15;
/** How long a loose line may hang before the hook pulls free. */
export const SLACK_HOLD_SECONDS = 2.6;

export type ReelOutcome = 'caught' | 'snapped' | 'slipped' | 'fishing';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** A hooked fish: sulking, full of fight, nothing on the reel yet. */
export function createReel(fight: FightProfile = CALM_FIGHT): ReelState {
  return {
    tension: 0,
    progress: 0,
    stamina: 1,
    highFor: 0,
    slackFor: 0,
    fish: 'sulking',
    phaseLeft: fight.sulk,
  };
}

/** Advance the fight by one step. Pure: returns a new state. */
export function stepReel(
  state: ReelState,
  dt: number,
  holding: boolean,
  fight: FightProfile = CALM_FIGHT,
): ReelState {
  if (!(dt > 0)) return state;

  let { tension, progress, stamina } = state;
  let { fish, phaseLeft } = state;

  // The fish keeps its own time: it sulks, makes a run, and lies tired once
  // the runs are spent. Nothing the player does changes that rhythm — only how
  // much of it they have to sit through.
  if (fish !== 'tiring') {
    phaseLeft -= dt;
    if (phaseLeft <= 0) {
      if (fish === 'running') {
        if (stamina <= 0) {
          fish = 'tiring';
          phaseLeft = 0;
        } else {
          fish = 'sulking';
          phaseLeft = fight.sulk;
        }
      } else {
        fish = 'running';
        stamina = Math.max(0, stamina - 1 / Math.max(1, fight.runs));
        phaseLeft = fight.burst;
      }
    }
  }

  const running = fish === 'running';
  const tiring = fish === 'tiring';

  if (holding) {
    const rise = running ? REEL_RATES.runRise : tiring ? REEL_RATES.tireRise : REEL_RATES.tensionRise;
    tension += rise * fight.pull * dt;
    if (running) {
      // Clamped down on a running fish: the line goes tight and no line comes in.
      progress -= REEL_RATES.progressFall * 0.5 * dt;
    } else {
      // A fish with fight left in it takes back some of what the reel wins.
      progress += REEL_RATES.progressRise * (tiring ? 1.35 : 1) * (0.75 + 0.45 * (1 - stamina)) * dt;
    }
  } else {
    tension -= REEL_RATES.tensionFall * (running ? 0.7 : 1) * dt;
    progress -= (running ? REEL_RATES.progressFall : REEL_RATES.driftFall) * dt;
  }

  tension = clamp01(tension);
  progress = clamp01(progress);

  const highFor = tension > SNAP_TENSION ? state.highFor + dt : 0;
  // A loose line only endangers the hook while the fish is not pulling it
  // taut: during a run a free spool is the right answer, not a mistake.
  const slack = !holding && !running && tension < SLACK_TENSION;
  const slackFor = slack ? state.slackFor + dt : 0;

  return { tension, progress, stamina, highFor, slackFor, fish, phaseLeft };
}

/** How the fight is going. A snap or a slipped hook loses even a full reel. */
export function reelOutcome(state: ReelState): ReelOutcome {
  if (state.highFor > SNAP_HOLD_SECONDS) return 'snapped';
  if (state.slackFor > SLACK_HOLD_SECONDS) return 'slipped';
  if (state.progress >= 1) return 'caught';
  return 'fishing';
}
