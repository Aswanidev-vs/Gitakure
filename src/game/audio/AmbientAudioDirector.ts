// Pure (no WebAudio) adaptive ambience/music layer director.
// Computes target gains for the fixed layer set and eases the current gains
// toward them; a real AudioSystem applies the resulting gains.

export type LayerId =
  | 'birds'
  | 'crickets'
  | 'wind'
  | 'rain'
  | 'river'
  | 'music_calm'
  | 'music_tension'
  | 'music_hearth';

export const LAYER_IDS: readonly LayerId[] = [
  'birds',
  'crickets',
  'wind',
  'rain',
  'river',
  'music_calm',
  'music_tension',
  'music_hearth',
];

export interface AmbientAudioContext {
  timeOfDay?: number;
  weather?: unknown;
  weatherId?: string;
  thinningIntensity?: number;
  inCombat?: boolean;
  nearHearth?: boolean;
  dt?: number;
}

export interface AmbientAudioSnapshot {
  layers: Record<LayerId, number>;
  gains: Record<LayerId, number>;
  masterVolume: number;
  muted: boolean;
  [key: string]: unknown;
}

export interface AmbientAudioSave {
  masterVolume?: number;
  muted?: boolean;
  master?: number;
  volume?: number;
}

function zeros(): Record<LayerId, number> {
  const out = {} as Record<LayerId, number>;
  for (const id of LAYER_IDS) out[id] = 0;
  return out;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function cloneGains(g: Record<LayerId, number>): Record<LayerId, number> {
  const out = {} as Record<LayerId, number>;
  for (const id of LAYER_IDS) out[id] = g[id] ?? 0;
  return out;
}

export class AmbientAudioDirector {
  /** Current eased gains (also exposed as `layers`). */
  gains: Record<LayerId, number> = zeros();
  layers: Record<LayerId, number> = this.gains;

  masterVolume = 1;
  muted = false;

  private targets: Record<LayerId, number> = zeros();
  private readonly easeRate = 1.5;
  private readonly defaultDt = 1 / 60;

  constructor(initial?: { masterVolume?: number; muted?: boolean; volume?: number }) {
    if (initial) {
      if (typeof initial.masterVolume === 'number') this.masterVolume = clamp01(initial.masterVolume);
      else if (typeof initial.volume === 'number') this.masterVolume = clamp01(initial.volume);
      if (typeof initial.muted === 'boolean') this.muted = initial.muted;
    }
  }

  setMasterVolume(v: number): void {
    this.masterVolume = clamp01(v);
  }

  setMuted(v: boolean): void {
    this.muted = !!v;
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  getGains(): Record<LayerId, number> {
    return cloneGains(this.gains);
  }

  getTargets(): Record<LayerId, number> {
    return cloneGains(this.targets);
  }

  getEffectiveGains(): Record<LayerId, number> {
    const out = zeros();
    if (this.muted) return out;
    const mv = this.masterVolume;
    for (const id of LAYER_IDS) out[id] = clamp01((this.gains[id] ?? 0) * mv);
    return out;
  }

  update(ctxOrDt?: AmbientAudioContext | number, ctxOrDt2?: AmbientAudioContext | number): Record<LayerId, number> {
    let ctx: AmbientAudioContext = {};
    let dt = this.defaultDt;

    if (typeof ctxOrDt === 'number') {
      dt = ctxOrDt;
      if (ctxOrDt2 && typeof ctxOrDt2 === 'object') ctx = ctxOrDt2 as AmbientAudioContext;
    } else if (ctxOrDt && typeof ctxOrDt === 'object') {
      ctx = ctxOrDt as AmbientAudioContext;
      if (typeof ctxOrDt2 === 'number') dt = ctxOrDt2;
      else if (typeof ctx.dt === 'number') dt = ctx.dt;
    }

    const time = clamp01(ctx.timeOfDay ?? 0.5);
    const thinning = clamp01(ctx.thinningIntensity ?? 0);
    const inCombat = !!ctx.inCombat;
    const nearHearth = !!ctx.nearHearth;

    // time bands
    const isDay = time >= 0.3 && time <= 0.7;
    const isDawn = !isDay && time >= 0.18 && time < 0.3;
    const isDusk = !isDay && time > 0.7 && time <= 0.82;
    const isNight = !isDay && !isDawn && !isDusk;

    const weatherInput = ctx.weatherId !== undefined ? ctx.weatherId : ctx.weather;
    const { id: weatherId, wind: weatherWind } = this.normalizeWeather(weatherInput);
    const windFactor = this.windFactor(weatherId, weatherWind);
    const isStorm = this.isStorm(weatherId);
    const isRain = !isStorm && this.isRain(weatherId);

    // tension active?
    const tensionActive = thinning > 0.4 || inCombat;
    const tensionTarget = tensionActive ? Math.max(thinning, inCombat ? 0.8 : 0) : 0;

    // targets
    const t = this.targets;
    t.birds = isDay ? 0.5 : isDawn ? 0.25 : 0;
    t.crickets = isNight ? 0.4 : isDusk ? 0.15 : 0;
    t.wind = clamp01(0.15 + windFactor * 0.5);
    t.rain = isStorm ? 1 : isRain ? 0.7 : 0;
    t.river = 0.2;
    t.music_calm = tensionActive ? 0.25 : 1;
    t.music_tension = clamp01(tensionTarget);
    t.music_hearth = nearHearth && (isNight || isDusk) ? 0.5 : 0;

    // ease
    const safeDt = Math.max(0, Number.isFinite(dt) ? dt : this.defaultDt);
    const factor = 1 - Math.exp(-this.easeRate * safeDt);
    for (const id of LAYER_IDS) {
      const cur = this.gains[id] ?? 0;
      const tgt = t[id] ?? 0;
      this.gains[id] = cur + (tgt - cur) * factor;
    }
    // keep layers alias in sync (same object already)
    return cloneGains(this.gains);
  }

  snapshot(): AmbientAudioSnapshot {
    const g = cloneGains(this.gains);
    const snap: AmbientAudioSnapshot = {
      layers: g,
      gains: cloneGains(g),
      masterVolume: this.masterVolume,
      muted: this.muted,
    };
    // also expose each layer at top level for convenience
    for (const id of LAYER_IDS) snap[id] = g[id];
    return snap;
  }

  serialize(): AmbientAudioSave {
    return {
      masterVolume: this.masterVolume,
      muted: this.muted,
    };
  }

  load(saved: AmbientAudioSave | null | undefined): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;
    if (typeof d.masterVolume === 'number') this.masterVolume = clamp01(d.masterVolume);
    else if (typeof d.master === 'number') this.masterVolume = clamp01(d.master);
    else if (typeof d.volume === 'number') this.masterVolume = clamp01(d.volume);
    if (typeof d.muted === 'boolean') this.muted = d.muted;
  }

  private normalizeWeather(input: unknown): { id: string; wind?: number } {
    if (input && typeof input === 'object') {
      const o = input as Record<string, unknown>;
      const id = o.id ?? o.weather ?? o.name ?? o.type ?? o.kind ?? '';
      const wind = typeof o.wind === 'number' ? o.wind : (typeof o.windStrength === 'number' ? o.windStrength : undefined);
      return { id: String(id ?? ''), wind };
    }
    if (typeof input === 'string') return { id: input };
    if (typeof input === 'number') return { id: String(input) };
    return { id: '' };
  }

  private isStorm(id: string): boolean {
    const k = id.toLowerCase();
    return k.includes('storm') || k === 'heavyrain' || k === 'heavy_rain' || k === 'thunder';
  }

  private isRain(id: string): boolean {
    const k = id.toLowerCase();
    return k.includes('rain') || k === 'drizzle' || k === 'shower';
  }

  private windFactor(id: string, wind?: number): number {
    if (typeof wind === 'number') return clamp01(wind);
    const k = id.toLowerCase();
    const table: Record<string, number> = {
      clear: 0,
      cloudy: 0.2,
      overcast: 0.3,
      mist: 0.3,
      fog: 0.2,
      lightrain: 0.4,
      'light_rain': 0.4,
      'light rain': 0.4,
      heavyrain: 0.6,
      'heavy_rain': 0.6,
      'heavy rain': 0.6,
      rain: 0.5,
      storm: 1,
      thunderstorm: 1,
      thunder: 0.9,
      windy: 1,
      wind: 0.8,
      snow: 0.2,
      blizzard: 0.9,
    };
    if (table[k] !== undefined) return table[k];
    if (k.includes('storm')) return 1;
    if (k.includes('rain')) return 0.5;
    if (k.includes('wind')) return 0.8;
    if (k.includes('heavy')) return 0.6;
    if (k === '') return 0;
    return 0.2;
  }
}
