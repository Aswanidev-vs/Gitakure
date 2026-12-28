import type { AnimState } from '@/game/animations/AnimationStateMachine';

export type CombatAction = 'light' | 'heavy' | 'dodge' | 'parry' | 'dash' | 'spiritPulse';

export type ActionPhase = 'anticipation' | 'contact' | 'recovery' | 'idle';

export interface ActionPose {
  state: AnimState;
  duration: number;
  /** Fraction of the duration at which the contact event fires. */
  contactAt: number;
}

const DEFAULT_POSES: Record<CombatAction, ActionPose> = {
  light: { state: 'combat_strike', duration: 0.32, contactAt: 0.45 },
  heavy: { state: 'combat_heavy', duration: 0.72, contactAt: 0.5 },
  dodge: { state: 'combat_dodge', duration: 0.42, contactAt: 0.35 },
  parry: { state: 'combat_parry', duration: 0.3, contactAt: 0.4 },
  dash: { state: 'combat_dash', duration: 0.24, contactAt: 0.4 },
  spiritPulse: { state: 'combat_pulse', duration: 0.6, contactAt: 0.5 },
};

export interface ActionAnimatorCallbacks {
  onContact?: (action: CombatAction, pose: ActionPose) => void;
  onComplete?: (action: CombatAction, pose: ActionPose) => void;
  onInterrupt?: (action: CombatAction, pose: ActionPose) => void;
}

export class ActionAnimator {
  private busyTimer = 0;
  private totalDuration = 0;
  private contactFired = false;
  private currentAction: CombatAction | null = null;
  private currentPose: ActionPose | null = null;
  private readonly poses: Record<CombatAction, ActionPose>;
  private readonly callbacks: ActionAnimatorCallbacks;

  constructor(poses?: Partial<Record<CombatAction, ActionPose>>, callbacks?: ActionAnimatorCallbacks) {
    this.poses = { ...DEFAULT_POSES };
    if (poses) {
      for (const key of Object.keys(poses) as CombatAction[]) {
        const v = poses[key];
        if (v) this.poses[key] = { state: v.state, duration: v.duration, contactAt: v.contactAt ?? this.poses[key].contactAt };
      }
    }
    this.callbacks = callbacks ?? {};
  }

  get busy(): boolean {
    return this.busyTimer > 0;
  }

  get action(): CombatAction | null {
    return this.currentAction;
  }

  get phase(): ActionPhase {
    if (!this.currentAction || this.totalDuration <= 0) return 'idle';
    const elapsed = this.totalDuration - this.busyTimer;
    const t = elapsed / this.totalDuration;
    const pose = this.currentPose!;
    if (t < pose.contactAt - 0.1) return 'anticipation';
    if (t < pose.contactAt + 0.1) return 'contact';
    return 'recovery';
  }

  poseFor(action: CombatAction): ActionPose {
    return { state: this.poses[action].state, duration: this.poses[action].duration, contactAt: this.poses[action].contactAt };
  }

  trigger(action: CombatAction): ActionPose | null {
    if (this.busyTimer > 0) return null;
    const pose = this.poseFor(action);
    this.busyTimer = Math.max(0.05, pose.duration);
    this.totalDuration = this.busyTimer;
    this.contactFired = false;
    this.currentAction = action;
    this.currentPose = pose;
    return pose;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.busyTimer <= 0) return;
    const wasBusy = this.busyTimer;
    this.busyTimer = Math.max(0, this.busyTimer - dt);
    const pose = this.currentPose!;
    const elapsed = this.totalDuration - this.busyTimer;
    const contactTime = this.totalDuration * pose.contactAt;
    if (!this.contactFired && elapsed >= contactTime) {
      this.contactFired = true;
      this.callbacks.onContact?.(this.currentAction!, pose);
    }
    if (wasBusy > 0 && this.busyTimer === 0 && this.currentAction) {
      this.callbacks.onComplete?.(this.currentAction, pose);
      this.currentAction = null;
      this.currentPose = null;
      this.totalDuration = 0;
    }
  }

  interrupt(): void {
    if (!this.currentAction || !this.currentPose) return;
    this.callbacks.onInterrupt?.(this.currentAction, this.currentPose);
    this.busyTimer = 0;
    this.currentAction = null;
    this.currentPose = null;
    this.totalDuration = 0;
    this.contactFired = false;
  }

  reset(): void {
    this.busyTimer = 0;
    this.currentAction = null;
    this.currentPose = null;
    this.totalDuration = 0;
    this.contactFired = false;
  }
}
