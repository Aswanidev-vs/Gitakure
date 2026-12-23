<script setup lang="ts">
import { computed } from 'vue';
import type { ToastState } from '@/types/gameplay';

// One short message at a time, above the interaction prompt. The game owns the
// lifetime (3.4 s); this component is purely presentational.

const props = defineProps<{ toast: ToastState | null }>();

const toneClass = computed(() => {
  switch (props.toast?.tone) {
    case 'success':
      return 'tone-success';
    case 'warn':
      return 'tone-warn';
    default:
      return 'tone-info';
  }
});
</script>

<template>
  <Transition name="toast">
    <div
      v-if="toast"
      :key="toast.id"
      :class="['toast', toneClass]"
      role="status"
      aria-live="polite"
    >
      <span class="toast-thread" aria-hidden="true"></span>
      <span class="toast-text">{{ toast.text }}</span>
    </div>
  </Transition>
</template>

<style scoped>
/* Warm lantern-glass toast: a soft dot carries the tone, cream text carries
   the meaning. */
.toast {
  position: absolute;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(460px, calc(100vw - 32px));
  padding: 10px 18px 10px 14px;
  border: 1px solid var(--hud-border-strong, rgba(255, 226, 178, 0.32));
  border-radius: 16px;
  background: linear-gradient(180deg, rgba(42, 30, 22, 0.72) 0%, rgba(24, 17, 13, 0.76) 100%);
  -webkit-backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  color: var(--hud-cream, #fff3dc);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
  box-shadow: 0 10px 26px rgba(10, 7, 4, 0.4), inset 0 1px 0 rgba(255, 240, 214, 0.1);
  z-index: 58;
  pointer-events: none;
}

.toast-thread {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: #9fd3e6;
  box-shadow: 0 0 0 3px rgba(159, 211, 230, 0.18);
}

.tone-success .toast-thread {
  background: #9ad9a0;
  box-shadow: 0 0 0 3px rgba(154, 217, 160, 0.18);
}

.tone-warn .toast-thread {
  background: #f4b06a;
  box-shadow: 0 0 0 3px rgba(244, 176, 106, 0.2);
}

.tone-info .toast-thread {
  background: #9fd3e6;
  box-shadow: 0 0 0 3px rgba(159, 211, 230, 0.18);
}

.toast-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  text-wrap: pretty;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity var(--gk-motion-enter) var(--gk-ease), transform var(--gk-motion-enter) var(--gk-ease);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 4px);
}

/* Keep the toast clear of the mobile HUD dock and the virtual controls. */
@media (pointer: coarse) and (orientation: portrait) {
  .toast {
    bottom: calc(276px + env(safe-area-inset-bottom, 0px));
    padding: 9px 16px 9px 13px;
    font-size: 12.5px;
  }
}

@media (pointer: coarse) and (orientation: landscape) {
  .toast {
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
}
</style>
