<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, reactive, computed } from 'vue';
import { AssetWorkshop, type AssetKind } from '@/game/tools/AssetWorkshop';

const container = ref<HTMLDivElement | null>(null);
const workshop = ref<AssetWorkshop | null>(null);
const kind = ref<AssetKind>('palm');

const palm = reactive({ height: 6, trunkThickness: 0.35, frondCount: 9, frondLength: 3.2, frondWidth: 0.6, coconutCount: 3, curvature: 0.25, seed: 1 });
const bamboo = reactive({ stalkCount: 7, stalkHeight: 7, stalkRadius: 0.12, nodeSegments: 8, spread: 1.2, seed: 2 });
const sakura = reactive({ height: 5.5, trunkThickness: 0.4, canopyClusters: 8, canopyRadius: 1.1, seed: 3 });
const pine = reactive({ height: 7, trunkThickness: 0.35, layerCount: 5, layerRadius: 1.8, seed: 4 });
const house = reactive({ width: 5, depth: 4, wallHeight: 2.8, roofHeight: 2.2, roofOverhang: 0.6, style: 'japanese' as 'japanese' | 'kerala', seed: 9 });

const paramDefs = computed(() => {
  switch (kind.value) {
    case 'palm': return [
      { key: 'height', label: 'Height', min: 3, max: 10, step: 0.5 },
      { key: 'trunkThickness', label: 'Trunk thickness', min: 0.1, max: 0.8, step: 0.05 },
      { key: 'frondCount', label: 'Fronds', min: 3, max: 16, step: 1 },
      { key: 'frondLength', label: 'Frond length', min: 1, max: 6, step: 0.2 },
      { key: 'frondWidth', label: 'Frond width', min: 0.2, max: 1.5, step: 0.1 },
      { key: 'coconutCount', label: 'Coconuts', min: 0, max: 8, step: 1 },
      { key: 'curvature', label: 'Curvature', min: 0, max: 1, step: 0.05 },
      { key: 'seed', label: 'Seed', min: 0, max: 999, step: 1 },
    ];
    case 'bamboo': return [
      { key: 'stalkCount', label: 'Stalks', min: 3, max: 15, step: 1 },
      { key: 'stalkHeight', label: 'Stalk height', min: 3, max: 12, step: 0.5 },
      { key: 'stalkRadius', label: 'Stalk radius', min: 0.05, max: 0.3, step: 0.02 },
      { key: 'nodeSegments', label: 'Nodes', min: 3, max: 14, step: 1 },
      { key: 'spread', label: 'Spread', min: 0.3, max: 3, step: 0.1 },
      { key: 'seed', label: 'Seed', min: 0, max: 999, step: 1 },
    ];
    case 'sakura': return [
      { key: 'height', label: 'Height', min: 3, max: 9, step: 0.5 },
      { key: 'trunkThickness', label: 'Trunk', min: 0.1, max: 0.8, step: 0.05 },
      { key: 'canopyClusters', label: 'Clusters', min: 3, max: 16, step: 1 },
      { key: 'canopyRadius', label: 'Canopy radius', min: 0.4, max: 2.5, step: 0.1 },
      { key: 'seed', label: 'Seed', min: 0, max: 999, step: 1 },
    ];
    case 'pine': return [
      { key: 'height', label: 'Height', min: 3, max: 12, step: 0.5 },
      { key: 'trunkThickness', label: 'Trunk', min: 0.1, max: 0.7, step: 0.05 },
      { key: 'layerCount', label: 'Layers', min: 2, max: 10, step: 1 },
      { key: 'layerRadius', label: 'Layer radius', min: 0.5, max: 3.5, step: 0.1 },
      { key: 'seed', label: 'Seed', min: 0, max: 999, step: 1 },
    ];
    case 'house': return [
      { key: 'width', label: 'Width', min: 3, max: 10, step: 0.5 },
      { key: 'depth', label: 'Depth', min: 3, max: 10, step: 0.5 },
      { key: 'wallHeight', label: 'Wall height', min: 1.5, max: 5, step: 0.2 },
      { key: 'roofHeight', label: 'Roof height', min: 0.5, max: 4, step: 0.1 },
      { key: 'roofOverhang', label: 'Overhang', min: 0, max: 1.5, step: 0.1 },
      { key: 'seed', label: 'Seed', min: 0, max: 999, step: 1 },
    ];
  }
});

function applyParam(key: string, value: number) {
  if (!workshop.value) return;
  if (kind.value === 'palm') (palm as Record<string, number>)[key] = value;
  else if (kind.value === 'bamboo') (bamboo as Record<string, number>)[key] = value;
  else if (kind.value === 'sakura') (sakura as Record<string, number>)[key] = value;
  else if (kind.value === 'pine') (pine as Record<string, number>)[key] = value;
  else (house as unknown as Record<string, number>)[key] = value;
  workshop.value.setParam(kind.value, { [key]: value } as never);
}

function currentParams(): Record<string, number> {
  const p = kind.value === 'palm' ? palm : kind.value === 'bamboo' ? bamboo : kind.value === 'sakura' ? sakura : kind.value === 'pine' ? pine : house;
  return p as unknown as Record<string, number>;
}

function regenerate() {
  workshop.value?.regenerate(kind.value);
}

function exportGlb() {
  void workshop.value?.exportGLB();
}

function setKind(k: AssetKind) {
  kind.value = k;
  workshop.value?.regenerate(k);
}

onMounted(() => {
  if (!container.value) return;
  workshop.value = new AssetWorkshop(container.value);
  workshop.value.regenerate('palm');
});

onBeforeUnmount(() => {
  workshop.value?.dispose();
});
</script>

<template>
  <div class="workshop">
    <div class="panel">
      <h1>Asset Workshop</h1>
      <div class="kinds">
        <button v-for="k in ['palm','bamboo','sakura','pine','house']" :key="k" :class="{ active: kind === k }" @click="setKind(k as AssetKind)">{{ k }}</button>
      </div>
      <div class="params">
        <div v-for="def in paramDefs" :key="def.key" class="param">
          <label>{{ def.label }}: {{ currentParams()[def.key] }}</label>
          <input
            type="range"
            class="thread-slider"
            :min="def.min"
            :max="def.max"
            :step="def.step"
            :value="currentParams()[def.key]"
            @input="applyParam(def.key, Number(($event.target as HTMLInputElement).value))"
          />
        </div>
      </div>
      <div class="actions">
        <button @click="regenerate">Regenerate</button>
        <button @click="exportGlb" class="export">Export GLB</button>
      </div>
    </div>
    <div ref="container" class="viewport"></div>
  </div>
</template>

<style scoped>
.workshop {
  position: fixed;
  inset: 0;
  display: flex;
  background: var(--n-950);
  color: var(--n-50);
  font-family: var(--font-body);
}

/* A leaf of indigo cloth with the kasavu hem down the seam. */
.panel {
  position: relative;
  width: 320px;
  padding: 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-right: 1px solid var(--parchment-border);
  background: var(--n-800);
}

.panel::after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 2px;
  background: var(--gk-hem);
}

.panel::before {
  content: '';
  position: absolute;
  top: 0;
  right: 2px;
  bottom: 0;
  width: 1px;
  background: var(--gk-hem-under);
}

.panel h1 {
  margin: 0 0 16px;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-50);
}

.kinds {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 16px;
}

.kinds button {
  position: relative;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.kinds button:hover {
  background: var(--n-600);
  color: var(--n-50);
}

.kinds button.active {
  border-color: var(--n-600);
  background: var(--n-600);
  color: var(--n-50);
  padding-left: 16px;
}

.kinds button.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 2px;
  background: var(--gk-hem);
}

.param {
  margin-bottom: 12px;
}

.param label {
  display: block;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  color: var(--n-200);
}

.thread-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 24px;
  margin: 0;
  background: transparent;
  accent-color: var(--gk-accent);
  cursor: pointer;
}

.thread-slider::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: var(--n-600);
}

.thread-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border: 2px solid var(--n-800);
  border-radius: 3px;
  background: var(--accent-primary);
}

.thread-slider::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: var(--n-600);
}

.thread-slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 2px solid var(--n-800);
  border-radius: 3px;
  background: var(--accent-primary);
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.actions button {
  flex: 1;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.actions button:hover {
  background: var(--n-600);
}

.actions .export {
  border: none;
  border-bottom: 2px solid var(--gk-hem);
  background: var(--parchment);
  color: var(--ink);
}

.actions .export:hover {
  background: var(--n-100);
}

.viewport {
  flex: 1;
  position: relative;
}
</style>