<script setup lang="ts">
import type { SurvivalState } from '@/game/gameplay/SurvivalSystem';

const props = defineProps<{
  state: SurvivalState;
  threatCount: number;
  intensity: number;
  calmMode: boolean;
}>();

const gauges = [
  { key: 'warmth' as const, label: 'Warmth' },
  { key: 'nourishment' as const, label: 'Nourishment' },
  { key: 'rest' as const, label: 'Rest' },
  { key: 'poise' as const, label: 'Poise' },
];

const interventionText = (i: SurvivalState['intervention']): string => {
  if (i === 'hearth') return 'A lit hearth would help.';
  if (i === 'meal') return 'A warm meal would help.';
  if (i === 'rest') return 'Rest a while.';
  return '';
};
</script>

<template>
  <div class="survival-hud" role="region" aria-label="Survival gauges">
    <div class="leaf">
      <div
        v-for="g in gauges"
        :key="g.key"
        class="gauge"
        :aria-label="`${g.label}: ${Math.round(props.state[g.key])} of 100`"
      >
        <span class="gauge-label">{{ g.label }}</span>
        <span class="gauge-track" aria-hidden="true">
          <span class="gauge-fill" :style="{ width: Math.max(0, Math.min(100, props.state[g.key])) + '%' }"></span>
        </span>
        <span class="gauge-value" aria-hidden="true">{{ Math.round(props.state[g.key]) }}</span>
      </div>

      <p v-if="props.state.intervention" class="intervention" role="status">
        {{ interventionText(props.state.intervention) }}
      </p>

      <p class="key-hint" :class="{ faded: calmMode || threatCount === 0 }" aria-hidden="true">
        R strike · RMB heavy · Q dash · C dodge · X parry · Z Spirit Pulse
      </p>
    </div>
  </div>
</template>

<style scoped>
.survival-hud {
  position: absolute;
  left: 16px;
  bottom: 16px;
  z-index: 40;
  pointer-events: none;
  font-family: var(--font-body);
  color: var(--n-50);
}

.leaf {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 188px;
  padding: 10px 12px;
  border: 1px solid var(--n-600);
  border-top: 1px solid var(--gk-accent);
  border-radius: 12px;
  background: var(--n-800);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
}

.gauge {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto auto;
  column-gap: 8px;
  row-gap: 3px;
  align-items: center;
}

.gauge-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--n-50);
  letter-spacing: 0.01em;
}

.gauge-value {
  grid-row: 1;
  grid-column: 2;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--n-400);
}

.gauge-track {
  grid-row: 2;
  grid-column: 1 / -1;
  display: block;
  height: 4px;
  border-radius: 999px;
  background: var(--n-600);
  overflow: hidden;
}

.gauge-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--n-50);
  transition: width 120ms var(--gk-ease, ease);
}

.intervention {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.3;
  color: var(--n-400);
}

.key-hint {
  margin: 4px 0 0;
  font-size: 10px;
  line-height: 1.3;
  color: var(--n-400);
  opacity: 0.85;
  transition: opacity 180ms ease;
}

.key-hint.faded {
  opacity: 0.28;
}
</style>