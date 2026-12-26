import type { AnimState } from '@/game/animations/AnimationStateMachine';

export type CombatAction = 'light' | 'heavy' | 'dodge' | 'parry' | 'dash' | 'spiritPulse';

export interface ActionPose {
  state: AnimState;
  duration: number;
}

const DEFAULT_POSES: Record<CombatAction, ActionPose> = {
  light: { state: 'combat_strike', duration: 0.32 },
  heavy: { state: 'combat_heavy', duration: 0.72 },
  dodge: { state: 'combat_dodge', duration: 0.42 },
  parry: { state: 'combat_parry', duration: 0.3 },
  dash: { state: 'combat_dash', duration: 0.24 },
  spiritPulse: { state: 'combat_pulse', duration: 0.6 },
};

export class ActionAnimator {
  private busyTimer = 0;
  private readonly poses: Record<CombatAction, ActionPose>;

  constructor(poses?: Partial<Record<CombatAction, ActionPose>>) {
    this.poses = { ...DEFAULT_POSES };
    if (poses) {
      for (const key of Object.keys(poses) as CombatAction[]) {
        const v = poses[key];
        if (v) this.poses[key] = { state: v.state, duration: v.duration };
      }
    }
  }

  get busy(): boolean {
    return this.busyTimer > 0;
  }

  poseFor(action: CombatAction): ActionPose {
    return { state: this.poses[action].state, duration: this.poses[action].duration };
  }

  trigger(action: CombatAction): ActionPose | null {
    if (this.busyTimer > 0) return null;
    const pose = this.poseFor(action);
    this.busyTimer = Math.max(0.05, pose.duration);
    return pose;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.busyTimer = Math.max(0, this.busyTimer - dt);
  }

  reset(): void {
    this.busyTimer = 0;
  }
}