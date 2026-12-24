import type { Season, Weather } from '@/types';

export type Intervention = 'hearth' | 'meal' | 'rest';

export type MealQuality =
  | 'poor'
  | 'simple'
  | 'good'
  | 'great'
  | 'feast'
  | number;

export interface SurvivalInput {
  weather?: Weather;
  season?: Season;
  timeOfDay?: number;
  running?: boolean;
  swimming?: boolean;
  combat?: boolean;
  nearHearth?: boolean;
  resting?: boolean;
  sharedMeal?: boolean;
}

export interface SurvivalState {
  warmth: number;
  nourishment: number;
  rest: number;
  poise: number;
  intervention: Intervention | null;
}

export interface SurvivalSave {
  warmth: number;
  nourishment: number;
  rest: number;
  poise: number;
  calmMode?: boolean;
  intervention?: Intervention | null;
}

function clamp(v: number, min = 0, max = 100): number {
  if (!Number.isFinite(v)) return min;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

const MEAL_AMOUNTS: Readonly<Record<string, number>> = {
  poor: 15,
  simple: 25,
  good: 40,
  great: 60,
  feast: 80,
  meal: 30,
};

export class SurvivalSystem {
  warmth = 100;
  nourishment = 100;
  rest = 100;
  poise = 100;
  calmMode = false;

  private intervention: Intervention | null = null;

  setCalmMode(value: boolean): void {
    this.calmMode = !!value;
  }

  update(dt: number, input?: SurvivalInput): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const i = input ?? {};
    const weather: Weather = i.weather ?? 'clear';
    const season: Season = i.season ?? 'spring';
    const tod = Number.isFinite(i.timeOfDay) ? (i.timeOfDay as number) : 0.5;
    const running = !!i.running;
    const swimming = !!i.swimming;
    const combat = !!i.combat;
    const nearHearth = !!i.nearHearth;
    const resting = !!i.resting;
    const sharedMeal = !!i.sharedMeal;
    const calm = this.calmMode;
    const decayMul = calm ? 0.6 : 1;

    // Warmth
    let wDecay = 0.02;
    if (weather === 'heavyRain') wDecay += 0.05;
    else if (weather === 'lightRain') wDecay += 0.025;
    else if (weather === 'mist') wDecay += 0.01;
    if (swimming) wDecay += 0.04;
    if (tod >= 0.78 || tod <= 0.12) wDecay += 0.01;
    if (season === 'winter') wDecay += 0.008;
    wDecay *= decayMul;
    this.warmth -= wDecay * dt;
    if (nearHearth) this.warmth += 0.7 * dt;
    if (sharedMeal) this.warmth += 0.1 * dt;

    // Nourishment
    let nDecay = 0.012;
    if (running) nDecay += 0.01;
    if (swimming) nDecay += 0.008;
    if (combat) nDecay += 0.012;
    nDecay *= decayMul;
    this.nourishment -= nDecay * dt;
    if (sharedMeal) this.nourishment += 0.3 * dt;

    // Rest
    let rDecay = 0.008;
    if (running) rDecay += 0.022;
    if (swimming) rDecay += 0.018;
    if (combat) rDecay += 0.028;
    rDecay *= decayMul;
    this.rest -= rDecay * dt;
    if (resting || nearHearth) this.rest += 0.3 * dt;

    // Poise
    let pDecay = 0.004;
    if (tod >= 0.78) pDecay += 0.003;
    pDecay *= decayMul;
    this.poise -= pDecay * dt;
    if (!calm) {
      if (combat) this.poise -= 0.25 * dt;
      if (weather === 'heavyRain') this.poise -= 0.02 * dt;
      else if (weather === 'mist') this.poise -= 0.015 * dt;
    }
    if (nearHearth) this.poise += 0.12 * dt;
    if (sharedMeal) this.poise += 0.2 * dt;

    this.warmth = clamp(this.warmth);
    this.nourishment = clamp(this.nourishment);
    this.rest = clamp(this.rest);
    this.poise = clamp(this.poise);

    // Intervention reporting
    this.intervention = null;
    if (this.warmth <= 0) this.intervention = 'hearth';
    else if (this.nourishment <= 0) this.intervention = 'meal';
    else if (this.rest <= 0) this.intervention = 'rest';
    else if (this.poise <= 0) this.intervention = 'rest';
  }

  restAtHearth(): void {
    this.warmth = clamp(this.warmth + 50);
    this.rest = clamp(this.rest + 50);
    this.poise = clamp(this.poise + 20);
    this.nourishment = clamp(this.nourishment + 10);
    this.intervention = null;
  }

  eatMeal(quality: MealQuality): void {
    let amount = 0;
    if (typeof quality === 'number') {
      amount = quality <= 3 ? quality * 25 : quality;
    } else {
      amount = MEAL_AMOUNTS[String(quality)] ?? 40;
    }
    if (!Number.isFinite(amount) || amount < 0) amount = 0;
    this.nourishment = clamp(this.nourishment + amount);
    this.warmth = clamp(this.warmth + amount * 0.2);
    this.poise = clamp(this.poise + amount * 0.15);
    this.rest = clamp(this.rest + amount * 0.1);
    if (this.nourishment > 0 && this.intervention === 'meal') this.intervention = null;
    if (this.warmth > 0 && this.intervention === 'hearth') this.intervention = null;
    if (this.rest > 0 && this.intervention === 'rest') this.intervention = null;
  }

  applyPoise(delta: number): void {
    if (!Number.isFinite(delta)) return;
    if (delta < 0 && this.calmMode) return;
    this.poise = clamp(this.poise + delta);
    if (this.poise <= 0) {
      this.poise = 0;
      this.intervention = 'rest';
    }
  }

  state(): SurvivalState {
    return {
      warmth: this.warmth,
      nourishment: this.nourishment,
      rest: this.rest,
      poise: this.poise,
      intervention: this.intervention,
    };
  }

  serialize(): SurvivalSave {
    return {
      warmth: this.warmth,
      nourishment: this.nourishment,
      rest: this.rest,
      poise: this.poise,
      calmMode: this.calmMode,
      intervention: this.intervention,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Partial<SurvivalSave> & Record<string, unknown>;
    if (typeof d.warmth === 'number') this.warmth = clamp(d.warmth);
    if (typeof d.nourishment === 'number') this.nourishment = clamp(d.nourishment);
    if (typeof d.rest === 'number') this.rest = clamp(d.rest);
    if (typeof d.poise === 'number') this.poise = clamp(d.poise);
    if (typeof d.calmMode === 'boolean') this.calmMode = d.calmMode;
    if (d.intervention === null || d.intervention === 'hearth' || d.intervention === 'meal' || d.intervention === 'rest') {
      this.intervention = d.intervention as Intervention | null;
    }
  }
}