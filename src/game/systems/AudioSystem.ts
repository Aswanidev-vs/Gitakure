import type { AudioSettings } from '@/types';
import type { Season, TimeOfDay } from '@/types';
import type { Weather } from '@/types';

// Procedural layered environmental audio via Web Audio (no audio files).
// Layers: wind (filtered noise), water (filtered noise + LFO), birds (daytime
// chirps), crickets (night chirps), rain (high-passed noise). Responds to
// time-of-day, season and weather. Separate master/ambience/sfx volume controls.
// Music is a sparse meditative pentatonic motif (season-tuned scale, generous
// Ma rests, softer dusk/night voice) over a very quiet breathing pad; off
// unless the player enables it in settings.

const WIND_BASE_GAIN = 0.18;
const WATER_BASE_GAIN = 0.12;
/** Distance (m) from the river centreline where water reaches its far
 *  gain (0.35x base) and wind its most open gain (1.3x base). */
const RIVER_AUDIBLE_RANGE = 30;
/** Distance (m) from the village centre inside which the hush applies. */
const VILLAGE_HUSH_RANGE = 18;
const DEFAULT_VILLAGE_X = 18;
const DEFAULT_VILLAGE_Z = -10;

/** Season-tuned pentatonic note frequencies (Hz) for the sparse music-box motif. */
export const SEASON_SCALES: Readonly<Record<Season, readonly number[]>> = {
  // Hirajoshi: C D Eb G Ab — bright, slightly wistful spring blossoms.
  spring: [261.63, 293.66, 311.13, 392.0, 415.3],
  // Yo pentatonic: D E G A B — long golden summer afternoons.
  summer: [293.66, 329.63, 392.0, 440.0, 493.88],
  // Soft minor pentatonic: A C D E G — rain-soft, sheltered monsoon evenings.
  monsoon: [220.0, 261.63, 293.66, 329.63, 392.0],
  // Golden Dorian pentatonic: G A B D E — warm amber autumn light.
  autumn: [392.0, 440.0, 493.88, 587.33, 659.25],
  // Crystal high fifths: A C D E A — cool, clear winter air.
  winter: [440.0, 523.25, 587.33, 659.25, 880.0],
};

/** Scale for a season string; unknown/undefined falls back to spring. */
export function scaleForSeason(season?: string): readonly number[] {
  const key = season?.trim().toLowerCase() as Season | undefined;
  return (key && SEASON_SCALES[key]) || SEASON_SCALES.spring;
}

/** Daytime bird activity (0..1) — birds hush softly during rain and mist. */
export function birdActivity(weather: Weather): number {
  switch (weather) {
    case 'clear':
      return 1;
    case 'cloudy':
      return 0.55;
    case 'mist':
      return 0.42;
    case 'lightRain':
      return 0.2;
    case 'heavyRain':
      return 0;
    default:
      return 1;
  }
}

/** Night cricket activity (0..1) — crickets quiet slightly in heavy downpour. */
export function cricketActivity(weather: Weather): number {
  switch (weather) {
    case 'heavyRain':
      return 0.35;
    case 'lightRain':
      return 0.7;
    case 'mist':
      return 0.82;
    case 'cloudy':
      return 0.9;
    default:
      return 1;
  }
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: GainNode | null = null;
  private sfx: GainNode | null = null;
  private settings: AudioSettings;
  private started = false;
  private layers: Record<string, { gain: GainNode; nodes: AudioNode[] }> = {};
  private birdTimer = 0;
  private cricketTimer = 0;
  /** Sparse pentatonic music motif: time to the next note and Ma rest counter. */
  private musicNoteTimer = 1.4;
  private musicPhraseStep = 0;
  private season: Season = 'spring';
  /** 0..1 proximity of the campfire to the player; drives crackle pops. */
  private campfireLevel = 0;
  private crackleTimer = 0;
  /** Target layer gains from setListenerContext; eased toward in update(). */
  private windGainTarget = WIND_BASE_GAIN;
  private waterGainTarget = WATER_BASE_GAIN;
  /** 0..1 raw village proximity from setListenerContext. */
  private villageProximityTarget = 0;
  /** 0..1 smoothed village proximity; drives the daytime bird interval. */
  private villageProximity = 0;

  constructor(settings: AudioSettings) {
    this.settings = settings;
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  start(): void {
    if (this.started) return;
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    // A context created before the gesture (or after a tab switch) starts
    // suspended; without this the game is silent forever.
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.master;
    this.master.connect(this.ctx.destination);
    this.ambience = this.ctx.createGain();
    this.ambience.gain.value = this.settings.ambience;
    this.ambience.connect(this.master);
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.settings.sfx;
    this.sfx.connect(this.master);

    this.buildWind();
    this.buildWater();
    this.buildRain();
    this.buildMusic();
    this.started = true;
  }

  private noiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private buildWind(): void {
    if (!this.ctx || !this.ambience) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    const gain = this.ctx.createGain();
    gain.gain.value = WIND_BASE_GAIN;
    // Slow LFO on filter frequency for gusts.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.1;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 200;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambience);
    src.start();
    this.layers.wind = { gain, nodes: [src, filter, gain, lfo, lfoGain] };
  }

  private buildWater(): void {
    if (!this.ctx || !this.ambience) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 800;
    filter.Q.value = 0.5;
    const gain = this.ctx.createGain();
    gain.gain.value = WATER_BASE_GAIN;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambience);
    src.start();
    this.layers.water = { gain, nodes: [src, filter, gain] };
  }

  private buildRain(): void {
    if (!this.ctx || !this.sfx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2000;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start();
    this.layers.rain = { gain, nodes: [src, filter, gain] };
  }

  /** Seasonal music bus: quiet breathing pad + sparse pentatonic motif. */
  private buildMusic(): void {
    if (!this.ctx || !this.sfx) return;
    const bus = this.ctx.createGain();
    bus.gain.value = this.settings.music ? 1 : 0;
    bus.connect(this.sfx);

    // A very quiet breathing pad remains underneath the notes, so silence
    // between phrases is intentional (Ma) rather than empty.
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.4;
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.16;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    const nodes: AudioNode[] = [filter, padGain, bus, lfo, lfoGain];
    for (const freq of [196, 293.66, 392]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 7;
      osc.connect(filter);
      osc.start();
      nodes.push(osc);
    }
    filter.connect(padGain);
    padGain.connect(bus);
    this.layers.music = { gain: bus, nodes };
    this.musicNoteTimer = 0.8;
  }

  /** Play one sparse koto/music-box note through the music bus. */
  private playMotifNote(freq: number, when: number, level: number): void {
    if (!this.ctx) return;
    const bus = this.layers.music?.gain;
    if (!bus) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 6, when);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.16 * level, when + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + 2.6);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(when);
    osc.stop(when + 2.7);
  }

  /** Play one note from the Gentle Melody on the music bus (≤8 voices). */
  playMelodyNote(freq: number, level = 1): void {
    if (!this.ctx || !this.settings.music) return;
    this.playMotifNote(freq, this.ctx.currentTime + 0.02, level);
  }

  /** Schedule the next motif note (or a deliberate Ma rest). */
  private scheduleMotif(timeOfDay: TimeOfDay): void {
    if (!this.ctx || !this.settings.music) return;
    const scale = scaleForSeason(this.season);
    const softNight = timeOfDay === 'evening' || timeOfDay === 'night' || timeOfDay === 'sunset';
    const level = softNight ? 0.68 : 1;
    const t = this.ctx.currentTime + 0.05;
    // Every fourth step is a generous rest — Ma, the space between notes.
    if (this.musicPhraseStep % 4 === 3) {
      this.musicPhraseStep++;
      this.musicNoteTimer = softNight ? 5.2 + Math.random() * 3.2 : 3.8 + Math.random() * 3.0;
      return;
    }
    this.musicPhraseStep++;
    const pick = Math.floor(Math.random() * scale.length);
    this.playMotifNote(scale[pick]!, t, level);
    // Occasional gentle echo an octave/fifth above for a music-box shimmer.
    if (Math.random() < 0.22) {
      const octave = scale[Math.max(0, pick - 1)]! * 2;
      this.playMotifNote(octave, t + 0.24, level * 0.45);
    }
    this.musicNoteTimer = (softNight ? 2.4 : 1.7) + Math.random() * (softNight ? 2.0 : 1.7);
  }

  private chirp(freq: number, duration: number, gainValue: number): void {
    if (!this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.5, t + duration * 0.5);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.8, t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(gainValue, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + duration);
  }

  update(dt: number, timeOfDay: TimeOfDay, weather: Weather, season?: Season): void {
    if (!this.started || !this.ctx) return;
    if (season) this.season = season;

    // Rain layer gain follows weather.
    const rainTarget = weather === 'heavyRain' ? 0.4 : weather === 'lightRain' ? 0.2 : 0;
    const rainGain = this.layers.rain?.gain;
    if (rainGain) rainGain.gain.value += (rainTarget - rainGain.gain.value) * Math.min(1, dt * 2);

    // Location-aware wind/water: ease toward the setListenerContext
    // targets, same easing style as rain above.
    const ease = Math.min(1, dt * 2);
    this.villageProximity += (this.villageProximityTarget - this.villageProximity) * ease;
    const windGain = this.layers.wind?.gain;
    if (windGain) windGain.gain.value += (this.windGainTarget - windGain.gain.value) * ease;
    const waterGain = this.layers.water?.gain;
    if (waterGain) waterGain.gain.value += (this.waterGainTarget - waterGain.gain.value) * ease;

    // Birds by day, crickets by night — weather-aware hushing.
    const isDay = timeOfDay === 'morning' || timeOfDay === 'afternoon' || timeOfDay === 'sunrise';
    const isNight = timeOfDay === 'night' || timeOfDay === 'evening';
    const birds = birdActivity(weather);
    if (isDay && birds > 0) {
      this.birdTimer -= dt * birds;
      if (this.birdTimer <= 0) {
        // Village birdsong: chirps come more often near the village centre.
        this.birdTimer = (2 + Math.random() * 4) * (1 - 0.55 * this.villageProximity);
        this.chirp(1800 + Math.random() * 800, 0.15, 0.15 * birds);
      }
    }
    if (isNight) {
      const crickets = cricketActivity(weather);
      this.cricketTimer -= dt * crickets;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 0.5 + Math.random();
        this.chirp(4200 + Math.random() * 400, 0.05, 0.08 * crickets);
      }
    }

    // Seasonal pentatonic motif with generous Ma rests (only when music is on).
    if (this.settings.music) {
      this.musicNoteTimer -= dt;
      if (this.musicNoteTimer <= 0) this.scheduleMotif(timeOfDay);
    } else {
      this.musicNoteTimer = Math.max(this.musicNoteTimer, 0.6);
    }

    // Campfire crackle: irregular pops that fade with distance.
    if (this.campfireLevel > 0.04) {
      this.crackleTimer -= dt;
      if (this.crackleTimer <= 0) {
        this.crackleTimer = 0.04 + Math.random() * 0.35;
        this.playCrackle(this.campfireLevel);
      }
    }
  }

  /**
   * Listener position for location-aware ambience. Cheap per-tick setter:
   * plain number writes only (no allocations, nothing touched on the audio
   * graph), so it is safe to call every frame, including before start();
   * update() applies the eased gains and is guarded on !started.
   * `riverCenterX` is the river centreline X at the listener's Z (e.g.
   * terrain.riverCenterAt(z)); village centre defaults to (18, -10).
   */
  setListenerContext(
    x: number,
    z: number,
    riverCenterX: number,
    villageX: number = DEFAULT_VILLAGE_X,
    villageZ: number = DEFAULT_VILLAGE_Z,
  ): void {
    // River proximity: 1 at the centreline, 0 at/beyond RIVER_AUDIBLE_RANGE.
    // Smoothstepped so the gain has no kink crossing the centreline.
    const riverT = Math.max(0, Math.min(1, 1 - Math.abs(x - riverCenterX) / RIVER_AUDIBLE_RANGE));
    const riverProximity = riverT * riverT * (3 - 2 * riverT);

    // Village proximity: 1 at the centre, 0 at/beyond VILLAGE_HUSH_RANGE.
    const dx = x - villageX;
    const dz = z - villageZ;
    const villageT = Math.max(0, Math.min(1, 1 - Math.sqrt(dx * dx + dz * dz) / VILLAGE_HUSH_RANGE));
    this.villageProximityTarget = villageT * villageT * (3 - 2 * villageT);

    // Village hush: both layers dip slightly inside the village (down to
    // 0.7x at the centre); the smoothed proximity also speeds daytime birds.
    const hush = 1 - 0.3 * this.villageProximityTarget;
    // Water: 1.6x base at the river, 0.35x base far from it.
    this.waterGainTarget = WATER_BASE_GAIN * (0.35 + 1.25 * riverProximity) * hush;
    // Wind: sheltered near the banks (0.7x), open in the fields (1.3x).
    this.windGainTarget = WIND_BASE_GAIN * (1.3 - 0.6 * riverProximity) * hush;
  }

  /** Apply eased layer gains from AmbientAudioDirector onto active WebAudio nodes. */
  setAmbientGains(gains: Partial<Record<'wind' | 'river' | 'rain' | 'music_calm' | 'music_tension' | 'music_hearth', number>>): void {
    if (!this.started || !this.ctx) return;
    const windGain = this.layers.wind?.gain;
    if (windGain && typeof gains.wind === 'number') {
      windGain.gain.value = Math.max(0, Math.min(0.6, WIND_BASE_GAIN + gains.wind * 0.22));
    }
    const waterGain = this.layers.water?.gain;
    if (waterGain && typeof gains.river === 'number') {
      waterGain.gain.value = Math.max(0, Math.min(0.5, this.waterGainTarget + gains.river * 0.05));
    }
    const rainGain = this.layers.rain?.gain;
    if (rainGain && typeof gains.rain === 'number') {
      rainGain.gain.value = Math.max(0, Math.min(0.55, gains.rain * 0.42));
    }
    const musicGain = this.layers.music?.gain;
    if (musicGain && this.settings.music && typeof gains.music_calm === 'number') {
      const musicLevel = Math.min(1, gains.music_calm + (gains.music_hearth ?? 0) * 0.35 + (gains.music_tension ?? 0) * 0.25);
      musicGain.gain.value = Math.max(0, musicLevel);
    }
  }

  /** Proximity of the campfire (0 = far/silent, 1 = beside the fire). */
  setCampfireLevel(level: number): void {
    this.campfireLevel = Math.max(0, Math.min(1, level));
  }

  private playCrackle(level: number): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1600 + Math.random() * 1800;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    const peak = (0.02 + Math.random() * 0.09) * level;
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.06);
  }

  /**
   * One stride of ground contact. Grass is a soft low thud, packed path a
   * sharper tap, water a quiet splash — quiet enough to sit under ambience.
   */
  playFootstep(surface: 'grass' | 'path' | 'water'): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    if (surface === 'water') {
      filter.type = 'lowpass';
      filter.frequency.value = 900;
    } else if (surface === 'path') {
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.8;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 420;
    }
    const gain = this.ctx.createGain();
    const peak = surface === 'water' ? 0.05 : surface === 'path' ? 0.07 : 0.055;
    gain.gain.setValueAtTime(peak * (0.8 + Math.random() * 0.4), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (surface === 'water' ? 0.16 : 0.09));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t, Math.random() * 1.8);
    src.stop(t + 0.2);
  }

  setSettings(settings: AudioSettings): void {
    this.settings = settings;
    if (this.master) this.master.gain.value = settings.master;
    if (this.ambience) this.ambience.gain.value = settings.ambience;
    if (this.sfx) this.sfx.gain.value = settings.sfx;
    const musicGain = this.layers.music?.gain;
    if (musicGain && this.ctx) {
      musicGain.gain.setTargetAtTime(settings.music ? 1 : 0, this.ctx.currentTime, 0.5);
      if (settings.music) this.musicNoteTimer = Math.min(this.musicNoteTimer, 0.6);
    }
  }

  /** Resonant brass Suzu temple bell chime with shimmer overtones. */
  playBell(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const partials = [
      { freq: 528, gain: 0.22, dur: 2.2 },
      { freq: 1056, gain: 0.11, dur: 1.6 },
      { freq: 1588, gain: 0.06, dur: 1.1 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(p.gain, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + p.dur);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(t);
      osc.stop(t + p.dur);
    }
  }

  /** Soft pentatonic water chime for Tsukubai purification & floating river lanterns. */
  playWaterChime(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const notes = [659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfx) return;
      const t = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  /** Soft two-note confirmation for taking a resource. */
  playPickup(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, index) => {
      if (!this.ctx || !this.sfx) return;
      const at = t + index * 0.07;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, at);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.12, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.32);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(at);
      osc.stop(at + 0.34);
    });
  }

  /** Warm rising pair for handing something over or ending a day. */
  playDeliver(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    [587.33, 880].forEach((freq, index) => {
      if (!this.ctx || !this.sfx) return;
      const at = t + index * 0.11;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.15, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.6);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(at);
      osc.stop(at + 0.62);
    });
  }

  /** Short filtered-noise splash for casts, snaps and entries to water. */
  playSplash(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(320, t + 0.22);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t);
    src.stop(t + 0.28);
  }

  /** Quick downward pluck — the bite cue a fishing player listens for. */
  playPluck(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Low soil thud for tilling a bed. */
  playThud(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  /** Soft warm modulated purr when the companion cat is petted or fed. */
  playPurr(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const dur = 0.8;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 230;
    filter.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.1, t + 0.09);
    gain.gain.setValueAtTime(0.1, t + dur - 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    // 26 Hz amplitude flutter gives the purr its warm throb.
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 26;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t);
    lfo.start(t);
    src.stop(t + dur);
    lfo.stop(t + dur);
  }

  /** Gentle wooden oar sweep + small splash for canoe paddling. */
  playPaddle(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    // Wooden shaft knock.
    const knock = this.ctx.createOscillator();
    knock.type = 'sine';
    knock.frequency.setValueAtTime(190, t);
    knock.frequency.exponentialRampToValueAtTime(92, t + 0.09);
    const knockGain = this.ctx.createGain();
    knockGain.gain.setValueAtTime(0.001, t);
    knockGain.gain.linearRampToValueAtTime(0.08, t + 0.012);
    knockGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
    knock.connect(knockGain);
    knockGain.connect(this.sfx);
    knock.start(t);
    knock.stop(t + 0.18);
    // Water sweep.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t + 0.04);
    filter.frequency.exponentialRampToValueAtTime(900, t + 0.16);
    filter.frequency.exponentialRampToValueAtTime(360, t + 0.34);
    filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t + 0.03);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t + 0.02, Math.random() * 1.4);
    src.stop(t + 0.4);
  }

  /** Light breathy lift on jump launch. */
  playJump(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, t);
    filter.frequency.exponentialRampToValueAtTime(1500, t + 0.14);
    filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.17);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start(t, Math.random() * 1.6);
    src.stop(t + 0.19);
  }

  /** Delicate paper flutter + harmonic belllet when a river lantern is released. */
  playLantern(): void {
    if (!this.started || !this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    // Paper flutter.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1700, t);
    filter.frequency.exponentialRampToValueAtTime(1150, t + 0.22);
    filter.Q.value = 0.7;
    const flutterGain = this.ctx.createGain();
    flutterGain.gain.setValueAtTime(0.001, t);
    flutterGain.gain.linearRampToValueAtTime(0.05, t + 0.05);
    flutterGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
    src.connect(filter);
    filter.connect(flutterGain);
    flutterGain.connect(this.sfx);
    src.start(t, Math.random() * 1.2);
    src.stop(t + 0.26);
    // Harmonic belllet.
    [880, 1318.51].forEach((freq, idx) => {
      if (!this.ctx || !this.sfx) return;
      const at = t + 0.05 + idx * 0.06;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.065, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.6);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(at);
      osc.stop(at + 0.62);
    });
  }

  /** Low-frequency threat growl on spawn (sawtooth, 60-120 Hz, 0.3 s). */
  playThreatGrowl(kind: 'rooter' | 'drifter' | 'hollow'): void {
    if (!this.ctx || !this.settings.sfx) return;
    const freq = kind === 'rooter' ? 60 : kind === 'drifter' ? 90 : 120;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.6), t + 0.3);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    if (this.sfx) gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  /** Impact thud for combat hits. */
  playHitSound(heavy: boolean): void {
    if (!this.ctx || !this.settings.sfx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    if (heavy) {
      osc.type = 'square';
      osc.frequency.setValueAtTime(80, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      if (this.sfx) gain.connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.15);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(gain);
      if (this.sfx) gain.connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  /** Tiny crackle for lantern flicker. */
  playLanternFlicker(): void {
    if (!this.ctx || !this.settings.sfx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.03, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(gain);
    if (this.sfx) gain.connect(this.sfx);
    src.start(t);
    src.stop(t + 0.05);
  }

  /** Sparse pentatonic motif scaled by intensity (0..1). */
  playAmbientMusic(intensity: number): void {
    if (!this.ctx || !this.settings.music) return;
    const level = Math.max(0, Math.min(1, intensity));
    if (level <= 0) return;
    const scale = scaleForSeason(this.season);
    const freq = scale[Math.floor(Math.random() * scale.length)]!;
    this.playMotifNote(freq, this.ctx.currentTime + 0.02, level);
  }

  /** Gentle bell chime for mercy resolution. */
  playMercyChime(): void {
    if (!this.ctx || !this.settings.sfx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain);
    if (this.sfx) gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  /** Short ascending 3-note victory fanfare. */
  playVictoryFanfare(): void {
    if (!this.ctx || !this.settings.sfx) return;
    const notes = [440, 554, 659];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const at = this.ctx.currentTime + idx * 0.15;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
      osc.connect(gain);
      if (this.sfx) gain.connect(this.sfx);
      osc.start(at);
      osc.stop(at + 0.15);
    });
  }

  /** Descending 2-note defeat tone. */
  playDefeatTone(): void {
    if (!this.ctx || !this.settings.sfx) return;
    const notes = [330, 220];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const at = this.ctx.currentTime + idx * 0.2;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      osc.connect(gain);
      if (this.sfx) gain.connect(this.sfx);
      osc.start(at);
      osc.stop(at + 0.2);
    });
  }

  /** Resume the AudioContext after a user gesture. */
  resume(): void {
    void this.ctx?.resume();
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
    this.layers = {};
  }
}