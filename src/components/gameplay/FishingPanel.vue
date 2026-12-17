<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { gameBridge } from '@/game/core/GameBridge'
import type { FishingUiState } from '@/game/gameplay/fishing/FishingSystem'

// Fishing panel: the Leaf over the live river.
//
// It subscribes to the runtime's playState itself and sends every command
// through the bridge as `fishing.<command>`, so it can be mounted anywhere
// without wiring props or emitting through parents. Four bands in order —
// header, status, readout plate, list — and one footer action bar.

const IDLE: FishingUiState = {
  open: false,
  phase: 'idle',
  nibble: false,
  tension: 0,
  progress: 0,
  fishState: null,
  charge: 0.55,
  reach: 0,
  aimWater: 'land',
  aimDepth: 0,
  aim: 0,
  floatDepth: null,
  result: null,
  caughtCount: 0,
  hasRod: false,
  hint: '',
  log: [],
}

const fishing = ref<FishingUiState>(IDLE)
let unsubscribe: (() => void) | null = null

function sliceOf(modules: Record<string, unknown> | undefined): FishingUiState | null {
  const slice = modules?.fishing
  if (!slice || typeof slice !== 'object') return null
  const candidate = slice as Partial<FishingUiState>
  if (typeof candidate.phase !== 'string' || typeof candidate.open !== 'boolean') return null
  return slice as FishingUiState
}

onMounted(() => {
  unsubscribe = gameBridge.on('playState', (event) => {
    const next = sliceOf(event.state.modules)
    if (next) fishing.value = next
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
  endPress()
})

function send(command: string, payload?: Record<string, unknown>): void {
  gameBridge.emit({ type: 'playAction', action: `fishing.${command}`, payload })
}

const phase = computed(() => fishing.value.phase)
const settled = computed(
  () => phase.value === 'idle' || phase.value === 'caught' || phase.value === 'escaped' || phase.value === 'snapped',
)
const lineOut = computed(
  () => phase.value === 'casting' || phase.value === 'waiting' || phase.value === 'bite' || phase.value === 'reeling',
)

const statusWord = computed(() => {
  switch (phase.value) {
    case 'winding':
      return 'Winding'
    case 'casting':
      return 'Casting'
    case 'waiting':
      return fishing.value.nibble ? 'Nibble' : 'Waiting'
    case 'bite':
      return 'Bite'
    case 'reeling':
      return 'Fighting'
    case 'caught':
      return 'Landed'
    case 'escaped':
      return 'Lost'
    case 'snapped':
      return 'Snapped'
    default:
      return 'Ready'
  }
})
const statusLine = computed(() => fishing.value.result ?? fishing.value.hint)

const tensionPct = computed(() => Math.round(fishing.value.tension * 100))
const progressPct = computed(() => Math.round(fishing.value.progress * 100))
const chargePct = computed(() => Math.round(fishing.value.charge * 100))
const reachMetres = computed(() => `${fishing.value.reach.toFixed(1)} m`)

// The plate holds the one live figure: the line while it is being fought, the
// wind-up while the rod is drawn back, and otherwise the water the cast is in.
const plate = computed<{ figure: string; label: string }>(() => {
  if (phase.value === 'reeling') return { figure: `${tensionPct.value}%`, label: 'line tension' }
  if (phase.value === 'winding') return { figure: `${chargePct.value}%`, label: 'cast wind' }
  const depth = fishing.value.floatDepth
  if (depth !== null && (phase.value === 'waiting' || phase.value === 'bite')) {
    return { figure: `${depth.toFixed(1)} m`, label: 'under the float' }
  }
  return { figure: reachMetres.value, label: 'the cast reaches' }
})

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
const aimReading = computed(() => {
  const word = COMPASS[Math.round(fishing.value.aim / 45) % 8] ?? 'north'
  const state = fishing.value.aimWater
  return state === 'land'
    ? `${word} · dry bank`
    : `${word} · ${state}, ${fishing.value.aimDepth.toFixed(1)} m`
})
const aimLocked = computed(() => !settled.value)
const aimDetail = computed(() =>
  aimLocked.value && phase.value !== 'winding' ? 'the line is out' : aimReading.value,
)
const fishWord = computed(() => fishing.value.fishState ?? 'sulking')

type PressKind = 'cast' | 'reel' | 'strike' | null
const pressKind = computed<PressKind>(() => {
  switch (phase.value) {
    case 'reeling':
      return 'reel'
    case 'winding':
      return 'cast'
    case 'bite':
      return 'strike'
    case 'idle':
    case 'caught':
    case 'escaped':
    case 'snapped':
      return fishing.value.hasRod ? 'cast' : null
    default:
      return null
  }
})

const primaryLabel = computed(() => {
  switch (pressKind.value) {
    case 'cast':
      return phase.value === 'winding' ? 'Let go to cast' : 'Cast'
    case 'reel':
      return 'Hold to reel'
    case 'strike':
      return 'Strike'
    default:
      return null
  }
})

// When there is nothing to press, the footer says so in a sentence.
const footNote = computed(() => {
  if (!fishing.value.hasRod) return 'You need a rod to cast.'
  if (phase.value === 'waiting') return 'Nothing to do but watch the float.'
  if (phase.value === 'casting') return 'The line is in the air.'
  return 'Nothing to do here just now.'
})

const quietLabel = computed(() => {
  if (!fishing.value.hasRod) return null
  if (phase.value === 'winding') return null
  return lineOut.value ? 'Reel in' : 'Turn'
})

function runQuiet(): void {
  if (lineOut.value) {
    send('reset')
    return
  }
  turnForward()
}

function turnForward(): void {
  if (aimLocked.value) return
  send('turn', { dir: 1 })
}

function turnBack(): void {
  if (aimLocked.value) return
  send('turn', { dir: -1 })
}

// Press-and-hold has to survive the pointer drifting off the button, and a
// keyboard hold arrives as a keydown with repeats, so both go through one
// window listener and one held kind.
const pressing = ref(false)
let heldKind: PressKind = null
let detach: (() => void) | null = null

function endPress(): void {
  if (!heldKind) return
  const kind = heldKind
  heldKind = null
  pressing.value = false
  send(kind === 'cast' ? 'wind-release' : 'reel-stop')
  detach?.()
}

function startPress(): void {
  const kind = pressKind.value
  if (!kind || heldKind) return
  if (kind === 'strike') {
    send('strike')
    return
  }
  heldKind = kind
  pressing.value = true
  send(kind === 'cast' ? 'wind-start' : 'reel-start')
  detach = () => {
    window.removeEventListener('pointerup', endPress)
    window.removeEventListener('pointercancel', endPress)
  }
  window.addEventListener('pointerup', endPress)
  window.addEventListener('pointercancel', endPress)
}

function onPrimaryDown(event: PointerEvent): void {
  event.preventDefault()
  startPress()
}

function onPrimaryKey(event: KeyboardEvent, down: boolean): void {
  if (event.key !== ' ' && event.key !== 'Enter') return
  event.preventDefault()
  if (!down) {
    endPress()
    return
  }
  if (event.repeat) return
  startPress()
}
</script>

<template>
  <aside v-if="fishing.open" class="leaf" role="dialog" aria-label="Fishing">
    <header class="leaf-head">
      <h2 class="title">Fishing</h2>
      <button type="button" class="close" @click="send('close')">Close</button>
    </header>

    <p class="status">
      <span class="status-word">{{ statusWord }}</span>
      <span class="status-sep" aria-hidden="true">·</span>
      <span class="status-hint"><span class="status-text">{{ statusLine }}</span></span>
    </p>

    <div class="plate">
      <span class="plate-figure">{{ plate.figure }}</span>
      <span class="plate-label">{{ plate.label }}</span>
    </div>

    <ul class="rows">
      <template v-if="phase === 'reeling'">
        <li class="row row-fish" :data-fish="fishWord">
          <span class="row-name">Fish</span>
          <span class="row-detail">{{ fishWord }}</span>
        </li>
        <li class="row">
          <span class="row-name">Line in</span>
          <span class="row-figure">{{ progressPct }}%</span>
        </li>
      </template>
      <li v-else>
        <button
          type="button"
          class="row row-action"
          :aria-disabled="aimLocked ? 'true' : undefined"
          @click="turnForward"
          @keydown.left.prevent="turnBack"
        >
          <span class="row-name">{{ aimLocked ? '— Aim' : 'Aim' }}</span>
          <span class="row-detail">{{ aimDetail }}</span>
        </button>
      </li>

      <li v-for="row in fishing.log" :key="row.id" class="row">
        <span class="row-name">{{ row.name }}</span>
        <span class="row-detail">{{ row.count }} landed · best {{ row.best.toFixed(2) }} kg</span>
      </li>
      <li v-if="fishing.log.length === 0" class="row row-empty">Nothing landed yet.</li>
    </ul>

    <footer class="leaf-foot">
      <button
        v-if="primaryLabel"
        type="button"
        class="primary"
        :aria-pressed="pressing ? 'true' : undefined"
        @pointerdown="onPrimaryDown"
        @pointerup="endPress"
        @pointercancel="endPress"
        @keydown="onPrimaryKey($event, true)"
        @keyup="onPrimaryKey($event, false)"
        @blur="endPress"
      >
        {{ primaryLabel }}
      </button>
      <p v-else class="foot-note">{{ footNote }}</p>

      <button
        v-if="quietLabel"
        type="button"
        class="quiet"
        @click="runQuiet"
        @keydown.left.prevent="turnBack"
      >
        {{ quietLabel }}
      </button>
    </footer>
  </aside>
</template>

<style scoped>
/* The Leaf: an opaque leaf of indigo cloth with a kasavu hem on the bottom
   edge. Tokens only — no local colours, no translucency, no blur. */
.leaf {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(400px, calc(100vw - 32px));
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
  /* The HUD overlay is pointer-events:none; this leaf is an actual control. */
  pointer-events: auto;
  animation: leaf-in 180ms cubic-bezier(0.2, 0, 0, 1);
}

/* The laterite underrule of the hem, directly above the 2px brass. */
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

/* Band 1 — header. */
.leaf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  padding: 2px 8px 2px 16px;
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
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.close:hover {
  border-color: var(--parchment-border);
}

/* Band 2 — status row. */
.status {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  padding: 0 16px 12px;
  min-height: 20px;
  font-size: 12px;
  line-height: 1.35;
}

.status-word {
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--n-400);
}

.status-sep {
  color: var(--n-400);
}

.status-hint {
  flex: 1 1 60%;
  font-weight: 400;
  color: var(--n-400);
}

/* The hint is one sentence and no more than two lines; the clamp sits on an
   inner span so the row keeps its baseline on the state word. */
.status-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

/* Band 3 — the readout plate: the one rich moment on the leaf. */
.plate {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-height: 64px;
  margin: 0 16px;
  padding: 16px 16px 16px 13px;
  background: var(--n-600);
  border-left: 3px solid var(--accent-secondary);
  border-radius: 4px;
}

.plate-figure {
  font-size: 28px;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.plate-label {
  font-size: 14px;
  font-weight: 400;
  color: var(--n-200);
}

/* Band 4 — the list: the only scrollable region. */
.rows {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  max-height: 264px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  margin: 0;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 14px;
  text-align: left;
}

.rows > li + li .row,
.rows > li + li.row {
  border-top: 1px solid var(--n-600);
}

.row-name {
  flex: none;
  font-weight: 500;
  color: var(--n-50);
}

.row-detail {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

.row-figure {
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.row-action {
  width: 100%;
  min-height: 44px;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.row-action:hover {
  background: var(--n-600);
}

.row-action[aria-disabled='true'] {
  cursor: default;
}

.row-action[aria-disabled='true'] .row-name {
  color: var(--n-400);
}

.row-action[aria-disabled='true']:hover {
  background: transparent;
}

/* The fish names its own state; the thread is laterite only while it pulls. */
.row-fish {
  position: relative;
}

.row-fish::before {
  content: '';
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 0;
  width: 3px;
  background: var(--parchment-border);
}

.row-fish[data-fish='running']::before {
  background: var(--accent-secondary);
}

.row-fish[data-fish='running'] .row-detail {
  color: var(--n-200);
}

.row-empty {
  min-height: 44px;
  font-size: 12px;
  font-weight: 400;
  color: var(--n-400);
}

/* Footer action bar: at most one primary and one quiet action. */
.leaf-foot {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-height: 48px;
  margin-top: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--n-600);
}

.foot-note {
  flex: 1 1 0;
  align-self: center;
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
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
  transition: border-color 120ms cubic-bezier(0.2, 0, 0, 1);
}

.primary {
  border: 0;
  border-bottom: 2px solid var(--gk-hem);
  background: var(--parchment);
  color: var(--ink);
  touch-action: none;
}

.quiet {
  border: 1px solid var(--parchment-border);
  background: transparent;
  color: var(--n-50);
}

.quiet:hover {
  border-color: var(--n-50);
}

.close:focus-visible,
.row-action:focus-visible,
.primary:focus-visible,
.quiet:focus-visible {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

@keyframes leaf-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .leaf {
    left: 12px;
    bottom: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .leaf {
    animation: none;
  }

  .close,
  .row-action,
  .primary,
  .quiet {
    transition: none;
  }
}
</style>
