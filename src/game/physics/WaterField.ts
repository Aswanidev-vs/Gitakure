import type { TerrainSystem } from '@/game/world/TerrainSystem';

// Physical description of the water surfaces the player can enter.
//
// The terrain carves channels; this module answers "how deep is it here, where
// is the surface, and can a person stand?" for movement, swimming, boats,
// bobbers and animal AI. It is pure math over the terrain sampler, so it is
// testable headlessly and cannot drift from the render mesh.

/** Water plane heights, matched to the WaterSystem meshes. */
export const RIVER_LEVEL = -0.55;
export const CREEK_LEVEL = -0.22;
/** Deeper than this and the player swims instead of wading. The carved
 * channel is deliberately shallow (0.6–1.2 m over most of its length), so the
 * threshold sits just below the deepest wading depth rather than at chest
 * height — otherwise the whole river would be unswimmable. */
export const SWIM_DEPTH = 0.72;
/** Deeper than this and a boat can float without touching bottom. */
export const BOAT_DRAFT = 0.25;
/** How far the swim body sits below the surface. */
export const SWIM_SUBMERSION = 0.34;

export interface WaterSample {
  /** True when the point lies inside a carved channel. */
  inChannel: boolean;
  /** Water plane Y at this point (terrain height when dry). */
  surfaceY: number;
  /** Water depth: surface minus bed. Zero or negative on dry land. */
  depth: number;
  /** True when deep enough to swim. */
  deep: boolean;
}

export interface WaterFieldOptions {
  riverLevel?: number;
  creekLevel?: number;
  riverHalfWidth?: number;
  creekHalfWidth?: number;
  creekZMin?: number;
  creekZMax?: number;
}

export class WaterField {
  private readonly riverLevel: number;
  private readonly creekLevel: number;
  private readonly riverHalf: number;
  private readonly creekHalf: number;
  private readonly creekZMin: number;
  private readonly creekZMax: number;

  constructor(
    private readonly terrain: TerrainSystem,
    options: WaterFieldOptions = {},
  ) {
    this.riverLevel = options.riverLevel ?? RIVER_LEVEL;
    this.creekLevel = options.creekLevel ?? CREEK_LEVEL;
    this.riverHalf = options.riverHalfWidth ?? terrain.opts.riverHalfWidth;
    this.creekHalf = options.creekHalfWidth ?? 3.8;
    this.creekZMin = options.creekZMin ?? -26;
    this.creekZMax = options.creekZMax ?? 22;
  }

  /** Channel membership and surface level at (x, z). */
  sample(x: number, z: number): WaterSample {
    const ground = this.terrain.heightAt(x, z);
    let surfaceY = ground;
    let inChannel = false;

    const riverDistance = Math.abs(x - this.terrain.riverCenterAt(z));
    if (riverDistance < this.riverHalf) {
      inChannel = true;
      surfaceY = Math.max(surfaceY, this.riverLevel);
    }
    if (z > this.creekZMin && z < this.creekZMax) {
      const creekDistance = Math.abs(x - this.terrain.creekCenterAt(z));
      if (creekDistance < this.creekHalf) {
        inChannel = true;
        surfaceY = Math.max(surfaceY, this.creekLevel);
      }
    }

    const depth = inChannel ? Math.max(0, surfaceY - ground) : 0;
    return { inChannel, surfaceY, depth, deep: depth > SWIM_DEPTH };
  }

  /** Water plane height at (x, z); the ground height when dry. */
  surfaceY(x: number, z: number): number {
    return this.sample(x, z).surfaceY;
  }

  depth(x: number, z: number): number {
    return this.sample(x, z).depth;
  }

  canFloatBoat(x: number, z: number): boolean {
    return this.depth(x, z) > BOAT_DRAFT;
  }

  /**
   * Height a swimmer's body should sit at: just below the surface so the head
   * stays clear without the camera dropping underwater.
   */
  swimY(x: number, z: number): number {
    const { surfaceY, depth } = this.sample(x, z);
    if (depth <= SWIM_DEPTH) return surfaceY;
    return surfaceY - SWIM_SUBMERSION;
  }
}

/** Gentle buoyancy spring for floating props (bobbers, boats, lanterns). */
export function buoyancyStep(
  y: number,
  velocity: number,
  surfaceY: number,
  dt: number,
  stiffness = 26,
  damping = 6,
): { y: number; velocity: number } {
  const displacement = surfaceY - y;
  const accel = displacement * stiffness - velocity * damping;
  const nextVelocity = velocity + accel * dt;
  return { y: y + nextVelocity * dt, velocity: nextVelocity };
}

/**
 * Speed multiplier for a terrain gradient. Steep ground is slow to climb, but
 * the factor never reaches zero: a player must never be trapped on a hillside
 * by an invisible wall, only slowed by it.
 */
export function slopeSpeedFactor(slope: number): number {
  if (slope <= 0.55) return 1;
  if (slope >= 1.8) return 0.35;
  return 1 - ((slope - 0.55) / (1.8 - 0.55)) * 0.65;
}
