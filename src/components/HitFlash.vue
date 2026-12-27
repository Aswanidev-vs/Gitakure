<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{ trigger: number }>();
const active = ref(false);
let timer: number | null = null;

watch(() => props.trigger, () => {
  active.value = true;
  if (timer) window.clearTimeout(timer);
  timer = window.setTimeout(() => { active.value = false; }, 260);
});
</script>

<template>
  <div class="hit-flash" :class="{ active }" aria-hidden="true" />
</template>

<style scoped>
.hit-flash {
  position: fixed;
  inset: 0;
  z-index: 70;
  pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(200, 60, 40, 0.0) 30%, rgba(180, 40, 30, 0.45) 100%);
  opacity: 0;
  transition: opacity 0.08s ease-out;
}

.hit-flash.active {
  opacity: 1;
  animation: hit-pulse 0.26s ease-out;
}

@keyframes hit-pulse {
  0% { opacity: 0.85; }
  100% { opacity: 0; }
}
</style>
