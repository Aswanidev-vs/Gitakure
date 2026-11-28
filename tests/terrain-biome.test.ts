import { describe, it, expect } from 'vitest';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import { WildernessSystem } from '@/game/world/WildernessSystem';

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

  it('continues height sampling beyond the home region', () => {
    const edge = terrain.heightAt(128, 4);
    const beyond = terrain.heightAt(160, 4);
    expect(Number.isFinite(beyond)).toBe(true);
    expect(Math.abs(beyond - edge)).toBeLessThan(12);
  });

  it('streams and reuses deterministic wilderness chunks', () => {
    const wilderness = new WildernessSystem(terrain);
    // Chunks now build at most one per frame so crossing a boundary cannot
    // spike a frame, so drain the queue before asserting on counts.
    const settle = (x: number) => {
      for (let i = 0; i < 40; i++) wilderness.update(x, 0, i / 60);
    };

    settle(0);
    expect(wilderness.loadedChunkCount).toBe(0);
    settle(-129);
    const negativeEdgeCount = wilderness.loadedChunkCount;
    settle(-129.25);
    expect(wilderness.loadedChunkCount).toBe(negativeEdgeCount);
    expect(negativeEdgeCount).toBeGreaterThan(0);
    settle(120);
    const firstCount = wilderness.loadedChunkCount;
    settle(120.25);
    expect(wilderness.loadedChunkCount).toBe(firstCount);
    expect(firstCount).toBeGreaterThan(0);
    settle(170);
    expect(wilderness.loadedChunkCount).toBeGreaterThan(0);
    wilderness.dispose();
  });
});
