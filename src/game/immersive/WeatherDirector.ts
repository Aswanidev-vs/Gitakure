// Pure (no three.js) state machine for Gitakure's "weather as a character".
// Discrete weather states with a continuously easing wetness value.

export type WeatherId = 'clear' | 'golden' | 'rain' | 'storm' | 'fog' | 'wind';

export interface WeatherDefinition {
  label: string;
  fogDensity: number;
  rainIntensity: number;
  windStrength: number;
  visibility: number;
}

export const WEATHERS: Readonly<Record<WeatherId, WeatherDefinition>> = {
  clear: { label: 'Clear', fogDensity: 0.0015, rainIntensity: 0, windStrength: 0.1, visibility: 1.0 },
  golden: { label: 'Golden Hour', fogDensity: 0.002, rainIntensity: 0, windStrength: 0.15, visibility: 0.95 },
  rain: { label: 'Rain', fogDensity: 0.0035, rainIntensity: 0.7, windStrength: 0.4, visibility: 0.75 },
  storm: { label: 'Storm', fogDensity: 0.005, rainIntensity: 1.0, windStrength: 0.9, visibility: 0.5 },
  fog: { label: 'Fog', fogDensity: 0.006, rainIntensity: 0, windStrength: 0.05, visibility: 0.35 },
  wind: { label: 'Wind', fogDensity: 0.0025, rainIntensity: 0, windStrength: 1.0, visibility: 0.9 },
};

const WEATHER_IDS: readonly WeatherId[] = ['clear', 'golden', 'rain', 'storm', 'fog', 'wind'];

// Weighted, deterministic auto-cycle sequence (no adjacent duplicates so every
// step is observable). Clear/golden dominate; storms are rare.
const AUTO_CYCLE: readonly WeatherId[] = [
  'clear', 'golden', 'clear', 'rain', 'clear', 'wind', 'clear', 'fog', 'clear', 'storm',
];

export interface WeatherSnapshot {
  id: WeatherId;
  label: string;
  fogDensity: number;
  rainIntensity: number;
  windStrength: number;
  wetness: number;
  movementMultiplier: number;
  fishingBonus: number;
  visibility: number;
}

export interface WeatherSerialized {
  id: WeatherId;
  wetness: number;
  autoCycle: boolean;
}

function isWeatherId(value: unknown): value is WeatherId {
  return typeof value === 'string' && (WEATHER_IDS as readonly string[]).includes(value);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class WeatherDirector {
  private weather: WeatherId = 'clear';
  private wetness = 0;
  private autoCycle = false;
  private cycleInterval = 180;
  private cycleElapsed = 0;
  private cycleIndex = 0;

  constructor() {
    this.cycleIndex = AUTO_CYCLE.indexOf('clear');
    if (this.cycleIndex < 0) this.cycleIndex = 0;
  }

  get id(): WeatherId {
    return this.weather;
  }

  get current(): WeatherId {
    return this.weather;
  }

  get weatherId(): WeatherId {
    return this.weather;
  }

  movementMultiplierFor(id: WeatherId = this.weather): number {
    return id === 'rain' || id === 'storm' ? 0.92 : 1;
  }

  fishingBonusFor(id: WeatherId = this.weather): number {
    if (id === 'rain') return 1.25;
    if (id === 'storm') return 0.8;
    return 1;
  }

  setWeather(id: WeatherId | string, instant = false): void {
    if (!isWeatherId(id)) return;
    const next = id as WeatherId;
    this.weather = next;
    if (instant) {
      this.wetness = this.wetnessTarget(next);
    }
    // keep cycle pointer aligned when possible
    const idx = AUTO_CYCLE.indexOf(next);
    if (idx >= 0) this.cycleIndex = idx;
    this.cycleElapsed = 0;
  }

  enableAutoCycle(enabled: boolean): void {
    this.autoCycle = !!enabled;
    this.cycleElapsed = 0;
  }

  setCycleInterval(seconds: number): void {
    if (Number.isFinite(seconds) && seconds > 0) {
      this.cycleInterval = seconds;
    }
  }

  get autoCycleEnabled(): boolean {
    return this.autoCycle;
  }

  private wetnessTarget(id: WeatherId): number {
    return id === 'rain' || id === 'storm' ? 1 : 0;
  }

  update(dt: number): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;

    // Wetness eases toward its target.
    const target = this.wetnessTarget(this.weather);
    if (target > this.wetness) {
      this.wetness = Math.min(1, this.wetness + 0.05 * step);
    } else if (target < this.wetness) {
      this.wetness = Math.max(0, this.wetness - 0.02 * step);
    }

    // Optional auto-cycle.
    if (this.autoCycle) {
      this.cycleElapsed += step;
      if (this.cycleElapsed >= this.cycleInterval) {
        this.cycleElapsed = 0;
        this.cycleIndex = (this.cycleIndex + 1) % AUTO_CYCLE.length;
        const next = AUTO_CYCLE[this.cycleIndex]!;
        if (next !== this.weather) {
          this.weather = next;
        }
      }
    }
  }

  snapshot(): WeatherSnapshot {
    const def = WEATHERS[this.weather];
    return {
      id: this.weather,
      label: def.label,
      fogDensity: def.fogDensity,
      rainIntensity: def.rainIntensity,
      windStrength: def.windStrength,
      wetness: this.wetness,
      movementMultiplier: this.movementMultiplierFor(this.weather),
      fishingBonus: this.fishingBonusFor(this.weather),
      visibility: def.visibility,
    };
  }

  serialize(): WeatherSerialized {
    return {
      id: this.weather,
      wetness: this.wetness,
      autoCycle: this.autoCycle,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;
    if (isWeatherId(d.id)) {
      this.weather = d.id as WeatherId;
      const idx = AUTO_CYCLE.indexOf(this.weather);
      if (idx >= 0) this.cycleIndex = idx;
    }
    if (typeof d.wetness === 'number' && Number.isFinite(d.wetness)) {
      this.wetness = clamp01(d.wetness);
    }
    if (typeof d.autoCycle === 'boolean') {
      this.enableAutoCycle(d.autoCycle);
    }
    this.cycleElapsed = 0;
  }
}

export default WeatherDirector;
