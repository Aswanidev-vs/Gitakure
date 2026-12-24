import type { Season, Weather } from '@/types';

export interface ThreatDescriptor {
  id: string;
  kind: string;
  type: string;
  intensity: number;
  strength: number;
}

export class ThinningSystem {
  private timeOfDay = 0.5;
  private season: Season = 'spring';
  private weather: Weather = 'clear';
  private litHearths = 0;
  calmMode = false;

  private relightLevel = 0;
  private activeThreats = 0;
  private counter = 0;
  private cachedIntensity = 0;

  constructor(calmMode = false) {
    this.calmMode = !!calmMode;
  }

  setCalmMode(value: boolean): void {
    this.calmMode = !!value;
    this.cachedIntensity = this.compute();
  }

  update(timeOfDay: number, season: Season, weather: Weather, litHearths: number): void {
    this.timeOfDay = Number.isFinite(timeOfDay) ? timeOfDay : 0.5;
    this.season = season;
    this.weather = weather;
    this.litHearths = Number.isFinite(litHearths) && litHearths > 0 ? Math.floor(litHearths) : 0;
    this.cachedIntensity = this.compute();
  }

  get intensity(): number {
    return this.cachedIntensity;
  }

  get threatBudget(): number {
    if (this.calmMode) return 0;
    return Math.min(6, Math.max(0, Math.round(this.cachedIntensity * 6)));
  }

  spawnPulse(): ThreatDescriptor | null {
    if (this.calmMode) return null;
    if (this.cachedIntensity <= 0.35) return null;
    if (this.activeThreats >= 6) return null;
    if (this.activeThreats >= this.threatBudget) return null;
    this.activeThreats += 1;
    this.counter += 1;
    return {
      id: `threat-${this.counter}`,
      kind: 'shade',
      type: 'shade',
      intensity: this.cachedIntensity,
      strength: this.cachedIntensity,
    };
  }

  relight(): void {
    this.relightLevel = Math.min(1, this.relightLevel + 0.3);
    this.cachedIntensity = this.compute();
  }

  /** Allow the engine to clear resolved threats so the budget can refill. */
  clearThreats(count?: number): void {
    if (typeof count === 'number' && Number.isFinite(count)) {
      this.activeThreats = Math.max(0, this.activeThreats - Math.max(0, Math.floor(count)));
    } else {
      this.activeThreats = 0;
    }
    if (this.activeThreats > 6) this.activeThreats = 6;
  }

  serialize(): { intensity: number; relightLevel: number; activeThreats: number; calmMode: boolean } {
    return {
      intensity: this.cachedIntensity,
      relightLevel: this.relightLevel,
      activeThreats: this.activeThreats,
      calmMode: this.calmMode,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;
    if (typeof d.relightLevel === 'number') this.relightLevel = clamp01(d.relightLevel);
    if (typeof d.activeThreats === 'number') this.activeThreats = Math.max(0, Math.min(6, Math.floor(d.activeThreats)));
    if (typeof d.calmMode === 'boolean') this.calmMode = d.calmMode;
    this.cachedIntensity = this.compute();
  }

  private compute(): number {
    if (this.calmMode) return 0;
    const t = this.timeOfDay;
    let night = 0;
    if (t >= 0.75) night = (t - 0.75) / 0.25;
    else if (t <= 0.2) night = 1 - t / 0.2;
    const dusk = t >= 0.6 && t <= 0.8 ? 0.15 : 0;
    const seasonFactor =
      this.season === 'winter' || this.season === 'monsoon'
        ? 1
        : this.season === 'autumn'
          ? 0.6
          : this.season === 'spring'
            ? 0.35
            : 0.25;
    const weatherFactor =
      this.weather === 'heavyRain'
        ? 0.25
        : this.weather === 'lightRain'
          ? 0.12
          : this.weather === 'mist'
            ? 0.18
            : this.weather === 'cloudy'
              ? 0.08
              : 0;
    const litReduction = Math.min(0.7, this.litHearths * 0.12);
    const relightReduction = this.relightLevel * 0.4;
    let intensity = night * 0.5 + seasonFactor * 0.35 + weatherFactor * 0.15 + dusk - litReduction - relightReduction;
    if (intensity < 0) intensity = 0;
    if (intensity > 1) intensity = 1;
    return intensity;
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}