import { describe, it, expect } from 'vitest';
import { AssetLoader, assetUrl } from '@/game/assets/AssetLoader';
import { createPlaceholder, placeholderKind } from '@/game/assets/placeholders';
import { parseClipJson } from '@/game/animations/clipLoader';

// The loader must survive a world where the art pipeline has not run yet:
// no manifest, no .glb files, no network. Every path resolves to a stand-in.

describe('assetUrl', () => {
  it('keeps a path under the app base', () => {
    const url = assetUrl('assets/models/x.glb');
    expect(url.endsWith('/assets/models/x.glb')).toBe(true);
    expect(url.startsWith('/')).toBe(true);
  });

  it('does not double the slash when the path already has one', () => {
    expect(assetUrl('/assets/x.glb')).toBe(assetUrl('assets/x.glb'));
  });
});

describe('placeholderKind', () => {
  const cases: Array<[string, string]> = [
    ['player_mito', 'character'],
    ['npc_peasant', 'character'],
    ['bananas', 'crop'],
    ['rice_sprout', 'crop'],
    ['river_carp', 'fish'],
    ['fishing_rod', 'tool'],
    ['kerala_diya_lantern', 'lantern'],
    ['rice_cow', 'animal'],
    ['brass_pot', 'prop'],
  ];
  for (const [id, kind] of cases) {
    it(`${id} → ${kind}`, () => {
      expect(placeholderKind(id)).toBe(kind);
    });
  }
});

describe('createPlaceholder', () => {
  it('builds real geometry for every family', () => {
    for (const id of ['player_mito', 'bananas', 'river_carp', 'fishing_rod', 'oil_lamp', 'rice_cow', 'brass_pot']) {
      const group = createPlaceholder(id);
      let meshes = 0;
      group.traverse((o) => {
        if ((o as { isMesh?: boolean }).isMesh) meshes++;
      });
      expect(meshes).toBeGreaterThan(0);
    }
  });
});

describe('AssetLoader without a manifest', () => {
  it('resolves to an empty manifest instead of throwing', async () => {
    const loader = new AssetLoader();
    const manifest = await loader.loadManifest();
    expect(manifest.models).toBeDefined();
  });

  it('falls back to a procedural asset for an unknown id', async () => {
    const loader = new AssetLoader();
    const asset = await loader.load('does_not_exist');
    expect(asset.fallback).toBe(true);
    expect(asset.scene).toBeDefined();
    expect(asset.triangles).toBeGreaterThan(0);
    expect(asset.clips).toEqual([]);
  });

  it('creates an instance with a mixer even when falling back', async () => {
    const loader = new AssetLoader();
    const instance = await loader.createInstance('does_not_exist');
    expect(instance.fallback).toBe(true);
    expect(instance.mixer).toBeDefined();
    expect(instance.group.children.length).toBeGreaterThan(0);
  });
});

describe('parseClipJson', () => {
  it('infers vector tracks from their property name', () => {
    const clip = parseClipJson({
      name: 'walk',
      duration: 1,
      tracks: [{ name: 'Hips.position', times: [0, 1], values: [0, 0, 0, 0, 0, 1] }],
    });
    expect(clip).not.toBeNull();
    expect(clip!.tracks[0]!.name).toBe('Hips.position');
    expect(clip!.duration).toBe(1);
  });

  it('infers quaternion tracks from a 4-float stride', () => {
    const clip = parseClipJson({
      name: 'turn',
      tracks: [{ name: 'Hips.quaternion', times: [0, 1], values: [0, 0, 0, 1, 0, 0, 0, 1] }],
    });
    expect(clip!.tracks[0]).toBeInstanceOf(Object);
    expect(clip!.tracks[0]!.getValueSize()).toBe(4);
  });

  it('returns null for an empty clip rather than throwing', () => {
    expect(parseClipJson({ tracks: [] })).toBeNull();
    expect(parseClipJson({})).toBeNull();
  });
});
