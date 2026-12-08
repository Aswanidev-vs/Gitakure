import { describe, expect, it } from 'vitest';
import { worldToMap } from '@/game/map/mapData';

describe('worldToMap', () => {
  const viewport = { width: 800, height: 520, padding: 20 };

  it('keeps the world center at the map center', () => {
    expect(worldToMap(0, 0, viewport)).toEqual({ x: 400, y: 260 });
  });

  it('maps east and south to increasing screen coordinates', () => {
    expect(worldToMap(128, 128, viewport)).toEqual({ x: 780, y: 500 });
    expect(worldToMap(-128, -128, viewport)).toEqual({ x: 20, y: 20 });
  });

  it('clamps wilderness positions to the visible map edge', () => {
    expect(worldToMap(220, -220, viewport)).toEqual({ x: 780, y: 20 });
  });
});
