<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { FUEL_LABEL, FUEL_NEED } from '@/game/gameplay/cooking/recipes';
import type { CookingUiSlice } from '@/game/gameplay/cooking/ui';

// The hearth panel: one list of dishes, one pot, one fire.
//
// Purely presentational. Every command leaves through the bridge as
// `cooking.<command>`, so the DOM never holds game state of its own. The slice
// arrives as `modules.cooking` and is defensive about being read before the
// module has published anything.

const props = defineProps<{ state?: Partial<CookingUiSlice> | null }>();

const view = computed<CookingUiSlice>(() => ({
  open: props.state?.open === true,
  recipes: props.state?.recipes ?? [],
  cooking: props.state?.cooking === true,
  progress: props.state?.progress ?? 0,
  fuel: props.state?.fuel ?? 0,
  hint: props.state?.hint ?? '',
}));

const fuelLabel = FUEL_LABEL;
const fuelNeed = FUEL_NEED;
const fuelHave = computed(() => Math.min(view.value.fuel, fuelNeed));
const percent = computed(() => Math.round(view.value.progress * 100));
const barScale = computed(() => `scaleX(${Math.min(1, Math.max(0, view.value.progress))})`);

const panel = ref<HTMLElement | null>(null);
let returnFocus: HTMLElement | null = null;

function send(command: string, payload?: unknown): void {
  gameBridge.emit({ type: 'playAction', action: `cooking.${command}`, payload });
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
  <Transition name="hearth">
    <section
      v-if="view.open"
      ref="panel"
      class="hearth"
      role="dialog"
      aria-labelledby="hearth-title"
      aria-describedby="hearth-hint"
      tabindex="-1"
    >
      <header class="head">
        <h2 id="hearth-title" class="title">The hearth</h2>
        <button class="close" type="button" @click="send('close')">Close</button>
      </header>

      <p id="hearth-hint" class="hint">{{ view.hint }}</p>

      <div class="fuel" :class="{ short: fuelHave < fuelNeed }">
        <span class="fuel-label">{{ fuelLabel }}</span>
        <span class="fuel-count">{{ fuelHave }} / {{ fuelNeed }}</span>
      </div>

      <div v-if="view.cooking" class="on-fire">
        <div
          class="bar"
          role="progressbar"
          aria-label="Cooking progress"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="percent"
        >
          <span class="bar-fill" aria-hidden="true" :style="{ transform: barScale }"></span>
        </div>
        <div class="on-fire-row">
          <span class="percent">{{ percent }}%</span>
          <button class="ghost" type="button" @click="send('cancel')">Lift the pot</button>
        </div>
      </div>

      <ul class="recipes">
        <li v-for="recipe in view.recipes" :key="recipe.id" class="recipe-item">
          <button
            class="recipe"
            type="button"
            :disabled="!recipe.canCook || view.cooking"
            @click="send('cook', recipe.id)"
          >
            <span class="recipe-head">
              <span class="recipe-name">{{ recipe.name }}</span>
              <span :class="['recipe-flag', recipe.canCook ? 'ok' : 'short']">
                {{ recipe.canCook ? 'Cook' : 'Missing' }}
              </span>
            </span>
            <span class="recipe-desc">{{ recipe.description }}</span>
            <span class="ingredients">
              <span
                v-for="ingredient in recipe.ingredients"
                :key="ingredient.id"
                :class="['ing', { short: ingredient.have < ingredient.need }]"
              >
                <span class="ing-name">{{ ingredient.name }}</span>
                <span class="ing-count">{{ ingredient.have }} / {{ ingredient.need }}</span>
              </span>
            </span>
          </button>
          <button
            v-if="recipe.ready > 0"
            class="eat"
            type="button"
            @click="send('eat', recipe.id)"
          >
            Eat one{{ recipe.ready > 1 ? ` (${recipe.ready} ready)` : '' }}
          </button>
        </li>
      </ul>

      <p class="note">A dish restores stamina and a little health.</p>
    </section>
  </Transition>
</template>

<style scoped>
.hearth {
  --parchment: #f6eee2;
  --hair: rgba(223, 207, 184, 0.28);
  --hair-strong: rgba(223, 207, 184, 0.5);
  --amber: #d6923e;
  --leaf: #5d7f67;
  --leaf-text: #9dbba4;
  --clay: #b75e4b;
  --clay-text: #dda294;

  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 56;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(440px, calc(100vw - 40px));
  max-height: min(72vh, 560px);
  padding: 16px;
  border: 1px solid var(--hair);
  border-radius: 6px;
  background: rgba(28, 22, 17, 0.92);
  color: var(--parchment);
  font-family: 'Zen Kaku Gothic New', 'Noto Sans', system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  user-select: none;
  outline: none;
}

.hearth:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 2px;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.title {
  margin: 0;
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--parchment);
}

.close {
  min-width: 64px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hair-strong);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.close:hover {
  background: rgba(246, 238, 226, 0.08);
  border-color: var(--amber);
}

.close:focus-visible,
.ghost:focus-visible,
.recipe:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 2px;
}

.hint {
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
  color: rgba(246, 238, 226, 0.78);
  text-wrap: pretty;
}

.fuel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px;
  border: 1px solid var(--hair);
  border-radius: 6px;
}

.fuel-label {
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgba(246, 238, 226, 0.6);
}

.fuel-count {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--leaf-text);
}

.fuel.short {
  border-color: var(--clay);
}

.fuel.short .fuel-count {
  color: var(--clay-text);
}

.on-fire {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--hair);
  border-left: 3px solid var(--amber);
  border-radius: 6px;
}

.bar {
  position: relative;
  height: 4px;
  border-radius: 2px;
  background: rgba(246, 238, 226, 0.16);
  overflow: hidden;
}

/* scaleX keeps the countdown off the layout path: only the compositor moves. */
.bar-fill {
  position: absolute;
  inset: 0;
  border-radius: 2px;
  background: var(--amber);
  transform-origin: left center;
  will-change: transform;
}

.on-fire-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.percent {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: rgba(246, 238, 226, 0.72);
}

.ghost {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hair-strong);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.ghost:hover {
  border-color: var(--amber);
  background: rgba(246, 238, 226, 0.06);
}

/* Eating a finished dish: secondary to cooking, so it sits under the row. */
.eat {
  margin-top: 4px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hair-strong);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.eat:hover {
  border-color: var(--amber);
  background: rgba(246, 238, 226, 0.06);
}

.eat:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 2px;
}

.recipes {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgba(223, 207, 184, 0.32) transparent;
}

.recipe-item {
  margin: 0;
}

.recipe {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  min-height: 44px;
  padding: 12px 8px;
  border: 0;
  border-top: 1px solid var(--hair);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.recipe:hover:not(:disabled) {
  background: rgba(246, 238, 226, 0.06);
}

/* Disabled rows stay readable: the flag and the counts carry the state, not
   only the muted ink. */
.recipe:disabled {
  cursor: not-allowed;
  color: rgba(246, 238, 226, 0.55);
}

.recipe-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.recipe-name {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.recipe-flag {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recipe-flag.ok {
  color: var(--leaf-text);
}

.recipe-flag.short {
  color: var(--clay-text);
}

.recipe:disabled .recipe-flag.ok {
  color: var(--leaf);
}

.recipe-desc {
  font-size: 12px;
  line-height: 1.4;
  color: rgba(246, 238, 226, 0.6);
  text-wrap: pretty;
}

.ingredients {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
}

.ing {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: rgba(246, 238, 226, 0.78);
}

.ing-count {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--leaf-text);
}

.ing.short .ing-count {
  color: var(--clay-text);
}

.note {
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
  font-size: 12px;
  color: rgba(246, 238, 226, 0.5);
  text-wrap: pretty;
}

.hearth-enter-active,
.hearth-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.hearth-enter-from,
.hearth-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

@media (max-width: 768px) {
  .hearth {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    max-height: 64vh;
    padding: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hearth-enter-active,
  .hearth-leave-active,
  .close,
  .ghost,
  .recipe {
    transition: none;
  }

  .bar-fill {
    will-change: auto;
  }
}
</style>
