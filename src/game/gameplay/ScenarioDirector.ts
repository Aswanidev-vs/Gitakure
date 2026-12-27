import { TutorialQuestline } from '@/game/gameplay/TutorialQuestline';
import { ThinningSurge } from '@/game/gameplay/ThinningSurge';
import type { SurgeContext } from '@/game/gameplay/ThinningSurge';

export type ScenarioKind = 'tutorial' | 'surge' | 'none';

export interface ScenarioSnapshot {
  kind: ScenarioKind;
  title: string;
  hint: string;
  progress: number;
  secondsLeft: number | null;
  active: boolean;
}

export interface ScenarioUpdateContext {
  tutorialCtx: unknown;
  surgeCtx: () => SurgeContext;
  day: number;
  timeOfDay: number;
  season: string;
  intensity: number;
}

export interface ScenarioSaved {
  kind?: ScenarioKind;
  tutorial?: unknown;
  surge?: unknown;
}

const SURGE_TITLE = 'Thinning Surge';
const SURGE_HINT = 'Wake the lanterns before nightfall.';

export class ScenarioDirector {
  readonly tutorial: TutorialQuestline = new TutorialQuestline();
  readonly surge: ThinningSurge = new ThinningSurge();

  kind: ScenarioKind = 'tutorial';

  update(dt: number, ctx: ScenarioUpdateContext): void {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

    // During a surge, tutorial pauses.
    if (this.surge.state === 'active') {
      this.kind = 'surge';
      const surgeCtx = typeof ctx?.surgeCtx === 'function' ? ctx.surgeCtx() : (ctx as any)?.surgeCtx;
      this.surge.update(step, surgeCtx);
      if (this.surge.state !== 'active') {
        this.kind = this.tutorial.active ? 'tutorial' : 'none';
      }
      return;
    }

    // Check surge trigger.
    const day = Number.isFinite(ctx?.day) ? ctx.day : 0;
    const timeOfDay = Number.isFinite(ctx?.timeOfDay) ? ctx.timeOfDay : 0.5;
    const season = ctx?.season ?? 'spring';
    const intensity = Number.isFinite(ctx?.intensity) ? ctx.intensity : 0;
    if (this.surge.shouldTrigger(day, timeOfDay, season, intensity)) {
      const surgeCtx = typeof ctx?.surgeCtx === 'function' ? ctx.surgeCtx() : (ctx as any)?.surgeCtx;
      this.surge.begin(surgeCtx);
      this.kind = 'surge';
      return;
    }

    // Advance tutorial while not in surge.
    if (this.tutorial.active) {
      this.tutorial.update(step, ctx?.tutorialCtx as any);
      this.kind = 'tutorial';
    } else {
      this.kind = 'none';
    }
  }

  skipTutorial(): void {
    this.tutorial.skip();
    if (this.kind === 'tutorial') this.kind = 'none';
  }

  snapshot(): ScenarioSnapshot {
    if (this.surge.state === 'active') {
      return {
        kind: 'surge',
        title: SURGE_TITLE,
        hint: SURGE_HINT,
        progress: this.surge.progress,
        secondsLeft: this.surge.secondsLeft,
        active: true,
      };
    }
    if (this.tutorial.active) {
      return {
        kind: 'tutorial',
        title: this.tutorial.title,
        hint: this.tutorial.hint,
        progress: this.tutorial.progress,
        secondsLeft: null,
        active: true,
      };
    }
    return {
      kind: 'none',
      title: '',
      hint: '',
      progress: 0,
      secondsLeft: null,
      active: false,
    };
  }

  serialize(): ScenarioSaved {
    return {
      kind: this.kind,
      tutorial: this.tutorial.serialize(),
      surge: this.surge.serialize(),
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;
    this.tutorial.load(d.tutorial);
    this.surge.load(d.surge);
    if (d.kind === 'tutorial' || d.kind === 'surge' || d.kind === 'none') {
      this.kind = d.kind as ScenarioKind;
    } else {
      this.kind = this.surge.state === 'active'
        ? 'surge'
        : this.tutorial.active
          ? 'tutorial'
          : 'none';
    }
  }
}