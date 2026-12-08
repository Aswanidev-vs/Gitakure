<script setup lang="ts">
import { computed } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { MAX_AFFECTION, affectionHearts, type FarmAnimalView, type FarmKind } from '@/game/gameplay/animals/rules';

// Bottom-left field panel for the pen. It never talks to the game directly: it
// emits "animals.<verb>" through the bridge and re-renders from the slice the
// AnimalSystem publishes.

const props = defineProps<{
  open: boolean;
  animals: FarmAnimalView[];
  hint: string;
}>();

const emit = defineEmits<{ close: [] }>();

const KIND_LABEL: Record<FarmKind, string> = { chicken: 'Hen', goat: 'Goat', cow: 'Cow' };

const COLLECT_LABEL: Record<FarmKind, string> = {
  chicken: 'Collect the egg',
  goat: 'Collect the wool',
  cow: 'Milk the cow',
};

const PRODUCT_LABEL: Record<string, string> = { egg: 'An egg', wool: 'Soft wool', milk: 'Milk' };

const readyCount = computed(() => props.animals.filter((animal) => animal.readyProduct).length);

const footText = computed(() => {
  if (props.animals.length === 0) return 'The pen is empty.';
  const ready = readyCount.value;
  return `${props.animals.length} in the pen, ${ready} of them with something waiting.`;
});

function kindLabel(kind: FarmKind): string {
  return KIND_LABEL[kind] ?? 'Animal';
}

function collectLabel(kind: FarmKind): string {
  return COLLECT_LABEL[kind] ?? 'Collect';
}

function readyLabel(item: string): string {
  return PRODUCT_LABEL[item] ?? 'Something';
}

function send(command: string, id: string): void {
  gameBridge.emit({ type: 'playAction', action: `animals.${command}`, payload: id });
}
</script>

<template>
  <section v-if="open" class="panel" role="dialog" aria-label="Farm animals">
    <header class="panel-head">
      <div>
        <p class="kicker">The pen</p>
        <h2>Farm animals</h2>
      </div>
      <button class="close" type="button" @click="emit('close')">Close</button>
    </header>

    <p class="hint">{{ hint }}</p>

    <ul class="rows">
      <li v-for="animal in animals" :key="animal.id" class="row">
        <div class="row-head">
          <h3>{{ animal.name }}</h3>
          <span class="kind">{{ kindLabel(animal.kind) }}</span>
          <span class="mood">{{ animal.mood }}</span>
        </div>

        <p class="affection">
          <span class="hearts" role="img" :aria-label="`Affection ${animal.affection} of ${MAX_AFFECTION}`">
            <span
              v-for="(fill, index) in affectionHearts(animal.affection)"
              :key="index"
              class="heart-slot"
              :class="fill"
            >
              <span class="heart-clip" aria-hidden="true">
                <span class="heart-shape"></span>
              </span>
            </span>
          </span>
          <span class="affection-value">{{ animal.affection }} / {{ MAX_AFFECTION }}</span>
        </p>

        <p v-if="animal.readyProduct" class="ready">
          <span class="ready-mark" aria-hidden="true"></span>
          {{ readyLabel(animal.readyProduct) }} is waiting.
        </p>

        <div class="actions">
          <button
            v-if="animal.readyProduct"
            class="btn btn-primary"
            type="button"
            @click="send('collect', animal.id)"
          >
            {{ collectLabel(animal.kind) }}
          </button>
          <button class="btn" type="button" @click="send('feed', animal.id)">Feed</button>
          <button class="btn" type="button" @click="send('pet', animal.id)">Pet</button>
        </div>
      </li>
    </ul>

    <p class="foot">{{ footText }}</p>
  </section>
</template>

<style scoped>
.panel {
  --line: rgba(223, 207, 184, 0.26);
  --line-strong: #dfcfb8;
  --parchment: #f6eee2;
  --muted: rgba(246, 238, 226, 0.64);
  --amber: #d6923e;
  --leaf: #5d7f67;
  --clay: #b75e4b;

  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 52;
  width: min(440px, calc(100vw - 32px));
  max-height: min(70vh, 560px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: rgba(28, 22, 17, 0.92);
  color: var(--parchment);
  font-family: 'Zen Kaku Gothic New', 'Noto Sans', system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.kicker {
  margin: 0 0 2px;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

h2 {
  margin: 0;
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.close {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.close:hover {
  border-color: var(--line-strong);
  background: rgba(246, 238, 226, 0.06);
}

.close:focus-visible,
.btn:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 2px;
}

.hint {
  margin: 12px 0 0;
  color: var(--muted);
}

.rows {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.row {
  padding: 12px 0;
  border-bottom: 1px solid rgba(223, 207, 184, 0.14);
}

.row:last-child {
  border-bottom: 0;
  padding-bottom: 4px;
}

.row-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.kind {
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--amber);
}

.mood {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
}

.affection {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0 0;
}

.hearts {
  display: inline-flex;
  gap: 4px;
  padding: 5px 0;
}

.heart-slot {
  position: relative;
  width: 12px;
  height: 12px;
  flex: none;
}

.heart-clip {
  position: absolute;
  inset: -6px;
}

.heart-slot.half .heart-clip {
  clip-path: inset(0 50% 0 0);
}

.heart-shape {
  position: absolute;
  left: 8px;
  top: 9px;
  width: 8px;
  height: 8px;
  transform: rotate(-45deg);
  border-radius: 1px;
  background: rgba(223, 207, 184, 0.28);
}

.heart-shape::before,
.heart-shape::after {
  content: '';
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: inherit;
}

.heart-shape::before {
  top: -4px;
  left: 0;
}

.heart-shape::after {
  top: 0;
  right: -4px;
}

.heart-slot.full .heart-shape,
.heart-slot.half .heart-shape {
  background: var(--clay);
}

.affection-value {
  font-size: 11px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.ready {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
  color: var(--parchment);
}

.ready-mark {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50% 0 50% 50%;
  background: var(--leaf);
  transform: rotate(-18deg);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.btn {
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.btn:hover {
  border-color: var(--line-strong);
  background: rgba(246, 238, 226, 0.06);
}

.btn-primary {
  border-color: var(--amber);
  background: var(--amber);
  color: #241a10;
  font-weight: 600;
}

.btn-primary:hover {
  border-color: #e0a352;
  background: #e0a352;
}

.foot {
  margin: 12px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 560px) {
  .panel {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    max-height: 62vh;
    padding: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .btn,
  .close {
    transition: none;
  }
}
</style>
