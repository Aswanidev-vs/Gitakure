<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import type { CookingUiSlice, Footer, FooterAction, RecipeRow } from '@/game/gameplay/cooking/ui';

// The hearth panel: one leaf of indigo cloth, one list of dishes, one pot.
//
// Purely presentational. Every command leaves through the bridge as
// `cooking.<command>` with no payload — the module already knows which dish the
// panel is pointing at, so a stale click can never cook the wrong thing. The
// slice arrives as `modules.cooking` and is defensive about being read before
// the module has published anything.

const props = defineProps<{ state?: Partial<CookingUiSlice> | null }>();

const IDLE_FOOTER: Footer = {
  primary: { command: 'cook', label: 'Cook', enabled: false },
  quiet: null,
  note: '',
};

const view = computed<CookingUiSlice>(() => ({
  open: props.state?.open === true,
  state: props.state?.state ?? 'Cold',
  hint: props.state?.hint ?? '',
  plate: props.state?.plate ?? { figure: 0, label: '' },
  recipes: props.state?.recipes ?? [],
  selected: props.state?.selected ?? null,
  cooking: props.state?.cooking === true,
  progress: props.state?.progress ?? 0,
  fuel: props.state?.fuel ?? 0,
  footer: props.state?.footer ?? IDLE_FOOTER,
}));

const primary = computed(() => view.value.footer.primary);
const quiet = computed(() => view.value.footer.quiet);
const primaryText = computed(() => (primary.value.enabled ? primary.value.label : `— ${primary.value.label}`));

const panel = ref<HTMLElement | null>(null);
let returnFocus: HTMLElement | null = null;

function send(command: string, payload?: unknown): void {
  gameBridge.emit({ type: 'playAction', action: `cooking.${command}`, payload });
}

// A row is a selection, not an action: an uncookable dish can still be read.
function selectRow(row: RecipeRow): void {
  send('select', row.id);
}

function act(action: FooterAction): void {
  if (action.enabled) send(action.command);
}

function rowNote(row: RecipeRow): string {
  return row.canCook ? row.note : `— ${row.note}`;
}

// The panel takes focus when it opens so Escape and Tab reach it, but the
// container itself is not a control: Space stays a world key until the player
// tabs onto a button.
watch(
  () => view.value.open,
  async (open) => {
    if (open) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      await nextTick();
      panel.value?.focus();
    } else if (returnFocus) {
      returnFocus.focus();
      returnFocus = null;
    }
  },
);
</script>

<template>
  <Transition name="leaf">
    <section
      v-if="view.open"
      ref="panel"
      class="leaf"
      role="dialog"
      aria-labelledby="hearth-title"
      aria-describedby="hearth-hint"
      tabindex="-1"
    >
      <header class="band head">
        <h2 id="hearth-title" class="title">The hearth</h2>
        <button class="close" type="button" @click="send('close')">Close</button>
      </header>

      <div class="band status">
        <span class="state">{{ view.state }}</span>
        <span class="dot" aria-hidden="true">·</span>
        <p id="hearth-hint" class="hint">{{ view.hint }}</p>
      </div>

      <div class="plate">
        <span class="figure">{{ view.plate.figure }}</span>
        <span class="plate-label">{{ view.plate.label }}</span>
      </div>

      <ul class="band rows">
        <li v-for="row in view.recipes" :key="row.id" class="row-item">
          <button
            class="row"
            :class="{ on: row.id === view.selected, short: !row.canCook }"
            type="button"
            :aria-current="row.id === view.selected ? 'true' : undefined"
            @click="selectRow(row)"
          >
            <span class="row-name">{{ row.name }}</span>
            <span class="row-figure">{{ row.stamina }}</span>
            <span class="row-note">{{ rowNote(row) }}</span>
          </button>
        </li>
      </ul>

      <footer class="band foot">
        <button
          class="primary"
          :class="{ off: !primary.enabled }"
          type="button"
          :aria-disabled="primary.enabled ? 'false' : 'true'"
          @click="act(primary)"
        >
          {{ primaryText }}
        </button>
        <button v-if="quiet" class="quiet" type="button" @click="act(quiet)">
          {{ quiet.label }}
        </button>
        <p v-else-if="view.footer.note" class="foot-note">{{ view.footer.note }}</p>
      </footer>
    </section>
  </Transition>
</template>

<style scoped>
/* The Leaf: 400px of indigo cloth, bottom-left, hemmed in brass and laterite. */
.leaf {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 56;
  display: flex;
  flex-direction: column;
  width: min(400px, calc(100vw - 32px));
  pointer-events: auto;
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 6px;
  box-shadow: var(--gk-shadow);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.45;
  user-select: none;
  outline: none;
}

.leaf:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

/* 1. Header — 48px. */
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 48px;
  padding: 0 16px;
}

.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.close {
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
  line-height: 1;
  cursor: pointer;
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

/* 2. Status row — the state word, then one sentence capped at two lines. */
.status {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-height: 20px;
  padding: 0 16px 12px;
}

.state {
  flex: none;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--n-200);
}

.dot {
  flex: none;
  font-size: 12px;
  color: var(--n-400);
}

.hint {
  display: -webkit-box;
  flex: 1 1 0;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
  text-wrap: pretty;
}

/* 3. Readout plate — 64px, the one figure at size, a 3px laterite thread. */
.plate {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 64px;
  margin: 0 16px;
  padding: 0 12px;
  background: var(--n-600);
  border-left: 3px solid var(--accent-secondary);
  border-radius: 4px;
}

.figure {
  flex: none;
  font-family: var(--font-body);
  font-size: 28px;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--accent-primary);
}

.plate-label {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-200);
  text-wrap: pretty;
}

/* 4. List — the only scrollable region: 44px rows, six visible, then it scrolls. */
.rows {
  max-height: 272px;
  margin: 12px 12px 4px;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: var(--n-600) transparent;
}

.row-item {
  margin: 0;
}

.row-item + .row-item {
  border-top: 1px solid var(--n-600);
}

.row {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  column-gap: 12px;
  row-gap: 2px;
  width: 100%;
  height: 44px;
  padding: 5px 12px 5px 9px;
  overflow: hidden;
  background: transparent;
  border: 0;
  border-left: 3px solid transparent;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.row:hover,
.row.on {
  background: var(--n-600);
}

.row.on {
  border-left-color: var(--accent-primary);
}

.row-name {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--n-50);
}

.row.short .row-name {
  color: var(--n-400);
}

.row-figure {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--n-200);
}

.row-note {
  grid-column: 1 / -1;
  overflow: hidden;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--n-400);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The muted line sits on surface 2 once a row is hovered or chosen. */
.row:hover .row-note,
.row.on .row-note {
  color: var(--n-200);
}

/* Footer action bar — 48px, one primary at most, one quiet at most. */
.foot {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
  border-bottom: 1px solid var(--gk-hem-under);
  border-radius: 0 0 5px 5px;
}

.primary,
.quiet {
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.2;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.primary {
  background: var(--parchment);
  border: 0;
  border-bottom: 2px solid var(--gk-hem);
  color: var(--ink);
}

.primary:hover {
  background: var(--n-50);
}

/* Disabled is worded and dashed, never dimmed into a different design. */
.primary.off {
  background: transparent;
  border: 1px solid var(--parchment-border);
  color: var(--n-400);
  cursor: default;
}

.primary.off:hover {
  background: transparent;
}

.quiet {
  background: transparent;
  border: 1px solid var(--parchment-border);
  color: var(--n-50);
}

.quiet:hover {
  border-color: var(--n-100);
}

.foot-note {
  flex: 1 1 0;
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
  text-wrap: pretty;
}

.close:focus-visible,
.row:focus-visible,
.primary:focus-visible,
.quiet:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

.leaf-enter-active,
.leaf-leave-active {
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.leaf-enter-from,
.leaf-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .leaf {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .leaf-enter-active,
  .leaf-leave-active,
  .close,
  .row,
  .primary,
  .quiet {
    transition-duration: 1ms;
  }
}
</style>
