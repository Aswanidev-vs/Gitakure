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
.toast {
  position: absolute;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  display: flex;
  align-items: stretch;
  gap: 12px;
  max-width: min(440px, calc(100vw - 32px));
  padding: 10px 14px 10px 12px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: var(--n-800);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.4;
  z-index: 58;
  pointer-events: none;
}

/* The status colour rides a 2px thread; the sentence carries the meaning. */
.toast-thread {
  width: 2px;
  flex: none;
  border-radius: 2px;
  background: var(--gk-status-info);
}

.tone-success .toast-thread {
  background: var(--gk-status-success);
}

.tone-warn .toast-thread {
  background: var(--gk-status-warning);
}

.tone-info .toast-thread {
  background: var(--gk-status-info);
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
  transition: opacity var(--gk-motion-enter) var(--gk-ease);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}

/* Keep the toast clear of the virtual stick and action pad on touch layouts. */
@media (pointer: coarse) and (orientation: portrait) {
  .toast {
    bottom: 360px;
  }
}

@media (pointer: coarse) and (orientation: landscape) {
  .toast {
    bottom: 72px;
  }
}
</style>
