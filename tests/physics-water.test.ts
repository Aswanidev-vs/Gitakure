import { describe, it, expect } from 'vitest';
import { TerrainSystem } from '@/game/world/TerrainSystem';
import {
  WaterField,
  SWIM_DEPTH,
  RIVER_LEVEL,
  buoyancyStep,
  slopeSpeedFactor,
} from '@/game/physics/WaterField';

const terrain = new TerrainSystem({ seed: 1 });
const field = new WaterField(terrain);

describe('WaterField channel sampling', () => {
  it('reports deep water in the middle of the carved river', () => {
    const z = 18;
    const sample = field.sample(terrain.riverCenterAt(z), z);
    expect(sample.inChannel).toBe(true);
    expect(sample.surfaceY).toBeCloseTo(RIVER_LEVEL, 5);
    expect(sample.depth).toBeGreaterThan(SWIM_DEPTH);
    expect(sample.deep).toBe(true);
  });

  it('stays dry and walkable far from any channel', () => {
    const sample = field.sample(60, 60);
    expect(sample.inChannel).toBe(false);
    expect(sample.depth).toBe(0);
    expect(sample.deep).toBe(false);
  });

  it('treats the shallow village creek as wading, not swimming', () => {
    const z = 0;
    const sample = field.sample(terrain.creekCenterAt(z), z);
    expect(sample.inChannel).toBe(true);
    expect(sample.deep).toBe(false);
  });

  it('floats a swimmer just below the surface, never on the bed', () => {
    const z = 18;
    const x = terrain.riverCenterAt(z);
    const swimY = field.swimY(x, z);
    expect(swimY).toBeLessThan(field.sample(x, z).surfaceY);
    expect(swimY).toBeGreaterThan(terrain.heightAt(x, z));
  });

  it('only allows a boat where the draft fits', () => {
    const z = 18;
    expect(field.canFloatBoat(terrain.riverCenterAt(z), z)).toBe(true);
    expect(field.canFloatBoat(60, 60)).toBe(false);
  });
});

describe('buoyancyStep', () => {
  it('settles a floating body onto the surface without overshooting forever', () => {
    let y = -4;
    let velocity = 0;
    for (let i = 0; i < 600; i++) {
      const next = buoyancyStep(y, velocity, 0, 1 / 60);
      y = next.y;
      velocity = next.velocity;
    }
    expect(y).toBeCloseTo(0, 1);
    expect(Math.abs(velocity)).toBeLessThan(0.2);
  });
});

describe('slopeSpeedFactor', () => {
  it('leaves flat ground at full speed', () => {
    expect(slopeSpeedFactor(0)).toBe(1);
    expect(slopeSpeedFactor(0.4)).toBe(1);
  });

  it('slows steep ground but never traps the player at zero', () => {
    expect(slopeSpeedFactor(1.2)).toBeLessThan(1);
    expect(slopeSpeedFactor(1.2)).toBeGreaterThan(0.3);
    expect(slopeSpeedFactor(99)).toBeGreaterThan(0.3);
  });
});
