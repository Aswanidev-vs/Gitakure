<script setup lang="ts">
import { computed, ref } from 'vue';
import { clampStick, stickToMove, type StickMove, type StickVector } from '@/utils/virtualStick';

const props = defineProps<{ disabled?: boolean }>();

const emit = defineEmits<{
  move: [move: StickMove];
  jump: [];
  interact: [];
  map: [];
  combat: [code: string];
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
      <button class="touch-btn" type="button" @pointerdown.prevent="emit('combat', 'KeyR')">
        Strike
      </button>
      <button class="touch-btn" type="button" @pointerdown.prevent="emit('combat', 'KeyX')">
        Parry
      </button>
      <button class="touch-btn" type="button" @pointerdown.prevent="emit('combat', 'KeyZ')">
        Pulse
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

.touch-controls.disabled .joystick {
  pointer-events: none;
  background: rgba(24, 17, 13, 0.42);
  border-color: rgba(255, 226, 178, 0.12);
  box-shadow: none;
}

.touch-controls.disabled .joystick-ring {
  border-color: rgba(255, 226, 178, 0.1);
}

.touch-controls.disabled .joystick-knob {
  background: rgba(255, 240, 214, 0.24);
  border-color: rgba(255, 226, 178, 0.2);
  box-shadow: none;
}

.touch-controls.disabled .touch-btn {
  pointer-events: none;
  background: rgba(24, 17, 13, 0.42);
  border-color: rgba(255, 226, 178, 0.12);
  color: rgba(255, 243, 220, 0.5);
  text-shadow: none;
  box-shadow: none;
}

.touch-controls.disabled .touch-btn.primary {
  background: rgba(206, 186, 150, 0.55);
  border-color: transparent;
  color: rgba(47, 33, 23, 0.72);
}

/* Warm lantern-glass stick with a ceramic knob. */
.joystick {
  position: absolute;
  left: max(18px, env(safe-area-inset-left));
  bottom: max(22px, env(safe-area-inset-bottom));
  width: 132px;
  height: 132px;
  border: 1px solid var(--hud-border-strong, rgba(255, 226, 178, 0.32));
  border-radius: 50%;
  background: radial-gradient(circle at 50% 42%, rgba(46, 32, 22, 0.5) 0%, rgba(24, 17, 13, 0.68) 100%);
  -webkit-backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.35), inset 0 1px 0 rgba(255, 240, 214, 0.12);
  pointer-events: auto;
  touch-action: none;
}

.joystick-ring {
  position: absolute;
  inset: 17px;
  border: 1px solid rgba(255, 226, 178, 0.2);
  border-radius: 50%;
}

.joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  margin: -26px 0 0 -26px;
  border: 2px solid rgba(255, 244, 222, 0.62);
  border-radius: 50%;
  background: radial-gradient(circle at 36% 30%, #fdecc9 0%, #ecc58d 42%, #c18a4f 100%);
  box-shadow: 0 6px 14px rgba(10, 7, 4, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.55);
  will-change: transform;
}

.actions {
  position: absolute;
  right: max(18px, env(safe-area-inset-right));
  bottom: max(22px, env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: repeat(2, 60px);
  gap: 8px;
  justify-items: center;
  pointer-events: none;
}

.touch-btn {
  width: 58px;
  height: 58px;
  border: 1px solid var(--hud-border-strong, rgba(255, 226, 178, 0.32));
  border-radius: 50%;
  background: radial-gradient(circle at 50% 35%, rgba(48, 34, 24, 0.62) 0%, rgba(24, 17, 13, 0.7) 100%);
  -webkit-backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  backdrop-filter: var(--hud-blur, blur(12px) saturate(1.12));
  color: var(--hud-cream, #fff3dc);
  font-family: var(--font-body);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
  box-shadow: 0 6px 16px rgba(10, 7, 4, 0.32), inset 0 1px 0 rgba(255, 240, 214, 0.1);
  pointer-events: auto;
  touch-action: none;
  transition: background-color var(--gk-motion-state) var(--gk-ease), border-color var(--gk-motion-state) var(--gk-ease);
}

.touch-btn:active {
  border-color: rgba(242, 178, 60, 0.65);
  background: rgba(242, 178, 60, 0.22);
}

/* Use is the one primary: warm parchment pill with ink text. */
.touch-btn.primary {
  grid-column: span 2;
  width: 100%;
  height: 50px;
  border: 1px solid rgba(255, 238, 205, 0.75);
  border-radius: 999px;
  background: linear-gradient(180deg, #fdf1d6 0%, #f1d59f 100%);
  color: #2f2117;
  font-size: 14px;
  font-weight: 600;
  text-shadow: none;
  box-shadow: 0 8px 20px rgba(10, 7, 4, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.6);
}

.touch-btn.primary:active {
  background: linear-gradient(180deg, #f6e4bd 0%, #e6c283 100%);
}

/* Run is a toggle: a brass-tinted field that stays readable and says its state. */
.touch-btn.on {
  border-color: rgba(242, 178, 60, 0.75);
  background: linear-gradient(180deg, rgba(242, 178, 60, 0.34) 0%, rgba(160, 104, 34, 0.36) 100%);
  color: #fff6e2;
  box-shadow: 0 6px 16px rgba(10, 7, 4, 0.32), inset 0 0 0 1px rgba(247, 212, 138, 0.35);
}

.touch-btn.on:active {
  background: rgba(242, 178, 60, 0.44);
}

.touch-btn:last-child {
  grid-column: span 2;
  width: 100%;
  height: 44px;
  border-radius: 999px;
  font-size: 12.5px;
}
</style>
