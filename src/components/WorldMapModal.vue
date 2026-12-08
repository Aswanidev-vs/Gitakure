<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  open: boolean;
  playerX?: number;
  playerZ?: number;
}>();

const emit = defineEmits<{ close: [] }>();

const zoomLevel = ref(1);

// Maps world coordinates (-128..+128) cleanly onto 800x520 SVG map
const playerPin = computed(() => ({
  x: Math.min(776, Math.max(24, 400 + (props.playerX ?? 0) * 1.4)),
  y: Math.min(496, Math.max(24, 260 + (props.playerZ ?? 0) * 1.1)),
}));

function toggleZoom() {
  zoomLevel.value = zoomLevel.value === 1 ? 1.35 : 1;
}
</script>

<template>
  <div v-if="open" class="map-backdrop" @click.self="emit('close')">
    <div class="parchment-map-card" role="dialog" aria-modal="true" aria-label="World Map">
      <!-- Top-left Map Title -->
      <div class="map-badge">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" />
        </svg>
        <span>Valley Map</span>
      </div>

      <!-- Top-right Region Card -->
      <div class="location-card">
        <div class="loc-header">
          <svg class="loc-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" />
            <circle cx="12" cy="10" r="2.2" />
          </svg>
          <span class="loc-title">Gitakure Valley</span>
        </div>
        <p class="loc-desc">Peaceful riverside settlement</p>
      </div>

      <!-- Close Button (44px touch target) -->
      <button class="close-map-btn" type="button" aria-label="Close Map" @click="emit('close')">✕</button>

      <!-- Illustrated Map SVG Canvas -->
      <div class="map-viewport" :style="{ transform: `scale(${zoomLevel})` }">
        <svg class="illustrated-map" viewBox="0 0 800 520" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="800" height="520" fill="#93b374" />

          <!-- Distant Mountain Ridge Contours -->
          <path d="M0 80 Q 200 30 400 90 T 800 60 L 800 0 L 0 0 Z" fill="#6f9457" opacity="0.6" />
          <path d="M0 130 Q 300 70 550 140 T 800 110 L 800 0 L 0 0 Z" fill="#7fa563" opacity="0.5" />

          <!-- Southwest Terraced Rice Paddies -->
          <g class="rice-paddies" fill="#d2b86f" stroke="#a38843" stroke-width="2">
            <polygon points="60,420 180,400 240,460 110,500" />
            <polygon points="190,395 300,380 340,440 250,455" />
            <polygon points="255,465 345,450 375,510 270,515" />
            <line x1="80" y1="450" x2="220" y2="430" stroke="#bfa353" stroke-dasharray="4 4" />
            <line x1="130" y1="415" x2="160" y2="485" stroke="#bfa353" stroke-dasharray="4 4" />
          </g>

          <!-- Main Winding River + Eastern Village Creek -->
          <path
            d="M 405 0 C 398 110 420 190 400 260 C 380 330 420 420 395 520"
            stroke="#4c91ae"
            stroke-width="26"
            stroke-linecap="round"
          />
          <path
            d="M 405 0 C 398 110 420 190 400 260 C 380 330 420 420 395 520"
            stroke="#73b8d1"
            stroke-width="14"
            stroke-linecap="round"
            opacity="0.7"
          />
          <!-- Eastern Creek flowing beneath village bridge (18, -2) -->
          <path
            d="M 432 220 C 438 250 426 270 430 295"
            stroke="#4c91ae"
            stroke-width="10"
            stroke-linecap="round"
          />

          <!-- Village Dirt Thoroughfare -->
          <g stroke="#e0cbb0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.92">
            <path d="M 402 280 L 400 260 L 394 218 L 400 202" />
            <path d="M 402 266 L 418 262 L 430 258 L 444 250" />
          </g>

          <!-- Bridges -->
          <g class="bridges">
            <!-- Eastern Creek Bridge -->
            <rect x="421" y="253" width="16" height="8" rx="2" fill="#6d472c" stroke="#3b2313" stroke-width="1.5" />
            <!-- South River Crossing -->
            <rect x="394" y="287" width="18" height="8" rx="2" fill="#6d472c" stroke="#3b2313" stroke-width="1.5" />
          </g>

          <!-- Forest Clusters -->
          <g class="forest-trees">
            <circle cx="140" cy="110" r="18" fill="#3e6b36" />
            <circle cx="165" cy="95" r="22" fill="#2d5227" />
            <circle cx="580" cy="180" r="20" fill="#335f2c" />
            <circle cx="620" cy="210" r="18" fill="#447a3a" />
            <circle cx="380" cy="255" r="11" fill="#f472b6" opacity="0.95" />
            <circle cx="424" cy="224" r="10" fill="#fbcfe8" />
          </g>

          <!-- Landmarks -->
          <!-- Village Houses -->
          <g transform="translate(384, 245)" title="Village Manor">
            <rect x="-8" y="-6" width="16" height="12" rx="2" fill="#5c432d" stroke="#2a1d13" stroke-width="1.5" />
            <polygon points="-11,-5 0,-13 11,-5" fill="#3f2e21" />
          </g>
          <g transform="translate(415, 276)" title="Village House">
            <rect x="-7" y="-5" width="14" height="10" rx="2" fill="#9c5f42" stroke="#2a1d13" stroke-width="1.5" />
            <polygon points="-9,-4 0,-11 9,-4" fill="#b5643f" />
          </g>

          <!-- Kavu-Jinja Sanctuary & Torii (0, -48) -->
          <g transform="translate(398, 206)" title="Kavu-Jinja Shrine">
            <circle cx="0" cy="0" r="10" fill="#2b211a" stroke="#f6eee2" stroke-width="1.5" />
            <path d="M-5 -4 H5 M-4 -1 H4 M-2.5 -4 V5 M2.5 -4 V5" stroke="#e11d48" stroke-width="1.7" stroke-linecap="round" />
          </g>

          <!-- West Farmstead -->
          <g transform="translate(369, 278)" title="West Bank Farmstead">
            <circle cx="0" cy="0" r="9" fill="#5d7f67" stroke="#f6eee2" stroke-width="1.5" />
            <rect x="-3" y="-3" width="6" height="6" fill="#f6eee2" />
          </g>

          <!-- Player Marker Pin -->
          <g :transform="`translate(${playerPin.x}, ${playerPin.y})`" class="player-map-pin">
            <title>You are here</title>
            <circle cx="0" cy="0" r="14" fill="rgba(214, 146, 62, 0.3)" class="pin-pulse" />
            <circle cx="0" cy="0" r="8" fill="#ffffff" stroke="#b93828" stroke-width="2.5" />
            <polygon points="0,-5 -3.5,2.5 3.5,2.5" fill="#b93828" />
          </g>
        </svg>
      </div>

      <!-- Bottom-right Map Controls -->
      <div class="map-actions-bar">
        <button class="map-action-btn" type="button" @click="toggleZoom">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="20" y1="20" x2="16.2" y2="16.2" />
            <line x1="11" y1="8" x2="11" y2="14" />
            <line v-if="zoomLevel === 1" x1="8" y1="11" x2="14" y2="11" />
          </svg>
          <span>{{ zoomLevel === 1 ? 'Zoom in' : 'Reset view' }}</span>
        </button>

        <button class="map-action-btn" type="button" @click="emit('close')">
          <kbd>Esc</kbd>
          <span>Close</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.map-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 13, 11, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 480;
  padding: 20px;
  user-select: none;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
}

.parchment-map-card {
  position: relative;
  width: min(860px, 94vw);
  background: #f6eee2;
  border: 1px solid rgba(43, 33, 26, 0.35);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.5);
  animation: popIn 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@keyframes popIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.map-badge {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(24, 19, 15, 0.86);
  border: 1px solid rgba(246, 232, 208, 0.24);
  border-radius: 8px;
  padding: 8px 14px;
  color: #f6eee2;
  font-size: 13.5px;
  font-weight: 600;
}

.map-badge svg {
  width: 16px;
  height: 16px;
  color: #d6923e;
}

.close-map-btn {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 10;
  background: rgba(24, 19, 15, 0.86);
  border: 1px solid rgba(246, 232, 208, 0.24);
  border-radius: 8px;
  width: 44px;
  height: 44px;
  color: #f6eee2;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 160ms ease, color 160ms ease;
}

.close-map-btn:hover {
  background: rgba(43, 33, 26, 0.96);
  color: #ffffff;
}

.close-map-btn:focus-visible,
.map-action-btn:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.location-card {
  position: absolute;
  top: 16px;
  right: 68px;
  z-index: 10;
  background: #fbf5eb;
  border: 1px solid rgba(43, 33, 26, 0.24);
  border-radius: 8px;
  padding: 8px 14px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.16);
}

.loc-header {
  display: flex;
  align-items: center;
  gap: 6px;
}

.loc-svg {
  width: 15px;
  height: 15px;
  color: #9a5a2e;
  flex-shrink: 0;
}

.loc-title {
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 14px;
  font-weight: 600;
  color: #2b211a;
}

.loc-desc {
  font-size: 12px;
  color: #5e5042;
  margin: 2px 0 0 21px;
}

.map-viewport {
  width: 100%;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
  display: flex;
  align-items: center;
  justify-content: center;
}

.illustrated-map {
  width: 100%;
  height: 100%;
  display: block;
}

.player-map-pin .pin-pulse {
  animation: pulsePin 1.8s infinite ease-out;
}

@keyframes pulsePin {
  0% { r: 8; opacity: 0.75; }
  100% { r: 22; opacity: 0; }
}

.map-actions-bar {
  position: absolute;
  bottom: 16px;
  right: 16px;
  z-index: 10;
  display: flex;
  gap: 8px;
}

.map-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  background: rgba(24, 19, 15, 0.86);
  border: 1px solid rgba(246, 232, 208, 0.24);
  border-radius: 8px;
  padding: 8px 14px;
  color: #f6eee2;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.map-action-btn:hover {
  background: rgba(43, 33, 26, 0.96);
}

.map-action-btn svg {
  width: 16px;
  height: 16px;
}

.map-action-btn kbd {
  background: rgba(246, 238, 226, 0.16);
  border: 1px solid rgba(246, 238, 226, 0.28);
  color: #f6eee2;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
  padding: 1px 6px;
}

@media (prefers-reduced-motion: reduce) {
  .parchment-map-card,
  .map-viewport,
  .player-map-pin .pin-pulse {
    animation: none;
    transition: none;
  }
}
</style>
