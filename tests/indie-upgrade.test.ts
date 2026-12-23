import { describe, it, expect } from 'vitest';
import {
  GameDirector,
  NEIGHBOR_FAVORS,
  SHRINE_BLESSINGS,
  composeDaySummary,
  emptyDayJournal,
} from '@/game/gameplay/GameDirector';
import { PlayerStats } from '@/game/gameplay/PlayerStats';
import { pickBestGiftFor } from '@/game/systems/VillagerPreferences';
import { Boat } from '@/game/entities/Boat';
import {
  FireflySystem,
  fireflyOpacity,
  FIREFLY_DAY_OPACITY,
  FIREFLY_NIGHT_OPACITY,
} from '@/game/rendering/FireflySystem';
import { WorldFxSystem } from '@/game/world/WorldFxSystem';
import { WildlifeFx, wildlifeVisible, WILDLIFE_DEFAULT_COUNT } from '@/game/world/WildlifeFx';
import {
  AudioSystem,
  SEASON_SCALES,
  scaleForSeason,
  birdActivity,
  cricketActivity,
} from '@/game/systems/AudioSystem';
import { DEFAULT_SETTINGS } from '@/types';

function collectSeed(director: GameDirector, count = 2): void {
  for (let i = 0; i < count; i++) director.reportAction('gather', { item: 'seed_rice' });
}

/** Drive the opening arc until the recurring cat-fish intention is active. */
function advanceToCatFish(director: GameDirector): void {
  director.reportAction('talk', { villagerId: 'Devan' });
  collectSeed(director);
  director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });
  director.syncDay(2);
  director.reportAction('rest');
  director.reportAction('inspect');
  expect(director.currentGoal?.id).toBe('cat-fish');
}

/** Advance past the first seasonal errand so the rotating favor cycle opens. */
function completeSpringErrand(director: GameDirector): void {
  director.syncDay(3, 'spring');
  expect(director.currentGoal?.id).toBe('seasonal-errand');
  collectSeed(director);
  expect(director.currentGoal?.id).toBe('cat-fish');
  expect(director.serialize().seasonalDoneFor).toBe('spring');
}

describe('DayJournal and poetic day summary', () => {
  it('tracks daily verbs, builds a grounded summary, and resets on the next day', () => {
    const director = new GameDirector();
    const empty = emptyDayJournal();
    expect(Object.values(empty).every((n) => n === 0)).toBe(true);

    expect(director.buildPersonalSummary()).toContain('quiet');
    director.syncDay(1, 'spring');
    expect(director.buildPersonalSummary()).toContain('spring');

    director.recordActivity('talked', 2);
    director.recordActivity('lanterns');
    director.recordActivity('fished');
    const summary = director.buildPersonalSummary();
    expect(summary).toContain('Day 1');
    expect(summary).toContain('2 neighbors');
    expect(summary).toContain('lantern');
    expect(summary).toContain('fishing');

    // Snapshot exposes a copy, not the live ledger.
    const snapshot = director.state();
    snapshot.dayLog.talked = 99;
    expect(director.state().dayLog.talked).toBe(2);

    director.syncDay(2, 'spring');
    director.resetDayLog();
    expect(director.state().dayLog.talked).toBe(0);
    expect(director.state().dayLog.lanterns).toBe(0);
    expect(director.buildPersonalSummary()).toContain('quiet');
  });

  it('composes shared meals and blessing flavour without breaking one-verb lists', () => {
    const log = emptyDayJournal();
    log.shared = 1;
    log.cooked = 1;
    const text = composeDaySummary(3, log, 'autumn');
    expect(text).toContain('Day 3');
    expect(text).toContain('cooked by the fire');
    expect(text).toContain('shared a warm meal');

    const blessing = { ...SHRINE_BLESSINGS['artisan-hands'], day: 3 };
    const decorated = new GameDirector();
    decorated.syncDay(3, 'autumn');
    decorated.recordActivity('gifted');
    expect(decorated.buildDaySummary('autumn', blessing)).toContain("Artisan's Spark");
  });

  it('serializes dayLog/blessing/favorIndex and loads legacy saves without them', () => {
    const director = new GameDirector();
    director.syncDay(2, 'spring');
    director.recordActivity('paddled');
    director.recordActivity('bellRung');
    director.setBlessing('light-step');
    director.reportAction('talk', { villagerId: 'Devan' });
    collectSeed(director);
    director.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' });

    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.state().dayLog.paddled).toBe(1);
    expect(restored.state().dayLog.bellRung).toBe(1);
    expect(restored.activeBlessing?.id).toBe('light-step');
    expect(restored.serialize().favorIndex).toBe(0);

    // Legacy save: strip every new field.
    const legacy = JSON.parse(JSON.stringify(director.serialize()));
    delete legacy.dayLog;
    delete legacy.blessing;
    delete legacy.favorIndex;
    const old = new GameDirector();
    old.load(legacy);
    expect(old.state().dayLog).toEqual(emptyDayJournal());
    expect(old.activeBlessing).toBeNull();
    expect(old.serialize().favorIndex).toBe(0);
    expect(old.currentGoal?.id).toBe('rest');

    // Corrupt blessing id is ignored rather than crashing.
    const corrupt = JSON.parse(JSON.stringify(director.serialize()));
    corrupt.blessing = { id: 'not-a-blessing', day: 2 };
    const safe = new GameDirector();
    safe.load(corrupt);
    expect(safe.activeBlessing).toBeNull();
  });
});

describe('Shrine daily blessing and PlayerStats resonance', () => {
  it('activates a blessing for the current day only and saves it', () => {
    const director = new GameDirector();
    const granted = director.setBlessing('calm-waters');
    expect(granted.id).toBe('calm-waters');
    expect(granted.day).toBe(1);
    expect(director.activeBlessing).toMatchObject({ id: 'calm-waters', day: 1 });
    expect(director.state().blessing?.id).toBe('calm-waters');

    // Persisted across a save/load on the same day.
    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.activeBlessing?.id).toBe('calm-waters');

    // A new day expires the blessing; ringing the bell again replaces it.
    director.syncDay(2, 'spring');
    expect(director.activeBlessing).toBeNull();
    director.resetDayLog();
    expect(director.activeBlessing).toBeNull();
    director.setBlessing('sunlit-earth');
    expect(director.activeBlessing?.id).toBe('sunlit-earth');
    director.setBlessing('artisan-hands');
    expect(director.activeBlessing?.id).toBe('artisan-hands');
  });

  it('applies gentle light-step, sunlit-earth and calm-waters modifiers in PlayerStats', () => {
    const baseline = new PlayerStats();
    baseline.stamina = 100;
    baseline.update(1, { running: true, swimming: false, sitting: false });
    const baselineDrain = 100 - baseline.stamina;

    const lightStep = new PlayerStats();
    lightStep.stamina = 100;
    lightStep.drainMultiplier = 0.8;
    lightStep.update(1, { running: true, swimming: false, sitting: false });
    expect(100 - lightStep.stamina).toBeCloseTo(baselineDrain * 0.8, 5);
    expect(baselineDrain).toBeGreaterThan(0);

    const sunlit = new PlayerStats();
    sunlit.stamina = 10;
    sunlit.restoreMultiplier = 1.25;
    sunlit.restore(20);
    expect(sunlit.stamina).toBeCloseTo(35, 5);

    const calm = new PlayerStats();
    calm.stamina = 10;
    calm.regenMultiplier = 1.2;
    calm.update(1, { running: false, swimming: false, sitting: false });
    const plain = new PlayerStats();
    plain.stamina = 10;
    plain.update(1, { running: false, swimming: false, sitting: false });
    expect(calm.stamina - 10).toBeCloseTo((plain.stamina - 10) * 1.2, 5);
  });
});

describe('Smart gifting preferences', () => {
  it('picks loved over liked, neutral, and disliked while preserving bag order on ties', () => {
    expect(pickBestGiftFor('Hiroshi', ['stone', 'wood', 'tea'])).toBe('tea');
    expect(pickBestGiftFor('Yuki', ['tea', 'mushroom'])).toBe('mushroom');
    expect(pickBestGiftFor('Haru', ['tea', 'stone'])).toBe('stone'); // liked over disliked
    expect(pickBestGiftFor('Devan', ['flower', 'stone'])).toBe('stone'); // liked over disliked
    expect(pickBestGiftFor('Aoi', ['stone', 'fruit_unknown'])).toBe('fruit_unknown'); // neutral over disliked
    expect(pickBestGiftFor('Hiroshi', ['wood', 'mushroom', 'flower'])).toBe('wood'); // tie keeps bag order
  });

  it('falls back to the first item for unknown villagers and handles empty bags', () => {
    expect(pickBestGiftFor('Nobody', ['stone', 'tea'])).toBe('stone');
    expect(pickBestGiftFor('Hiroshi', [])).toBeNull();
    expect(pickBestGiftFor('unknown', [])).toBeNull();
  });
});

describe('Rotating neighbor favors', () => {
  it('opens after the first seasonal errand, rotates through neighbors, and returns to rest', () => {
    const director = new GameDirector();
    advanceToCatFish(director);

    // Before any seasonal errand completes, the cat-fish → rest rhythm is unchanged.
    // (Existing behavior covered in game-director.test.ts; here we open the favor cycle.)
    completeSpringErrand(director);
    const fed = director.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(fed.success).toBe(true);
    expect(fed.nextGoalId).toBe('neighbor-favor');
    expect(director.currentGoal).toMatchObject({
      id: 'neighbor-favor',
      title: NEIGHBOR_FAVORS[0]!.title,
      status: 'active',
      progress: 0,
      target: 1,
    });

    // Wrong item / wrong neighbor does not complete the favor.
    expect(director.reportAction('deliver', { villagerId: 'Hiroshi', item: 'wood' }).success).toBe(false);
    expect(director.reportAction('deliver', { villagerId: 'Yuki', item: 'tea' }).success).toBe(false);
    expect(director.currentGoal?.id).toBe('neighbor-favor');

    const done = director.reportAction('deliver', { villagerId: 'Hiroshi', item: 'tea' });
    expect(done.success).toBe(true);
    expect(done.nextGoalId).toBe('rest');
    expect(director.currentGoal?.id).toBe('rest');
    expect(director.serialize().favorIndex).toBe(1);
    expect(director.state().daySummary).toContain('Hiroshi');

    // Rest returns to cat-fish; the next favor rotates to Yuki.
    director.syncDay(4, 'spring');
    const rest = director.reportAction('rest');
    expect(rest.success).toBe(true);
    expect(rest.nextGoalId).toBe('cat-fish');
    expect(director.currentGoal?.id).toBe('cat-fish');

    director.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(director.currentGoal).toMatchObject({
      id: 'neighbor-favor',
      title: NEIGHBOR_FAVORS[1]!.title,
    });

    // Mid-favor save/load preserves the active favor and rotation index.
    const restored = new GameDirector();
    restored.load(JSON.parse(JSON.stringify(director.serialize())));
    expect(restored.currentGoal?.title).toBe(NEIGHBOR_FAVORS[1]!.title);
    expect(restored.serialize().favorIndex).toBe(1);
    expect(restored.reportAction('deliver', { villagerId: 'Yuki', item: 'mushroom' }).success).toBe(true);
    expect(restored.serialize().favorIndex).toBe(2);
  });

  it('supports the river-lantern favor and lets a season change replace an active favor', () => {
    const director = new GameDirector();
    advanceToCatFish(director);
    const save = JSON.parse(JSON.stringify(director.serialize()));
    save.season = 'spring';
    save.seasonalDoneFor = 'spring';
    save.favorIndex = 4; // "A lantern for the river"
    const loaded = new GameDirector();
    loaded.load(save);

    loaded.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(loaded.currentGoal).toMatchObject({
      id: 'neighbor-favor',
      title: NEIGHBOR_FAVORS[4]!.title,
    });
    expect(loaded.reportAction('inspect').success).toBe(true); // flavour text only
    expect(loaded.currentGoal?.id).toBe('neighbor-favor');
    const lit = loaded.reportAction('lantern');
    expect(lit.success).toBe(true);
    expect(lit.text).toContain('lantern');
    expect(loaded.currentGoal?.id).toBe('rest');
    expect(loaded.serialize().favorIndex).toBe(0); // wraps around

    // Rest returns to cat-fish; next cat-fish opens the first favor again, and
    // a season change may gently replace an active favor with the seasonal errand.
    loaded.reportAction('rest');
    loaded.reportAction('deliver', { villagerId: 'Cat', item: 'fish' });
    expect(loaded.currentGoal).toMatchObject({
      id: 'neighbor-favor',
      title: NEIGHBOR_FAVORS[0]!.title,
    });
    loaded.syncDay(6, 'autumn'); // autumn is a fresh season, so the seasonal errand replaces the favor
    expect(loaded.currentGoal?.id).toBe('seasonal-errand');
  });
});

describe('Canoe steering, roll, and river bounds', () => {
  it('accelerates under throttle, emits wake strokes, and rolls into turns', () => {
    const boat = new Boat(0, 0);
    boat.board();
    let woke = false;
    for (let i = 0; i < 180; i++) {
      if (boat.update(1 / 60, i / 60, -0.5, 1, 0)) woke = true;
    }
    expect(boat.currentSpeed).toBeGreaterThan(2.5);
    expect(boat.group.position.z).toBeGreaterThan(2);
    expect(woke).toBe(true);
    expect(Number.isFinite(boat.group.position.y)).toBe(true);

    const turning = new Boat(0, 0);
    turning.board();
    for (let i = 0; i < 40; i++) turning.update(1 / 60, i / 60, -0.5, 0.6, 0.8);
    expect(turning.headingYaw).toBeGreaterThan(0.2);
    expect(turning.group.rotation.z).toBeLessThan(0); // rolls into the turn
  });

  it('clamps X to the river channel banks and Z to navigable bounds', () => {
    const boat = new Boat(0, 0);
    boat.board();
    const bounds = { riverCenterAt: () => 0, halfWidth: 4, minZ: -5, maxZ: 5 };
    boat.group.position.x = 50;
    boat.group.position.z = 99;
    boat.update(1 / 60, 0, -0.5, 0, 0, bounds);
    expect(boat.group.position.x).toBeCloseTo(2.5, 5); // halfWidth - 1.5
    expect(boat.group.position.z).toBe(5);

    boat.group.position.x = -50;
    boat.group.position.z = -99;
    boat.update(1 / 60, 0.1, -0.5, 0, 0, bounds);
    expect(boat.group.position.x).toBeCloseTo(-2.5, 5);
    expect(boat.group.position.z).toBe(-5);

    // Unoccupied canoe never reports a wake stroke.
    const empty = new Boat(0, 0);
    expect(empty.update(1 / 60, 0, -0.5, 1, 0)).toBe(false);
  });
});

describe('Atmosphere-driven fireflies', () => {
  it('interpolates day pollen, night luminance, and rain dimming', () => {
    expect(fireflyOpacity(1, false)).toBeCloseTo(FIREFLY_DAY_OPACITY, 5);
    expect(fireflyOpacity(0, false)).toBeCloseTo(FIREFLY_NIGHT_OPACITY, 5);
    expect(fireflyOpacity(0.5, false)).toBeGreaterThan(FIREFLY_DAY_OPACITY);
    expect(fireflyOpacity(0.5, false)).toBeLessThan(FIREFLY_NIGHT_OPACITY);
    expect(fireflyOpacity(0, true)).toBeLessThan(fireflyOpacity(0, false));
    expect(fireflyOpacity(1, true)).toBeCloseTo(FIREFLY_DAY_OPACITY * 0.45, 5);
  });

  it('updates material opacity per atmosphere and respects reduced motion', () => {
    const fireflies = new FireflySystem(24, 20, 7);
    fireflies.update(0, 1, false);
    expect(fireflies.opacity).toBeCloseTo(FIREFLY_DAY_OPACITY, 5);
    fireflies.update(1, 0, false);
    expect(fireflies.opacity).toBeCloseTo(FIREFLY_NIGHT_OPACITY, 5);
    fireflies.update(2, 0, true);
    expect(fireflies.opacity).toBeLessThan(FIREFLY_NIGHT_OPACITY);
    expect(fireflies.points.visible).toBe(true);

    const pos = fireflies.points.geometry.attributes.position as import('three').BufferAttribute;
    fireflies.setReducedMotion(true);
    fireflies.update(0, 0, false);
    const x0 = pos.getX(0);
    fireflies.update(500, 0, false);
    expect(Math.abs(pos.getX(0) - x0)).toBeLessThan(0.4);

    fireflies.dispose();
  });
});

describe('WorldFxSystem pooling and disposal', () => {
  it('emits burst particles into a bounded pool, respects reduced motion, and disposes', async () => {
    const THREE = await import('three');
    const fx = new WorldFxSystem(24);
    expect(fx.points.name).toBe('world-fx');
    expect(fx.activeCount).toBe(0);

    fx.emit('dust', 0, 0, 0, 1);
    fx.update(0.016);
    expect(fx.activeCount).toBeGreaterThan(0);

    // Overfill the ring buffer; live particles stay capped at the pool size.
    for (let i = 0; i < 30; i++) fx.emit('sparkle', i, 0, 0, 1);
    fx.update(0.016);
    expect(fx.activeCount).toBeLessThanOrEqual(24);

    fx.setReducedMotion(true);
    expect(fx.activeCount).toBe(0);
    fx.emit('heart', 0, 0, 0, 1);
    fx.update(0.016);
    expect(fx.activeCount).toBe(0);

    const scene = new THREE.Scene();
    scene.add(fx.points);
    fx.dispose();
    expect(fx.points.parent).toBeNull();
  });
});

describe('Daylight wildlife', () => {
  it('flies only in clear daylight and respects rain and night', () => {
    expect(wildlifeVisible(1, false)).toBe(true);
    expect(wildlifeVisible(0.31, false)).toBe(true);
    expect(wildlifeVisible(0.29, false)).toBe(false);
    expect(wildlifeVisible(0, false)).toBe(false);
    expect(wildlifeVisible(1, true)).toBe(false);
    expect(wildlifeVisible(0.55, true)).toBe(false);
  });

  it('builds one instanced mesh, toggles visibility, and disposes cleanly', async () => {
    const THREE = await import('three');
    const terrain = { heightAt: () => 0 };
    const wildlife = new WildlifeFx(
      terrain,
      [
        { x: 0, z: 0, kind: 'butterfly' },
        { x: 4, z: -3, kind: 'dragonfly' },
      ],
      11,
      12,
    );
    expect(wildlife.mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(wildlife.mesh.name).toBe('wildlife-fx');
    expect(wildlife.count).toBe(12);
    expect(wildlife.mesh.count).toBe(12);
    expect(WILDLIFE_DEFAULT_COUNT).toBeGreaterThanOrEqual(18);
    expect(WILDLIFE_DEFAULT_COUNT).toBeLessThanOrEqual(24);

    wildlife.update(1, 0.016, 1, false);
    expect(wildlife.visible).toBe(true);
    wildlife.update(2, 0.016, 0.1, false);
    expect(wildlife.visible).toBe(false);
    wildlife.update(3, 0.016, 1, true);
    expect(wildlife.visible).toBe(false);

    wildlife.setReducedMotion(true);
    wildlife.update(4, 0.016, 1, false);
    expect(wildlife.visible).toBe(true);
    const matrixArray = wildlife.mesh.instanceMatrix.array;
    expect(Array.from(matrixArray).every((n) => Number.isFinite(n))).toBe(true);

    const scene = new THREE.Scene();
    scene.add(wildlife.mesh);
    wildlife.dispose();
    expect(wildlife.mesh.parent).toBeNull();
  });
});

describe('Seasonal procedural audio helpers and cues', () => {
  it('tunes a five-note pentatonic scale per season', () => {
    for (const season of ['spring', 'summer', 'monsoon', 'autumn', 'winter'] as const) {
      const scale = scaleForSeason(season);
      expect(scale).toBe(SEASON_SCALES[season]);
      expect(scale).toHaveLength(5);
      expect(scale.every((f) => f > 0 && Number.isFinite(f))).toBe(true);
    }
    expect(scaleForSeason('winter')).not.toEqual(scaleForSeason('spring'));
    expect(scaleForSeason('unknown')).toEqual(SEASON_SCALES.spring);
    expect(scaleForSeason()).toEqual(SEASON_SCALES.spring);
  });

  it('hushes birds and crickets with weather', () => {
    expect(birdActivity('clear')).toBeGreaterThan(birdActivity('lightRain'));
    expect(birdActivity('lightRain')).toBeGreaterThan(birdActivity('heavyRain'));
    expect(birdActivity('heavyRain')).toBe(0);
    expect(cricketActivity('heavyRain')).toBeLessThan(cricketActivity('lightRain'));
    expect(cricketActivity('lightRain')).toBeLessThan(cricketActivity('clear'));
  });

  it('exposes the new foley cues and seasonal update safely before audio start', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, music: true });
    expect(() => {
      audio.playPurr();
      audio.playPaddle();
      audio.playJump();
      audio.playLantern();
      audio.playFootstep('grass');
      audio.playSplash();
      audio.update(0.016, 'morning', 'clear', 'spring');
      audio.update(4, 'night', 'heavyRain', 'winter');
      audio.setSettings({ ...DEFAULT_SETTINGS.audio, music: false });
      audio.setListenerContext(0, 0, 0);
      audio.setCampfireLevel(0.5);
      audio.dispose();
    }).not.toThrow();
  });
});
