<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { useGameplayStore } from '@/stores/gameplayStore';
import {
  CROP_LIST,
  calendarLine,
  createPlots,
  plotView,
  type FarmingUiState,
  type PlotView,
} from '@/game/gameplay/farming/plotLogic';

// The farm leaf: 400px of indigo cloth in the bottom-left corner over the live
// scene. It reads the module's published slice and speaks back only through
// `farming.<command>` play actions, so the DOM holds no crop state of its own
// beyond which list it is showing.

const props = defineProps<{ view?: FarmingUiState | null }>();

const store = useGameplayStore();

const fallback: FarmingUiState = {
  open: false,
  selected: 0,
  plots: createPlots().map(plotView),
  seeds: {},
  hasHoe: false,
  hasCan: false,
  hint: '',
  statusWord: 'Fallow',
  day: 1,
  season: 'spring',
  ripeCount: 0,
  basketReady: true,
};

function published(): FarmingUiState {
  const slice = store.slice('farming') as Partial<FarmingUiState>;
  return Array.isArray(slice.plots) && slice.plots.length > 0 ? (slice as FarmingUiState) : fallback;
}

const view = computed<FarmingUiState>(() => props.view ?? published());
const isOpen = computed(() => view.value.open);
const selectedPlot = computed<PlotView>(
  () => view.value.plots.find((plot) => plot.index === view.value.selected) ?? view.value.plots[0] ?? fallback.plots[0]!,
);

// The list shows the beds, or the seed packets when a broken bed is waiting for
// one. One list, one purpose at a time: the leaf has four bands and no more.
const mode = ref<'beds' | 'seeds'>('beds');

watch(
  () => [view.value.open, view.value.selected, selectedPlot.value.state],
  () => {
    mode.value = 'beds';
  },
);

interface BedAction {
  key: string;
  label: string;
  command: string;
  disabled: boolean;
  /** Said in words when the action is not available. */
  why: string;
}

const hasSeed = computed(() => Object.values(view.value.seeds).some((count) => count > 0));

const primaryAction = computed<BedAction>(() => {
  const plot = selectedPlot.value;
  const { hasHoe, hasCan } = view.value;
  switch (plot.state) {
    case 'wild':
    case 'harvested':
      return {
        key: 'till',
        label: plot.label,
        command: 'till',
        disabled: !hasHoe,
        why: 'You need a garden hoe for this bed.',
      };
    case 'tilled':
      return {
        key: 'sow',
        label: 'Sow a seed',
        command: 'open-seeds',
        disabled: !hasSeed,
        why: 'No seed in your pack. The basket at the head of the beds holds a packet each morning.',
      };
    case 'planted':
      return {
        key: 'water',
        label: 'Water the bed',
        command: 'water',
        disabled: !hasCan,
        why: 'The watering can is not in your pack.',
      };
    case 'ripe':
      return { key: 'harvest', label: plot.label, command: 'harvest', disabled: false, why: '' };
  }
});

const statusHint = computed(() => {
  const action = primaryAction.value;
  return action.disabled ? action.why : view.value.hint;
});

const plateLabel = computed(() => (view.value.ripeCount === 1 ? 'bed ready to cut' : 'beds ready to cut'));

interface SeedRow {
  seedId: string;
  name: string;
  count: number;
  detail: string;
  disabled: boolean;
}

const seedRows = computed<SeedRow[]>(() => {
  const season = view.value.season;
  // The basket gives one packet a morning; the wording of an empty row follows
  // what the basket is doing today rather than promising one unconditionally.
  const empty = view.value.basketReady
    ? 'none in the pack — the basket at the head of the beds has a packet'
    : 'none in the pack — the basket is bare until morning';
  return CROP_LIST.map((def) => {
    const count = view.value.seeds[def.seedId] ?? 0;
    const fit = def.seasons[season];
    return {
      seedId: def.seedId,
      name: def.seedName,
      count,
      detail: count > 0 ? calendarLine(def.id) : empty,
      disabled: count <= 0,
      fit,
    };
  })
    .sort((a, b) => b.fit - a.fit)
    .map(({ seedId, name, count, detail, disabled }) => ({ seedId, name, count, detail, disabled }));
});

function showsMoisture(plot: PlotView): boolean {
  return plot.state === 'tilled' || plot.state === 'planted' || plot.state === 'ripe';
}

function send(command: string, payload?: unknown): void {
  gameBridge.emit({ type: 'playAction', action: `farming.${command}`, payload });
}

function close(): void {
  send('close');
}

function select(index: number): void {
  send('select-plot', index);
}

function runPrimary(): void {
  const action = primaryAction.value;
  if (action.disabled) return;
  if (action.command === 'open-seeds') {
    mode.value = 'seeds';
    return;
  }
  send(action.command, selectedPlot.value.index);
}

function backToBeds(): void {
  mode.value = 'beds';
}

function sow(row: SeedRow): void {
  if (row.disabled) return;
  send('plant', { index: selectedPlot.value.index, seedId: row.seedId });
}
</script>

<template>
  <section v-if="isOpen" class="leaf" role="dialog" aria-label="Terrace beds">
    <header class="leaf-head">
      <h2 class="leaf-title">Terrace beds</h2>
      <button class="leaf-close" type="button" @click="close">Close</button>
    </header>

    <p class="leaf-status">
      <span class="leaf-status-word">{{ view.statusWord }}</span>
      <span class="leaf-status-sep" aria-hidden="true">·</span>
      <span class="leaf-status-hint">{{ statusHint }}</span>
    </p>

    <div class="leaf-plate">
      <span class="leaf-figure">{{ view.ripeCount }}</span>
      <span class="leaf-figure-label">{{ plateLabel }}</span>
    </div>

    <div v-if="mode === 'beds'" class="leaf-list" role="group" aria-label="Six terrace beds">
      <button
        v-for="plot in view.plots"
        :key="plot.index"
        type="button"
        class="row"
        :class="{ 'is-selected': plot.index === view.selected, 'is-dry': plot.dry }"
        :aria-current="plot.index === view.selected ? 'true' : undefined"
        @click="select(plot.index)"
      >
        <span class="row-main">
          <span class="row-name">{{ plot.name }}</span>
          <span class="row-detail">{{ plot.detail }}</span>
        </span>
        <span v-if="showsMoisture(plot)" class="row-figure">{{ plot.waterPercent }}%</span>
      </button>
    </div>

    <div v-else class="leaf-list" role="group" aria-label="Seed in your pack">
      <button
        v-for="seed in seedRows"
        :key="seed.seedId"
        type="button"
        class="row"
        :class="{ 'is-disabled': seed.disabled }"
        :aria-disabled="seed.disabled ? 'true' : undefined"
        @click="sow(seed)"
      >
        <span class="row-main">
          <span class="row-name">{{ seed.disabled ? `— ${seed.name}` : seed.name }}</span>
          <span class="row-detail">{{ seed.detail }}</span>
        </span>
        <span class="row-figure">{{ seed.count }}</span>
      </button>
    </div>

    <footer class="leaf-foot">
      <button
        v-if="mode === 'beds'"
        type="button"
        class="btn-primary"
        :class="{ 'is-disabled': primaryAction.disabled }"
        :aria-disabled="primaryAction.disabled ? 'true' : undefined"
        @click="runPrimary"
      >
        {{ primaryAction.disabled ? `— ${primaryAction.label}` : primaryAction.label }}
      </button>
      <button v-else type="button" class="btn-quiet" @click="backToBeds">Back to beds</button>
    </footer>

    <div class="leaf-hem" aria-hidden="true" />
  </section>
</template>

<style scoped>
/* The Leaf (DIRECTION.md §5): opaque indigo cloth, four bands in order, one
   readout plate, one cloth-white primary, and the kasavu hem along the bottom.
   Every colour comes from the token set; brass is hem and thread only. */
.leaf {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(400px, calc(100vw - 32px));
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-hem, #d9a441);
  border-radius: 6px;
  box-shadow: var(--gk-shadow, 0 10px 28px rgba(4, 12, 16, 0.45));
  color: var(--n-50);
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  pointer-events: auto;
  user-select: none;
}

/* Band 1 — header */
.leaf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  min-height: 48px;
  padding: 12px 16px;
}

.leaf-title {
  margin: 0;
  font-family: var(--font-display, 'Shippori Mincho', ui-serif, serif);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.leaf-close {
  flex-shrink: 0;
  min-width: 44px;
  min-height: 44px;
  padding: 0 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  color: var(--n-200);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.leaf-close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

/* Band 2 — status row */
.leaf-status {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-shrink: 0;
  min-height: 20px;
  margin: 0;
  padding: 0 16px 12px;
  font-size: 12px;
}

.leaf-status-word {
  flex-shrink: 0;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--n-400);
}

.leaf-status-sep {
  flex-shrink: 0;
  color: var(--n-400);
}

.leaf-status-hint {
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Band 3 — readout plate */
.leaf-plate {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
  min-height: 64px;
  margin: 0 16px 12px;
  padding: 12px 14px 12px 16px;
  background: var(--n-600);
  border-left: 3px solid var(--accent-secondary);
  border-radius: 4px;
}

.leaf-figure {
  font-size: 28px;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.leaf-figure-label {
  font-size: 13px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-200);
}

/* Band 4 — list */
.leaf-list {
  flex: 1 1 auto;
  max-height: 264px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-top: 1px solid var(--n-600);
}

.row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 6px 16px;
  background: transparent;
  border: 0;
  border-radius: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.row:not(:last-child) {
  border-bottom: 1px solid var(--n-600);
}

.row:hover:not(.is-disabled) {
  background: var(--n-600);
}

.row.is-selected {
  background: var(--n-600);
}

.row.is-selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--accent-primary);
}

.row-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.row-name {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--n-50);
}

.row-detail {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

/* The selected and hovered rows sit on Surface 2, where muted text fails. */
.row:hover:not(.is-disabled) .row-detail,
.row.is-selected .row-detail,
.row:hover:not(.is-disabled) .row-figure,
.row.is-selected .row-figure {
  color: var(--n-200);
}

.row-figure {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--n-200);
}

.row.is-dry:not(.is-selected):not(:hover) .row-figure {
  color: var(--gk-status-warning, #d08a5a);
}

.row.is-disabled {
  cursor: default;
}

.row.is-disabled .row-name {
  color: var(--n-400);
  font-weight: 400;
}

.row.is-disabled .row-figure {
  color: var(--n-400);
}

/* Footer action bar */
.leaf-foot {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  min-height: 48px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
}

.btn-primary,
.btn-quiet {
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.btn-primary {
  background: var(--parchment);
  border: 0;
  border-bottom: 2px solid var(--gk-hem, #d9a441);
  color: var(--ink);
}

.btn-primary:hover:not(.is-disabled) {
  background: var(--n-100);
}

.btn-primary.is-disabled {
  background: var(--n-600);
  border-bottom-color: transparent;
  color: var(--n-200);
  cursor: default;
}

.btn-quiet {
  background: transparent;
  border: 1px solid var(--parchment-border);
  color: var(--n-50);
}

.btn-quiet:hover {
  border-color: var(--n-200);
}

/* The kasavu hem's 1px laterite rule, directly above the 2px brass hem. */
.leaf-hem {
  height: 1px;
  background: var(--gk-hem-under, #a9543c);
}

.leaf-close:focus-visible,
.row:focus-visible,
.btn-primary:focus-visible,
.btn-quiet:focus-visible {
  outline: 2px solid var(--gk-focus, #d9a441);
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
    transition-duration: 1ms;
  }
}
</style>
