<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CameraMode } from '@/types';
import type { GoalState } from '@/types/gameplay';
import type { MapMarker } from '@/game/map/mapData';
import type { BasinSnapshot } from '@/game/core/GameBridge';
import CharacterPortrait from './CharacterPortrait.vue';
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
  basin?: BasinSnapshot | null;
}>();

const emit = defineEmits<{
  openSettings: [];
  'open-map': [];
  'open-inventory': [];
  'open-notes': [];
  'open-ledger': [];
  'open-work': [];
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

const weatherKind = computed(() => {
  const w = props.weather;
  if (w === 'clear') return 'clear';
  if (w === 'lightRain' || w === 'heavyRain') return 'rain';
  if (w === 'mist') return 'mist';
  return 'cloud';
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
    <!-- Top-left: circular player portrait + slim vitality threads + a single
         quiet errand line. Day and season sit right above the bars. -->
    <div class="hud-player" role="group" aria-label="Player status">
      <div class="portrait-ring">
        <div class="portrait-window">
          <CharacterPortrait kind="traveler" />
        </div>
      </div>

      <div class="player-info">
        <div class="player-meta">
          <span class="day-chip">
            <span class="day-figure">Day {{ day }}</span>
            <span class="day-sep" aria-hidden="true">·</span>
            <span class="day-season">{{ seasonLabel }}</span>
          </span>
        </div>

        <div v-if="basin" class="basin-line" aria-label="Current place">
          <span class="basin-name">{{ basin.name }}</span>
          <span class="day-sep" aria-hidden="true">·</span>
          <span class="basin-culture">{{ basin.culture }}, {{ basin.epithet }}</span>
        </div>

        <div class="vitals" role="group" aria-label="Condition">
          <div class="vital vital-stamina" :data-state="staminaState">
            <div class="vital-head">
              <span class="vital-label">Stamina</span>
              <span class="vital-state">{{ staminaState }}</span>
              <span class="vital-value">{{ Math.round((stamina ?? 100)) }}</span>
            </div>
            <span class="vital-track" aria-hidden="true">
              <span class="vital-fill vital-fill-stamina" :style="{ transform: `scaleX(${staminaRatio})` }"></span>
            </span>
          </div>

          <div class="vital vital-vitality" :data-state="healthState">
            <div class="vital-head">
              <span class="vital-label">Vitality</span>
              <span class="vital-state">{{ healthState }}</span>
              <span class="vital-value">{{ Math.round((health ?? 100)) }}</span>
            </div>
            <span class="vital-track" aria-hidden="true">
              <span class="vital-fill vital-fill-vitality" :style="{ transform: `scaleX(${healthRatio})` }"></span>
            </span>
          </div>
        </div>

        <div v-if="goal || showSummary" class="goal-note">
          <p v-if="goal" class="goal-row">
            <span class="goal-pip" aria-hidden="true"></span>
            <span class="goal-title" :title="goal.title">{{ goal.title }}</span>
            <button
              class="goal-hint"
              type="button"
              :aria-expanded="showHint"
              @click="showHint = !showHint"
            >
              {{ showHint ? 'Hide hint' : 'A hint' }}
            </button>
          </p>
          <p v-if="showHint && goal" class="goal-hint-text">{{ goal.hint }}</p>
          <p v-if="showSummary" class="goal-summary">{{ daySummary }}</p>
        </div>
      </div>
    </div>

    <!-- Top-center: paused status -->
    <div v-if="paused" class="paused" role="status">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6" y="4.5" width="4.2" height="15" rx="1.4" />
        <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" />
      </svg>
      <span>Paused</span>
      <kbd class="keycap">P</kbd>
    </div>

    <!-- Top-right: sky chips (time + weather + optional fps) and the round minimap -->
    <div class="top-right">
      <div v-if="showTime || showWeather !== false || showFps" class="sky-chips">
        <div v-if="showTime" class="hud-chip clock" role="group" aria-label="Time of day">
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
          <span class="clock-period">{{ periodLabel }}</span>
        </div>

        <div v-if="showWeather !== false" class="hud-chip weather-chip" role="group" aria-label="Weather">
          <svg v-if="weatherKind === 'clear'" class="weather-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
          </svg>
          <svg v-else-if="weatherKind === 'rain'" class="weather-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 15.2a3.6 3.6 0 0 1 .5-7.2 5.2 5.2 0 0 1 9.8 1.1 3.1 3.1 0 0 1 .1 6.1H7Z" />
            <path d="M8.6 18.5l-.8 2M12.2 18.5l-.8 2M15.8 18.5l-.8 2" />
          </svg>
          <svg v-else-if="weatherKind === 'mist'" class="weather-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8.5h11.5M8 12h12M5 15.5h10.5" />
          </svg>
          <svg v-else class="weather-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 16.5a3.8 3.8 0 0 1 .4-7.5 5.4 5.4 0 0 1 10.2 1.4 3.1 3.1 0 0 1-.4 6.1H7Z" />
          </svg>
          <span class="weather-label">{{ weatherLabel }}</span>
        </div>

        <span v-if="showFps" class="hud-chip fps-chip" aria-label="Frame rate">{{ Math.round(fps) }} fps</span>
      </div>

      <div class="minimap-anchor">
        <Minimap :markers="mapMarkers ?? []" @open-map="emit('open-map')" />
      </div>
    </div>

    <!-- Bottom-right: compact icon dock with quiet key hints -->
    <nav class="hud-dock" aria-label="Quick tools">
      <button class="dock-btn" type="button" title="Inventory (Tab)" @click="emit('open-inventory')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 7h12l1.2 12a2 2 0 0 1-2 2H6.8a2 2 0 0 1-2-2L6 7Z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
        <span class="dock-text">Bag</span>
        <kbd class="keycap" aria-hidden="true">Tab</kbd>
      </button>

      <button class="dock-btn" type="button" title="Field Notes (J)" @click="emit('open-notes')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22Z" />
          <path d="M8 8h8M8 12h6" />
        </svg>
        <span class="dock-text">Notes</span>
        <kbd class="keycap" aria-hidden="true">J</kbd>
      </button>

      <button class="dock-btn" type="button" title="Work Orders (B)" @click="emit('open-work')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 20V9l8-5 8 5v11H4Z" />
          <path d="M9 20v-6h6v6M9 11h6" />
        </svg>
        <span class="dock-text">Build</span>
        <kbd class="keycap" aria-hidden="true">B</kbd>
      </button>

      <button class="dock-btn" type="button" title="Living Ledger (L)" @click="emit('open-ledger')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 16c3-6 6-6 9 0s6 6 9 0" />
          <path d="M3 10c3-6 6-6 9 0s6 6 9 0" opacity="0.55" />
        </svg>
        <span class="dock-text">Ledger</span>
        <kbd class="keycap" aria-hidden="true">L</kbd>
      </button>

      <button class="dock-btn" type="button" title="World Map (M)" @click="emit('open-map')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z" />
          <path d="M9 4v13M15 6.5v13" />
        </svg>
        <span class="dock-text">Map</span>
        <kbd class="keycap" aria-hidden="true">M</kbd>
      </button>

      <button class="dock-btn" type="button" title="Toggle Camera View (V)" @click="emit('toggle-camera')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
        <span class="dock-text">{{ viewLabel }}</span>
        <kbd class="keycap" aria-hidden="true">V</kbd>
      </button>

      <button class="dock-btn" type="button" title="Settings & Menu (Esc)" @click="emit('openSettings')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <span class="dock-text">Menu</span>
        <kbd class="keycap" aria-hidden="true">Esc</kbd>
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
  color: var(--hud-cream);
  user-select: none;
}

/* ------------------------------------------------------------------ */
/* Top-left: portrait medallion + interlocked glass status plate       */
/* ------------------------------------------------------------------ */

.hud-player {
  position: absolute;
  top: 16px;
  left: 16px;
  display: flex;
  align-items: flex-start;
  pointer-events: none;
}

.portrait-ring {
  position: relative;
  z-index: 2;
  flex: none;
  width: 64px;
  height: 64px;
  padding: 3px;
  border-radius: 50%;
  background: conic-gradient(
    from 210deg,
    #f9dc9c 0deg,
    #d0923c 70deg,
    #f2b23c 150deg,
    #8f5c28 230deg,
    #f7d48a 310deg,
    #f9dc9c 360deg
  );
  box-shadow: 0 6px 16px rgba(10, 7, 4, 0.45), 0 0 0 1px rgba(38, 24, 14, 0.65);
}

.portrait-window {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  background: #6b4530;
  box-shadow: inset 0 0 0 1.5px rgba(255, 233, 190, 0.42), inset 0 -6px 12px rgba(20, 12, 8, 0.28);
}

.player-info {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 248px;
  margin: 8px 0 0 -24px;
  padding: 9px 12px 10px 36px;
  border: 1px solid var(--hud-border);
  border-radius: 18px;
  background: linear-gradient(180deg, rgba(44, 31, 23, 0.68) 0%, rgba(26, 18, 14, 0.72) 100%);
  -webkit-backdrop-filter: var(--hud-blur);
  backdrop-filter: var(--hud-blur);
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.34), inset 0 1px 0 rgba(255, 240, 214, 0.09);
}

.player-meta {
  display: flex;
  align-items: center;
  min-height: 16px;
}

.basin-line {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin: 3px 0 4px;
  font-size: 11px;
  line-height: 1.2;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.basin-name {
  font-weight: 600;
  color: var(--hud-cream);
}

.basin-culture {
  font-weight: 500;
  color: var(--hud-muted, var(--n-400));
}

.day-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.day-figure {
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--hud-cream);
}

.day-sep {
  color: var(--hud-brass);
}

.day-season {
  font-weight: 500;
  color: var(--hud-cream-soft);
}

.vitals {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vital {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.vital-head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  line-height: 1.15;
}

.vital-label {
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--hud-cream);
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.vital-state {
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1;
  color: var(--hud-cream-muted);
}

.vital[data-state='low'] .vital-state {
  color: #ffb78f;
}

.vital-value {
  margin-left: auto;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
  color: var(--hud-cream);
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.vital-track {
  position: relative;
  display: block;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 240, 214, 0.14);
  box-shadow: inset 0 1px 2px rgba(10, 7, 4, 0.45);
  overflow: hidden;
}

.vital-fill {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  transform-origin: left center;
  transition: transform var(--gk-motion-state) var(--gk-ease);
}

.vital-fill-stamina {
  background: linear-gradient(90deg, #d68c28 0%, #f2b23c 46%, #ffe0a0 100%);
  box-shadow: 0 0 8px rgba(242, 178, 60, 0.35);
}

.vital-fill-vitality {
  background: linear-gradient(90deg, #c45a3d 0%, #e8845f 52%, #ffc09a 100%);
  box-shadow: 0 0 8px rgba(232, 132, 95, 0.3);
}

/* One quiet errand line. The hint disclosure keeps its 44px hit area while
   reading as a small inline link. */
.goal-note {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  margin-top: 1px;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 226, 178, 0.12);
}

.goal-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
  line-height: 1.25;
}

.goal-pip {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--hud-brass);
  box-shadow: 0 0 0 2px rgba(242, 178, 60, 0.18);
}

.goal-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--hud-cream-soft);
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.45);
}

.goal-hint {
  pointer-events: auto;
  cursor: pointer;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: -14px -4px -14px 0;
  padding: 0 6px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  color: var(--hud-brass-soft);
  text-decoration: underline;
  text-decoration-color: rgba(247, 212, 138, 0.45);
  text-underline-offset: 3px;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.45);
  transition: color var(--gk-motion-state) var(--gk-ease), background-color var(--gk-motion-state) var(--gk-ease);
}

.goal-hint:hover {
  color: var(--hud-cream);
  background: rgba(255, 226, 178, 0.08);
}

.goal-hint-text,
.goal-summary {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--hud-cream-soft);
  text-wrap: pretty;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.45);
}

.goal-summary {
  color: var(--hud-cream-muted);
}

/* ------------------------------------------------------------------ */
/* Paused pill                                                         */
/* ------------------------------------------------------------------ */

.paused {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 14px 0 12px;
  border: 1px solid var(--hud-border);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(44, 31, 23, 0.66) 0%, rgba(26, 18, 14, 0.7) 100%);
  -webkit-backdrop-filter: var(--hud-blur);
  backdrop-filter: var(--hud-blur);
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.34), inset 0 1px 0 rgba(255, 240, 214, 0.09);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  color: var(--hud-cream);
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.paused svg {
  width: 13px;
  height: 13px;
  flex: none;
  fill: var(--hud-brass-soft);
}

/* ------------------------------------------------------------------ */
/* Top-right: sky chips + round minimap                                */
/* ------------------------------------------------------------------ */

.top-right {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

.sky-chips {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
  max-width: min(340px, calc(100vw - 32px));
}

.hud-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--hud-border);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(44, 31, 23, 0.68) 0%, rgba(26, 18, 14, 0.72) 100%);
  -webkit-backdrop-filter: var(--hud-blur);
  backdrop-filter: var(--hud-blur);
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.32), inset 0 1px 0 rgba(255, 240, 214, 0.09);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  color: var(--hud-cream-soft);
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(12, 8, 5, 0.5);
}

.clock {
  padding: 0 13px 0 10px;
}

.clock-glyph,
.weather-glyph {
  width: 17px;
  height: 17px;
  flex: none;
  fill: none;
  stroke: var(--hud-brass-soft);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.clock-time {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  color: var(--hud-cream);
}

.clock-period {
  font-size: 11px;
  font-weight: 500;
  color: var(--hud-cream-muted);
}

.weather-chip {
  padding: 0 13px 0 10px;
}

.weather-label {
  color: var(--hud-cream-soft);
}

.fps-chip {
  height: 24px;
  padding: 0 9px;
  border-color: rgba(255, 226, 178, 0.12);
  background: rgba(24, 17, 13, 0.42);
  box-shadow: none;
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--hud-cream-muted);
}

.minimap-anchor {
  position: relative;
  pointer-events: auto;
}

/* ------------------------------------------------------------------ */
/* Bottom-right: icon dock                                             */
/* ------------------------------------------------------------------ */

.hud-dock {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border: 1px solid var(--hud-border);
  border-radius: 20px;
  background: linear-gradient(180deg, rgba(44, 31, 23, 0.68) 0%, rgba(26, 18, 14, 0.74) 100%);
  -webkit-backdrop-filter: var(--hud-blur);
  backdrop-filter: var(--hud-blur);
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.36), inset 0 1px 0 rgba(255, 240, 214, 0.09);
  pointer-events: auto;
  transition: opacity var(--gk-motion-enter) var(--gk-ease), visibility var(--gk-motion-enter);
}

.dock-btn {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: 46px;
  height: 48px;
  padding: 0;
  border: 1px solid rgba(255, 240, 214, 0.08);
  border-radius: 14px;
  background: rgba(255, 240, 214, 0.045);
  color: var(--hud-cream);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease), border-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.dock-btn svg {
  width: 20px;
  height: 20px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.92;
}

.dock-btn:hover {
  background: rgba(242, 178, 60, 0.16);
  border-color: rgba(242, 178, 60, 0.42);
  color: var(--hud-brass-soft);
}

.dock-btn:hover .keycap {
  color: rgba(247, 212, 138, 0.92);
}

.dock-btn:active {
  background: rgba(242, 178, 60, 0.24);
}

/* The label stays in the accessibility tree while the dock reads as icons. */
.dock-text {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.keycap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border: 1px solid rgba(255, 240, 214, 0.14);
  border-radius: 6px;
  background: rgba(255, 240, 214, 0.12);
  font-family: var(--font-body);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--hud-cream-soft);
}

.dock-btn .keycap {
  min-width: 0;
  height: auto;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: rgba(255, 243, 220, 0.55);
}

/* ------------------------------------------------------------------ */
/* Responsive: medium screens                                          */
/* ------------------------------------------------------------------ */

@media (max-width: 1100px), (max-height: 680px) {
  .hud-player {
    top: 12px;
    left: 12px;
  }

  .top-right {
    top: 12px;
    right: 12px;
    gap: 8px;
  }

  .paused {
    top: 12px;
  }

  .hud-dock {
    right: 12px;
    bottom: 12px;
  }

  .hud-chip {
    height: 32px;
    padding: 0 11px;
  }

  .clock {
    padding: 0 12px 0 9px;
  }

  .weather-chip {
    padding: 0 12px 0 9px;
  }
}

@media (max-width: 640px) {
  .portrait-ring {
    width: 54px;
    height: 54px;
    padding: 2.5px;
  }

  .player-info {
    width: 206px;
    margin: 6px 0 0 -20px;
    padding: 8px 10px 9px 30px;
    gap: 5px;
    border-radius: 16px;
  }

  .dock-btn .keycap {
    display: none;
  }

  .dock-btn {
    width: 44px;
    height: 44px;
  }

  .sky-chips {
    flex-wrap: nowrap;
    gap: 5px;
  }

  .hud-chip {
    height: 30px;
    padding: 0 10px;
    gap: 5px;
    font-size: 11px;
  }

  .clock-glyph,
  .weather-glyph {
    width: 14px;
    height: 14px;
  }

  .clock-time {
    font-size: 12.5px;
  }

  .clock-period {
    font-size: 10px;
  }

  .fps-chip {
    height: 22px;
    padding: 0 7px;
    font-size: 9.5px;
  }
}

/* Not enough width for clock + weather side by side: stack them. */
@media (max-width: 560px) {
  .sky-chips {
    flex-direction: column;
    align-items: flex-end;
    flex-wrap: nowrap;
    gap: 5px;
  }
}

/* ------------------------------------------------------------------ */
/* Touch layouts                                                       */
/* ------------------------------------------------------------------ */

@media (pointer: coarse) {
  .dock-btn {
    width: 44px;
    height: 44px;
  }

  .dock-btn .keycap {
    display: none;
  }
}

/* Portrait phones: the bottom corners belong to the movement stick and the
   action pad. The dock floats in the free band above them and the toast sits
   just over the dock. */
@media (pointer: coarse) and (orientation: portrait) {
  .hud-player {
    top: 10px;
    left: 10px;
  }

  .portrait-ring {
    width: 50px;
    height: 50px;
    padding: 2.5px;
  }

  .player-info {
    width: min(200px, calc(100vw - 184px));
    margin: 6px 0 0 -18px;
    padding: 8px 10px 9px 27px;
    gap: 5px;
    border-radius: 15px;
  }

  .goal-pip {
    display: none;
  }

  .goal-row {
    gap: 4px;
  }

  .goal-title {
    font-size: 11px;
  }

  .goal-hint {
    margin-right: -2px;
    padding: 0 4px;
    font-size: 10.5px;
  }

  .top-right {
    top: 10px;
    right: 10px;
    gap: 7px;
  }

  .sky-chips {
    flex-direction: column;
    align-items: flex-end;
    flex-wrap: nowrap;
    gap: 5px;
    max-width: none;
  }

  .hud-chip {
    height: 28px;
    padding: 0 10px;
    gap: 5px;
    font-size: 11px;
  }

  .clock {
    padding: 0 11px 0 8px;
  }

  .weather-chip {
    padding: 0 11px 0 8px;
  }

  .clock-glyph,
  .weather-glyph {
    width: 14px;
    height: 14px;
  }

  .clock-time {
    font-size: 12px;
  }

  .clock-period {
    font-size: 10px;
  }

  .fps-chip {
    height: 20px;
    padding: 0 7px;
    font-size: 9.5px;
  }

  /* Paused floats under the minimap rather than across the player card: the
     hint and day summary can grow the card taller. */
  .paused {
    top: 220px;
    right: 10px;
    left: auto;
    transform: none;
    height: 32px;
    padding: 0 12px;
  }

  .paused .keycap {
    display: none;
  }

  .hud-dock {
    left: 50%;
    right: auto;
    bottom: calc(208px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    gap: 5px;
    padding: 5px;
    border-radius: 18px;
  }
}

@media (pointer: coarse) and (orientation: portrait) and (max-height: 700px) {
  .paused {
    top: 202px;
  }
}

/* Landscape phones: the dock slides to the bottom centre between the stick
   and the action pad; the minimap stays compact under the sky chips. */
@media (pointer: coarse) and (orientation: landscape) {
  .hud-player {
    top: 10px;
    left: 12px;
  }

  .portrait-ring {
    width: 50px;
    height: 50px;
    padding: 2.5px;
  }

  .player-info {
    width: 236px;
    margin: 5px 0 0 -18px;
    padding: 7px 10px 8px 27px;
    gap: 4px;
    border-radius: 15px;
  }

  .top-right {
    top: 10px;
    right: 12px;
    gap: 7px;
  }

  .sky-chips {
    flex-wrap: nowrap;
    gap: 5px;
    max-width: none;
  }

  .hud-chip {
    height: 28px;
    padding: 0 10px;
    gap: 5px;
    font-size: 11px;
  }

  .clock {
    padding: 0 11px 0 8px;
  }

  .weather-chip {
    padding: 0 11px 0 8px;
  }

  .clock-glyph,
  .weather-glyph {
    width: 14px;
    height: 14px;
  }

  .clock-time {
    font-size: 12px;
  }

  .clock-period {
    font-size: 10px;
  }

  .fps-chip {
    height: 22px;
    padding: 0 7px;
    font-size: 9.5px;
  }

  .paused {
    top: 10px;
    height: 32px;
    padding: 0 12px;
  }

  .paused .keycap {
    display: none;
  }

  .goal-title {
    font-size: 11px;
  }

  .hud-dock {
    left: 50%;
    right: auto;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    gap: 5px;
    padding: 5px;
    border-radius: 18px;
  }
}

/* Very short landscape screens: the minimap yields the corner; the Map dock
   button remains one tap away. */
@media (pointer: coarse) and (orientation: landscape) and (max-height: 340px) {
  .minimap-anchor {
    display: none;
  }
}
</style>
