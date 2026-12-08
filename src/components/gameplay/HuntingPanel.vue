<script setup lang="ts">
import { computed } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { HUNT_RANGE, type WildAnimalView, type WildKind } from '@/game/gameplay/animals/rules';

// Bottom-left panel for the hunting grounds: where the sign is, whether the
// knife is in the pack, and the hold in progress. Commands go out as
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

const KIND_LABEL: Record<WildKind, string> = { deer: 'Deer', boar: 'Boar', pheasant: 'Pheasant' };

const nearest = computed(() => {
  const rows = props.animals;
  if (rows.length === 0) return null;
  return rows.reduce((best, animal) => (animal.distance < best.distance ? animal : best), rows[0]!);
});

const inReach = computed(() => nearest.value !== null && nearest.value.distance <= HUNT_RANGE);

function kindLabel(kind: WildKind): string {
  return KIND_LABEL[kind] ?? 'Animal';
}

function send(command: string, id?: string): void {
  gameBridge.emit({ type: 'playAction', action: `hunting.${command}`, payload: id });
}
</script>

<template>
  <section v-if="open" class="panel" role="dialog" aria-label="Hunting grounds">
    <header class="panel-head">
      <div>
        <p class="kicker">Wilderness edge</p>
        <h2>Hunting grounds</h2>
      </div>
      <button class="close" type="button" @click="emit('close')">Close</button>
    </header>

    <p class="hint">{{ hint }}</p>

    <div class="knife">
      <span class="knife-mark" :class="hasKnife ? 'is-ready' : 'is-missing'" aria-hidden="true"></span>
      <span>{{ hasKnife ? 'Field knife in the pack.' : 'No knife. This one needs the field knife.' }}</span>
    </div>

    <div v-if="aiming" class="hold">
      <div class="hold-label">
        <span>Holding</span>
        <span class="hold-value">{{ Math.round(progress * 100) }}%</span>
      </div>
      <div
        class="hold-track"
        role="progressbar"
        aria-label="Hold progress"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(progress * 100)"
      >
        <div class="hold-fill" :style="{ transform: `scaleX(${Math.max(0.01, progress)})` }"></div>
      </div>
    </div>

    <ul v-if="animals.length" class="rows">
      <li v-for="animal in animals" :key="animal.id" class="row">
        <div class="row-head">
          <h3>{{ kindLabel(animal.kind) }}</h3>
          <span class="distance">{{ animal.distance }} m</span>
        </div>
        <div class="actions">
          <button
            class="btn btn-primary"
            type="button"
            :disabled="!hasKnife || aiming || animal.distance > HUNT_RANGE"
            @click="send('hunt', animal.id)"
          >
            {{ animal.distance > HUNT_RANGE ? 'Walk closer' : 'Begin the hold' }}
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="empty">No sign nearby. Look again in a while.</p>

    <div class="foot">
      <button class="btn" type="button" @click="send('track')">Look for tracks</button>
      <span v-if="inReach && !aiming" class="foot-note">One is within reach.</span>
    </div>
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

.knife {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: rgba(246, 238, 226, 0.04);
}

.knife-mark {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 1px;
  transform: rotate(45deg);
}

.is-ready {
  background: var(--leaf);
}

.is-missing {
  background: var(--clay);
}

.hold {
  margin-top: 12px;
}

.hold-label {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--muted);
}

.hold-value {
  font-variant-numeric: tabular-nums;
}

.hold-track {
  height: 4px;
  margin-top: 6px;
  border-radius: 2px;
  background: rgba(223, 207, 184, 0.22);
  overflow: hidden;
}

.hold-fill {
  height: 100%;
  background: var(--amber);
  transform-origin: left center;
  transition: transform 120ms linear;
}

.rows {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.row {
  padding: 12px 0;
  border-top: 1px solid rgba(223, 207, 184, 0.14);
}

.row-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.distance {
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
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

.btn:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: rgba(246, 238, 226, 0.06);
}

.btn-primary {
  border-color: var(--amber);
  background: var(--amber);
  color: #241a10;
  font-weight: 600;
}

.btn-primary:hover:not(:disabled) {
  border-color: #e0a352;
  background: #e0a352;
}

.btn:disabled {
  border-color: rgba(223, 207, 184, 0.16);
  background: transparent;
  color: rgba(246, 238, 226, 0.4);
  cursor: not-allowed;
}

.empty {
  margin: 12px 0 0;
  padding: 12px 0;
  border-top: 1px solid rgba(223, 207, 184, 0.14);
  color: var(--muted);
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.foot-note {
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
  .close,
  .hold-fill {
    transition: none;
  }
}
</style>
