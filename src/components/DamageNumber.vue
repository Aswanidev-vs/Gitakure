<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue';

const props = defineProps<{
  amount: number;
  x: number;
  y: number;
  critical?: boolean;
}>();

const emit = defineEmits<{ (e: 'done'): void }>();

let timer: number | null = null;

onMounted(() => {
  timer = window.setTimeout(() => {
    emit('done');
  }, 800);
});

onBeforeUnmount(() => {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
});
</script>

<template>
  <span
    class="damage-number"
    :class="{ critical: critical }"
    :style="{ left: `${x}px`, top: `${y}px` }"
  >{{ amount }}</span>
</template>

<style scoped>
.damage-number {
  position: absolute;
  pointer-events: none;
  z-index: 60;
  color: var(--n-50);
  font-weight: 700;
  font-size: 16px;
  line-height: 1;
  white-space: nowrap;
  transform: translate(-50%, 0);
  animation: damage-float 0.8s ease-out forwards;
  will-change: transform, opacity;
}

.damage-number.critical {
  color: var(--gk-accent);
  font-size: 22px;
}

@keyframes damage-float {
  0% {
    transform: translate(-50%, 0);
    opacity: 1;
  }
  100% {
    transform: translate(-50%, -48px);
    opacity: 0;
  }
}
</style>