import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { InteractionSystem } from '@/game/systems/InteractionSystem';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';

function make() {
  const system = new InteractionSystem(
    null as unknown as Player,
    null as unknown as MovementSystem,
  );
  const prompt = vi.fn();
  system.setPromptListener(prompt);
  return { system, prompt };
}

describe('InteractionSystem object detection', () => {
  it('detects the nearest registered object and prompts with the primary F key', () => {
    const { system, prompt } = make();
    system.add({ id: 'a', label: 'Rest by the campfire', position: new THREE.Vector3(0, 0, 0), radius: 2 });
    system.add({ id: 'b', label: 'Admire the blossoms', position: new THREE.Vector3(10, 0, 0), radius: 2 });

    system.update(new THREE.Vector3(9, 0, 0));
    expect(system.active?.id).toBe('b');
    expect(prompt).toHaveBeenLastCalledWith('[E] Admire the blossoms');
  });

  it('clears the prompt when no object is within range', () => {
    const { system, prompt } = make();
    system.add({ id: 'a', label: 'Rest by the campfire', position: new THREE.Vector3(0, 0, 0), radius: 2 });

    system.update(new THREE.Vector3(0, 0, 0));
    expect(prompt).toHaveBeenLastCalledWith('[E] Rest by the campfire');
    system.update(new THREE.Vector3(20, 0, 0));
    expect(system.active).toBeNull();
    expect(prompt).toHaveBeenLastCalledWith(null);
  });

  it('keeps the nearest object active when several overlap', () => {
    const { system } = make();
    system.add({ id: 'far', label: 'Far', position: new THREE.Vector3(1.8, 0, 0), radius: 2 });
    system.add({ id: 'near', label: 'Near', position: new THREE.Vector3(0.4, 0, 0), radius: 2 });

    system.update(new THREE.Vector3(0, 0, 0));
    expect(system.active?.id).toBe('near');
  });
});
