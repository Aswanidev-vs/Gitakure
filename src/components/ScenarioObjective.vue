<script setup lang="ts">
import type { ScenarioSnapshot } from '@/game/gameplay/ScenarioDirector';

const props = defineProps<{
  snapshot: ScenarioSnapshot | null;
}>();

const emit = defineEmits<{
  (e: 'skip'): void;
}>();

const showSkip = (): boolean => props.snapshot?.kind === 'tutorial';
const progressPct = (): number => {
  const p = props.snapshot?.progress ?? 0;
  return Math.max(0, Math.min(100, p * 100));
};
const timerText = (): string => {
  const s = props.snapshot?.secondsLeft;
  if (s == null) return '';
  return `${Math.max(0, Math.ceil(s))}s`;
};
</script>

<template>
  <div
    v-if="snapshot && snapshot.active"
    class="scenario-objective"
    role="region"
    aria-label="Current objective"
  >
    <div class="leaf">
      <div class="row">
        <span class="title" aria-label="Objective title">{{ snapshot.title }}</span>
        <span v-if="snapshot.secondsLeft != null" class="timer" aria-label="Time remaining">
          {{ timerText() }}
        </span>
      </div>
      <p class="hint" aria-label="Objective hint">{{ snapshot.hint }}</p>
      <div class="progress-track" aria-hidden="true">
        <div class="progress-fill" :style="{ width: progressPct() + '%' }"></div>
      </div>
      <div class="progress-sr" role="progressbar" :aria-valuenow="Math.round(progressPct())" aria-valuemin="0" aria-valuemax="100" :aria-label="`Progress ${Math.round(progressPct())} percent`"></div>
      <button
        v-if="showSkip()"
        type="button"
        class="skip-btn"
        aria-label="Skip tutorial"
        @click="emit('skip')"
      >
        Skip
      </button>
    </div>
  </div>
</template>

<style scoped>
.scenario-objective {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 40;
  pointer-events: none;
  font-family: var(--font-body);
  color: var(--n-50);
}

.leaf {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 220px;
  max-width: 360px;
  padding: 10px 14px;
  border: 1px solid var(--n-600);
  border-top: 1px solid var(--gk-accent);
  border-radius: 12px;
  background: var(--n-800);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  pointer-events: auto;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.title {
  font-size: 12px;
  font-weight: 600;
  color: var(--n-50);
  letter-spacing: 0.01em;
}

.timer {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--n-400);
}

.hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.3;
  color: var(--n-400);
}

.progress-track {
  display: block;
  height: 4px;
  border-radius: 999px;
  background: var(--n-600);
  overflow: hidden;
}

.progress-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--n-50);
  transition: width 120ms var(--gk-ease, ease);
}

.progress-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.skip-btn {
  align-self: flex-end;
  padding: 4px 10px;
  border: 1px solid var(--n-600);
  border-radius: 8px;
  background: var(--n-800);
  color: var(--n-50);
  font-size: 11px;
  cursor: pointer;
}

.skip-btn:hover {
  border-top-color: var(--gk-accent);
}
</style>