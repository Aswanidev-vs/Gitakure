<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { gameBridge } from '@/game/core/GameBridge'
import type { FishingUiState } from '@/game/gameplay/fishing/FishingSystem'

// Fishing panel: a bottom-left field-note card over the live river.
//
// It subscribes to the runtime's playState itself and sends every command
// through the bridge as `fishing.<command>`, so it can be mounted anywhere
// without wiring props or emitting through parents.

const IDLE: FishingUiState = {
  open: false,
  phase: 'idle',
  tension: 0,
  progress: 0,
  bite: false,
  result: null,
  caughtCount: 0,
  hasRod: false,
  hint: 'Stand at the bank and cast. The river runs slow here.',
}

const fishing = ref<FishingUiState>(IDLE)
const holding = ref(false)
let unsubscribe: (() => void) | null = null
let releaseHold: (() => void) | null = null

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
  releaseHold?.()
})

function send(command: string): void {
  gameBridge.emit({ type: 'playAction', action: `fishing.${command}` })
}

function hold(reeling: boolean): void {
  if (holding.value === reeling) return
  holding.value = reeling
  send(reeling ? 'reel-start' : 'reel-stop')
}

// A pointer can leave the button or the window mid-fight, so the release is
// watched on the window rather than on the button's own leave.
function startHold(event: PointerEvent): void {
  event.preventDefault()
  hold(true)
  if (releaseHold) return
  releaseHold = () => {
    hold(false)
    window.removeEventListener('pointerup', releaseHold!)
    window.removeEventListener('pointercancel', releaseHold!)
    releaseHold = null
  }
  window.addEventListener('pointerup', releaseHold)
  window.addEventListener('pointercancel', releaseHold)
}

function stopHold(): void {
  releaseHold?.()
  hold(false)
}

const phase = computed(() => fishing.value.phase)
const lineIsOut = computed(
  () => phase.value === 'casting' || phase.value === 'waiting' || phase.value === 'bite' || phase.value === 'reeling',
)
const canCast = computed(
  () =>
    fishing.value.hasRod &&
    (phase.value === 'idle' ||
      phase.value === 'caught' ||
      phase.value === 'escaped' ||
      phase.value === 'snapped'),
)
const castLabel = computed(() => (fishing.value.result ? 'Cast again' : 'Cast the line'))
const settled = computed(
  () => phase.value === 'caught' || phase.value === 'escaped' || phase.value === 'snapped',
)
const tone = computed(() => {
  if (phase.value === 'caught') return 'good'
  if (phase.value === 'escaped' || phase.value === 'snapped') return 'bad'
  return 'calm'
})
const statusLabel = computed(() => {
  switch (phase.value) {
    case 'casting':
      return 'Casting'
    case 'waiting':
      return 'Waiting'
    case 'bite':
      return 'Strike'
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
const tensionPct = computed(() => Math.round(fishing.value.tension * 100))
const progressPct = computed(() => Math.round(fishing.value.progress * 100))
const tensionWord = computed(() => {
  const tension = fishing.value.tension
  if (tension > 0.95) return 'about to part'
  if (tension > 0.75) return 'tight'
  if (tension > 0.35) return 'drawing in'
  return 'slack'
})
const tensionScale = computed(() => `scaleX(${fishing.value.tension})`)
const progressScale = computed(() => `scaleX(${fishing.value.progress})`)
</script>

<template>
  <aside v-if="fishing.open" class="fishing" role="dialog" aria-label="Fishing" :data-tone="tone">
    <header class="head">
      <h2 class="title">Fishing</h2>
      <button type="button" class="ghost close" @click="send('close')">Close</button>
    </header>

    <p class="status">{{ statusLabel }}</p>
    <p class="hint">{{ fishing.hint }}</p>

    <p v-if="!fishing.hasRod" class="missing">
      The bamboo rod comes with the kit. Without it there is nothing to cast.
    </p>

    <div v-if="phase === 'reeling'" class="reel">
      <div class="meter-row">
        <span class="meter-label">Tension</span>
        <span class="figure">{{ tensionPct }}% · {{ tensionWord }}</span>
      </div>
      <div
        class="meter"
        role="progressbar"
        aria-label="Line tension"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="tensionPct"
      >
        <span class="fill fill-tension" :class="{ tight: fishing.tension > 0.75 }" :style="{ transform: tensionScale }"></span>
        <span class="limit" aria-hidden="true"></span>
      </div>

      <div class="meter-row">
        <span class="meter-label">Reeled in</span>
        <span class="figure">{{ progressPct }}%</span>
      </div>
      <div
        class="meter"
        role="progressbar"
        aria-label="Reel progress"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progressPct"
      >
        <span class="fill fill-progress" :style="{ transform: progressScale }"></span>
      </div>

      <button
        type="button"
        class="primary hold"
        :aria-pressed="holding"
        @pointerdown="startHold"
        @keydown.space.prevent="hold(true)"
        @keyup.space.prevent="stopHold"
        @keydown.enter.prevent="hold(true)"
        @keyup.enter.prevent="stopHold"
        @blur="stopHold"
      >
        Hold to reel
      </button>
    </div>

    <p v-else-if="settled && fishing.result" class="result">{{ fishing.result }}</p>

    <div v-if="phase !== 'reeling'" class="actions">
      <button v-if="phase === 'bite'" type="button" class="primary" @click="send('strike')">Strike</button>
      <button v-else-if="canCast" type="button" class="primary" @click="send('begin')">{{ castLabel }}</button>
      <button v-if="lineIsOut" type="button" class="ghost" @click="send('reset')">Reel in</button>
    </div>

    <footer class="foot">
      <span>Fish landed</span>
      <span class="figure">{{ fishing.caughtCount }}</span>
    </footer>
  </aside>
</template>

<style scoped>
.fishing {
  position: absolute;
  left: 20px;
  bottom: 20px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, calc(100% - 40px));
  padding: 16px;
  background: rgba(28, 22, 17, 0.92);
  border: 1px solid #dfcfb8;
  border-radius: 6px;
  color: #f6eee2;
  font-family: 'Zen Kaku Gothic New', 'Noto Sans', system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.45;
  user-select: none;
  /* The HUD overlay is pointer-events:none; this card is an actual control. */
  pointer-events: auto;
  animation: panel-in 180ms ease-out;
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
}

.status {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(246, 238, 226, 0.7);
}

.fishing[data-tone='good'] .status {
  color: #93bfa0;
}

.fishing[data-tone='bad'] .status {
  color: #d99a89;
}

.hint,
.result,
.missing {
  margin: 0;
}

.hint {
  color: rgba(246, 238, 226, 0.78);
}

.result {
  color: rgba(246, 238, 226, 0.92);
}

.fishing[data-tone='good'] .result {
  color: #a8ceb3;
}

.fishing[data-tone='bad'] .result {
  color: #dda694;
}

.missing {
  padding: 8px 12px;
  border: 1px solid rgba(223, 207, 184, 0.4);
  border-radius: 6px;
  background: rgba(246, 238, 226, 0.06);
  color: rgba(246, 238, 226, 0.85);
  font-size: 13px;
}

.reel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.meter-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: rgba(246, 238, 226, 0.75);
}

.meter-label {
  font-weight: 500;
  letter-spacing: 0.02em;
}

.figure {
  font-variant-numeric: tabular-nums;
}

.meter {
  position: relative;
  height: 8px;
  border-radius: 4px;
  background: rgba(246, 238, 226, 0.12);
  overflow: hidden;
}

.fill {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  border-radius: 4px;
}

.fill-tension {
  background: #d6923e;
}

.fill-tension.tight {
  background: #b75e4b;
}

.fill-progress {
  background: #5d7f67;
}

/* The snap threshold, so a tight line reads as a place on the bar, not a mood. */
.limit {
  position: absolute;
  top: -2px;
  bottom: -2px;
  left: 95%;
  width: 1px;
  background: rgba(246, 238, 226, 0.55);
}

.actions {
  display: flex;
  gap: 8px;
}

.primary,
.ghost {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 6px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.primary {
  flex: 1;
  border: 1px solid #d6923e;
  background: #d6923e;
  color: #1b211d;
}

.primary:hover {
  background: #e0a355;
}

.primary:active {
  background: #c78534;
}

.ghost {
  border: 1px solid rgba(246, 238, 226, 0.35);
  background: transparent;
  color: #f6eee2;
}

.ghost:hover {
  border-color: rgba(246, 238, 226, 0.6);
}

.close {
  padding: 0 14px;
}

.hold {
  width: 100%;
  margin-top: 4px;
  touch-action: none;
}

.primary:focus-visible,
.ghost:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(223, 207, 184, 0.35);
  font-size: 12px;
  color: rgba(246, 238, 226, 0.75);
}

@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 520px) {
  .fishing {
    left: 12px;
    right: 12px;
    bottom: 12px;
    width: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fishing {
    animation: none;
  }
}
</style>
