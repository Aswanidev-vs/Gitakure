import { describe, it, expect } from 'vitest';
import { GltfCharacterLoader } from '@/game/entities/GltfCharacterLoader';

describe('GltfCharacterLoader', () => {
  it('can be instantiated', () => {
    const loader = new GltfCharacterLoader();
    expect(loader).toBeTruthy();
  });
});
