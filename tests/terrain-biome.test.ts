import { describe, it, expect } from 'vitest';
import { TerrainSystem } from '@/game/world/TerrainSystem';

describe('TerrainSystem biome and generation', () => {
  const terrain = new TerrainSystem({ segments: 64 });

  it('classifies the rice terraces by region', () => {
    expect(terrain.biomeAt(-20, 10)).toBe('terrace');
    expect(['grove', 'meadow']).toContain(terrain.biomeAt(30, -10));
  });

  it('samples continuous terrain heights deterministically', () => {
    const a = terrain.heightAt(5, -3);
    const b = terrain.heightAt(5, -3);
    expect(a).toBe(b);
    expect(Number.isFinite(a)).toBe(true);
    // Adjacent samples should not jump — the heightfield is continuous.
    expect(Math.abs(terrain.heightAt(5.1, -3) - a)).toBeLessThan(1);
  });

  it('keeps roads and river centre in sync', () => {
    expect(terrain.riverCenterAt(0)).toBeCloseTo(0, 5);
    expect(terrain.roadWeightAt(0, 0)).toBeLessThan(terrain.roadWeightAt(40, 40));
  });
});
