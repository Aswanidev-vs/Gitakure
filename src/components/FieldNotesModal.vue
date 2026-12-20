<script setup lang="ts">
import { computed, ref } from 'vue';
import { useDialogFocus } from '@/composables/useDialogFocus';
import type { FieldNoteEntry } from '@/game/core/GameBridge';

const props = defineProps<{
  open: boolean;
  entries: FieldNoteEntry[];
}>();

const emit = defineEmits<{ close: [] }>();
const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

const found = computed(() => props.entries.filter((entry) => entry.found));
</script>

<template>
  <div v-if="open" class="notes-backdrop" @click.self="emit('close')">
    <section ref="dialogRef" class="notes-leaf" role="dialog" aria-modal="true" aria-label="Field notes" tabindex="-1">
      <header class="notes-header">
        <h2 class="notes-title">Field notes</h2>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <ol v-if="found.length" class="notes-list">
        <li v-for="entry in found" :key="entry.id" class="notes-row">
          <div class="notes-body">
            <h3>{{ entry.title }}</h3>
            <p>{{ entry.detail }}</p>
          </div>
        </li>
      </ol>
      <p v-else class="notes-empty">
        The pages are blank. Walk the village and they will fill.
      </p>

      <footer class="notes-footer">
        <span class="notes-count">{{ found.length }} written</span>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.notes-backdrop {
  position: fixed;
  inset: 0;
  z-index: 55;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--gk-scrim);
  font-family: var(--font-body);
}

.notes-leaf {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: min(84vh, 640px);
  border: 1px solid var(--parchment-border);
  border-radius: 12px;
  background: var(--n-800);
  color: var(--n-50);
  box-shadow: var(--gk-shadow);
  animation: leaf-in var(--gk-motion-modal) var(--gk-ease);
}

@keyframes leaf-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

.notes-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--n-600);
}

.notes-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-50);
}

.text-close {
  min-width: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.text-close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

.notes-list {
  margin: 0;
  padding: 0 20px;
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.notes-row {
  padding: 12px 0 12px 10px;
  border-bottom: 1px solid var(--n-600);
  border-left: 2px solid var(--gk-hem-under);
}

.notes-row:last-child {
  border-bottom: none;
}

.notes-body h3 {
  margin: 0 0 4px;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.notes-body p {
  margin: 0;
  max-width: 68ch;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--n-200);
}

.notes-empty {
  margin: 0;
  padding: 20px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--n-400);
}

.notes-footer {
  display: flex;
  align-items: center;
  padding: 12px 20px;
  border-top: 1px solid var(--n-600);
}

.notes-count {
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  color: var(--n-400);
}

@media (max-width: 480px) {
  .notes-header,
  .notes-footer {
    padding-left: 12px;
    padding-right: 12px;
  }

  .notes-list {
    padding: 0 12px;
  }
}
</style>
