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
}

export function emptyPlayState(): PlayState {
  return {
    stats: { stamina: 100, maxStamina: 100, health: 100, maxHealth: 100 },
    modules: {},
    toast: null,
    focus: null,
    timeOfDay: 0.725,
    day: 1,
    season: 'spring',
  };
}
