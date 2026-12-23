<script setup lang="ts">
import { computed, ref } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { type WildAnimalView, type WildKind } from '@/game/gameplay/animals/rules';

// The Leaf for the hunting grounds: the one live figure (how far the nearest
// sign is, or how far through the hold you are), one row per animal the ground
// has shown you, and the single verb the moment allows. Commands go out as
// "hunting.<verb>" through the bridge.

const props = defineProps<{
  open: boolean;
  animals: WildAnimalView[];
  hasKnife: boolean;
  aiming: boolean;
  progress: number;
  hint: string;
}>();

const emit = defineEmits<{ close: [] }>();

const KIND_LABEL: Record<WildKind, string> = { hare: 'Hare', pheasant: 'Pheasant', deer: 'Deer', fox: 'Fox', boar: 'Boar' };

const selectedId = ref<string | null>(null);

const nearest = computed<WildAnimalView | null>(() => {
  const rows = props.animals;
  if (rows.length === 0) return null;
  return rows.reduce((best, animal) => (animal.distance < best.distance ? animal : best), rows[0]!);
});

/** The row the verb acts on: the chosen one, or the closest sign. */
const activeId = computed<string | null>(() => {
  const list = props.animals;
  if (list.length === 0) return null;
  if (selectedId.value !== null && list.some((animal) => animal.id === selectedId.value)) return selectedId.value;
  return nearest.value?.id ?? null;
});

const active = computed<WildAnimalView | null>(() => {
  const id = activeId.value;
  if (id === null) return null;
  return props.animals.find((animal) => animal.id === id) ?? null;
});

const inReach = computed(() => active.value?.inReach === true);

const statusWord = computed(() => {
  if (props.aiming) return 'Holding';
  if (!props.hasKnife) return 'Unarmed';
  if (props.animals.length === 0) return 'Quiet';
  return 'Tracking';
});

const plateFigure = computed(() => {
  if (props.aiming) return String(Math.round(Math.max(0, Math.min(1, props.progress)) * 100));
  const near = nearest.value;
  return near ? String(near.distance) : '—';
});

const plateUnit = computed(() => {
  if (props.aiming) return '%';
  return nearest.value ? 'm' : '';
});

const plateNote = computed(() => {
  if (props.aiming) return 'through the hold';
  return nearest.value ? 'paces to the nearest sign' : 'the ground is quiet';
});

interface Verb {
  label: string;
  why: string;
  disabled: boolean;
  command: 'track' | 'hunt' | 'hold';
}

const verb = computed<Verb>(() => {
  if (props.aiming) return { label: '— Hold still', why: 'the hold is running', disabled: true, command: 'hold' };
  if (!inReach.value) return { label: 'Look for tracks', why: '', disabled: false, command: 'track' };
  if (!props.hasKnife) return { label: '— Begin the hold', why: 'needs the field knife', disabled: true, command: 'hunt' };
  return { label: 'Begin the hold', why: '', disabled: false, command: 'hunt' };
});

function kindLabel(kind: WildKind): string {
  return KIND_LABEL[kind] ?? 'Animal';
}

function select(id: string): void {
  selectedId.value = id;
}

function send(command: string, payload?: string): void {
  gameBridge.emit({ type: 'playAction', action: `hunting.${command}`, payload });
}

function runPrimary(): void {
  const next = verb.value;
  if (next.disabled) return;
  if (next.command === 'hunt') {
    send('hunt', activeId.value ?? undefined);
    return;
  }
  if (next.command === 'track') send('track');
}
</script>

<template>
  <section v-if="open" class="leaf" role="dialog" aria-label="Hunting grounds">
    <header class="leaf-head">
      <h2 class="leaf-title">Hunting grounds</h2>
      <button class="leaf-close" type="button" @click="emit('close')">Close</button>
    </header>

    <p class="leaf-status">
      <span class="status-word">{{ statusWord }}</span>
      <span class="status-hint">{{ hint }}</span>
    </p>

    <div class="leaf-plate">
      <span class="plate-figure">
        {{ plateFigure }}<span v-if="plateUnit" class="plate-unit">{{ plateUnit }}</span>
      </span>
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
            <span class="row-name">{{ kindLabel(animal.kind) }} sign</span>
            <span class="row-figure">{{ animal.distance }} m</span>
          </span>
          <span class="row-line">
            <span class="row-detail">{{ animal.bearing }}, {{ animal.sign }} · {{ animal.doing }}</span>
          </span>
        </button>
      </li>
    </ul>
    <p v-else class="leaf-empty">Nothing has passed this way yet.</p>

    <footer class="leaf-foot">
      <button
        class="btn-primary"
        :class="{ 'is-disabled': verb.disabled }"
        type="button"
        :aria-disabled="verb.disabled ? 'true' : undefined"
        @click="runPrimary"
      >
        <span>{{ verb.label }}</span>
        <span v-if="verb.why" class="btn-why">{{ verb.why }}</span>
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

.plate-unit {
  margin-left: 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--n-200);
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

.row-figure {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.row-detail {
  font-size: 12px;
  line-height: 1.3;
  color: var(--n-400);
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
  flex: none;
  min-height: 48px;
  margin-top: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
}

.btn-primary {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 4px;
  background: var(--parchment);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease);
}

.btn-primary.is-disabled {
  border: 1px solid var(--n-600);
  background: transparent;
  color: var(--n-400);
  cursor: default;
}

.btn-primary:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

.btn-why {
  font-size: 12px;
  font-weight: 400;
  color: var(--n-400);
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
  .btn-primary {
    transition: none;
  }
}
</style>
