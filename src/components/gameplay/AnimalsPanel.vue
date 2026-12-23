<script setup lang="ts">
import { computed, ref } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import type { FarmAnimalView, FarmKind } from '@/game/gameplay/animals/rules';

// The Leaf for the pen. It never talks to the game directly: it emits
// "animals.<verb>" through the bridge and re-renders from the slice the
// AnimalSystem publishes, so every word and figure here is a live reading.

const props = defineProps<{
  open: boolean;
  animals: FarmAnimalView[];
  hint: string;
}>();

const emit = defineEmits<{ close: [] }>();

const KIND_LABEL: Record<FarmKind, string> = { chicken: 'Hen', goat: 'Goat', cow: 'Cow', sheep: 'Sheep', duck: 'Duck' };
const PRODUCT_LABEL: Record<string, string> = { egg: 'egg in the nest', milk: 'a pail of milk', wool: 'a tuft of wool' };
const WORD_TONE: Record<string, string> = { Hungry: 'word-attention', 'In milk': 'word-live', Content: 'word-steady' };

const selectedId = ref<string | null>(null);

const readyCount = computed(() => props.animals.filter((animal) => animal.readyProduct !== null).length);
const hungryCount = computed(() => props.animals.filter((animal) => animal.word === 'Hungry').length);

/** The row the two footer verbs act on: the chosen one, or the most needy. */
const activeId = computed<string | null>(() => {
  const list = props.animals;
  if (list.length === 0) return null;
  if (selectedId.value !== null && list.some((animal) => animal.id === selectedId.value)) return selectedId.value;
  const ready = list.find((animal) => animal.readyProduct !== null);
  if (ready) return ready.id;
  const hungry = list.find((animal) => animal.word === 'Hungry');
  if (hungry) return hungry.id;
  return list[0]?.id ?? null;
});

const statusWord = computed(() => {
  if (readyCount.value > 0) return 'Waiting';
  if (hungryCount.value > 0) return 'Hungry';
  return 'Settled';
});

const plateNote = computed(() => {
  if (props.animals.length === 0) return 'nothing in the pen';
  return readyCount.value > 0 ? 'produce ready at the pen' : 'nothing is waiting yet';
});

const primaryLabel = computed(() => (readyCount.value > 0 ? 'Collect' : 'Feed'));
const canPet = computed(() => props.animals.length > 0);

function kindLabel(kind: FarmKind): string {
  return KIND_LABEL[kind] ?? 'Animal';
}

function productLabel(item: string): string {
  return PRODUCT_LABEL[item] ?? 'something';
}

function toneClass(word: string): string {
  return WORD_TONE[word] ?? 'word-steady';
}

function select(id: string): void {
  selectedId.value = id;
}

function send(command: string, payload?: string): void {
  gameBridge.emit({ type: 'playAction', action: `animals.${command}`, payload });
}

function runPrimary(): void {
  if (readyCount.value > 0) {
    send('collect');
    return;
  }
  send('feed', activeId.value ?? undefined);
}

function runPet(): void {
  if (!canPet.value) return;
  send('pet', activeId.value ?? undefined);
}
</script>

<template>
  <section v-if="open" class="leaf" role="dialog" aria-label="Farm animals">
    <header class="leaf-head">
      <h2 class="leaf-title">Farm animals</h2>
      <button class="leaf-close" type="button" @click="emit('close')">Close</button>
    </header>

    <p class="leaf-status">
      <span class="status-word">{{ statusWord }}</span>
      <span class="status-hint">{{ hint }}</span>
    </p>

    <div class="leaf-plate">
      <span class="plate-figure">{{ readyCount }}</span>
      <span class="plate-note">{{ plateNote }}</span>
    </div>

    <ul v-if="animals.length" class="leaf-list">
      <li v-for="animal in animals" :key="animal.id" class="row-item">
        <button
          class="row"
          :class="{ 'is-selected': animal.id === activeId }"
          type="button"
          :aria-current="animal.id === activeId ? 'true' : undefined"
          @click="select(animal.id)"
        >
          <span class="row-line">
            <span class="row-name">{{ animal.name }}</span>
            <span class="row-word" :class="toneClass(animal.word)">{{ animal.word }}</span>
          </span>
          <span class="row-line">
            <span class="row-detail">{{ kindLabel(animal.kind) }}, {{ animal.doing }} · trust {{ animal.trust }}</span>
            <span v-if="animal.readyProduct" class="row-figure">{{ productLabel(animal.readyProduct) }}</span>
          </span>
        </button>
      </li>
    </ul>
    <p v-else class="leaf-empty">The pen is quiet.</p>

    <footer class="leaf-foot">
      <button class="btn-primary" type="button" @click="runPrimary">{{ primaryLabel }}</button>
      <button
        class="btn-quiet"
        type="button"
        :aria-disabled="canPet ? undefined : 'true'"
        @click="runPet"
      >
        <span>{{ canPet ? 'Pet' : '— Pet' }}</span>
        <span v-if="!canPet" class="btn-why">the pen is empty</span>
      </button>
    </footer>
  </section>
</template>

<style scoped>
.leaf {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 52;
  display: flex;
  flex-direction: column;
  width: min(400px, calc(100vw - 32px));
  max-height: min(70vh, 560px);
  background: var(--n-800);
  color: var(--n-50);
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 6px;
  box-shadow: var(--gk-shadow);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.45;
  overflow: hidden;
}

/* The one-pixel laterite rule of the kasavu hem, sitting on the brass. */
.leaf::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--gk-hem-under);
  pointer-events: none;
}

.leaf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  min-height: 48px;
  padding: 2px 16px;
}

.leaf-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.leaf-close {
  min-width: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease);
}

.leaf-close:hover {
  border-color: var(--parchment-border);
}

.leaf-close:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

.leaf-status {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  flex: none;
  margin: 0;
  padding: 0 16px 12px;
  font-size: 12px;
  line-height: 1.3;
  color: var(--n-400);
}

.status-word {
  font-weight: 500;
  letter-spacing: 0.02em;
}

.status-hint {
  font-weight: 400;
}

.leaf-plate {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  height: 64px;
  margin: 0 16px;
  padding: 0 16px;
  background: var(--n-600);
  border-left: 3px solid var(--accent-secondary);
  border-radius: 4px;
}

.plate-figure {
  font-size: 28px;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.plate-note {
  font-size: 13px;
  line-height: 1.35;
  color: var(--n-200);
}

.leaf-list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: 264px;
  margin: 12px 0 0;
  padding: 0 16px;
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.row-item + .row-item .row {
  border-top: 1px solid var(--n-600);
}

.row {
  position: relative;
  display: block;
  width: 100%;
  height: 44px;
  padding: 4px 8px 4px 12px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.row:hover {
  background: var(--n-600);
}

.row:hover .row-detail {
  color: var(--n-200);
}

.row.is-selected {
  background: var(--n-600);
}

.row.is-selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 4px;
  bottom: 4px;
  width: 3px;
  border-radius: 4px;
  background: var(--accent-primary);
}

.row.is-selected .row-detail {
  color: var(--n-200);
}

.row:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

.row-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.row-name {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--n-50);
}

.row-word {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.word-attention {
  color: var(--gk-status-warning);
}

.word-live {
  color: var(--gk-status-info);
}

.word-steady {
  color: var(--gk-status-success);
}

.row-detail {
  font-size: 12px;
  line-height: 1.3;
  color: var(--n-400);
}

.row-figure {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.leaf-empty {
  display: flex;
  align-items: center;
  flex: none;
  height: 44px;
  margin: 12px 16px 0;
  font-size: 13px;
  color: var(--n-400);
}

.leaf-foot {
  display: flex;
  gap: 12px;
  flex: none;
  min-height: 48px;
  margin-top: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
}

.btn-primary,
.btn-quiet {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 4px;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease);
}

.btn-primary {
  border: 0;
  border-bottom: 2px solid var(--gk-hem);
  background: var(--parchment);
  color: var(--ink);
}

.btn-quiet {
  border: 1px solid var(--parchment-border);
  background: transparent;
  color: var(--n-50);
}

.btn-quiet:hover {
  border-color: var(--n-200);
}

.btn-quiet[aria-disabled='true'] {
  border-color: var(--n-600);
  color: var(--n-400);
  cursor: default;
}

.btn-why {
  font-size: 12px;
  font-weight: 400;
  color: var(--n-400);
}

.btn-primary:focus-visible,
.btn-quiet:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .leaf {
    left: 12px;
    bottom: 12px;
    width: min(400px, calc(100vw - 24px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .leaf-close,
  .row,
  .btn-primary,
  .btn-quiet {
    transition: none;
  }
}
</style>
