import * as THREE from 'three';
import type { Season } from '@/types';
import { DAY_LENGTH_SECONDS } from './TimeSystem';

// Seasonal cycle: spring/summer/monsoon/autumn/winter. Advances every few
// minutes. Exposes a foliage tint + a seasonal particle color for
// falling leaves/blossoms (driven by the caller's particle system).

const SEASON_ORDER: Season[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];
/** A season spans whole days (3 × 10 min days), so the calendar and the day
 * rhythm agree instead of turning 2.5 seasons per day. */
export const SEASON_DAYS = 3;
export const SEASON_DURATION_SECONDS = DAY_LENGTH_SECONDS * SEASON_DAYS;
const SEASON_DURATION = SEASON_DURATION_SECONDS;

const FOLIAGE_TINT: Record<Season, number> = {
  spring: 0xf2b6d0, // sakura pink
  summer: 0x4f8f4f, // deep green
  monsoon: 0x3a7f5f, // wet teal-green
  autumn: 0xd2743a, // burnt orange
  winter: 0xd8e0e8, // frost
};

export class SeasonSystem {
  private index = 0;
  private elapsed = 0;
  private listeners: Array<(s: Season) => void> = [];

  get season(): Season {
    return SEASON_ORDER[this.index]!;
  }

  onSeasonChange(fn: (s: Season) => void): void {
    if (!this.listeners.includes(fn)) this.listeners.push(fn);
  }

  offSeasonChange(fn: (s: Season) => void): void {
    const i = this.listeners.indexOf(fn);
    if (i !== -1) this.listeners.splice(i, 1);
  }

  private notify(s: Season): void {
    for (const fn of this.listeners) fn(s);
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed >= SEASON_DURATION) {
      this.elapsed = 0;
      const prev = this.season;
      this.index = (this.index + 1) % SEASON_ORDER.length;
      if (this.season !== prev) this.notify(this.season);
    }
  }

  /** Tint applied to foliage materials for the current season. */
  foliageTint(): THREE.Color {
    return new THREE.Color(FOLIAGE_TINT[this.season]);
  }

  setSeason(s: Season): void {
    const index = SEASON_ORDER.indexOf(s);
    if (index === -1) return;
    this.index = index;
    this.elapsed = 0;
    this.notify(s);
  }

  /** Seconds into the current season, for persistence. */
  get elapsedSeconds(): number {
    return this.elapsed;
  }

  /** Restore a saved season mid-flight instead of restarting its clock. */
  restore(s: Season, elapsedSeconds: number): void {
    const index = SEASON_ORDER.indexOf(s);
    if (index === -1) return;
    this.index = index;
    this.elapsed = Math.min(
      Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0),
      SEASON_DURATION - 0.001,
    );
    this.notify(s);
  }
}