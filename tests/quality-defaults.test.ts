import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_SETTINGS, isLegacyBrokenLowGraphics, type GraphicsSettings } from '@/types';
import { QUALITY_PRESETS } from '@/game/core/GameConfig';
import { PointLightPool } from '@/game/rendering/PointLightPool';

describe('graphics quality defaults and migration', () => {
  it('opens on the coherent medium preset', () => {
    expect(DEFAULT_SETTINGS.graphics.quality).toBe('medium');
    expect(DEFAULT_SETTINGS.graphics.maxPixelCount).toBe(QUALITY_PRESETS.medium.maxPixelCount);
    expect(DEFAULT_SETTINGS.graphics.shadowMapSize).toBe(QUALITY_PRESETS.medium.shadowMapSize);
    expect(DEFAULT_SETTINGS.graphics.shadows).toBe(true);
  });

  it('upgrades only the old broken low-labelled default, never a real low choice', () => {
    const legacy: GraphicsSettings = {
      quality: 'low',
      pixelRatioCap: 1.5,
      shadows: true,
      antialias: true,
      maxPixelCount: 2560 * 1440,
      shadowMapSize: 2048,
    };
    expect(isLegacyBrokenLowGraphics(legacy)).toBe(true);
    expect(isLegacyBrokenLowGraphics(QUALITY_PRESETS.low)).toBe(false);
    expect(isLegacyBrokenLowGraphics(QUALITY_PRESETS.medium)).toBe(false);
    expect(isLegacyBrokenLowGraphics(QUALITY_PRESETS.high)).toBe(false);
    expect(isLegacyBrokenLowGraphics(DEFAULT_SETTINGS.graphics)).toBe(false);
  });
});

describe('PointLightPool', () => {
  function visiblePointLights(scene: THREE.Scene): THREE.PointLight[] {
    const out: THREE.PointLight[] = [];
    scene.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight && o.visible) out.push(o as THREE.PointLight);
    });
    return out;
  }

  it('keeps a constant small set of real lights and retargets the nearest sources', () => {
    const scene = new THREE.Scene();
    const colours = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff];
    const lights: THREE.PointLight[] = [];
    for (let i = 0; i < 5; i++) {
      const light = new THREE.PointLight(colours[i], 2 + i, 8, 2);
      light.position.set(i * 10, 0, 0);
      if (i === 4) {
        // Nested in a movable group to exercise world transforms and pruning.
        const group = new THREE.Group();
        group.name = 'nested';
        group.add(light);
        scene.add(group);
      } else {
        scene.add(light);
      }
      lights.push(light);
    }

    const pool = new PointLightPool(scene);
    expect(visiblePointLights(scene)).toHaveLength(4);
    expect(lights.every((l) => !l.visible)).toBe(true);

    // Focus beyond the far end: the four nearest are at x = 10, 20, 30, 40.
    pool.update(1, new THREE.Vector3(100, 0, 0));
    const xs = visiblePointLights(scene).map((l) => l.position.x).sort((a, b) => a - b);
    expect(xs).toEqual([10, 20, 30, 40]);
    const matched = visiblePointLights(scene).find((l) => l.position.x === 30)!;
    expect(matched.color.getHex()).toBe(colours[3]);
    expect(matched.intensity).toBe(5);
    expect(matched.distance).toBe(8);

    // Removing a prop group drops its light from the pool on the next scan.
    scene.getObjectByName('nested')!.removeFromParent();
    pool.update(1, new THREE.Vector3(100, 0, 0));
    const after = visiblePointLights(scene).map((l) => l.position.x).sort((a, b) => a - b);
    expect(after).toEqual([0, 10, 20, 30]);

    pool.dispose();
    expect(visiblePointLights(scene)).toHaveLength(0);
  });
});
