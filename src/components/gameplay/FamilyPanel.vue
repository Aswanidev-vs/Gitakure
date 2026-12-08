<script setup lang="ts">
import { computed } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import {
  emptyFamilyUi,
  tierLabel,
  type FamilyTier,
  type FamilyUiState,
  type FamilyVillagerView,
} from '@/game/gameplay/family/FamilySystem';

// One overlay for the whole family system: who you know, who you married, who
// is growing up. Every control goes back through the bridge as a family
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

const spouseView = computed(() =>
  props.state.spouse === null
    ? null
    : (props.state.villagers.find((villager) => villager.name === props.state.spouse) ?? null),
);

const spousePoints = computed(() => spouseView.value?.points ?? 0);

/** Villagers you can still ask, so a married house does not offer rings. */
const suitors = computed(() => props.state.villagers.filter((villager) => villager.name !== props.state.spouse));

const tierText = (tier: FamilyTier): string => tierLabel(tier);

function blockedReason(villager: FamilyVillagerView): string | null {
  const unmarried = props.state.spouse === null;
  const close = villager.tier === 'close' || villager.tier === 'partner';
  if (unmarried && !villager.canPropose && close) {
    return props.state.hasRing ? 'Not ready to answer that.' : 'A ring would be needed.';
  }
  if (props.state.spouse === villager.name && !villager.canChild) {
    return 'More days like these first.';
  }
  return null;
}

const childRow = (name: string): void => send('play', { name });
</script>

<template>
  <aside v-if="open" class="hearth" role="dialog" aria-label="Family and neighbours">
    <header class="hearth-head">
      <div>
        <p class="kicker">The hearth</p>
        <h2>Family and neighbours</h2>
      </div>
      <button class="close" type="button" @click="send('close')">Close</button>
    </header>

    <p v-if="state.line" class="line" role="status" aria-live="polite">{{ state.line }}</p>

    <section class="block">
      <h3>Family</h3>
      <ul class="tree">
        <li class="tree-root">You</li>
        <li v-if="state.spouse" class="tree-branch">
          <div class="tree-person">
            <span class="tree-name">{{ state.spouse }}</span>
            <span class="tree-meta">
              {{ spouseView ? tierText(spouseView.tier) : 'Married' }}
              <span class="dots" aria-hidden="true">·</span>
              <span class="num">{{ spousePoints }}</span><span class="unit"> pts</span>
            </span>
            <span class="tag">Married</span>
          </div>
          <ul v-if="state.children.length" class="tree-children">
            <li v-for="child in state.children" :key="child.name" class="tree-child">
              <div class="tree-person">
                <span class="tree-name">{{ child.name }}</span>
                <span class="tree-meta">
                  <span class="num">{{ child.ageDays }}</span>
                  <span class="unit">{{ child.ageDays === 1 ? 'day' : 'days' }}</span>
                </span>
                <button
                  class="mini"
                  type="button"
                  :aria-label="`Play with ${child.name}`"
                  @click="childRow(child.name)"
                >
                  Play
                </button>
              </div>
              <p v-if="child.milestone" class="milestone">{{ child.milestone }}</p>
              <p v-else class="milestone quiet">Still small enough to sleep through the evening.</p>
            </li>
          </ul>
          <p v-else class="empty">The house is quiet. There is room for another voice.</p>
        </li>
        <li v-else class="empty">No promises made yet. There is time.</li>
      </ul>
    </section>

    <section class="block">
      <h3>Neighbours</h3>
      <p v-if="!suitors.length" class="empty">The village is quiet today.</p>
      <ul class="people">
        <li v-for="villager in suitors" :key="villager.name" class="person">
          <div class="person-line">
            <span class="person-name">{{ villager.name }}</span>
            <span class="person-tier">{{ tierText(villager.tier) }}</span>
            <span class="person-points num">{{ villager.points }}</span>
          </div>
          <div class="person-actions">
            <button
              class="act"
              type="button"
              :aria-label="`Talk to ${villager.name}`"
              @click="send('talk', { name: villager.name })"
            >
              Talk
            </button>
            <button
              v-for="gift in state.gifts"
              :key="gift.id"
              class="act give"
              type="button"
              @click="send('gift', { name: villager.name, itemId: gift.id })"
            >
              Give {{ gift.name }}<span v-if="gift.count > 1" class="num count"> {{ gift.count }}</span>
            </button>
            <button
              v-if="villager.canPropose"
              class="act primary"
              type="button"
              :aria-label="`Offer the ring to ${villager.name}`"
              @click="send('propose', { name: villager.name })"
            >
              Offer the ring
            </button>
            <button
              v-if="villager.canChild"
              class="act leaf"
              type="button"
              :aria-label="`Welcome a child with ${villager.name}`"
              @click="send('child')"
            >
              Welcome a child
            </button>
          </div>
          <p v-if="blockedReason(villager)" class="blocked">{{ blockedReason(villager) }}</p>
        </li>
      </ul>
    </section>

    <p class="hint">{{ state.hint }}</p>
  </aside>
</template>

<style scoped>
.hearth {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 54;
  width: min(460px, calc(100vw - 40px));
  max-height: min(84vh, 700px);
  overflow-y: auto;
  padding: 20px 20px 16px;
  border: 1px solid var(--parchment-border, #dfcfb8);
  border-radius: 6px;
  background: rgba(28, 22, 17, 0.92);
  color: var(--parchment, #f6eee2);
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
  font-size: 13.5px;
  line-height: 1.5;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
}

.hearth ::selection {
  background: var(--accent-primary, #d6923e);
  color: #241a12;
}

.hearth-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(223, 207, 184, 0.28);
}

.kicker {
  margin: 0 0 4px;
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(246, 238, 226, 0.62);
}

.hearth-head h2 {
  margin: 0;
  font-family: var(--font-display, Georgia, serif);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.close {
  flex: none;
  min-width: 44px;
  min-height: 44px;
  margin: -8px -8px 0 0;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: rgba(246, 238, 226, 0.78);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: color 150ms ease, border-color 150ms ease;
}

.close:hover {
  color: #fff6e6;
  border-color: rgba(223, 207, 184, 0.42);
}

.line {
  margin: 12px 0 0;
  padding: 8px 12px;
  border-left: 2px solid var(--accent-primary, #d6923e);
  background: rgba(223, 207, 184, 0.07);
  border-radius: 0 6px 6px 0;
  font-size: 13.5px;
  line-height: 1.55;
}

.block {
  margin-top: 16px;
}

.block h3 {
  margin: 0 0 8px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(246, 238, 226, 0.6);
}

.tree,
.tree-children,
.people {
  margin: 0;
  padding: 0;
  list-style: none;
}

.tree-root {
  position: relative;
  padding: 4px 0 4px 12px;
  font-family: var(--font-display, Georgia, serif);
  font-size: 16px;
  font-weight: 600;
}

.tree-root::before {
  content: '';
  position: absolute;
  left: 0;
  top: 12px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent-primary, #d6923e);
}

.tree-branch {
  margin-left: 4px;
  padding-left: 16px;
  border-left: 1px solid rgba(223, 207, 184, 0.24);
}

.tree-children {
  margin-left: 2px;
  padding-left: 16px;
  border-left: 1px solid rgba(223, 207, 184, 0.18);
}

.tree-person {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 44px;
}

.tree-name {
  font-family: var(--font-display, Georgia, serif);
  font-size: 15px;
  font-weight: 600;
}

.tree-branch > .tree-person .tree-name {
  font-size: 16px;
}

.tree-meta {
  font-size: 12px;
  color: rgba(246, 238, 226, 0.66);
}

.tree-child {
  padding: 4px 0;
}

.milestone {
  margin: 2px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #a3c3ab;
}

.milestone.quiet {
  color: rgba(246, 238, 226, 0.5);
}

.tag {
  padding: 1px 8px;
  border: 1px solid rgba(223, 207, 184, 0.4);
  border-radius: 6px;
  font-size: 11px;
  letter-spacing: 0.04em;
  color: rgba(246, 238, 226, 0.78);
}

.dots,
.unit {
  color: rgba(246, 238, 226, 0.58);
}

/* Vue condenses the whitespace between these inline spans, so the gaps that
   separate "62" from "pts" are pinned here rather than in the markup. */
.dots {
  margin: 0 6px;
}

.unit {
  margin-left: 4px;
}

.num {
  font-variant-numeric: tabular-nums;
}

.person {
  padding: 10px 0;
  border-top: 1px solid rgba(223, 207, 184, 0.16);
}

.person:first-child {
  border-top: 0;
  padding-top: 0;
}

.person-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.person-name {
  font-family: var(--font-display, Georgia, serif);
  font-size: 15.5px;
  font-weight: 600;
}

.person-tier {
  font-size: 12px;
  color: rgba(246, 238, 226, 0.66);
}

.person-points {
  margin-left: auto;
  font-size: 12px;
  color: rgba(246, 238, 226, 0.62);
}

.person-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.act {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid rgba(223, 207, 184, 0.34);
  border-radius: 6px;
  background: transparent;
  color: var(--parchment, #f6eee2);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
}

.act:hover {
  border-color: rgba(223, 207, 184, 0.7);
  background: rgba(246, 238, 226, 0.06);
}

.act.give {
  color: rgba(246, 238, 226, 0.86);
}

.act.primary {
  border-color: var(--accent-primary, #d6923e);
  background: var(--accent-primary, #d6923e);
  color: #241a12;
  font-weight: 600;
}

.act.primary:hover {
  background: #e3a253;
  border-color: #e3a253;
}

.act.leaf {
  border-color: rgba(93, 127, 103, 0.9);
  color: #a7c7b0;
}

.act.leaf:hover {
  background: rgba(93, 127, 103, 0.28);
  border-color: var(--accent-secondary, #5d7f67);
}

.count {
  margin-left: 4px;
  color: rgba(246, 238, 226, 0.58);
}

.mini {
  min-width: 44px;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid rgba(223, 207, 184, 0.3);
  border-radius: 6px;
  background: transparent;
  color: rgba(246, 238, 226, 0.82);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.mini:hover {
  background: rgba(246, 238, 226, 0.08);
  border-color: rgba(223, 207, 184, 0.62);
}

.blocked {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: #d58a78;
}

.empty {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: rgba(246, 238, 226, 0.55);
}

.hint {
  margin: 16px 0 0;
  padding-top: 12px;
  border-top: 1px solid rgba(223, 207, 184, 0.28);
  font-size: 12.5px;
  line-height: 1.5;
  color: rgba(246, 238, 226, 0.66);
}

.act:focus-visible,
.mini:focus-visible,
.close:focus-visible {
  outline: 2px solid var(--accent-primary, #d6923e);
  outline-offset: 2px;
}

@media (max-width: 520px) {
  .hearth {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    max-height: 66vh;
    padding: 16px 16px 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .act,
  .mini,
  .close {
    transition: none;
  }
}
</style>
