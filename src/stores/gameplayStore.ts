import { defineStore } from 'pinia';
import { ref } from 'vue';
import { emptyPlayState, type PlayState } from '@/types/gameplay';

// The DOM-side mirror of the game's gameplay state. The Three.js side publishes
// a full PlayState four times a second; the UI never polls it and never reaches
// into a game system.

export const useGameplayStore = defineStore('gameplay', () => {
  const state = ref<PlayState>(emptyPlayState());

  function set(next: PlayState): void {
    state.value = next;
  }

  /** One module's serializable slice, untyped at this layer by design. */
  function slice(id: string): Record<string, unknown> {
    return (state.value.modules[id] as Record<string, unknown>) ?? {};
  }

  function isOpen(id: string): boolean {
    return slice(id).open === true;
  }

  function reset(): void {
    state.value = emptyPlayState();
  }

  return { state, set, slice, isOpen, reset };
});
