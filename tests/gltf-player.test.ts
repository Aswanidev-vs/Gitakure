import { describe, it, expect } from 'vitest';
import { GltfPlayer } from '@/game/entities/GltfPlayer';

describe('GltfPlayer', () => {
  it('can be instantiated', () => {
    const player = new GltfPlayer();
    expect(player).toBeTruthy();
    expect(player.group).toBeTruthy();
    expect(player.group.name).toBe('gltf-player');
  });
});
