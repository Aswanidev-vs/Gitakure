import * as THREE from 'three';

// The single authority on "which animation is the character playing".
//
// Two backends share one state set:
//   * clip backend  — when GLB/JSON clips bind to the character's skeleton, a
//     real AnimationMixer crossfades between them.
//   * procedural    — when no clips are available (the default until the art
//     pipeline ships), the machine still owns the state and the crossfade
//     timing, and the rig blends the two poses itself.
//
// Gameplay code never talks to an AnimationMixer directly; it asks for a state.

export const ANIM_STATES = [
  'idle',
  'walk',
  'run',
  'jump',
  'glide',
  'swim',
  'sit',
  'fish_cast',
  'fish_reel',
  'farm_till',
  'farm_water',
  'pet',
  'cook',
  'combat_strike',
  'combat_heavy',
  'combat_dodge',
  'combat_dash',
  'combat_parry',
  'combat_pulse',
] as const;

export type AnimState = (typeof ANIM_STATES)[number];

/** States the locomotion resolver may choose from. */
export const LOCOMOTION_STATES: readonly AnimState[] = ['idle', 'walk', 'run', 'swim'];

/** States that play once and hand control back. */
export const ONE_SHOT_STATES: readonly AnimState[] = [
  'jump',
  'fish_cast',
  'fish_reel',
  'farm_till',
  'farm_water',
  'pet',
  'cook',
  'combat_strike',
  'combat_heavy',
  'combat_dodge',
  'combat_dash',
  'combat_parry',
  'combat_pulse',
];

/**
 * Held poses that loop for as long as the action is sustained. `sit` is a held
 * pose too but is deliberately not a one-shot: it is requested with `set` and
 * stays until another state replaces it, so it never sets `busy` (and its clip,
 * when bound, loops because it is absent from ONE_SHOT_STATES).
 */
const LOOPING_ONE_SHOTS: readonly AnimState[] = ['fish_reel', 'farm_till', 'farm_water', 'pet', 'cook'];

const CLIP_ALIASES: Record<AnimState, readonly string[]> = {
  idle: ['idle', 'idlelantern', 'breathe'],
  walk: ['walk', 'walking'],
  run: ['run', 'running', 'jog'],
  jump: ['jump', 'airborne', 'leap'],
  glide: ['glide', 'gliding', 'float', 'paraglider'],
  swim: ['swim', 'swimidle', 'swimming'],
  sit: ['sit', 'sitting', 'seated'],
  fish_cast: ['fishcast', 'fishingcast', 'cast'],
  fish_reel: ['fishreel', 'fishingreel', 'reel', 'fishcatch'],
  farm_till: ['farmtill', 'till', 'farmplant', 'farmharvest', 'harvest'],
  farm_water: ['farmwater', 'water', 'watering'],
  pet: ['pet', 'petting', 'stroke'],
  cook: ['cook', 'cooking', 'stir'],
  combat_strike: ['combatstrike', 'strike', 'lightstrike', 'lightattack', 'attack'],
  combat_heavy: ['combatheavy', 'heavy', 'heavystrike', 'overhead', 'swing'],
  combat_dodge: ['combatdodge', 'dodge', 'roll', 'dodgeroll'],
  combat_dash: ['combatdash', 'dash', 'lunge', 'sprintburst'],
  combat_parry: ['combatparry', 'parry', 'block', 'brace'],
  combat_pulse: ['combatpulse', 'pulse', 'spiritpulse', 'spirit'],
};

/** Fold a clip name ("m2m-mocap-fishing-cast") into comparable tokens. */
function tokensOf(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Best state for a clip name, or null when nothing matches. */
export function stateForClip(clipName: string): AnimState | null {
  const tokens = tokensOf(clipName);
  const joined = tokens.join('');
  let best: AnimState | null = null;
  let bestScore = 0;
  for (const state of ANIM_STATES) {
    for (const alias of CLIP_ALIASES[state]) {
      let score = 0;
      if (joined.includes(alias)) score = alias.length;
      else if (tokens.includes(alias)) score = alias.length + 2;
      // Longer matches mean a more specific alias ("fishcast" over "cast").
      if (score > bestScore) {
        bestScore = score;
        best = state;
      }
    }
  }
  return best;
}

/** Locomotion state for a horizontal speed, with no one-shot involved. */
export function locomotionFor(speed: number, running: boolean, swimming = false): AnimState {
  if (swimming) return speed > 0.3 ? 'swim' : 'idle';
  if (speed <= 0.12) return 'idle';
  return running || speed > 4.4 ? 'run' : 'walk';
}

/**
 * True when most of a clip set's tracks resolve to nodes on this rig.
 *
 * Bind a mixer only when this passes: three silently warns for every track that
 * names a missing bone, so an unvalidated bind would spam the console and play
 * nothing. The procedural rig is the correct fallback.
 */
export function clipsMatchRig(root: THREE.Object3D, clips: readonly THREE.AnimationClip[]): boolean {
  let total = 0;
  let matched = 0;
  for (const clip of clips) {
    for (const track of clip.tracks) {
      total++;
      const nodeName = track.name.split('.')[0];
      if (nodeName && THREE.PropertyBinding.findNode(root, nodeName)) matched++;
    }
  }
  return total > 0 && matched / total >= 0.6;
}

export interface AnimBlend {
  /** Pose being faded out. */
  from: AnimState;
  /** Pose being faded in. */
  to: AnimState;
  /** 0..1, 1 meaning `to` fully owns the rig. */
  t: number;
}

export interface SetStateOptions {
  /** Crossfade seconds; defaults to the machine's fade. */
  fade?: number;
  /** Restart the fade even if the state is already current. */
  force?: boolean;
}

const DEFAULT_FADE = 0.24;
const DEFAULT_CLIP_FADE = 0.22;

export class AnimationStateMachine {
  private from: AnimState = 'idle';
  private to: AnimState = 'idle';
  private elapsed = DEFAULT_FADE;
  private fade = DEFAULT_FADE;
  private oneShotLeft = 0;
  private oneShotState: AnimState | null = null;

  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<AnimState, THREE.AnimationAction>();
  private active: THREE.AnimationAction | null = null;
  private clipFade = DEFAULT_CLIP_FADE;

  get state(): AnimState {
    return this.to;
  }

  /** True while a one-shot owns the rig and locomotion must not interrupt. */
  get busy(): boolean {
    return this.oneShotLeft > 0;
  }

  get playingOneShot(): AnimState | null {
    return this.oneShotLeft > 0 ? this.oneShotState : null;
  }

  /** Normalized crossfade progress for the procedural backend. */
  get blend(): AnimBlend {
    const t = this.fade <= 0 ? 1 : Math.min(1, this.elapsed / this.fade);
    return { from: this.from, to: this.to, t };
  }

  get clipDriven(): boolean {
    return this.mixer !== null;
  }

  /** Ask for a state. Ignored while a one-shot is playing unless forced. */
  set(next: AnimState, options: SetStateOptions = {}): void {
    if (this.oneShotLeft > 0 && !options.force) return;
    if (next === this.to) {
      // Mid-fade reversal back to the outgoing state: keep the clock so the
      // rig does not snap to a pose it was already most of the way out of.
      return;
    }
    this.transition(next, options.fade ?? this.fade);
  }

  /** A one-shot action: plays for `duration`, then releases the rig. */
  playOneShot(state: AnimState, duration = 0.9, options: SetStateOptions = {}): void {
    this.oneShotState = state;
    this.oneShotLeft = Math.max(0.05, duration);
    this.transition(state, options.fade ?? Math.min(this.fade, 0.14));
  }

  /** Cancel any one-shot and return to locomotion immediately. */
  release(): void {
    if (this.oneShotLeft === 0) return;
    this.oneShotLeft = 0;
    this.oneShotState = null;
  }

  /** Advance crossfade and mixer clocks. */
  update(dt: number): void {
    this.elapsed += dt;
    if (this.oneShotLeft > 0) {
      this.oneShotLeft = Math.max(0, this.oneShotLeft - dt);
      if (this.oneShotLeft === 0) this.oneShotState = null;
    }
    this.mixer?.update(dt);
  }

  private transition(next: AnimState, fade: number): void {
    // The outgoing pose is whichever state currently dominates the rig.
    const halfway = this.fade <= 0 ? 1 : this.elapsed / this.fade;
    this.from = halfway < 0.5 ? this.from : this.to;
    this.to = next;
    this.elapsed = 0;
    this.fade = Math.max(0.01, fade);
    this.applyClip(next);
  }

  /**
   * Bind every clip that maps onto a state. Returns true when at least one clip
   * took, which is the caller's signal to stop driving procedural poses.
   */
  bindMixer(mixer: THREE.AnimationMixer, clips: readonly THREE.AnimationClip[]): boolean {
    this.disposeMixer();
    this.mixer = mixer;
    for (const clip of clips) {
      const state = stateForClip(clip.name) ?? stateForClip(clip.name.replace(/\.[^.]+$/, ''));
      if (!state || this.actions.has(state)) continue;
      const action = mixer.clipAction(clip);
      const loops = ONE_SHOT_STATES.includes(state) && !LOOPING_ONE_SHOTS.includes(state);
      action.loop = loops ? THREE.LoopOnce : THREE.LoopRepeat;
      action.clampWhenFinished = loops;
      action.enabled = true;
      action.setEffectiveWeight(1);
      this.actions.set(state, action);
    }
    if (this.actions.size === 0) {
      this.disposeMixer();
      return false;
    }
    // Alias missing action states to nearest available clip so GLTF models
    // don't freeze on unmapped actions (we may only have idle/walk/run baked).
    const aliasTo: Partial<Record<AnimState, AnimState[]>> = {
      combat_dash: ['run', 'walk', 'idle'],
      combat_dodge: ['run', 'walk', 'idle'],
      combat_strike: ['run', 'walk', 'idle'],
      combat_heavy: ['run', 'walk', 'idle'],
      combat_parry: ['idle', 'walk'],
      combat_pulse: ['idle', 'walk'],
      jump: ['run', 'walk', 'idle'],
      swim: ['walk', 'run', 'idle'],
      sit: ['idle'],
      fish_cast: ['walk', 'idle'],
      fish_reel: ['walk', 'idle'],
      farm_till: ['walk', 'idle'],
      farm_water: ['walk', 'idle'],
      pet: ['idle', 'walk'],
      cook: ['idle', 'walk'],
    };
    for (const [state, fallbacks] of Object.entries(aliasTo) as [AnimState, AnimState[]][]) {
      if (this.actions.has(state)) continue;
      for (const fb of fallbacks) {
        const src = this.actions.get(fb);
        if (!src) continue;
        // Reuse the same underlying clip via a new action.
        const clip = src.getClip();
        const action = mixer.clipAction(clip);
        const loops = ONE_SHOT_STATES.includes(state) && !LOOPING_ONE_SHOTS.includes(state);
        action.loop = loops ? THREE.LoopOnce : THREE.LoopRepeat;
        action.clampWhenFinished = loops;
        action.enabled = true;
        action.setEffectiveWeight(1);
        this.actions.set(state, action);
        break;
      }
    }
    this.active = this.actions.get(this.to) ?? this.actions.get('idle') ?? null;
    this.active?.reset().play();
    return true;
  }

  /** True when a clip exists for this state (so the machine can drive it). */
  hasClip(state: AnimState): boolean {
    return this.actions.has(state);
  }

  private applyClip(next: AnimState): void {
    if (!this.mixer) return;
    const nextAction = this.actions.get(next) ?? this.actions.get('idle');
    if (!nextAction || nextAction === this.active) return;
    nextAction.reset().setEffectiveWeight(1).play();
    if (this.active) this.active.crossFadeTo(nextAction, this.clipFade, false);
    this.active = nextAction;
  }

  private disposeMixer(): void {
    for (const action of this.actions.values()) action.stop();
    this.actions.clear();
    this.mixer = null;
    this.active = null;
  }

  dispose(): void {
    this.disposeMixer();
  }
}
