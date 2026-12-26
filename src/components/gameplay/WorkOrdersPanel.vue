<template>
  <section class="wo-leaf" role="dialog" aria-label="Work orders">
    <header class="wo-head">
      <h2 class="wo-title">Work orders</h2>
      <button class="wo-close" type="button" @click="close">Close</button>
    </header>

    <p class="wo-status">
      <span class="wo-status-word">Shells</span>
      <span class="wo-status-sep" aria-hidden="true">·</span>
      <span class="wo-status-hint">{{ shells }} Lumen shells in the purse</span>
    </p>

    <div class="wo-plate">
      <span class="wo-figure">{{ activeOrders.length }}</span>
      <span class="wo-figure-label">active orders (cap 4)</span>
    </div>

    <div class="wo-section">
      <h3 class="wo-section-title">Place a new order</h3>
      <div class="wo-form">
        <label class="wo-field">
          <span class="wo-field-label">Project</span>
          <select v-model="selectedProject" class="wo-select">
            <option v-for="id in availableProjects" :key="id" :value="id">{{ projectName(id) }}</option>
          </select>
        </label>
        <label class="wo-field">
          <span class="wo-field-label">Worker</span>
          <select v-model="selectedWorker" class="wo-select">
            <option v-for="w in workers" :key="w.id" :value="w.id">{{ w.name }} ({{ w.culture }})</option>
          </select>
        </label>
        <label class="wo-field">
          <span class="wo-field-label">Compensation</span>
          <select v-model="selectedComp" class="wo-select">
            <option value="shells">Shells</option>
            <option value="meals">Meals</option>
            <option value="harvest">Harvest share</option>
            <option value="favour">A favour</option>
          </select>
        </label>
        <button type="button" class="btn-primary" :disabled="!canPlace" @click="place">Place order</button>
      </div>
    </div>

    <div class="wo-section">
      <h3 class="wo-section-title">Active orders</h3>
      <div v-if="activeOrders.length === 0" class="wo-empty">
        No work is underway. Place an order to wake a structure.
      </div>
      <ul v-else class="wo-list" role="list">
        <li v-for="order in activeOrders" :key="order.id" class="wo-row">
          <div class="wo-row-main">
            <span class="wo-row-name">{{ projectName(order.projectId) }}</span>
            <span class="wo-row-detail">
              {{ workerName(order.workerId) }} · {{ stageWord(order.stage) }} · {{ Math.round(order.progress * 100) }}%
            </span>
            <div class="wo-progress" role="progressbar" :aria-valuenow="Math.round(order.progress * 100)" aria-valuemin="0" aria-valuemax="100">
              <div class="wo-progress-bar" :style="{ width: (order.progress * 100) + '%' }"></div>
            </div>
            <span class="wo-row-detail">Days remaining: {{ order.daysRemaining.toFixed(1) }}</span>
          </div>
          <button type="button" class="btn-quiet" @click="cancel(order.id)">Cancel</button>
        </li>
      </ul>
    </div>

    <div class="wo-section">
      <h3 class="wo-section-title">Worker roster</h3>
      <div v-if="workers.length === 0" class="wo-empty">
        No workers available. Wake a village to find helping hands.
      </div>
      <ul v-else class="wo-list" role="list">
        <li v-for="w in workers" :key="w.id" class="wo-row wo-row--worker">
          <div class="wo-row-main">
            <span class="wo-row-name">{{ w.name }} <span class="wo-culture">{{ w.culture }}</span></span>
            <span class="wo-row-detail">Prefers {{ w.preference }} · dislikes {{ w.dislike }}</span>
            <span class="wo-row-detail">Skills: {{ skillSummary(w) }}</span>
          </div>
        </li>
      </ul>
    </div>

    <div class="wo-section" v-if="completed.length">
      <h3 class="wo-section-title">Completed</h3>
      <ul class="wo-list" role="list">
        <li v-for="c in completed" :key="c.id" class="wo-row">
          <div class="wo-row-main">
            <span class="wo-row-name">{{ projectName(c.projectId) }}</span>
            <span class="wo-row-detail">Effects: {{ c.flags.join(', ') }}</span>
          </div>
        </li>
      </ul>
    </div>

    <div class="wo-hem" aria-hidden="true" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { PROJECTS } from '@/game/gameplay/WorkOrderSystem';
import type { WorkOrder, WorkerDef, CompletedProject } from '@/game/gameplay/WorkOrderSystem';

const props = defineProps<{
  orders?: WorkOrder[];
  workers?: WorkerDef[];
  shells?: number;
  completed?: CompletedProject[];
  available?: string[];
}>();

const emit = defineEmits<{
  (e: 'place', payload: { projectId: string; workerId: string; compensation: string }): void;
  (e: 'cancel', id: string): void;
  (e: 'close'): void;
}>();

const selectedProject = ref<string>('');
const selectedWorker = ref<string>('');
const selectedComp = ref<string>('shells');

const workers = computed(() => props.workers ?? []);
const activeOrders = computed(() => props.orders ?? []);
const completed = computed(() => props.completed ?? []);
const shells = computed(() => props.shells ?? 0);

const availableProjects = computed(() => {
  if (props.available && props.available.length) return props.available;
  return Array.from(PROJECTS).map((p) => p.id);
});

const canPlace = computed(() => !!selectedProject.value && !!selectedWorker.value);

function projectName(id: string): string {
  const p = PROJECTS[id];
  return p ? p.name : id;
}
function workerName(id: string): string {
  const w = workers.value.find((x) => x.id === id);
  return w ? w.name : id;
}
function skillSummary(w: WorkerDef): string {
  const entries = Object.entries(w.skills || {});
  if (!entries.length) return 'none';
  return entries.map(([k, v]) => `${k} ×${v}`).join(', ');
}
function stageWord(stage: number): string {
  return ['stake-out', 'frame', 'roof', 'lit'][Math.max(0, Math.min(3, stage))] ?? 'stake-out';
}

function place(): void {
  if (!canPlace.value) return;
  emit('place', {
    projectId: selectedProject.value,
    workerId: selectedWorker.value,
    compensation: selectedComp.value,
  });
}
function cancel(id: string): void {
  emit('cancel', id);
}
function close(): void {
  emit('close');
}
</script>

<style scoped>
.wo-leaf {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(440px, calc(100vw - 32px));
  max-height: 80vh;
  overflow-y: auto;
  background: var(--gk-bg, #0E1430);
  border: 1px solid var(--gk-hem-under, #a9543c);
  border-bottom: 2px solid var(--gk-hem-under, #a9543c);
  border-left: 0;
  border-radius: 6px;
  box-shadow: var(--gk-shadow, 0 10px 28px rgba(4, 12, 16, 0.45));
  color: var(--gk-fg, #F7EEDB);
  font-family: var(--font-body, system-ui, sans-serif);
  font-size: 14px;
  line-height: 1.45;
  pointer-events: auto;
  user-select: none;
}
.wo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  min-height: 48px;
  padding: 12px 16px;
}
.wo-title {
  margin: 0;
  font-family: var(--font-display, ui-serif, serif);
  font-size: 17px;
  font-weight: 600;
  color: var(--gk-fg, #F7EEDB);
}
.wo-close {
  flex-shrink: 0;
  min-width: 44px;
  min-height: 44px;
  padding: 0 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  color: var(--n-200, #c8c8d8);
  cursor: pointer;
}
.wo-close:hover { border-color: var(--parchment-border, #3a3a4a); color: var(--n-50); }
.wo-status {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  padding: 0 16px 12px;
  font-size: 12px;
}
.wo-status-word { flex-shrink: 0; font-weight: 500; color: var(--n-400, #9a9ab0); }
.wo-status-sep { color: var(--n-400, #9a9ab0); }
.wo-status-hint { color: var(--n-400, #9a9ab0); }
.wo-plate {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  margin: 0 16px 12px;
  padding: 12px 14px 12px 16px;
  background: var(--n-600, #2a2a3a);
  border-radius: 4px;
}
.wo-figure { font-size: 28px; font-weight: 500; color: var(--n-50); font-variant-numeric: tabular-nums; }
.wo-figure-label { font-size: 13px; color: var(--n-200, #c8c8d8); }
.wo-section { padding: 8px 16px 12px; border-top: 1px solid var(--n-600, #2a2a3a); }
.wo-section-title { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--n-200, #c8c8d8); text-transform: uppercase; letter-spacing: 0.04em; }
.wo-form { display: flex; flex-direction: column; gap: 8px; }
.wo-field { display: flex; flex-direction: column; gap: 4px; }
.wo-field-label { font-size: 12px; color: var(--n-400, #9a9ab0); }
.wo-select {
  min-height: 36px;
  padding: 6px 8px;
  background: var(--n-600, #2a2a3a);
  border: 1px solid var(--parchment-border, #3a3a4a);
  border-radius: 4px;
  color: var(--gk-fg, #F7EEDB);
  font: inherit;
}
.wo-list { list-style: none; margin: 0; padding: 0; }
.wo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 8px 0;
  border-bottom: 1px solid var(--n-600, #2a2a3a);
}
.wo-row-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.wo-row-name { font-size: 14px; font-weight: 500; color: var(--n-50); }
.wo-row-detail { font-size: 12px; color: var(--n-400, #9a9ab0); }
.wo-culture { font-size: 11px; color: var(--gk-accent, #d9a441); }
.wo-progress {
  height: 6px;
  background: var(--n-600, #2a2a3a);
  border-radius: 3px;
  overflow: hidden;
  margin: 4px 0;
}
.wo-progress-bar { height: 100%; background: var(--gk-accent, #d9a441); }
.wo-empty { padding: 12px 0; color: var(--n-400, #9a9ab0); font-size: 13px; }
.btn-primary, .btn-quiet {
  min-height: 40px;
  padding: 0 16px;
  border-radius: 4px;
  font: inherit;
  cursor: pointer;
}
.btn-primary {
  background: var(--parchment, #f0e6d2);
  border: 0;
  border-bottom: 2px solid var(--gk-accent, #d9a441);
  color: var(--ink, #1a1a1a);
}
.btn-primary:disabled { opacity: 0.5; cursor: default; }
.btn-quiet {
  background: transparent;
  border: 1px solid var(--parchment-border, #3a3a4a);
  color: var(--gk-fg, #F7EEDB);
  flex-shrink: 0;
}
.wo-close:focus-visible, .wo-select:focus-visible, .btn-primary:focus-visible, .btn-quiet:focus-visible {
  outline: 2px solid var(--gk-accent, #d9a441);
  outline-offset: 2px;
}
.wo-hem { height: 1px; background: var(--gk-hem-under, #a9543c); }
@media (prefers-reduced-motion: reduce) {
  .wo-close, .btn-primary, .btn-quiet { transition-duration: 1ms; }
}
</style>