import {
  emptyPlayState,
  gamePhaseFromTime,
  type PlayState,
  type ToastState,
  type ToastTone,
} from '@/types/gameplay';
import type { GameplayContext, GameplayModule, WorldClock } from './types';
import type { PlayerStats } from './PlayerStats';
import type { GameDirector, SavedDirector } from './GameDirector';

// Registry and message router for every gameplay module.
//
// Commands arrive as "<module>.<command>" (or a bare "<command>" that goes to
// the focused module), so the DOM layer never binds to a concrete system class.

const TOAST_SECONDS = 3.4;

export interface RuntimeOptions {
  stats: PlayerStats;
  clock: () => WorldClock;
  director: GameDirector;
}

export class GameplayRuntime {
  private readonly modules = new Map<string, GameplayModule>();
  private readonly stats: PlayerStats;
  private readonly clock: () => WorldClock;
  readonly director: GameDirector;
  private ctx: GameplayContext | null = null;
  private toastState: ToastState | null = null;
  private toastLeft = 0;
  private nextToastId = 1;

  constructor(options: RuntimeOptions) {
    this.stats = options.stats;
    this.clock = options.clock;
    this.director = options.director;
  }

  attach(ctx: GameplayContext): void {
    this.ctx = ctx;
  }

  register(module: GameplayModule): void {
    if (!this.ctx) throw new Error('GameplayRuntime.attach must run before register');
    if (this.modules.has(module.id)) this.modules.get(module.id)!.dispose?.();
    this.modules.set(module.id, module);
    module.init(this.ctx);
  }

  get moduleIds(): string[] {
    return [...this.modules.keys()];
  }

  /**
   * The module that currently owns the player's attention. Derived from the
   * modules' own `open` flag rather than tracked separately, so a panel can
   * never open without the runtime knowing.
   */
  get focus(): string | null {
    if (this.focusOverride) return this.focusOverride;
    for (const [id, module] of this.modules) {
      const slice = module.ui() as { open?: unknown } | null;
      if (slice?.open === true) return id;
    }
    return null;
  }

  private focusOverride: string | null = null;

  setFocus(id: string | null): void {
    this.focusOverride = id && this.modules.has(id) ? id : null;
  }

  toast(text: string, tone: ToastTone = 'info'): void {
    this.toastState = { id: this.nextToastId++, text, tone };
    this.toastLeft = TOAST_SECONDS;
  }

  /** Route a UI command. Returns false when nobody claimed it. */
  handleAction(action: string, payload?: unknown): boolean {
    if (!this.ctx) return false;
    const dot = action.indexOf('.');
    let moduleId: string | null;
    let command: string;
    if (dot > 0) {
      moduleId = action.slice(0, dot);
      command = action.slice(dot + 1);
    } else {
      moduleId = this.focus;
      command = action;
    }

    if (!moduleId) return false;
    const module = this.modules.get(moduleId);
    if (!module?.action) return false;

    // One panel at a time: opening a module closes whatever else was open, so
    // two interacting systems can never stack and swallow the screen.
    if (command === 'open') {
      for (const [id, other] of this.modules) {
        if (id === moduleId || !other.action) continue;
        const slice = other.ui() as { open?: unknown } | null;
        if (slice?.open === true) other.action('close', undefined, this.ctx);
      }
      this.focusOverride = null;
    }

    return module.action(command, payload, this.ctx);
  }

  update(dt: number, ctx: GameplayContext): void {
    for (const module of this.modules.values()) module.update(dt, ctx);
    if (this.toastLeft > 0) {
      this.toastLeft = Math.max(0, this.toastLeft - dt);
      if (this.toastLeft === 0) this.toastState = null;
    }
  }

  /** Snapshot for the DOM layer. */
  state(): PlayState {
    const base = emptyPlayState();
    const modules: Record<string, unknown> = {};
    for (const [id, module] of this.modules) modules[id] = module.ui();
    const clock = this.clock();
    const progress = this.director.state();
    return {
      ...base,
      stats: this.stats.state(),
      modules,
      toast: this.toastState,
      focus: this.focus,
      timeOfDay: clock.timeOfDay,
      day: clock.day,
      season: clock.season,
      phase: gamePhaseFromTime(clock.timeOfDay),
      goal: progress.goal,
      recentAction: progress.recentAction,
      daySummary: progress.daySummary,
      unlocks: progress.unlocks,
      worldChanges: progress.worldChanges,
    };
  }

  serialize(): Record<string, unknown> {
    const out: Record<string, unknown> = {
      stats: this.stats.serialize(),
      modules: {},
      director: this.director.serialize(),
    };
    const modules: Record<string, unknown> = {};
    for (const [id, module] of this.modules) {
      if (module.serialize) modules[id] = module.serialize();
    }
    out.modules = modules;
    return out;
  }

  load(saved: { stats?: unknown; modules?: Record<string, unknown>; director?: SavedDirector | null } | undefined): void {
    if (!saved) return;
    if (saved.stats) this.stats.load(saved.stats as never);
    if (saved.director) this.director.load(saved.director);
    for (const [id, data] of Object.entries(saved.modules ?? {})) {
      this.modules.get(id)?.load?.(data);
    }
  }

  dispose(): void {
    for (const module of this.modules.values()) module.dispose?.();
    this.modules.clear();
    this.ctx = null;
  }
}
