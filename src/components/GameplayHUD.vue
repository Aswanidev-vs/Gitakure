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
  let hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes < 10 ? `0${minutes}` : minutes} ${ampm}`;
});

const isDay = computed(() => props.timeOfDay >= 0.25 && props.timeOfDay < 0.7);
const isDusk = computed(() => props.timeOfDay >= 0.7 && props.timeOfDay < 0.82);

const accent = computed(() => {
  if (isDay.value) return '#e8c68a';
  if (isDusk.value) return '#d6923e';
  return '#9fb3c8';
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

const staminaPct = computed(() => {
  const max = props.maxStamina ?? 100;
  return Math.max(0, Math.min(100, ((props.stamina ?? max) / max) * 100));
});

const healthPct = computed(() => {
  const max = props.maxHealth ?? 100;
  return Math.max(0, Math.min(100, ((props.health ?? max) / max) * 100));
});

const staminaTone = computed(() => (staminaPct.value <= 20 ? 'low' : staminaPct.value <= 55 ? 'mid' : 'good'));

const viewLabel = computed(() => (props.cameraMode === 'firstPerson' ? '1st' : '3rd'));

const goalProgressPct = computed(() => {
  const goal = props.goal;
  if (!goal || goal.target <= 0) return 0;
  return Math.max(0, Math.min(1, goal.progress / goal.target));
});
</script>

<template>
  <div class="hud" :style="{ '--hud-accent': accent }">
    <!-- Top-left: Almanac Ledger (Day, Season, Weather) -->
    <div class="hud-card almanac" aria-label="Calendar and weather">
      <div class="almanac-day">
        <span class="day-badge">Day {{ day }}</span>
        <span class="season-name">{{ seasonLabel }}</span>
      </div>
      <div class="almanac-weather">
        <span v-if="showWeather !== false">{{ weatherLabel }}</span>
        <span v-if="showFps" class="fps-readout">{{ Math.round(fps) }} fps</span>
      </div>
    </div>

    <!-- Current note: one intention, not a quest log. Parchment here is the
         field-note material; the rest of the HUD stays quiet glass. -->
    <section v-if="goal || daySummary" class="hud-card current-note" aria-label="Current note">
      <div class="note-pin" aria-hidden="true"></div>
      <template v-if="goal">
        <p class="note-kicker">Today · {{ goal.status === 'complete' ? 'Done' : 'Now' }}</p>
        <h2 class="note-title">{{ goal.title }}</h2>
        <p class="note-progress" v-if="goal.target > 1">
          {{ goal.id === 'devan-seed' ? 'Seed' : 'Step' }} {{ goal.progress }} of {{ goal.target }}
        </p>
        <div v-if="goal.target > 1" class="note-progress-track" aria-hidden="true">
          <span class="note-progress-fill" :style="{ transform: `scaleX(${goalProgressPct})` }"></span>
        </div>
        <button class="note-hint-toggle" type="button" :aria-expanded="showHint" @click="showHint = !showHint">
          {{ showHint ? 'Hide hint' : 'A hint' }}
        </button>
        <p v-if="showHint" class="note-hint">{{ goal.hint }}</p>
      </template>
      <p v-if="daySummary" class="note-summary">{{ daySummary }}</p>
    </section>

    <!-- Top-center: Paused status indicator -->
    <div v-if="paused" class="hud-card paused" role="status">
      <span class="paused-mark" aria-hidden="true"></span>
      <span>Paused</span>
      <kbd class="keycap">P</kbd>
    </div>

    <!-- Top-right: Sun/Moon Time Dial -->
    <div v-if="showTime" class="hud-card clock" aria-label="Time of day">
      <svg v-if="isDay" class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill="currentColor" />
        <g stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" />
        </g>
      </svg>
      <svg v-else-if="isDusk" class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 17.5h18" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        <path d="M6.5 17.5a5.5 5.5 0 0 1 11 0" fill="currentColor" opacity="0.9" />
      </svg>
      <svg v-else class="clock-glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19.5 14.5A7.8 7.8 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10Z" fill="currentColor" />
      </svg>
      <span class="clock-time">{{ formattedTime }}</span>
    </div>

    <div class="minimap-anchor">
      <Minimap :markers="mapMarkers ?? []" @open-map="emit('open-map')" />
    </div>

    <!-- Bottom-left: Grounded Vitals Ledger -->
    <div class="hud-card vitals" role="group" aria-label="Condition">
      <div class="vital-row">
        <span class="vital-label">Stamina</span>
        <span class="vital-track" :class="`tone-${staminaTone}`">
          <span class="vital-fill" :style="{ width: `${staminaPct}%` }"></span>
        </span>
        <span class="vital-value">{{ Math.round(stamina ?? 100) }}</span>
      </div>
      <div class="vital-row">
        <span class="vital-label">Vitality</span>
        <span class="vital-track tone-health">
          <span class="vital-fill" :style="{ width: `${healthPct}%` }"></span>
        </span>
        <span class="vital-value">{{ Math.round(health ?? 100) }}</span>
      </div>
    </div>

    <!-- The one interaction prompt is the world label beside its target. -->

    <!-- Bottom-right: Unified Utility Dock -->
    <nav class="hud-dock" aria-label="Quick tools">
      <button class="dock-btn" type="button" title="Inventory (Tab)" @click="emit('open-inventory')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 7h12l1.2 12a2 2 0 0 1-2 2H6.8a2 2 0 0 1-2-2L6 7Z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
        <span class="dock-text">Bag</span>
        <kbd class="keycap">Tab</kbd>
      </button>

      <button class="dock-btn" type="button" title="Field Notes (J)" @click="emit('open-notes')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22Z" />
          <path d="M8 8h8M8 12h6" />
        </svg>
        <span class="dock-text">Notes</span>
        <kbd class="keycap">J</kbd>
      </button>

      <button class="dock-btn" type="button" title="World Map (M)" @click="emit('open-map')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z" />
          <path d="M9 4v13M15 6.5v13" />
        </svg>
        <span class="dock-text">Map</span>
        <kbd class="keycap">M</kbd>
      </button>

      <button class="dock-btn" type="button" title="Toggle Camera View (V)" @click="emit('toggle-camera')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
        <span class="dock-text">{{ viewLabel }}</span>
        <kbd class="keycap">V</kbd>
      </button>

      <button class="dock-btn" type="button" title="Settings & Menu (Esc)" @click="emit('openSettings')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
  font-family: 'Zen Kaku Gothic New', 'Noto Sans', system-ui, sans-serif;
  color: #f6eee2;
  user-select: none;
}

.hud-card {
  position: absolute;
  background: rgba(27, 33, 29, 0.84);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(216, 210, 189, 0.24);
  border-radius: 6px;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.26);
}

/* Top-left Almanac Ledger */
.almanac {
  top: 16px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 14px;
}

.almanac-day {
  display: flex;
  align-items: center;
  gap: 8px;
}

.day-badge {
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--hud-accent);
}

.season-name {
  font-size: 13px;
  font-weight: 500;
  color: #f6eee2;
}

.almanac-weather {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: rgba(246, 238, 226, 0.72);
}

.fps-readout {
  font-variant-numeric: tabular-nums;
  color: rgba(246, 238, 226, 0.56);
}

/* Current field note */
.current-note {
  top: 88px;
  left: 16px;
  width: 252px;
  padding: 12px 14px 10px 18px;
  background: rgba(246, 238, 226, 0.95);
  border: 1px solid #dfcfb8;
  border-left: 3px solid #d6923e;
  border-radius: 6px;
  color: #2b211a;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.22);
  pointer-events: auto;
}

.note-pin {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #d6923e;
}

.note-kicker {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #8a6330;
}

.note-title {
  margin: 0;
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: #2b211a;
}

.note-progress {
  margin: 6px 0 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #5e665a;
}

.note-progress-track {
  margin-top: 6px;
  height: 6px;
  border-radius: 3px;
  background: rgba(43, 33, 26, 0.14);
  overflow: hidden;
}

.note-progress-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 3px;
  background: #d6923e;
  transform-origin: left center;
  transition: transform 240ms ease;
}

.note-hint-toggle {
  margin: 6px 0 0;
  padding: 4px 0;
  border: none;
  border-bottom: 1px solid rgba(93, 127, 103, 0.45);
  background: transparent;
  color: #5d7f67;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.note-hint-toggle:hover {
  color: #3d5b47;
}

.note-hint-toggle:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.note-hint {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: #4a4238;
}

.note-summary {
  margin: 8px 0 0;
  padding-top: 8px;
  border-top: 1px solid rgba(43, 33, 26, 0.16);
  font-size: 12px;
  line-height: 1.45;
  color: #5e665a;
}

/* Top-center Paused chip */
.paused {
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 500;
}

.paused-mark {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--hud-accent, #d6923e);
}

/* Top-right Time Dial */
.clock {
  top: 16px;
  right: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  color: var(--hud-accent);
  transition: color 240ms ease;
}

.clock-glyph {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.clock-time {
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.2px;
  color: #f6eee2;
}

.minimap-anchor {
  position: absolute;
  top: 60px;
  right: 16px;
  pointer-events: auto;
}

/* Bottom-left Vitals Ledger */
.vitals {
  left: 16px;
  bottom: 16px;
  display: grid;
  gap: 8px;
  padding: 12px 14px;
}

.vital-row {
  display: grid;
  grid-template-columns: 64px 112px 34px;
  align-items: center;
  gap: 8px;
}

.vital-label {
  font-size: 12px;
  font-weight: 500;
  color: rgba(246, 238, 226, 0.8);
}

.vital-track {
  position: relative;
  height: 8px;
  border-radius: 4px;
  background: rgba(246, 238, 226, 0.14);
  overflow: hidden;
}

.vital-fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 3px;
  background: #6f9a6a;
  transition: width 220ms ease, background-color 220ms ease;
}

.tone-mid .vital-fill {
  background: #d6923e;
}

.tone-low .vital-fill {
  background: #c75a46;
}

.tone-health .vital-fill {
  background: #7ea892;
}

.vital-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #f6eee2;
  text-align: right;
}

/* Bottom-right Unified Utility Dock */
.hud-dock {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  background: rgba(27, 33, 29, 0.84);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(216, 210, 189, 0.24);
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
  pointer-events: auto;
}

.dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #f6eee2;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;
}

.dock-btn svg {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  color: rgba(246, 238, 226, 0.88);
}

.dock-btn:hover {
  background: rgba(246, 238, 226, 0.12);
  color: #ffffff;
}

.dock-btn:focus-visible {
  outline: 2px solid var(--hud-accent);
  outline-offset: 1px;
}

.keycap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(246, 238, 226, 0.14);
  border: 1px solid rgba(246, 238, 226, 0.24);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: rgba(246, 238, 226, 0.9);
}

@media (max-width: 820px) {
  .dock-btn .keycap {
    display: none;
  }
}

@media (max-width: 640px) {
  .almanac { top: 12px; left: 12px; padding: 6px 10px; }
  .clock { top: 12px; right: 12px; padding: 8px 12px; }
  .minimap-anchor { top: 58px; right: 12px; }
  .vitals { left: 12px; bottom: 12px; padding: 8px 10px; }
  .vital-row { grid-template-columns: 48px 72px 26px; gap: 6px; }
  .hud-dock { right: 12px; bottom: 12px; }
  .dock-btn { min-width: 44px; min-height: 44px; justify-content: center; padding: 8px; }
  .dock-text { display: none; }
  .current-note { top: 76px; width: 220px; }
}

@media (pointer: coarse) {
  .hud-dock { bottom: 160px; }
}

@media (prefers-reduced-motion: reduce) {
  .clock,
  .vital-fill,
  .note-progress-fill,
  .dock-btn {
    transition: none;
  }
}
</style>
