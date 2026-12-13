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
    expect(prompt).toHaveBeenLastCalledWith('[F] Admire the blossoms');
  });

  it('clears the prompt when no object is within range', () => {
    const { system, prompt } = make();
    system.add({ id: 'a', label: 'Rest by the campfire', position: new THREE.Vector3(0, 0, 0), radius: 2 });

    system.update(new THREE.Vector3(0, 0, 0));
    expect(prompt).toHaveBeenLastCalledWith('[F] Rest by the campfire');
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

  it('lets an overlapping station win only when the player is actually at it', () => {
    const { system } = make();
    system.add({ id: 'campfire', label: 'Rest by the campfire', position: new THREE.Vector3(0, 0, 0), radius: 2.5 });
    system.add({ id: 'hearth', label: 'Cook at the hearth', position: new THREE.Vector3(1.8, 0, 0), radius: 1.0 });

    system.update(new THREE.Vector3(0, 0, 0));
    expect(system.active?.id).toBe('campfire');
    system.update(new THREE.Vector3(1.8, 0, 0));
    expect(system.active?.id).toBe('hearth');
  });

  it('toggles a sit interactable through setAnimState and stand()', () => {
    const movementState = { isSitting: false };
    const player = {
      group: { position: new THREE.Vector3(0, 0, 0) },
      setAnimState: vi.fn(),
      stand: vi.fn(),
    };
    const movement = {
      faceToward: vi.fn(),
      setSitting: vi.fn((sitting: boolean) => {
        movementState.isSitting = sitting;
      }),
      get isSitting() {
        return movementState.isSitting;
      },
    };
    const system = new InteractionSystem(
      player as unknown as Player,
      movement as unknown as MovementSystem,
    );
    system.add({ id: 'bench', label: 'Sit', position: new THREE.Vector3(0, 0, 0), radius: 2, sit: true });
    system.update(new THREE.Vector3(0, 0, 0));

    system.interact();
    expect(movement.setSitting).toHaveBeenCalledWith(true);
    expect(player.setAnimState).toHaveBeenCalledWith('sit');
    expect(player.stand).not.toHaveBeenCalled();

    system.interact();
    expect(movement.setSitting).toHaveBeenCalledWith(false);
    expect(player.setAnimState).toHaveBeenCalledWith('idle');
    expect(player.stand).toHaveBeenCalledTimes(1);
  });

  it('holds the current target through a small movement instead of flickering', () => {
    const { system } = make();
    system.add({ id: 'campfire', label: 'Rest by the campfire', position: new THREE.Vector3(0, 0, 0), radius: 2.5 });
    system.add({ id: 'hearth', label: 'Cook at the hearth', position: new THREE.Vector3(1.8, 0, 0), radius: 1.2 });

    system.update(new THREE.Vector3(1.1, 0, 0));
    const first = system.active?.id;
    system.update(new THREE.Vector3(1.25, 0, 0));
    expect(system.active?.id).toBe(first);
  });
});
