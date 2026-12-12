import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SeasonSystem } from '@/game/systems/SeasonSystem';
import { SeasonalFoliage } from '@/game/systems/SeasonalFoliage';
import { SeasonalParticles } from '@/game/world/SeasonalParticles';
import { TerrainSystem } from '@/game/world/TerrainSystem';

describe('SeasonSystem subscribers', () => {
  it('notifies every listener rather than only the last one registered', () => {
    const seasons = new SeasonSystem();
    const seen: string[] = [];

    seasons.onSeasonChange((s) => seen.push(`first:${s}`));
    seasons.onSeasonChange((s) => seen.push(`second:${s}`));
    seasons.setSeason('autumn');

    expect(seen).toEqual(['first:autumn', 'second:autumn']);
  });

  it('stops notifying a listener that was removed', () => {
    const seasons = new SeasonSystem();
    const seen: string[] = [];
    const listener = (s: string) => seen.push(s);

    seasons.onSeasonChange(listener);
    seasons.offSeasonChange(listener);
    seasons.setSeason('winter');

    expect(seen).toEqual([]);
  });

  it('does not register the same listener twice', () => {
    const seasons = new SeasonSystem();
    let calls = 0;
    const listener = () => calls++;

    seasons.onSeasonChange(listener);
    seasons.onSeasonChange(listener);
    seasons.setSeason('summer');

    expect(calls).toBe(1);
  });
});

describe('SeasonalFoliage', () => {
  function makeMaterial(): THREE.MeshToonMaterial {
    return new THREE.MeshToonMaterial({ color: 0x4f8f4f });
  }

  it('drifts a broadleaf material from green toward the autumn tint', () => {
    const seasons = new SeasonSystem();
    seasons.setSeason('autumn');
    const foliage = new SeasonalFoliage(seasons);

    const material = makeMaterial();
    const before = material.color.clone();
    foliage.register(material, 'broadleaf');
    foliage.apply(true);

    // Autumn is burnt orange, so red rises and green falls from the summer green.
    expect(material.color.r).toBeGreaterThan(before.r);
    expect(material.color.g).toBeLessThan(before.g);
  });

  it('shifts grass less than broadleaf from the same base colour', () => {
    const seasons = new SeasonSystem();
    seasons.setSeason('autumn');

    const broadleaf = makeMaterial();
    const grass = makeMaterial();
    const base = makeMaterial().color.clone();

    const foliage = new SeasonalFoliage(seasons);
    foliage.register(broadleaf, 'broadleaf');
    foliage.register(grass, 'grass');
    foliage.apply(true);

    const broadleafShift = Math.abs(broadleaf.color.r - base.r);
    const grassShift = Math.abs(grass.color.r - base.r);

    expect(grassShift).toBeGreaterThan(0);
    expect(grassShift).toBeLessThan(broadleafShift);
  });

  it('is idempotent when the same material is registered twice', () => {
    const seasons = new SeasonSystem();
    seasons.setSeason('winter');

    const once = makeMaterial();
    const twice = makeMaterial();

    const single = new SeasonalFoliage(seasons);
    single.register(once, 'broadleaf');
    single.apply(true);

    const doubled = new SeasonalFoliage(seasons);
    doubled.register(twice, 'broadleaf');
    doubled.register(twice, 'broadleaf');
    doubled.apply(true);

    expect(twice.color.getHex()).toBe(once.color.getHex());
  });

  it('brightens ground toward frost in winter and darkens it in the monsoon', () => {
    const seasons = new SeasonSystem();
    const foliage = new SeasonalFoliage(seasons);
    const ground = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
    foliage.register(ground, 'ground');

    seasons.setSeason('winter');
    foliage.apply(true);
    const winter = ground.color.clone();
    // Frost multiplier exceeds 1 in blue-green: the land visibly pales.
    expect(winter.b).toBeGreaterThan(1.05);
    expect(winter.r).toBeGreaterThan(1.0);

    seasons.setSeason('monsoon');
    foliage.apply(true);
    // Wet earth darkens below the neutral white base.
    expect(ground.color.r).toBeLessThan(1.0);
    expect(ground.color.r).toBeLessThan(winter.r);
  });

  it('eases toward the new season over several frames instead of snapping', () => {
    const seasons = new SeasonSystem();
    seasons.setSeason('summer');
    const foliage = new SeasonalFoliage(seasons);

    const material = makeMaterial();
    foliage.register(material, 'broadleaf');
    foliage.apply(true);

    seasons.setSeason('winter');
    foliage.update(0.016);
    const afterOneFrame = material.color.clone();

    for (let i = 0; i < 200; i++) foliage.update(0.016);

    expect(material.color.getHex()).not.toBe(afterOneFrame.getHex());
  });
});

describe('SeasonalParticles', () => {
  function makeTerrain(): TerrainSystem {
    return new TerrainSystem({ seed: 3, segments: 12 });
  }

  it('builds one Points cloud without a DOM and exposes it through group', () => {
    const terrain = makeTerrain();
    const seasons = new SeasonSystem();
    const particles = new SeasonalParticles(terrain, seasons);

    expect(() => particles.build()).not.toThrow();
    expect(particles.group.children).toHaveLength(1);

    const points = particles.group.children[0];
    expect(points).toBeInstanceOf(THREE.Points);
    expect(points!.frustumCulled).toBe(false);

    particles.dispose();
    terrain.dispose();
  });

  it('survives update and dispose without a prior build', () => {
    const terrain = makeTerrain();
    const seasons = new SeasonSystem();
    const particles = new SeasonalParticles(terrain, seasons);

    expect(() => {
      particles.update(1.5);
      particles.dispose();
    }).not.toThrow();

    terrain.dispose();
  });

  it('breaks its geometry and material down on dispose', () => {
    const terrain = makeTerrain();
    const seasons = new SeasonSystem();
    const particles = new SeasonalParticles(terrain, seasons);
    particles.build();
    particles.update(0.5);

    particles.dispose();

    expect(particles.group.children).toHaveLength(0);
    terrain.dispose();
  });
});
