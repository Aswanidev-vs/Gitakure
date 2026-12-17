<script setup lang="ts">
import { computed } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import {
  emptyFamilyUi,
  type FamilyActionView,
  type FamilyUiState,
} from '@/game/gameplay/family/FamilySystem';

// The family leaf: who you married, who is growing up, and the one next move
// the day allows. Every control goes back through the bridge as a family
// command, so the panel never touches game state directly.

const props = withDefaults(
  defineProps<{
    open?: boolean;
    state?: FamilyUiState;
  }>(),
  {
    open: false,
    state: () => emptyFamilyUi(),
  },
);

function send(command: string, payload?: unknown): void {
  gameBridge.emit({ type: 'playAction', action: `family.${command}`, payload });
}

function run(action: FamilyActionView): void {
  send(action.command, action.payload);
}

const primary = computed(() => props.state.actions.find((action) => action.tone === 'primary') ?? null);
const quiet = computed(() => props.state.actions.find((action) => action.tone === 'quiet') ?? null);
</script>

<template>
  <aside v-if="open" class="leaf" role="dialog" aria-label="Family">
    <header class="leaf-head">
      <h2 class="leaf-title">Family</h2>
      <button class="leaf-close" type="button" @click="send('close')">Close</button>
    </header>

    <p class="leaf-status">
      <span class="status-word">{{ state.statusWord }}</span>
      <span v-if="state.statusLine" class="status-dot" aria-hidden="true">·</span>
      <span v-if="state.statusLine" class="status-line" role="status" aria-live="polite">
        {{ state.statusLine }}
      </span>
    </p>

    <div class="leaf-plate">
      <span class="plate-figure">{{ state.plate.figure }}</span>
      <span class="plate-label">{{ state.plate.label }}</span>
    </div>

    <ul class="leaf-list" aria-label="Household and neighbours">
      <li v-for="row in state.rows" :key="`${row.kind}:${row.name}`" class="leaf-row">
        <button
          class="row"
          :class="{ selected: row.selected }"
          type="button"
          :aria-current="row.selected ? 'true' : undefined"
          @click="send('select', { name: row.name })"
        >
          <span class="row-top">
            <span class="row-name">{{ row.name }}</span>
            <span v-if="row.figure" class="row-figure">{{ row.figure }}</span>
          </span>
          <span class="row-detail">{{ row.stageWord }} · {{ row.detail }}</span>
        </button>
      </li>
      <li v-if="!state.rows.length" class="leaf-empty">No one to visit yet.</li>
    </ul>

    <footer class="leaf-foot">
      <button v-if="primary" class="act primary" type="button" @click="run(primary)">{{ primary.label }}</button>
      <button v-if="quiet" class="act quiet" type="button" @click="run(quiet)">{{ quiet.label }}</button>
      <p v-if="!primary && !quiet" class="foot-note">{{ state.footerNote }}</p>
    </footer>
  </aside>
</template>

<style scoped>
.leaf {
  position: absolute;
  left: 20px;
  bottom: 20px;
  width: min(400px, calc(100vw - 32px));
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: auto;
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 6px;
  box-shadow: var(--gk-shadow);
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.45;
}

/* The 1px laterite underrule of the kasavu hem, directly above the 2px brass. */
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
  flex: none;
  min-height: 48px;
  padding: 2px 4px 2px 16px;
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
  flex: none;
  min-width: 44px;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.leaf-close:hover {
  border-color: var(--parchment-border);
}

.leaf-status {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex: none;
  min-height: 20px;
  margin: 0;
  padding: 0 16px 12px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--n-400);
}

.status-word {
  flex: none;
  font-weight: 500;
}

.status-dot {
  flex: none;
}

.status-line {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 400;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.leaf-plate {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  min-height: 64px;
  margin: 0 16px;
  padding: 0 12px 0 13px;
  border-left: 3px solid var(--gk-hem-under, #a9543c);
  border-radius: 4px;
  background: var(--n-600);
}

.plate-figure {
  flex: none;
  font-family: var(--font-body);
  font-size: 28px;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--gk-hem, #d9a441);
}

.plate-label {
  font-size: 14px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-200);
}

.leaf-list {
  flex: 0 1 auto;
  min-height: 0;
  max-height: 272px;
  margin: 12px 0 0;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}

.leaf-row {
  display: block;
}

.leaf-row + .leaf-row {
  border-top: 1px solid var(--n-600);
}

.row {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  width: 100%;
  min-height: 44px;
  padding: 4px 12px 4px 9px;
  border: 0;
  border-left: 3px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.row:hover {
  background: var(--n-600);
}

.row.selected {
  background: var(--n-600);
  border-left-color: var(--gk-hem, #d9a441);
}

.row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.row-name {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--n-50);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-figure {
  flex: none;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--n-200);
}

.row-detail {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--n-400);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row.selected .row-detail {
  color: var(--n-200);
}

.row.selected .row-figure {
  color: var(--n-50);
}

.leaf-empty {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  font-size: 14px;
  color: var(--n-400);
}

.leaf-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  min-height: 48px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
}

.act {
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 4px;
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1), background-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.act.primary {
  border: 0;
  border-bottom: 2px solid var(--gk-hem, #d9a441);
  background: var(--parchment);
  color: var(--ink);
}

.act.quiet {
  border: 1px solid var(--parchment-border);
  background: transparent;
  color: var(--n-50);
}

.act.quiet:hover {
  border-color: var(--n-200);
}

.foot-note {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
  color: var(--n-400);
}

.row:focus-visible,
.act:focus-visible,
.leaf-close:focus-visible {
  outline: 2px solid var(--gk-focus, #d9a441);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .leaf {
    left: 12px;
    bottom: 12px;
    width: min(400px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .row,
  .act,
  .leaf-close {
    transition-duration: 1ms;
  }
}
</style>
