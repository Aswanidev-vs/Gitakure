import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AudioSystem } from '@/game/systems/AudioSystem';
import { DEFAULT_SETTINGS } from '@/types';

function makeMockCtx() {
  const gainNode = () => ({
    gain: {
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
    },
    connect: vi.fn(),
  });
  const oscNode = () => ({
    type: 'sine',
    frequency: {
      value: 0,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    },
    detune: { value: 0, setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const bufferSource = () => ({
    buffer: null as any,
    loop: false,
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const filterNode = () => ({
    type: 'lowpass',
    frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    Q: { value: 0 },
    connect: vi.fn(),
  });
  const ctx: any = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    resume: vi.fn(),
    destination: {},
    createGain: vi.fn(() => gainNode()),
    createOscillator: vi.fn(() => oscNode()),
    createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(8) })),
    createBufferSource: vi.fn(() => bufferSource()),
    createBiquadFilter: vi.fn(() => filterNode()),
  };
  return ctx;
}

describe('AudioSystem polish methods', () => {
  let ctx: any;
  beforeEach(() => {
    ctx = makeMockCtx();
    vi.stubGlobal('AudioContext', vi.fn(() => ctx));
  });

  it('exposes all new methods', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, sfx: true, music: true });
    for (const m of [
      'playThreatGrowl',
      'playHitSound',
      'playLanternFlicker',
      'playAmbientMusic',
      'playMercyChime',
      'playVictoryFanfare',
      'playDefeatTone',
    ]) {
      expect(typeof (audio as any)[m]).toBe('function');
    }
  });

  it('guards when ctx is null (not started)', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, sfx: true, music: true });
    expect(() => {
      audio.playThreatGrowl('rooter');
      audio.playHitSound(true);
      audio.playHitSound(false);
      audio.playLanternFlicker();
      audio.playAmbientMusic(0.5);
      audio.playMercyChime();
      audio.playVictoryFanfare();
      audio.playDefeatTone();
    }).not.toThrow();
    expect(ctx.createOscillator).not.toHaveBeenCalled();
  });

  it('guards sfx-disabled for sfx methods', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, sfx: false, music: true });
    (audio as any).ctx = ctx;
    (audio as any).sfx = ctx.createGain();
    audio.playThreatGrowl('drifter');
    audio.playHitSound(true);
    audio.playLanternFlicker();
    audio.playMercyChime();
    audio.playVictoryFanfare();
    audio.playDefeatTone();
    expect(ctx.createOscillator).not.toHaveBeenCalled();
    expect(ctx.createBufferSource).not.toHaveBeenCalled();
  });

  it('guards music-disabled for ambient music', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, sfx: true, music: false });
    (audio as any).ctx = ctx;
    (audio as any).sfx = ctx.createGain();
    audio.playAmbientMusic(0.5);
    // playMotifNote needs music layer; none built, so no oscillator
    expect(ctx.createOscillator).not.toHaveBeenCalled();
  });

  it('creates audio nodes when enabled (started path)', () => {
    const audio = new AudioSystem({ ...DEFAULT_SETTINGS.audio, sfx: true, music: true });
    audio.start();
    const before = ctx.createOscillator.mock.calls.length;
    audio.playThreatGrowl('hollow');
    audio.playHitSound(false);
    audio.playLanternFlicker();
    audio.playMercyChime();
    expect(ctx.createOscillator.mock.calls.length).toBeGreaterThan(before);
    expect(ctx.createBufferSource).toHaveBeenCalled();
  });
});