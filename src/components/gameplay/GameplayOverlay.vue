<script setup lang="ts">
import { computed } from 'vue';
import { useGameplayStore } from '@/stores/gameplayStore';
import { gameBridge } from '@/game/core/GameBridge';
import FishingPanel from './FishingPanel.vue';
import FarmingPanel from './FarmingPanel.vue';
import AnimalsPanel from './AnimalsPanel.vue';
import HuntingPanel from './HuntingPanel.vue';
import CookingPanel from './CookingPanel.vue';
import FamilyPanel from './FamilyPanel.vue';
import type { AnimalsUiState, HuntingUiState } from '@/game/gameplay/animals/rules';
import type { CookingUiSlice } from '@/game/gameplay/cooking/ui';
import type { FarmingUiState } from '@/game/gameplay/farming/plotLogic';
import type { FamilyUiState } from '@/game/gameplay/family/FamilySystem';

// Mount point for every gameplay panel. Each panel owns its own look and
// commands; this file only decides which slice it receives, so adding a module
// never means touching App.vue.

const store = useGameplayStore();

function slice<T>(id: string): T | null {
  const value = store.state.modules[id];
  return value && typeof value === 'object' ? (value as T) : null;
}

const animals = computed(() => slice<AnimalsUiState>('animals'));
const hunting = computed(() => slice<HuntingUiState>('hunting'));
const cooking = computed(() => slice<CookingUiSlice>('cooking'));
const farming = computed(() => slice<FarmingUiState>('farming'));
const family = computed(() => slice<FamilyUiState>('family'));

function closeModule(id: string): void {
  gameBridge.emit({ type: 'playAction', action: `${id}.close` });
}
</script>

<template>
  <div class="gameplay-overlay">
    <FishingPanel />
    <FarmingPanel :view="farming" />
    <AnimalsPanel
      v-if="animals"
      :open="animals.open"
      :animals="animals.animals"
      :hint="animals.hint"
      @close="closeModule('animals')"
    />
    <HuntingPanel
      v-if="hunting"
      :open="hunting.open"
      :animals="hunting.animals"
      :has-knife="hunting.hasKnife"
      :aiming="hunting.aiming"
      :progress="hunting.progress"
      :hint="hunting.hint"
      @close="closeModule('hunting')"
    />
    <CookingPanel :state="cooking" />
    <FamilyPanel :open="family?.open ?? false" :state="family ?? undefined" />
  </div>
</template>

<style scoped>
/* Panels position themselves; the wrapper must never eat pointer events on the
   canvas. Only the panels themselves become interactive. */
.gameplay-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 60;
}

/* Modules may be tall (a family tree, six beds). Let each panel scroll inside
   the viewport instead of running off the bottom edge. */
.gameplay-overlay > * {
  max-height: calc(100vh - 36px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
</style>
