import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  AnimationStateMachine,
  ANIM_STATES,
  LOCOMOTION_STATES,
  ONE_SHOT_STATES,
  locomotionFor,
  stateForClip,
  clipsMatchRig,
} from '@/game/animations/AnimationStateMachine';

describe('stateForClip maps the shipped clip names onto rig states', () => {
  const cases: Array<[string, string]> = [
    ['idle', 'idle'],
    ['walk', 'walk'],
    ['run', 'run'],
    ['jump', 'jump'],
    ['swim', 'swim'],
    ['swim_idle', 'swim'],
    ['sit', 'sit'],
    ['sitting', 'sit'],
    ['m2m-base-idle-lantern', 'idle'],
    ['m2m-mocap-fishing-cast', 'fish_cast'],
    ['m2m-mocap-fishing-reel', 'fish_reel'],
    ['fish_catch', 'fish_reel'],
    ['m2m-base-farm-plantseed', 'farm_till'],
    ['farm_water', 'farm_water'],
    ['farm-watering', 'farm_water'],
  ];

  for (const [clip, state] of cases) {
    it(`${clip} → ${state}`, () => {
      expect(stateForClip(clip)).toBe(state);
    });
  }

  it('returns null for a clip that belongs to no state', () => {
    expect(stateForClip('m2m-something-else')).toBeNull();
  });
});

describe('locomotionFor', () => {
  it('idles below the walk threshold', () => {
    expect(locomotionFor(0, false)).toBe('idle');
  });

  it('walks then runs as speed rises', () => {
    expect(locomotionFor(2, false)).toBe('walk');
    expect(locomotionFor(2, true)).toBe('run');
    expect(locomotionFor(5.5, false)).toBe('run');
  });

  it('uses swim (or floating idle) in deep water', () => {
    expect(locomotionFor(2, false, true)).toBe('swim');
    expect(locomotionFor(0, false, true)).toBe('idle');
  });
});

describe('AnimationStateMachine crossfading', () => {
  it('starts at idle with the fade already complete', () => {
    const machine = new AnimationStateMachine();
    expect(machine.state).toBe('idle');
    expect(machine.blend.t).toBe(1);
  });

  it('eases between states instead of cutting', () => {
    const machine = new AnimationStateMachine();
    machine.set('walk');
    machine.update(1 / 60);
    const early = machine.blend.t;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(1);

    for (let i = 0; i < 60; i++) machine.update(1 / 60);
    expect(machine.blend.t).toBe(1);
    expect(machine.blend.to).toBe('walk');
  });

  it('holds a one-shot until its duration elapses, then releases', () => {
    const machine = new AnimationStateMachine();
    machine.playOneShot('fish_cast', 0.5);
    machine.set('walk'); // must be ignored while the cast plays
    expect(machine.state).toBe('fish_cast');
    expect(machine.busy).toBe(true);

    for (let i = 0; i < 40; i++) machine.update(1 / 60);
    expect(machine.busy).toBe(false);
    machine.set('walk');
    expect(machine.state).toBe('walk');
  });

  it('can release a held pose early', () => {
    const machine = new AnimationStateMachine();
    machine.playOneShot('cook', 5);
    machine.release();
    expect(machine.busy).toBe(false);
    machine.set('idle');
    expect(machine.state).toBe('idle');
  });

  it('covers every requested state', () => {
    expect([...ANIM_STATES]).toEqual([
      'idle', 'walk', 'run', 'jump', 'glide', 'swim', 'sit', 'fish_cast', 'fish_reel',
      'farm_till', 'farm_water', 'pet', 'cook',
      'combat_strike', 'combat_heavy', 'combat_dodge', 'combat_dash', 'combat_parry', 'combat_pulse',
    ]);
  });

  it('treats sit as a held pose, not a one-shot or a locomotion state', () => {
    expect(ANIM_STATES).toContain('sit');
    expect(ONE_SHOT_STATES).not.toContain('sit');
    expect(LOCOMOTION_STATES).not.toContain('sit');
  });

  it('transitions idle <-> sit via set without becoming busy', () => {
    const machine = new AnimationStateMachine();

    machine.set('sit');
    expect(machine.state).toBe('sit');
    expect(machine.busy).toBe(false);
    expect(machine.playingOneShot).toBeNull();

    // Held indefinitely: updates never hand it back on their own.
    for (let i = 0; i < 120; i++) machine.update(1 / 60);
    expect(machine.state).toBe('sit');
    expect(machine.blend).toMatchObject({ from: 'idle', to: 'sit', t: 1 });
    expect(machine.busy).toBe(false);

    machine.set('idle');
    expect(machine.state).toBe('idle');
    for (let i = 0; i < 60; i++) machine.update(1 / 60);
    expect(machine.blend).toMatchObject({ from: 'sit', to: 'idle', t: 1 });
  });

  it('lets locomotion replace sit immediately (sit holds no lock)', () => {
    const machine = new AnimationStateMachine();
    machine.set('sit');
    machine.set('walk');
    expect(machine.state).toBe('walk');
    expect(machine.busy).toBe(false);
  });

  it('keeps a playing one-shot ahead of a sit request until it finishes', () => {
    const machine = new AnimationStateMachine();
    machine.playOneShot('cook', 0.5);

    machine.set('sit'); // ignored while the one-shot owns the rig
    expect(machine.state).toBe('cook');
    expect(machine.busy).toBe(true);

    for (let i = 0; i < 40; i++) machine.update(1 / 60);
    expect(machine.busy).toBe(false);

    machine.set('sit');
    expect(machine.state).toBe('sit');
    expect(machine.busy).toBe(false);
  });
});

describe('clipsMatchRig', () => {
  it('rejects clips whose bones do not exist on the rig', () => {
    const root = new THREE.Group();
    root.add(new THREE.Bone());
    const clip = new THREE.AnimationClip('idle', 1, [
      new THREE.VectorKeyframeTrack('MissingBone.position', [0, 1], [0, 0, 0, 0, 0, 0]),
    ]);
    expect(clipsMatchRig(root, [clip])).toBe(false);
  });

  it('accepts clips that resolve against the rig', () => {
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hips';
    root.add(bone);
    const clip = new THREE.AnimationClip('idle', 1, [
      new THREE.VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 0, 0, 0.1, 0]),
    ]);
    expect(clipsMatchRig(root, [clip])).toBe(true);
  });
});
