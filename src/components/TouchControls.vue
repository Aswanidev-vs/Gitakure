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

.touch-controls.disabled {
  opacity: 0.35;
  pointer-events: none;
}

.touch-controls.disabled .joystick,
.touch-controls.disabled .touch-btn {
  pointer-events: none;
}

.joystick {
  position: absolute;
  left: max(18px, env(safe-area-inset-left));
  bottom: max(22px, env(safe-area-inset-bottom));
  width: 132px;
  height: 132px;
  border-radius: 50%;
  border: 1px solid rgba(246, 232, 208, 0.26);
  background: rgba(24, 19, 14, 0.42);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.18);
  pointer-events: auto;
  touch-action: none;
}

.joystick-ring {
  position: absolute;
  inset: 22px;
  border-radius: 50%;
  border: 1px solid rgba(246, 232, 208, 0.16);
}

.joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  margin: -26px 0 0 -26px;
  border-radius: 50%;
  background: rgba(214, 146, 62, 0.78);
  border: 1px solid rgba(255, 240, 214, 0.55);
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.35);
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
  border-radius: 50%;
  border: 1px solid rgba(246, 232, 208, 0.3);
  background: rgba(24, 19, 14, 0.5);
  color: #f6e8d0;
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  pointer-events: auto;
  touch-action: none;
}

.touch-btn.primary {
  grid-column: span 2;
  width: 100%;
  height: 54px;
  border-radius: 999px;
  background: rgba(214, 146, 62, 0.86);
  border-color: rgba(255, 240, 214, 0.5);
  color: #241a10;
}

.touch-btn.on {
  background: rgba(93, 127, 103, 0.85);
  border-color: rgba(210, 228, 214, 0.55);
  color: #f2f7ef;
}

.touch-btn:active {
  transform: scale(0.96);
}
</style>
