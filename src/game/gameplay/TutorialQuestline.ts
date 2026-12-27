// Guided early-game questline that teaches the first verbs of Gitakure.
// Pure TypeScript, no Three/DOM. Self-contained so the ScenarioDirector can
// drive it and the DOM can render its snapshot.

export type TutorialStepId =
  | 'walk-overlook'
  | 'greet-villager'
  | 'gather-reed'
  | 'cook-meal'
  | 'wake-hearth'
  | 'rest-hearth'
  | 'done';

export type TutorialState = 'active' | 'complete' | 'skipped';

export interface TutorialContext {
  /** Player position for the walk-overlook step. */
  playerX?: number;
  playerZ?: number;
  /** Counts of real verbs performed today. */
  talkedToday?: number;
  gatheredReed?: number;
  cookedMeal?: number;
  hearthWoken?: number;
  rested?: number;
  skipped?: boolean;
  // Backward-compatible fields used by ScenarioDirector/tests.
  progress?: number;
  advance?: boolean;
  title?: string;
  hint?: string;
  action?: string;
}

export interface TutorialSaved {
  currentStep?: TutorialStepId;
  state?: TutorialState;
  progress?: number;
  title?: string;
  hint?: string;
}

interface StepDef {
  id: TutorialStepId;
  title: string;
  hint: string;
  condition: (ctx: TutorialContext) => boolean;
}

const OVERLOOK = { x: 12, z: -14 };

const STEPS: readonly StepDef[] = [
  { id: 'walk-overlook', title: 'A first walk', hint: 'Climb to the overlook above the village and look out over the valley.', condition: (c) => Math.hypot((c.playerX ?? 0) - OVERLOOK.x, (c.playerZ ?? 0) - OVERLOOK.z) < 6 },
  { id: 'greet-villager', title: 'A neighbour', hint: 'Walk up to a villager and press G to offer a gift or a greeting.', condition: (c) => (c.talkedToday ?? 0) > 0 },
  { id: 'gather-reed', title: 'Gather from the land', hint: 'Pick up reed or timber from the riverbank or grove.', condition: (c) => (c.gatheredReed ?? 0) > 0 },
  { id: 'cook-meal', title: 'Cook by the fire', hint: 'Use the campfire to cook a warm meal from what you gathered.', condition: (c) => (c.cookedMeal ?? 0) > 0 },
  { id: 'wake-hearth', title: 'Wake a hearth', hint: 'Rest at a sleeping hearth to light it for the valley.', condition: (c) => (c.hearthWoken ?? 0) > 0 },
  { id: 'rest-hearth', title: 'Rest until morning', hint: 'Sleep by the lit hearth and let the day turn.', condition: (c) => (c.rested ?? 0) > 0 },
];

const TOTAL = STEPS.length;

export class TutorialQuestline {
  currentStep: TutorialStepId = 'walk-overlook';
  state: TutorialState = 'active';
  target = 1;
  rate = 0.05;

  private progressValue = 0;
  private titleValue = STEPS[0]!.title;
  private hintValue = STEPS[0]!.hint;

  constructor(title?: string, hint?: string) {
    if (title) this.titleValue = title;
    if (hint) this.hintValue = hint;
  }

  get active(): boolean {
    return this.state === 'active';
  }

  get completed(): boolean {
    return this.state === 'complete' || this.currentStep === 'done';
  }

  get skipped(): boolean {
    return this.state === 'skipped';
  }

  /** 0..1 progress driven by completed steps (and a gentle time trickle). */
  get progress(): number {
    const stepIndex = STEPS.findIndex((s) => s.id === this.currentStep);
    const base = stepIndex < 0 ? TOTAL : stepIndex;
    const trickle = this.state === 'active' ? this.progressValue : 0;
    return Math.max(0, Math.min(1, (base + trickle) / TOTAL));
  }

  get title(): string {
    return this.titleValue;
  }

  get hint(): string {
    return this.hintValue;
  }

  /** Human-readable text for any step (defaults to the current one). */
  titleFor(step: TutorialStepId = this.currentStep): string {
    return STEPS.find((s) => s.id === step)?.title ?? this.titleValue;
  }

  hintFor(step: TutorialStepId = this.currentStep): string {
    return STEPS.find((s) => s.id === step)?.hint ?? this.hintValue;
  }

  /** Check the current step's condition and advance if met. Returns the (possibly new) step. */
  advance(ctx: TutorialContext = {}): TutorialStepId {
    if (this.state !== 'active') return this.currentStep;
    if (ctx.skipped) {
      this.skip();
      return this.currentStep;
    }
    const def = STEPS.find((s) => s.id === this.currentStep);
    if (def && def.condition(ctx)) {
      const index = STEPS.indexOf(def);
      if (index + 1 < STEPS.length) {
        this.currentStep = STEPS[index + 1]!.id;
        this.titleValue = STEPS[index + 1]!.title;
        this.hintValue = STEPS[index + 1]!.hint;
        this.progressValue = 0;
      } else {
        this.currentStep = 'done';
        this.state = 'complete';
        this.titleValue = 'A quiet beginning';
        this.hintValue = 'The valley is yours to shape. Wander, or don\'t.';
        this.progressValue = 1;
      }
    }
    if (ctx.title) this.titleValue = ctx.title;
    if (ctx.hint) this.hintValue = ctx.hint;
    if (typeof ctx.progress === 'number') this.progressValue = Math.max(this.progressValue, ctx.progress);
    if (ctx.advance) {
      this.skip();
    }
    return this.currentStep;
  }

  /** Backward-compatible per-frame driver used by ScenarioDirector. */
  update(dt: number, ctx?: TutorialContext | null): void {
    if (this.state !== 'active') return;
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this.progressValue = Math.min(1, this.progressValue + this.rate * step);
    this.advance(ctx ?? {});
  }

  skip(): void {
    this.state = 'skipped';
    this.currentStep = 'done';
    this.progressValue = 1;
    this.titleValue = 'A quiet beginning';
    this.hintValue = 'The valley is yours to shape. Wander, or don\'t.';
  }

  serialize(): TutorialSaved & { currentStep: TutorialStepId; state: TutorialState } {
    return {
      currentStep: this.currentStep,
      state: this.state,
      progress: this.progressValue,
      title: this.titleValue,
      hint: this.hintValue,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Partial<TutorialSaved> & { currentStep?: TutorialStepId; state?: TutorialState };
    if (d.currentStep && STEPS.some((s) => s.id === d.currentStep) || d.currentStep === 'done') {
      this.currentStep = d.currentStep as TutorialStepId;
    }
    if (d.state === 'active' || d.state === 'complete' || d.state === 'skipped') this.state = d.state;
    if (typeof d.progress === 'number') this.progressValue = Math.max(0, Math.min(1, d.progress));
    if (typeof d.title === 'string') this.titleValue = d.title;
    if (typeof d.hint === 'string') this.hintValue = d.hint;
    if (this.currentStep !== 'done') {
      const def = STEPS.find((s) => s.id === this.currentStep);
      if (def) {
        this.titleValue = this.titleValue || def.title;
        this.hintValue = this.hintValue || def.hint;
      }
    }
  }
}
