<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  timeOfDay: number;
  day: number;
  season: string;
  weather: string;
  fps: number;
  showTime: boolean;
  showFps: boolean;
  paused?: boolean;
}>()

const emit = defineEmits<{
  openSettings: [];
}>()

const formattedTime = computed(() => {
  const totalMinutes = Math.floor(props.timeOfDay * 24 * 60)
  let hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  const ampm = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12
  if (hours === 0) hours = 12
  return `${hours}:${minutes < 10 ? `0${minutes}` : minutes} ${ampm}`
})

const isDay = computed(() => props.timeOfDay >= 0.25 && props.timeOfDay < 0.7)
const isDusk = computed(() => props.timeOfDay >= 0.7 && props.timeOfDay < 0.82)

// One token carries the hour: the chrome belongs to the same clock as the sky.
const accent = computed(() => {
  if (isDay.value) return '#e8c68a'
  if (isDusk.value) return '#d6923e'
  return '#9fb3c8'
})

const seasonLabel = computed(() => props.season.charAt(0).toUpperCase() + props.season.slice(1))

const weatherLabel = computed(() => {
  const w = props.weather
  if (w === 'clear') return 'Clear'
  if (w === 'lightRain') return 'Light rain'
  if (w === 'heavyRain') return 'Rain'
  if (w === 'mist') return 'Mist'
  return 'Cloud'
})
</script>

<template>
  <div class="hud" :style="{ '--hud-accent': accent }">
    <div class="chip clock">
      <svg v-if="isDay" class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" />
        </g>
      </svg>
      <svg v-else-if="isDusk" class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 17h18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        <path d="M6.5 17a5.5 5.5 0 0 1 11 0" fill="currentColor" opacity="0.85" />
      </svg>
      <svg v-else class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 14.5A8 8 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="currentColor" />
      </svg>
      <span v-if="showTime" class="clock-time">{{ formattedTime }}</span>
      <span class="clock-meta">{{ weatherLabel }} · {{ seasonLabel }} · Day {{ day }}</span>
      <span v-if="showFps" class="clock-fps">{{ Math.round(fps) }} fps</span>
    </div>

    <div v-if="paused" class="chip paused" role="status">
      <span class="paused-mark" aria-hidden="true"></span>
      <span>Paused</span>
      <span class="paused-hint">P to resume</span>
    </div>

    <button class="chip menu" type="button" title="Menu (Esc)" @click="emit('openSettings')">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 8h16M4 13h16M4 18h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      </svg>
      <span>Menu</span>
    </button>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 50;
  pointer-events: none;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  color: #f8edda;
  user-select: none;
}

/* Warm backing at 0.62 with a hairline reads the same over a bright sky as the
   old blurred glass did, without the per-frame compositor cost of six
   backdrop-filter regions over a canvas that changes every frame. */
.chip {
  position: absolute;
  background: rgba(28, 22, 17, 0.62);
  border: 1px solid rgba(246, 232, 208, 0.22);
  border-radius: 999px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
}

.clock {
  top: 18px;
  right: 20px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 15px;
  color: var(--hud-accent);
  transition: color 240ms ease;
}

.glyph {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
}

.clock-time {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.2px;
  color: #f8edda;
}

.clock-meta {
  font-size: 11px;
  color: rgba(248, 237, 218, 0.72);
  white-space: nowrap;
}

.clock-fps {
  font-size: 11px;
  color: rgba(248, 237, 218, 0.5);
  font-variant-numeric: tabular-nums;
}

.paused {
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: #f4e7d2;
}

.paused-mark {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--hud-accent, #d6923e);
}

.paused-hint {
  font-size: 11px;
  color: rgba(248, 237, 218, 0.55);
}

.menu {
  right: 20px;
  bottom: 18px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 14px;
  color: #f4e7d2;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  pointer-events: auto;
  transition: background-color 160ms ease, color 160ms ease;
}

.menu svg {
  width: 15px;
  height: 15px;
}

.menu:hover {
  background: rgba(44, 34, 26, 0.86);
  color: #fff6e6;
}

.menu:focus-visible {
  outline: 2px solid var(--hud-accent);
  outline-offset: 2px;
}

@media (max-width: 768px) {
  .clock { top: 12px; right: 12px; padding: 6px 12px; }
  .clock-meta { display: none; }
  .paused { top: 12px; padding: 6px 12px; }
  .paused-hint { display: none; }
  .menu { right: 12px; bottom: 12px; padding: 10px; }
  .menu span { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .clock,
  .menu {
    transition: none;
  }
}
</style>
