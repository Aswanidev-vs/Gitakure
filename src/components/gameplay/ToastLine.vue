<script setup lang="ts">
import { computed } from 'vue';
import type { ToastState } from '@/types/gameplay';

// One short message at a time, sliding in above the interaction prompt.
// The game owns the lifetime (3.4 s); this component is purely presentational.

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
      <span class="toast-rule" aria-hidden="true"></span>
      <span class="toast-text">{{ toast.text }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.toast {
  position: absolute;
  left: 50%;
  bottom: 92px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(420px, calc(100vw - 32px));
  padding: 10px 16px 10px 12px;
  border-radius: 6px;
  border: 1px solid rgba(223, 207, 184, 0.28);
  background: rgba(28, 22, 17, 0.92);
  color: #f6eee2;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.35;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  z-index: 58;
  pointer-events: none;
}

.toast-rule {
  width: 3px;
  align-self: stretch;
  border-radius: 2px;
  background: #8fb3a0;
}

.tone-success .toast-rule {
  background: #6f9a6a;
}

.tone-warn .toast-rule {
  background: #b75e4b;
}

.tone-info .toast-rule {
  background: #d6923e;
}

.toast-text {
  text-wrap: pretty;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active {
    transition: none;
  }
}
</style>
