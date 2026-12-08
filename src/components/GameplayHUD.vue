<script setup lang="ts">
import { computed } from 'vue';
import type { CameraMode } from '@/types';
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
  paused?: boolean;
  stamina?: number;
  maxStamina?: number;
  health?: number;
  maxHealth?: number;
  prompt?: string | null;
  cameraMode?: CameraMode;
  mapMarkers?: readonly MapMarker[];
}>();

const emit = defineEmits<{
  openSettings: [];
  'open-map': [];
  'open-inventory': [];
  'open-notes': [];
  'toggle-camera': [];
  interact: [];
}>();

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

const promptParts = computed(() => {
  const raw = props.prompt?.trim();
  if (!raw) return null;
  const match = /^\[([A-Za-z0-9]+)\]\s*(.+)$/.exec(raw);
  if (match) return { key: match[1]!, label: match[2]! };
  return { key: 'E', label: raw };
});

const viewLabel = computed(() => (props.cameraMode === 'firstPerson' ? '1st' : '3rd'));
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
        <span>{{ weatherLabel }}</span>
        <span v-if="showFps" class="fps-readout">{{ Math.round(fps) }} fps</span>
      </div>
    </div>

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

    <!-- Bottom-center: Interactive Context Prompt -->
    <button
      v-if="promptParts"
      class="hud-card interact-pill"
      type="button"
      @click="emit('interact')"
    >
      <kbd class="keycap keycap-accent">{{ promptParts.key }}</kbd>
      <span class="interact-label">{{ promptParts.label }}</span>
    </button>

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
  grid-template-columns: 56px 104px 30px;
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
  height: 6px;
  border-radius: 3px;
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

/* Bottom-center Interaction Prompt */
.interact-pill {
  left: 50%;
  bottom: 76px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 8px 16px;
  color: #f6eee2;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  pointer-events: auto;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.interact-pill:hover {
  background: rgba(38, 30, 23, 0.92);
  border-color: rgba(214, 146, 62, 0.65);
}

.interact-pill:focus-visible {
  outline: 2px solid var(--hud-accent);
  outline-offset: 2px;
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
  border: 1px solid rgba(216, 210, 189, 0.24);
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
  pointer-events: auto;
}

.dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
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

.keycap-accent {
  background: #d6923e;
  border-color: #e8b36c;
  color: #21170e;
  font-weight: 700;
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
  .interact-pill { bottom: 84px; }
}

@media (pointer: coarse) {
  .hud-dock { bottom: 160px; }
}

@media (prefers-reduced-motion: reduce) {
  .clock,
  .vital-fill,
  .interact-pill,
  .dock-btn {
    transition: none;
  }
}
</style>
