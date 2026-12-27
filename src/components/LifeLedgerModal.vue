<script setup lang="ts">
import { computed, ref } from 'vue';
import { useDialogFocus } from '@/composables/useDialogFocus';
import { gameBridge, type LifeLedgerSnapshot } from '@/game/core/GameBridge';

const props = defineProps<{
  open: boolean;
  ledger: LifeLedgerSnapshot | null;
}>();

const emit = defineEmits<{ close: [] }>();
const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

const active = computed(() => props.ledger?.aspirations ?? []);
const activeIds = computed(() => new Set(active.value.map((a) => a.id)));
const available = computed(() => (props.ledger?.catalog ?? []).filter((c) => !activeIds.value.has(c.id)));
const unlocks = computed(() => props.ledger?.unlocks ?? []);

/** Map pentatonic degrees 0..4 onto a quiet hand-drawn melodic day-line. */
const linePath = computed(() => {
  const notes = props.ledger?.dayLine ?? [];
  if (notes.length < 2) return '';
  return notes
    .map((degree, i) => `${i === 0 ? 'M' : 'L'} ${8 + i * 22} ${46 - degree * 8}`)
    .join(' ');
});

function choose(id: string): void {
  gameBridge.emit({ type: 'playAction', action: 'life.choose', payload: { id } });
}

function release(id: string): void {
  gameBridge.emit({ type: 'playAction', action: 'life.release', payload: { id } });
}
</script>

<template>
  <div v-if="open" class="notes-backdrop" @click.self="emit('close')">
    <section ref="dialogRef" class="notes-leaf" role="dialog" aria-modal="true" aria-label="Living Ledger" tabindex="-1">
      <header class="notes-header">
        <h2 class="notes-title">Living Ledger</h2>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <div v-if="ledger" class="ledger-place">
        <span class="place-name">{{ ledger.basin.name }}</span>
        <span class="place-sep" aria-hidden="true">·</span>
        <span>{{ ledger.basin.culture }}, {{ ledger.basin.epithet }}</span>
        <span class="place-sep" aria-hidden="true">·</span>
        <span>{{ ledger.basin.climate }}</span>
      </div>

      <div class="melody-plate" aria-label="The melody of your days">
        <div class="plate-head">
          <span>Gentle melody</span>
          <span class="plate-sub">{{ ledger?.dayLine.length ?? 0 }} notes today</span>
        </div>
        <svg v-if="linePath" class="melody-line" viewBox="0 0 280 60" role="img" aria-label="Melodic line of today's journey">
          <path :d="linePath" fill="none" stroke="var(--gk-accent)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <p v-else class="melody-empty">Every river, breeze and journey leaves a note here.</p>
      </div>

      <h3 class="section-head">Your aspirations</h3>
      <ul v-if="active.length" class="as-list">
        <li v-for="item in active" :key="item.id" class="as-row">
          <div class="as-body">
            <div class="as-title">
              {{ item.title }}
              <span class="as-status" :data-complete="item.status === 'complete'">
                {{ item.status === 'complete' ? 'Complete' : `${item.achieved}/${item.total}` }}
              </span>
            </div>
            <p class="as-next">{{ item.nextLabel }}</p>
          </div>
          <button class="text-close" type="button" :aria-label="`Release ${item.title}`" @click="release(item.id)">
            Release
          </button>
        </li>
      </ul>
      <p v-else class="notes-empty">Choose a direction below, or simply wander. Nothing is required.</p>

      <h3 class="section-head">Invitations</h3>
      <ul v-if="available.length" class="as-list">
        <li v-for="item in available" :key="item.id" class="as-row">
          <div class="as-body">
            <div class="as-title">{{ item.title }}</div>
            <p class="as-next">{{ item.hint }}</p>
          </div>
          <button class="as-choose" type="button" @click="choose(item.id)">Choose</button>
        </li>
      </ul>

      <div v-if="unlocks.length" class="ledger-unlocks">
        <span class="plate-sub">Woken capabilities</span>
        <p>{{ unlocks.join(' · ') }}</p>
      </div>

      <footer class="notes-footer">
        <button class="text-close" type="button" @click="emit('close')">Return to the valley</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.notes-backdrop {
  position: fixed;
  inset: 0;
  z-index: 57;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--gk-scrim);
  font-family: var(--font-body);
}

.notes-leaf {
  display: flex;
  flex-direction: column;
  width: min(580px, 94vw);
  max-height: min(86vh, 680px);
  overflow-y: auto;
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-accent);
  border-radius: 12px;
  background: var(--n-800);
  color: var(--n-50);
  box-shadow: var(--gk-shadow);
}

.notes-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 22px 10px;
}

.notes-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--n-50);
}

.text-close {
  border: 0;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  cursor: pointer;
}

.text-close:hover,
.text-close:focus-visible {
  color: var(--gk-accent);
}

.notes-empty {
  margin: 0 22px;
  font-size: 12px;
  color: var(--n-400);
}

.notes-footer {
  display: flex;
  justify-content: flex-end;
  padding: 12px 22px 16px;
}

.ledger-place {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  padding: 0 22px 10px;
  font-size: 12px;
  color: var(--n-200);
}

.place-name {
  font-weight: 600;
  color: var(--n-50);
}

.place-sep {
  color: var(--gk-accent);
}

.melody-plate {
  margin: 0 22px 14px;
  padding: 10px 14px;
  border: 1px solid var(--n-600);
  background: var(--n-800);
}

.plate-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
  font-weight: 600;
  color: var(--n-50);
}

.plate-sub {
  font-size: 11px;
  font-weight: 400;
  color: var(--n-400);
}

.melody-line {
  display: block;
  width: 100%;
  height: 56px;
  margin-top: 6px;
}

.melody-empty {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--n-400);
}

.section-head {
  margin: 12px 22px 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--n-400);
}

.as-list {
  margin: 0;
  padding: 0 22px;
  list-style: none;
}

.as-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--n-600);
}

.as-body {
  min-width: 0;
}

.as-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n-50);
}

.as-status {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 500;
  color: var(--n-400);
}

.as-status[data-complete='true'] {
  color: var(--gk-accent);
}

.as-next {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--n-200);
}

.as-choose {
  flex: none;
  padding: 5px 10px;
  border: 1px solid var(--n-600);
  border-bottom: 2px solid var(--gk-accent);
  background: var(--n-800);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 12px;
  cursor: pointer;
}

.as-choose:hover,
.as-choose:focus-visible {
  background: var(--n-600);
}

.ledger-unlocks {
  margin: 14px 22px;
  padding: 8px 12px;
  background: var(--n-800);
}

.ledger-unlocks p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--n-200);
}
</style>
