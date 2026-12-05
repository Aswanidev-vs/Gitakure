<script setup lang="ts">
import { computed } from 'vue';
import type { FieldNoteEntry } from '@/game/core/GameBridge';

const props = defineProps<{
  open: boolean;
  entries: FieldNoteEntry[];
}>();

const emit = defineEmits<{ close: [] }>();

const found = computed(() => props.entries.filter((entry) => entry.found));
const total = computed(() => props.entries.length);
</script>

<template>
  <div v-if="open" class="notes-backdrop" @click.self="emit('close')">
    <section class="notes-book" role="dialog" aria-modal="true" aria-label="Field notes">
      <header class="notes-header">
        <div>
          <p class="notes-kicker">Gitakure</p>
          <h2>Field Notes</h2>
        </div>
        <button class="notes-close" type="button" aria-label="Close field notes" @click="emit('close')">
          ✕
        </button>
      </header>

      <ol v-if="found.length" class="notes-list">
        <li v-for="entry in found" :key="entry.id">
          <span class="notes-leaf" aria-hidden="true"></span>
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
        <span>{{ found.length }} of {{ total }} pages written</span>
        <span class="notes-sign" aria-hidden="true"></span>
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
  padding: 20px;
  background: rgba(24, 18, 12, 0.62);
}

.notes-book {
  width: min(560px, 100%);
  max-height: 82vh;
  overflow: auto;
  padding: 24px 26px 18px;
  border: 1px solid rgba(43, 33, 26, 0.3);
  border-radius: 10px;
  background: #f6eee2;
  color: #2b211a;
  box-shadow: 0 16px 44px rgba(0, 0, 0, 0.34);
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
}

.notes-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(43, 33, 26, 0.22);
}

.notes-kicker {
  margin: 0 0 2px;
  font-size: 12px;
  color: #7a6853;
}

.notes-header h2 {
  margin: 0;
  font-family: var(--font-display, Georgia, serif);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.notes-close {
  width: 44px;
  height: 44px;
  margin: -8px -8px 0 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #6a553d;
  font-size: 16px;
  cursor: pointer;
}

.notes-close:hover {
  background: rgba(43, 33, 26, 0.08);
  color: #2b211a;
}

.notes-close:focus-visible {
  outline: 2px solid var(--accent-primary, #d6923e);
  outline-offset: 2px;
}

.notes-list {
  margin: 0;
  padding: 4px 0 0;
  list-style: none;
}

.notes-list li {
  display: flex;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px dashed rgba(43, 33, 26, 0.16);
}

.notes-leaf {
  flex: none;
  width: 9px;
  height: 9px;
  margin-top: 6px;
  border-radius: 50% 0 50% 50%;
  background: var(--accent-secondary, #5d7f67);
  transform: rotate(-18deg);
}

.notes-body h3 {
  margin: 0 0 3px;
  font-family: var(--font-display, Georgia, serif);
  font-size: 16px;
  font-weight: 600;
}

.notes-body p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: #5f5142;
}

.notes-empty {
  margin: 24px 0;
  font-size: 14px;
  line-height: 1.6;
  color: #7a6853;
}

.notes-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 14px;
  font-size: 12px;
  color: #7a6853;
  font-variant-numeric: tabular-nums;
}

.notes-sign {
  width: 34px;
  height: 1px;
  background: rgba(43, 33, 26, 0.35);
}

@media (max-width: 480px) {
  .notes-book {
    padding: 18px 18px 14px;
  }
  .notes-header h2 {
    font-size: 21px;
  }
}
</style>
