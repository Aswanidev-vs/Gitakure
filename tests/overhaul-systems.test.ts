import { describe, expect, it, vi } from 'vitest';
import { BambooStrike, HaikuSpot, HotSpring, ShrineSetPiece } from '@/game/world/setpieces';
import { PhotoModeController } from '@/game/immersive/PhotoModeController';
import { AmbientAudioDirector } from '@/game/audio/AmbientAudioDirector';
import { VILLAGER_DIALOGUE } from '@/game/content/VillagerDialogue';

describe('Overhaul set pieces', () => {
  it('BambooStrike completes after 3 matching rhythm rounds and grants reward once', () => {
    const strike = new BambooStrike();
    const grantReward = vi.fn();
    strike.update(0.1, { playerX: BambooStrike.X, playerZ: BambooStrike.Z, time: 0 });
    expect(strike.phase).toBe('available');

    for (let r = 0; r < 3; r++) {
      const seq = strike.startRound();
      const res = strike.submitSequence(seq, {
        playerX: BambooStrike.X,
        playerZ: BambooStrike.Z,
        time: r,
        grantReward,
      });
      expect(res.ok).toBe(true);
    }

    expect(strike.phase).toBe('completed');
    expect(grantReward).toHaveBeenCalledTimes(1);
    expect(grantReward).toHaveBeenCalledWith('bamboo_tool_mastery', 1);

    const saved = strike.serialize();
    const restored = new BambooStrike();
    restored.load(saved);
    expect(restored.phase).toBe('completed');
    expect(restored.rewardClaimed).toBe(true);
  });

  it('BambooStrike resets current round on mismatch while preserving bestStreak', () => {
    const strike = new BambooStrike();
    strike.startRound();
    strike.submitSequence(strike.sequence);
    expect(strike.round).toBe(1);
    expect(strike.bestStreak).toBe(1);

    strike.startRound();
    const bad = strike.submitSequence(['wrong']);
    expect(bad.ok).toBe(false);
    expect(strike.round).toBe(0);
    expect(strike.bestStreak).toBe(1);
  });

  it('HaikuSpot composes and serializes poems with first-time keepsake reward', () => {
    const spot = new HaikuSpot();
    const grantReward = vi.fn();
    spot.update(0.1, { playerX: HaikuSpot.X, playerZ: HaikuSpot.Z, time: 10 });
    expect(spot.phase).toBe('available');

    const res = spot.compose(0, 1, 2, {
      playerX: HaikuSpot.X,
      playerZ: HaikuSpot.Z,
      time: 12,
      grantReward,
    });
    expect(res.ok).toBe(true);
    expect(spot.phase).toBe('completed');
    expect(spot.poems).toHaveLength(1);
    expect(grantReward).toHaveBeenCalledWith('valley_keepsake_haiku', 1);

    const restored = new HaikuSpot();
    restored.load(spot.serialize());
    expect(restored.poems).toHaveLength(1);
    expect(restored.poems[0]?.lines[0]).toBe(spot.poems[0]?.lines[0]);
  });

  it('ShrineSetPiece cycles blessings and grants charm on first offering', () => {
    const shrine = new ShrineSetPiece();
    const grantReward = vi.fn();
    const ctx = { playerX: ShrineSetPiece.X, playerZ: ShrineSetPiece.Z, time: 1, grantReward };

    shrine.interact(ctx);
    expect(shrine.activeBlessing).toBe('calm');
    expect(grantReward).toHaveBeenCalledTimes(1);

    shrine.interact(ctx);
    expect(shrine.activeBlessing).toBe('harvest');
    expect(grantReward).toHaveBeenCalledTimes(1);
  });

  it('HotSpring grants warmth buff after soaking 8s and decays it cleanly', () => {
    const spring = new HotSpring();
    const ctx = { playerX: HotSpring.X, playerZ: HotSpring.Z, time: 0 };
    spring.interact(ctx);
    spring.setSoaking(true);
    spring.update(8.1, ctx);
    expect(spring.buffActive).toBe(true);
    expect(spring.getBuffMultiplier()).toBe(1.25);

    spring.update(130, ctx);
    expect(spring.buffActive).toBe(false);
    expect(spring.getBuffMultiplier()).toBe(1);
  });
});

describe('PhotoModeController', () => {
  it('toggles freeze/active, clamps DOF & orbit, and round-trips preferences', () => {
    const photo = new PhotoModeController();
    expect(photo.active).toBe(false);

    photo.enter();
    expect(photo.active).toBe(true);
    expect(photo.frozen).toBe(true);

    photo.setFilter('kurosawa');
    photo.setDof({ enabled: true, focusDistance: 200, aperture: 0.1 });
    photo.setOrbit({ yaw: 1.5, pitch: 9, distance: 99 });
    photo.setTimeOverride(0.75);

    expect(photo.focusDistance).toBe(60);
    expect(photo.aperture).toBe(0.5);
    expect(photo.cameraOrbit.pitch).toBe(1.2);
    expect(photo.cameraOrbit.distance).toBe(30);

    const restored = new PhotoModeController();
    restored.load(photo.serialize());
    expect(restored.filterId).toBe('kurosawa');
    expect(restored.dofEnabled).toBe(true);
    expect(restored.timeOfDayOverride).toBe(0.75);
  });
});

describe('AmbientAudioDirector', () => {
  it('eases birds in day, crickets at night, and respects mute', () => {
    const audio = new AmbientAudioDirector();
    audio.update(2, { timeOfDay: 0.5, weatherId: 'clear' });
    expect(audio.gains.birds).toBeGreaterThan(0.3);
    expect(audio.gains.crickets).toBeLessThan(0.05);

    audio.update(4, { timeOfDay: 0.05, weatherId: 'rain', nearHearth: true });
    expect(audio.gains.rain).toBeGreaterThan(0.5);

    audio.setMuted(true);
    const eff = audio.getEffectiveGains();
    expect(eff.rain).toBe(0);
    expect(eff.music_calm).toBe(0);
  });
});

describe('VillagerDialogue', () => {
  it('provides 3 villagers with at least 30 lines each', () => {
    expect(VILLAGER_DIALOGUE.length).toBeGreaterThanOrEqual(3);
    for (const v of VILLAGER_DIALOGUE) {
      expect(v.lines.length).toBeGreaterThanOrEqual(30);
    }
  });
});
