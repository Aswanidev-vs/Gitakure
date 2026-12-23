<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CameraMode } from '@/types';
import type { GoalState } from '@/types/gameplay';
import type { MapMarker } from '@/game/map/mapData';
import Minimap from './Minimap.vue';

const props = defineProps<{
  timeOfDay: number;
  day: number;
  season: string;
  weather: string;
  fps: number;
  showTime: boolean;
  showFps: boolean;
  showWeather?: boolean;
  paused?: boolean;
  stamina?: number;
  maxStamina?: number;
  health?: number;
  maxHealth?: number;
  cameraMode?: CameraMode;
  mapMarkers?: readonly MapMarker[];
  goal?: GoalState | null;
  daySummary?: string | null;
}>();

const emit = defineEmits<{
  openSettings: [];
  'open-map': [];
  'open-inventory': [];
  'open-notes': [];
  'toggle-camera': [];
}>();

const showHint = ref(false);

const formattedTime = computed(() => {
  const totalMinutes = Math.floor(props.timeOfDay * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${hours < 10 ? `0${hours}` : hours}:${minutes < 10 ? `0${minutes}` : minutes}`;
});

const isDay = computed(() => props.timeOfDay >= 0.25 && props.timeOfDay < 0.7);
const isDusk = computed(() => props.timeOfDay >= 0.7 && props.timeOfDay < 0.82);

// The chip never changes colour with the hour; the period is a word, not a hue.
const periodLabel = computed(() => {
  if (props.timeOfDay >= 0.25 && props.timeOfDay < 0.45) return 'Morning';
  if (props.timeOfDay >= 0.45 && props.timeOfDay < 0.7) return 'Afternoon';
  if (isDusk.value) return 'Dusk';
  return 'Night';
});

const seasonLabel = computed(() => props.season.charAt(0).toUpperCase() + props.season.slice(1));

const weatherLabel = computed(() => {
  const w = props.weather;
  if (w === 'clear') return 'Clear sky';
  if (w === 'lightRain') return 'Light rain';
  if (w === 'heavyRain') return 'Monsoon rain';
  if (w === 'mist') return 'Morning mist';
  return 'Overcast';
});

const staminaRatio = computed(() => {
  const max = props.maxStamina ?? 100;
  return Math.max(0, Math.min(1, (props.stamina ?? max) / max));
});

const healthRatio = computed(() => {
  const max = props.maxHealth ?? 100;
  return Math.max(0, Math.min(1, (props.health ?? max) / max));
});

const staminaState = computed(() => (staminaRatio.value <= 0.3 ? 'low' : 'steady'));
const healthState = computed(() => (healthRatio.value <= 0.3 ? 'low' : 'steady'));

const viewLabel = computed(() => (props.cameraMode === 'firstPerson' ? '1st' : '3rd'));

// The day's summary is a closing note, so it only appears once the light goes.
const showSummary = computed(() => !!props.daySummary && props.timeOfDay >= 0.7);
</script>

<template>
  <div class="hud">
    <!-- Top-left: the almanac chip. Day, season, weather, and at most one
         margin note. No count, no pin, no completion state. -->
    <div class="hud-card almanac" aria-label="Calendar and weather">
      <p class="almanac-day">
        <span class="almanac-figure">Day {{ day }}</span>
        <span class="almanac-sep" aria-hidden="true">·</span>
        <span class="almanac-season">{{ seasonLabel }}</span>
      </p>
      <p class="almanac-weather">
        <span v-if="showWeather !== false">{{ weatherLabel }}</span>
        <span v-if="showFps" class="almanac-fps">{{ Math.round(fps) }} fps</span>
      </p>

      <div v-if="goal || showSummary" class="margin-note">
        <template v-if="goal">
          <p class="margin-note-line">{{ goal.title }}</p>
          <button
            class="margin-note-hint"
            type="button"
            :aria-expanded="showHint"
            @click="showHint = !showHint"
          >
            {{ showHint ? 'Hide hint' : 'A hint' }}
          </button>
          <p v-if="showHint" class="margin-note-hint-text">{{ goal.hint }}</p>
        </template>
        <p v-if="showSummary" class="margin-note-summary">{{ daySummary }}</p>
      </div>
    </div>

    <!-- Top-center: paused status -->
    <div v-if="paused" class="hud-card paused" role="status">
      <span>Paused</span>
      <kbd class="keycap">P</kbd>
    </div>

    <!-- Top-right: clock chip. One shape at every hour. -->
    <div v-if="showTime" class="hud-card clock" aria-label="Time of day">
      <div class="clock-face">
        <svg v-if="isDay" class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" />
        </svg>
        <svg v-else-if="isDusk" class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 17.5h18" />
          <path d="M6.5 17.5a5.5 5.5 0 0 1 11 0" />
          <path d="M12 5.5v2M4.6 10.4l1.5 1.2M19.4 10.4l-1.5 1.2" />
        </svg>
        <svg v-else class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19.5 14.5A7.8 7.8 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10Z" />
        </svg>
        <span class="clock-time">{{ formattedTime }}</span>
      </div>
      <span class="clock-period">{{ periodLabel }}</span>
    </div>

    <div class="minimap-anchor">
      <Minimap :markers="mapMarkers ?? []" @open-map="emit('open-map')" />
    </div>

    <!-- Bottom-left: vitals. Threads and words, never a budget. -->
    <div class="hud-card vitals" role="group" aria-label="Condition">
      <div class="vital">
        <span class="vital-label">Stamina</span>
        <span class="vital-value">{{ Math.round((stamina ?? 100)) }}</span>
        <span class="vital-track">
          <span class="vital-fill vital-fill-stamina" :style="{ transform: `scaleX(${staminaRatio})` }"></span>
        </span>
        <span class="vital-state">{{ staminaState }}</span>
      </div>
      <div class="vital">
        <span class="vital-label">Vitality</span>
        <span class="vital-value">{{ Math.round((health ?? 100)) }}</span>
        <span class="vital-track">
          <span class="vital-fill vital-fill-vitality" :style="{ transform: `scaleX(${healthRatio})` }"></span>
        </span>
        <span class="vital-state">{{ healthState }}</span>
      </div>
    </div>

    <!-- The one interaction prompt is the world label beside its target. -->

    <!-- Bottom-right: quick tools -->
    <nav class="hud-dock" aria-label="Quick tools">
      <button class="dock-btn" type="button" title="Inventory (Tab)" @click="emit('open-inventory')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 7h12l1.2 12a2 2 0 0 1-2 2H6.8a2 2 0 0 1-2-2L6 7Z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
        <span class="dock-text">Bag</span>
        <kbd class="keycap">Tab</kbd>
      </button>

      <button class="dock-btn" type="button" title="Field Notes (J)" @click="emit('open-notes')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22Z" />
          <path d="M8 8h8M8 12h6" />
        </svg>
        <span class="dock-text">Notes</span>
        <kbd class="keycap">J</kbd>
      </button>

      <button class="dock-btn" type="button" title="World Map (M)" @click="emit('open-map')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z" />
          <path d="M9 4v13M15 6.5v13" />
        </svg>
        <span class="dock-text">Map</span>
        <kbd class="keycap">M</kbd>
      </button>

      <button class="dock-btn" type="button" title="Toggle Camera View (V)" @click="emit('toggle-camera')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
        <span class="dock-text">{{ viewLabel }}</span>
        <kbd class="keycap">V</kbd>
      </button>

      <button class="dock-btn" type="button" title="Settings & Menu (Esc)" @click="emit('openSettings')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <span class="dock-text">Menu</span>
        <kbd class="keycap">Esc</kbd>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 50;
  pointer-events: none;
  font-family: var(--font-body);
  color: var(--n-50);
  user-select: none;
}

/* HUD chips: opaque indigo, 1px boundary, no shadow. */
.hud-card {
  position: absolute;
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-radius: 6px;
}

/* Top-left almanac */
.almanac {
  top: 16px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 262px;
  padding: 10px 14px;
}

.almanac-day {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 14px;
  line-height: 1.3;
}

.almanac-figure {
  font-size: 14px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--n-50);
}

.almanac-sep {
  color: var(--n-400);
}

.almanac-season {
  font-size: 14px;
  font-weight: 400;
  color: var(--n-200);
}

.almanac-weather {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

.almanac-fps {
  font-variant-numeric: tabular-nums;
}

/* The margin note: one sentence with a brass thread. No count, no state word. */
.margin-note {
  margin-top: 8px;
  padding-left: 8px;
  border-left: 2px solid var(--gk-hem);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.margin-note-line {
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.4;
  color: var(--n-200);
  text-wrap: pretty;
}

.margin-note-hint {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: none;
  border-bottom: 1px solid var(--n-600);
  background: transparent;
  color: var(--n-400);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
  transition: color var(--gk-motion-state) var(--gk-ease);
}

.margin-note-hint:hover {
  color: var(--n-200);
}

.margin-note-hint-text,
.margin-note-summary {
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.4;
  color: var(--n-400);
  text-wrap: pretty;
}

.margin-note-summary {
  margin-top: 2px;
}

/* Top-center paused chip */
.paused {
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 500;
  color: var(--n-50);
}

/* Top-right clock chip. One colour at every hour. */
.clock {
  top: 16px;
  right: 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 14px;
}

.clock-face {
  display: flex;
  align-items: center;
  gap: 8px;
}

.clock-glyph {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  fill: none;
  stroke: var(--n-200);
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.clock-time {
  font-size: 15px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  color: var(--n-50);
}

.clock-period {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--n-400);
}

.minimap-anchor {
  position: absolute;
  top: 74px;
  right: 16px;
  pointer-events: auto;
}

/* Bottom-left vitals: two thread tracks with a word under each. */
.vitals {
  left: 16px;
  bottom: 16px;
  display: grid;
  gap: 10px;
  min-width: 168px;
  padding: 10px 14px;
}

.vital {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 4px 10px;
}

.vital-label {
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: 0.02em;
  color: var(--n-200);
}

.vital-value {
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  color: var(--n-50);
  text-align: right;
}

.vital-track {
  grid-column: 1 / -1;
  position: relative;
  height: 4px;
  border-radius: 2px;
  background: var(--n-600);
  overflow: hidden;
}

.vital-fill {
  position: absolute;
  inset: 0;
  border-radius: 2px;
  transform-origin: left center;
  transition: transform var(--gk-motion-state) var(--gk-ease);
}

.vital-fill-stamina {
  background: var(--accent-primary);
}

.vital-fill-vitality {
  background: var(--gk-status-info);
}

.vital-state {
  grid-column: 1 / -1;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--n-400);
}

/* Bottom-right quick tools */
.hud-dock {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-radius: 6px;
  pointer-events: auto;
}

.dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 10px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.dock-btn svg {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  fill: none;
  stroke: var(--n-200);
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.dock-btn:hover {
  background: var(--n-600);
}

.keycap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--n-600);
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--n-50);
}

@media (max-width: 820px) {
  .dock-btn .keycap {
    display: none;
  }
}

@media (max-width: 640px) {
  .almanac {
    top: 12px;
    left: 12px;
    padding: 8px 12px;
  }
  .clock {
    top: 12px;
    right: 12px;
    padding: 8px 12px;
  }
  .minimap-anchor {
    top: 72px;
    right: 12px;
  }
  .vitals {
    left: 12px;
    bottom: 12px;
    padding: 8px 12px;
  }
  .hud-dock {
    right: 12px;
    bottom: 12px;
  }
  .dock-btn {
    min-width: 44px;
    justify-content: center;
    padding: 8px;
  }
  .dock-text {
    display: none;
  }
}

/* Touch layouts: the bottom corners belong to the virtual stick (left) and the
   action pad (right). The vitals and the tool dock move out of their way, and
   stay clear of each other on the shortest phones. */
@media (pointer: coarse) and (orientation: portrait) {
  .vitals {
    left: 12px;
    bottom: 184px;
    top: auto;
  }
  .hud-dock {
    right: 12px;
    bottom: 300px;
  }
}

/* No keyboard on touch: drop the shortcut keycaps from the dock. */
@media (pointer: coarse) {
  .dock-btn .keycap {
    display: none;
  }
}

@media (pointer: coarse) and (orientation: landscape) {
  .vitals {
    left: 50%;
    top: 12px;
    bottom: auto;
    transform: translateX(-50%);
  }
  .hud-dock {
    left: 50%;
    right: auto;
    bottom: 12px;
    transform: translateX(-50%);
  }
}

/* A phone in landscape loses its top-right corner to the action pad; the map
   stays one tap away on the Map button. */
@media (pointer: coarse) and (orientation: landscape) and (max-height: 520px) {
  .minimap-anchor {
    display: none;
  }
}
</style>
