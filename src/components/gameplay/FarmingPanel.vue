<script setup lang="ts">
import { computed } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { useGameplayStore } from '@/stores/gameplayStore';
import {
  HOURS_PER_STAGE,
  MAX_STAGE,
  MIN_WATER,
  SEED_CROPS,
  createPlots,
  cropName,
  plotStateLabel,
  plotView,
  type FarmingUiState,
  type PlotView,
} from '@/game/gameplay/farming/plotLogic';

// Bottom-left farm overlay. Reads the module's published slice (or a slice
// handed in by the parent) and speaks back only through `farming.<command>`
// play actions, so the DOM never holds crop state of its own.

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
};

function published(): FarmingUiState {
  const slice = store.slice('farming') as Partial<FarmingUiState>;
  return Array.isArray(slice.plots) && slice.plots.length > 0 ? (slice as FarmingUiState) : fallback;
}

const view = computed<FarmingUiState>(() => props.view ?? published());
const isOpen = computed(() => view.value.open);
const selectedPlot = computed<PlotView>(() =>
  view.value.plots.find((plot) => plot.index === view.value.selected) ?? view.value.plots[0] ?? fallback.plots[0]!,
);

const seedOptions = computed(() =>
  Object.entries(SEED_CROPS).map(([seedId, cropId]) => ({
    seedId,
    cropId,
    name: cropName(cropId),
    count: view.value.seeds[seedId] ?? 0,
  })),
);

interface BedAction {
  key: string;
  label: string;
  command: string;
  primary?: boolean;
  disabled?: boolean;
  note?: string;
}

const actions = computed<BedAction[]>(() => {
  const plot = selectedPlot.value;
  const { hasHoe, hasCan } = view.value;
  switch (plot.state) {
    case 'wild':
      return [{ key: 'till', label: 'Till the soil', command: 'till', primary: true, disabled: !hasHoe, note: hasHoe ? '' : 'Garden hoe needed' }];
    case 'harvested':
      return [{ key: 'till', label: 'Turn the soil', command: 'till', primary: true, disabled: !hasHoe, note: hasHoe ? '' : 'Garden hoe needed' }];
    case 'tilled':
      // Sowing is the next verb; the seed row below carries it.
      return [];
    case 'planted':
      return [
        { key: 'water', label: 'Water the bed', command: 'water', primary: plot.water <= MIN_WATER, disabled: !hasCan, note: hasCan ? '' : 'Watering can needed' },
      ];
    case 'ripe':
      return [
        { key: 'harvest', label: plot.label, command: 'harvest', primary: true },
        { key: 'water', label: 'Water the bed', command: 'water', disabled: !hasCan, note: hasCan ? '' : 'Watering can needed' },
      ];
  }
});

const canSow = computed(() => selectedPlot.value.state === 'tilled');

const growthPercent = computed(() => {
  const plot = selectedPlot.value;
  if (plot.state !== 'planted' && plot.state !== 'ripe') return 0;
  return Math.round((plot.hoursGrown / (HOURS_PER_STAGE * MAX_STAGE)) * 100);
});

function send(command: string, payload?: unknown): void {
  gameBridge.emit({ type: 'playAction', action: `farming.${command}`, payload });
}

function close(): void {
  send('close');
}

function select(index: number): void {
  send('select-plot', index);
}

function run(action: BedAction): void {
  if (action.disabled) return;
  send(action.command, selectedPlot.value.index);
}

function sow(seedId: string, count: number): void {
  if (count <= 0) return;
  send('plant', seedId);
}

function waterPercent(plot: PlotView): number {
  return Math.round(plot.water * 100);
}

function isDry(plot: PlotView): boolean {
  return plot.water <= MIN_WATER && (plot.state === 'planted' || plot.state === 'ripe');
}
</script>

<template>
  <div v-if="isOpen" class="farm-panel" role="dialog" aria-label="Terrace beds">
    <div class="farm-head">
      <h2 class="farm-title">
        Terrace beds
        <span class="farm-note">Paddy slope, six beds</span>
      </h2>
      <button class="farm-close" type="button" @click="close">Close</button>
    </div>

    <div class="farm-sheet">
      <div class="beds" role="group" aria-label="Six terrace beds">
        <button
          v-for="plot in view.plots"
          :key="plot.index"
          type="button"
          class="bed"
          :class="{
            'is-selected': plot.index === view.selected,
            'is-dry': isDry(plot),
            'is-empty': plot.state === 'wild' || plot.state === 'harvested',
          }"
          :aria-pressed="plot.index === view.selected"
          @click="select(plot.index)"
        >
          <span class="bed-index">{{ String(plot.index + 1).padStart(2, '0') }}</span>
          <span class="bed-state">{{ plotStateLabel(plot) }}</span>
          <span class="bed-name">{{ plot.cropId ? cropName(plot.cropId) : 'No crop' }}</span>
          <span class="bed-meters">
            <span class="bed-ticks" aria-hidden="true">
              <i v-for="step in MAX_STAGE" :key="step" :class="{ on: step <= plot.stage }" />
            </span>
            <span class="bed-water">{{ waterPercent(plot) }}%</span>
          </span>
        </button>
      </div>

      <div v-if="actions.length > 0" class="farm-actions">
        <button
          v-for="action in actions"
          :key="action.key"
          type="button"
          class="btn"
          :class="action.primary ? 'btn-primary' : 'btn-secondary'"
          :disabled="action.disabled"
          @click="run(action)"
        >
          {{ action.label }}
          <span v-if="action.note" class="btn-note">{{ action.note }}</span>
        </button>
      </div>

      <div v-if="canSow" class="seeds" role="group" aria-label="Seeds in your pack">
        <button
          v-for="seed in seedOptions"
          :key="seed.seedId"
          type="button"
          class="btn btn-secondary seed"
          :disabled="seed.count <= 0"
          @click="sow(seed.seedId, seed.count)"
        >
          <span>Sow {{ seed.name.toLowerCase() }}</span>
          <span class="seed-count">{{ seed.count }} left</span>
        </button>
      </div>

      <p v-else-if="growthPercent > 0" class="farm-growth">
        <span class="growth-label">Growth</span>
        <span class="growth-track" aria-hidden="true"><i :style="{ width: `${growthPercent}%` }" /></span>
        <span class="growth-value">{{ growthPercent }}%</span>
      </p>
    </div>

    <div class="farm-foot">
      <p class="farm-hint">{{ view.hint }}</p>
      <div class="farm-tools">
        <span class="tool" :class="{ on: view.hasHoe }">Garden hoe {{ view.hasHoe ? 'in pack' : 'missing' }}</span>
        <span class="tool" :class="{ on: view.hasCan }">Watering can {{ view.hasCan ? 'in pack' : 'missing' }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Parchment sheet on a dark field-note backing. Everything sits on the 4px
   grid; the six bed cells are spatial because the beds are, and each carries
   its own amber selection bar rather than a floating card treatment. */
.farm-panel {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 60;
  width: min(440px, calc(100vw - 40px));
  background: rgba(28, 22, 17, 0.92);
  border: 1px solid rgba(223, 207, 184, 0.32);
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.34);
  color: var(--parchment, #f6eee2);
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
  font-size: 13px;
  line-height: 1.45;
  pointer-events: auto;
  user-select: none;
}

.farm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 12px 12px 16px;
  border-bottom: 1px solid rgba(223, 207, 184, 0.16);
}

.farm-title {
  margin: 0;
  font-family: var(--font-display, Georgia, 'Shippori Mincho', serif);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--parchment, #f6eee2);
}

.farm-note {
  display: block;
  margin-top: 2px;
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.02em;
  color: rgba(246, 238, 226, 0.6);
}

.farm-close {
  flex-shrink: 0;
  min-height: 44px;
  min-width: 44px;
  padding: 0 14px;
  background: transparent;
  border: 1px solid rgba(223, 207, 184, 0.4);
  border-radius: 6px;
  color: var(--parchment, #f6eee2);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.farm-close:hover {
  background: rgba(246, 238, 226, 0.08);
  border-color: rgba(223, 207, 184, 0.6);
}

.farm-sheet {
  margin: 12px 12px 0;
  padding: 12px;
  background: var(--parchment, #f6eee2);
  border: 1px solid var(--parchment-border, #dfcfb8);
  border-radius: 6px;
  color: var(--ink, #2b211a);
}

.beds {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.bed {
  position: relative;
  display: grid;
  gap: 2px;
  align-content: start;
  min-height: 76px;
  padding: 8px 8px 8px 12px;
  background: #fbf5ec;
  border: 1px solid var(--parchment-border, #dfcfb8);
  border-radius: 6px;
  color: var(--ink, #2b211a);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.bed:hover {
  background: #fdf8f0;
}

/* The selection mark: a 3px amber brush bar, echoing the title mark. */
.bed.is-selected {
  border-color: var(--accent-primary, #d6923e);
  background: #fdf8f0;
}

.bed.is-selected::before {
  content: '';
  position: absolute;
  left: 4px;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 2px;
  background: var(--accent-primary, #d6923e);
}

.bed-index {
  font-size: 10px;
  letter-spacing: 0.08em;
  color: #8a7a63;
  font-variant-numeric: tabular-nums;
}

.bed-state {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.bed.is-empty .bed-state {
  color: #5f5245;
}

.bed-name {
  font-size: 11.5px;
  color: #6b5c49;
}

.bed-meters {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-top: 2px;
}

.bed-ticks {
  display: inline-flex;
  gap: 2px;
}

.bed-ticks i {
  display: block;
  width: 7px;
  height: 3px;
  background: #ded2bd;
}

.bed-ticks i.on {
  background: var(--accent-secondary, #5d7f67);
}

.bed-water {
  font-size: 10.5px;
  color: #6b5c49;
  font-variant-numeric: tabular-nums;
}

.bed.is-dry .bed-water {
  color: #a25c34;
}

.farm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.seeds {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 6px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.btn-primary {
  background: var(--accent-primary, #d6923e);
  border: 1px solid #b8782c;
  color: #241a12;
}

.btn-primary:hover:not(:disabled) {
  background: #c8852f;
}

.btn-secondary {
  background: #fbf5ec;
  border: 1px solid #c3b096;
  color: #33271c;
}

.btn-secondary:hover:not(:disabled) {
  background: #fffaf2;
}

.btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.btn-note {
  font-size: 10.5px;
  font-weight: 400;
  color: #7a6a56;
}

.seed-count {
  font-size: 11px;
  font-weight: 400;
  color: #6b5c49;
  font-variant-numeric: tabular-nums;
}

.farm-growth {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
  font-size: 11.5px;
  color: #5a4b3b;
}

.growth-label {
  letter-spacing: 0.04em;
}

.growth-track {
  flex: 1;
  height: 4px;
  background: #e4d7c2;
  border-radius: 2px;
  overflow: hidden;
}

.growth-track i {
  display: block;
  height: 100%;
  background: var(--accent-secondary, #5d7f67);
}

.growth-value {
  font-variant-numeric: tabular-nums;
}

.farm-foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px 14px;
}

.farm-hint {
  margin: 0;
  font-size: 12.5px;
  color: rgba(246, 238, 226, 0.88);
}

.farm-tools {
  display: flex;
  gap: 12px;
  font-size: 11px;
  color: rgba(246, 238, 226, 0.52);
}

.tool.on {
  color: #a8c4b0;
}

.farm-close:focus-visible,
.bed:focus-visible,
.btn:focus-visible {
  outline: 2px solid var(--accent-primary, #d6923e);
  outline-offset: 2px;
}

@media (max-width: 768px) {
  .farm-panel {
    left: 12px;
    bottom: 12px;
    width: min(440px, calc(100vw - 24px));
  }
  .bed {
    min-height: 72px;
    padding: 8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .farm-close,
  .bed,
  .btn {
    transition: none;
  }
}
</style>
