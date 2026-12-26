import { describe, it, expect } from 'vitest';
import { ActionAnimator } from '@/game/gameplay/ActionAnimator';
import { ONE_SHOT_STATES } from '@/game/animations/AnimationStateMachine';

describe('ActionAnimator', () => {
  it('maps all six actions to distinct one-shot AnimStates', () => {
    const a = new ActionAnimator();
    const actions = ['light', 'heavy', 'dodge', 'parry', 'dash', 'spiritPulse'] as const;
    const states = actions.map((x) => a.poseFor(x).state);
    expect(new Set(states).size).toBe(6);
    for (const s of states) {
      expect(ONE_SHOT_STATES).toContain(s);
    }
    // combat moves specifically
    expect(a.poseFor('light').state).toBe('combat_strike');
    expect(a.poseFor('heavy').state).toBe('combat_heavy');
    expect(a.poseFor('dodge').state).toBe('combat_dodge');
    expect(a.poseFor('dash').state).toBe('combat_dash');
    expect(a.poseFor('parry').state).toBe('combat_parry');
    expect(a.poseFor('spiritPulse').state).toBe('combat_pulse');
  });

  it('blocks retrigger while busy then recovers', () => {
    const a = new ActionAnimator();
    const first = a.trigger('light');
    expect(first).not.toBeNull();
    expect(a.busy).toBe(true);
    const second = a.trigger('heavy');
    expect(second).toBeNull();
    // advance past duration
    for (let i = 0; i < 40; i++) a.update(0.02);
    expect(a.busy).toBe(false);
    const third = a.trigger('heavy');
    expect(third).not.toBeNull();
  });

  it('has no soft-lock: reset clears busy', () => {
    const a = new ActionAnimator();
    a.trigger('dodge');
    expect(a.busy).toBe(true);
    a.reset();
    expect(a.busy).toBe(false);
    expect(a.trigger('parry')).not.toBeNull();
  });

  it('all new combat states are in ONE_SHOT_STATES', () => {
    for (const s of ['combat_strike', 'combat_heavy', 'combat_dodge', 'combat_parry', 'combat_pulse']) {
      expect(ONE_SHOT_STATES).toContain(s);
    }
  });
});