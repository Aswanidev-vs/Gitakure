import type { GraphicsQuality, GraphicsSettings } from '@/types';

// Performance tiers. Medium is the default: soft shadows, MSAA, subtle bloom
// and a painterly grade; low keeps a cheap grade-only chain and no shadows for
// weak devices; high raises the pixel budget and shadow map to 4K/4096.
export const QUALITY_PRESETS: Record<GraphicsQuality, GraphicsSettings> = {
  low: {
    quality: 'low',
    pixelRatioCap: 1.5,
    shadows: false,
    antialias: true,
    maxPixelCount: 1920 * 1080,
    shadowMapSize: 1024,
  },
  medium: {
    quality: 'medium',
    pixelRatioCap: 1.5,
    shadows: true,
    antialias: true,
    maxPixelCount: 2560 * 1440,
    shadowMapSize: 2048,
  },
  high: {
    quality: 'high',
    pixelRatioCap: 2,
    shadows: true,
    antialias: true,
    maxPixelCount: 3840 * 2160,
    shadowMapSize: 4096,
  },
};

export function resolveGraphics(quality: GraphicsQuality): GraphicsSettings {
  return { ...QUALITY_PRESETS[quality] };
}
