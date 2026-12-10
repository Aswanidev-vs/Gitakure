// Serializable UI state shared by the gameplay modules and the Vue layer.
// Deliberately dependency-free: both the Three.js side and the DOM side import
// this file, so it must never pull in a scene object or a store.

export type ToastTone = 'info' | 'success' | 'warn';

export interface ToastState {
  /** Monotonic id so the UI can key and auto-dismiss each message. */
  id: number;
  text: string;
  tone: ToastTone;
}

export interface PlayerStatsState {
  stamina: number;
  maxStamina: number;
  health: number;
  maxHealth: number;
}

/** Which module currently holds the player's attention (open panel / minigame). */
export type PlayFocus = string | null;

/** The four soft-pressure phases of a village day. */
export type GamePhase = 'morning' | 'afternoon' | 'evening' | 'night';

export function gamePhaseFromTime(t: number): GamePhase {
  if (t < 0.45) return 'morning';
  if (t < 0.7) return 'afternoon';
  if (t < 0.8) return 'evening';
  return 'night';
}

/** The one current intention shown in the field-note card. */
export interface GoalState {
  id: string;
  title: string;
  hint: string;
  progress: number;
  target: number;
  status: 'active' | 'complete' | 'delayed' | 'expired';
  placeId?: string;
  villagerId?: string;
}

/** A resolved verb. `changed` names the state slices the UI should re-read. */
export interface ActionResult {
  action: string;
  success: boolean;
  text: string;
  changed: string[];
  nextGoalId?: string;
}

/** A durable change to the world, applied by WorldManager and saved. */
export interface WorldChange {
  id: string;
  kind: 'plantBed' | 'lantern' | 'recipe' | 'route' | 'keepsake';
  label: string;
  at?: { x: number; z: number };
}

export interface PlayState {
  /** Player vitals driven by cooking, rest, exertion and hunger. */
  stats: PlayerStatsState;
  /** One serializable slice per gameplay module, keyed by module id. */
  modules: Record<string, unknown>;
  toast: ToastState | null;
  /** Module id whose panel is open, or null while the world is free to walk. */
  focus: PlayFocus;
  /** World clock, mirrored so panels can age crops and routines without polling. */
  timeOfDay: number;
  day: number;
  season: string;
  phase: GamePhase;
  /** One gentle intention. Null when the player has chosen to simply wander. */
  goal: GoalState | null;
  recentAction: ActionResult | null;
  daySummary: string | null;
  unlocks: string[];
  worldChanges: WorldChange[];
}

export function emptyPlayState(): PlayState {
  return {
    stats: { stamina: 100, maxStamina: 100, health: 100, maxHealth: 100 },
    modules: {},
    toast: null,
    focus: null,
    timeOfDay: 0.25,
    day: 1,
    season: 'spring',
    phase: 'morning',
    goal: null,
    recentAction: null,
    daySummary: null,
    unlocks: [],
    worldChanges: [],
  };
}
