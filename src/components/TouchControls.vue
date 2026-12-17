<script setup lang="ts">
import { computed, ref } from 'vue';
import { clampStick, stickToMove, type StickMove, type StickVector } from '@/utils/virtualStick';

const props = defineProps<{ disabled?: boolean }>();

const emit = defineEmits<{
  move: [move: StickMove];
  jump: [];
  interact: [];
  map: [];
}>();

const REST: StickVector = { x: 0, y: 0, magnitude: 0, offsetX: 0, offsetY: 0 };
const base = ref<HTMLDivElement | null>(null);
const stick = ref<StickVector>({ ...REST });
const runToggle = ref(false);
const dragging = ref(false);
let pointerId = -1;

const knobStyle = computed(() => ({
  transform: `translate(${stick.value.x * 38}px, ${stick.value.y * 38}px)`,
}));

function publish(): void {
  emit('move', stickToMove(stick.value, runToggle.value));
}

function readPointer(e: PointerEvent): void {
  const el = base.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const radius = rect.width * 0.34;
  const clamped = clampStick(
    e.clientX - (rect.left + rect.width / 2),
    e.clientY - (rect.top + rect.height / 2),
    radius,
  );
  stick.value = clamped;
  publish();
}

function onDown(e: PointerEvent): void {
  if (props.disabled) return;
  e.preventDefault();
  dragging.value = true;
  pointerId = e.pointerId;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  readPointer(e);
}

function onMove(e: PointerEvent): void {
  if (!dragging.value || e.pointerId !== pointerId) return;
  readPointer(e);
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== pointerId && pointerId !== -1) return;
  dragging.value = false;
  pointerId = -1;
  stick.value = { ...REST };
  publish();
}

function toggleRun(): void {
  runToggle.value = !runToggle.value;
  publish();
}
</script>

<template>
  <div class="touch-controls" :class="{ disabled }" aria-hidden="false">
    <div
      ref="base"
      class="joystick"
      role="group"
      aria-label="Movement stick"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <span class="joystick-ring" aria-hidden="true"></span>
      <span class="joystick-knob" :style="knobStyle" aria-hidden="true"></span>
    </div>

    <div class="actions" role="group" aria-label="Actions">
      <button class="touch-btn primary" type="button" @pointerdown.prevent="emit('interact')">
        Use
      </button>
      <button class="touch-btn" type="button" @pointerdown.prevent="emit('jump')">
        Jump
      </button>
      <button
        class="touch-btn"
        :class="{ on: runToggle }"
        type="button"
        :aria-pressed="runToggle"
        @pointerdown.prevent="toggleRun"
      >
        Run
      </button>
      <button class="touch-btn" type="button" @pointerdown.prevent="emit('map')">
        Map
      </button>
    </div>
  </div>
</template>

<style scoped>
.touch-controls {
  position: absolute;
  inset: 0;
  z-index: 45;
  pointer-events: none;
  display: none;
  user-select: none;
  -webkit-user-select: none;
}

/* Coarse pointers only: a mouse and keyboard never see this layer. */
@media (pointer: coarse) {
  .touch-controls {
    display: block;
  }
}

/* A disabled layer keeps the boundary and stops taking pointers; the state is
   never carried by opacity alone. */
.touch-controls.disabled {
  pointer-events: none;
}

.touch-controls.disabled .joystick,
.touch-controls.disabled .touch-btn {
  pointer-events: none;
  background: var(--n-800);
  border-color: var(--n-600);
  color: var(--n-400);
}

.touch-controls.disabled .joystick-knob {
  background: var(--n-600);
  border-color: var(--n-600);
}

/* Stick field: a cloth pad, not a circle. */
.joystick {
  position: absolute;
  left: max(18px, env(safe-area-inset-left));
  bottom: max(22px, env(safe-area-inset-bottom));
  width: 132px;
  height: 132px;
  border: 1px solid var(--parchment-border);
  border-radius: 6px;
  background: var(--n-800);
  pointer-events: auto;
  touch-action: none;
}

.joystick-ring {
  position: absolute;
  inset: 22px;
  border: 1px solid var(--n-600);
  border-radius: 4px;
}

.joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  margin: -26px 0 0 -26px;
  border: 1px solid var(--n-200);
  border-radius: 4px;
  background: var(--n-600);
  will-change: transform;
}

.actions {
  position: absolute;
  right: max(18px, env(safe-area-inset-right));
  bottom: max(22px, env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: repeat(2, 64px);
  gap: 10px;
  pointer-events: none;
}

.touch-btn {
  width: 64px;
  height: 64px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: var(--n-800);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  pointer-events: auto;
  touch-action: none;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.touch-btn:active {
  background: var(--n-600);
}

/* Use is the row's one primary: cloth white with its own brass hem. */
.touch-btn.primary {
  grid-column: span 2;
  width: 100%;
  height: 54px;
  border: none;
  border-bottom: 2px solid var(--gk-hem);
  background: var(--parchment);
  color: var(--ink);
  font-size: 14px;
}

.touch-btn.primary:active {
  background: var(--n-100);
}

/* Run is a toggle: a field step plus a brass thread, and the label says which. */
.touch-btn.on {
  border-color: var(--n-600);
  border-left: 3px solid var(--gk-hem);
  background: var(--n-600);
  color: var(--n-50);
}

.touch-btn.on:active {
  background: var(--n-600);
}
</style>
