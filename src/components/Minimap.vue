<script setup lang="ts">
import { computed, useId } from 'vue';
import { MAP_ROUTES, worldToMap, type MapMarker, type MapRoute } from '@/game/map/mapData';

const props = defineProps<{ markers: readonly MapMarker[] }>();

const emit = defineEmits<{ openMap: [] }>();

const uid = `mm-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

const miniViewport = { width: 100, height: 100, padding: 3 } as const;

const playerMarker = computed(() => props.markers.find((marker) => marker.kind === 'player'));
const visibleMarkers = computed(() => props.markers.filter((marker) => marker.kind !== 'player'));

function markerStyle(marker: MapMarker): Record<string, string> {
  const point = worldToMap(marker.x, marker.z, miniViewport);
  const heading = ((marker.rotation ?? 0) * 180) / Math.PI;
  const baseRotation = marker.kind === 'cat' || marker.kind === 'boat' ? 45 : 0;
  const rotation = baseRotation + (marker.kind === 'player' || marker.kind === 'boat' ? heading : 0);
  return {
    left: `${point.x}%`,
    top: `${point.y}%`,
    transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
  };
}

function routePath(route: MapRoute): string {
  return route.map(([x, z], index) => {
    const point = worldToMap(x, z, miniViewport);
    return `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
  }).join(' ');
}

const routes = computed(() => ({
  river: routePath(MAP_ROUTES.river),
  creek: routePath(MAP_ROUTES.creek),
  mainRoad: routePath(MAP_ROUTES.mainRoad),
  branchRoad: routePath(MAP_ROUTES.branchRoad),
}));
</script>

<template>
  <button
    class="minimap"
    type="button"
    aria-label="Open the valley map"
    @click="emit('openMap')"
  >
    <span class="minimap-frame" aria-hidden="true">
      <span class="minimap-window">
        <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient :id="`${uid}-land`" cx="42%" cy="38%" r="76%">
              <stop offset="0%" stop-color="#f5e1b5" />
              <stop offset="55%" stop-color="#dcbb86" />
              <stop offset="100%" stop-color="#b48755" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" :fill="`url(#${uid}-land)`" />

          <!-- softly painted groves, paddies and terraces -->
          <circle cx="21" cy="19" r="9" class="map-grove" />
          <circle cx="33" cy="24" r="6" class="map-grove" />
          <circle cx="82" cy="30" r="7" class="map-grove" />
          <path d="M60 66 Q73 59 84 66 Q89 79 73 84 Q58 80 60 66Z" class="map-paddy" />
          <path d="M9 73 25 69 31 84 15 91Z" class="map-terrace" />

          <!-- rivers and roads -->
          <path :d="routes.river" class="map-route map-river" />
          <path :d="routes.river" class="map-route map-river-sheen" />
          <path :d="routes.creek" class="map-route map-creek" />
          <path :d="routes.mainRoad" class="map-route map-road" />
          <path :d="routes.branchRoad" class="map-route map-road" />

          <!-- the village cluster -->
          <rect x="48" y="38" width="16" height="16" rx="3" class="map-village" />
          <path d="M51 43h10l-2-4h-6Z" class="map-roof" />
          <path d="M52 48h8l-1.6-3.4h-4.8Z" class="map-roof map-roof-soft" />
        </svg>

        <span
          v-for="marker in visibleMarkers"
          :key="marker.id"
          class="map-marker"
          :class="`marker-${marker.kind}`"
          :style="markerStyle(marker)"
        ></span>
        <span
          v-if="playerMarker"
          class="map-marker marker-player"
          :style="markerStyle(playerMarker)"
        ></span>
      </span>
    </span>
    <kbd class="minimap-key" aria-hidden="true">M</kbd>
  </button>
</template>

<style scoped>
.minimap {
  --minimap-size: 148px;
  position: relative;
  display: block;
  width: var(--minimap-size);
  height: var(--minimap-size);
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--hud-cream, #fff3dc);
  font: inherit;
  cursor: pointer;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
}

/* Brass rim around a round map window: warm, tactile, clearly a game map. */
.minimap-frame {
  display: block;
  width: 100%;
  height: 100%;
  padding: 4px;
  border-radius: 50%;
  background: conic-gradient(
    from 210deg,
    #f9dc9c 0deg,
    #cf9238 70deg,
    #f2b23c 150deg,
    #8f5c28 230deg,
    #f7d48a 310deg,
    #f9dc9c 360deg
  );
  box-shadow: 0 8px 22px rgba(10, 7, 4, 0.42), 0 0 0 1px rgba(36, 22, 13, 0.65),
    inset 0 1px 2px rgba(255, 248, 230, 0.65);
  transition: box-shadow var(--gk-motion-state) var(--gk-ease), filter var(--gk-motion-state) var(--gk-ease);
}

.minimap:hover .minimap-frame {
  filter: brightness(1.06);
  box-shadow: 0 8px 24px rgba(10, 7, 4, 0.46), 0 0 0 2px rgba(247, 212, 138, 0.85),
    inset 0 1px 2px rgba(255, 248, 230, 0.65);
}

.minimap-window {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  background: #dcbb86;
  box-shadow: inset 0 0 0 1px rgba(58, 36, 20, 0.55), inset 0 0 18px rgba(46, 26, 12, 0.35);
}

/* Soft vignette + top sheen so markers pop over the bright parchment. */
.minimap-window::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(
    circle at 42% 36%,
    rgba(255, 244, 214, 0.12) 0%,
    rgba(255, 244, 214, 0) 46%,
    rgba(44, 25, 12, 0.4) 100%
  );
  box-shadow: inset 0 2px 10px rgba(255, 240, 210, 0.18);
}

.minimap-window svg {
  display: block;
  width: 100%;
  height: 100%;
}

.map-grove {
  fill: #9aa86a;
  opacity: 0.6;
}

.map-paddy {
  fill: #a9b26d;
  stroke: #7f8b4f;
  stroke-width: 0.8;
  opacity: 0.85;
}

.map-terrace {
  fill: #b7955b;
  stroke: #8d6c3f;
  stroke-width: 0.8;
  opacity: 0.9;
}

.map-route {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.map-river {
  stroke: #5a8d8c;
  stroke-width: 7.5;
}

.map-river-sheen {
  stroke: #d7ebe0;
  stroke-width: 1.4;
  opacity: 0.5;
}

.map-creek {
  stroke: #6a9a95;
  stroke-width: 2.6;
}

.map-road {
  stroke: rgba(74, 47, 28, 0.68);
  stroke-width: 1.5;
  stroke-dasharray: 2.6 2;
}

.map-village {
  fill: #b25b3c;
  stroke: #f8e7c4;
  stroke-width: 0.9;
}

.map-roof {
  fill: #8e3f2f;
}

.map-roof-soft {
  fill: #c97a50;
}

.map-marker {
  position: absolute;
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: #9a4a30;
  box-shadow: 0 0 0 1.5px #fff3dc, 0 1px 3px rgba(38, 22, 12, 0.5);
  pointer-events: none;
}

/* Fixed places carry the warm terracotta / brass / olive accents. */
.marker-village,
.marker-house {
  background: #b25b3c;
}

.marker-shrine,
.marker-pagoda {
  background: #9c3b28;
}

.marker-campfire {
  background: #d9842a;
}

.marker-bench,
.marker-bridge,
.marker-dock,
.marker-poi {
  background: #a9772f;
}

.marker-farm {
  background: #6f7f3f;
}

.marker-npc {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f8e7c4;
  box-shadow: 0 0 0 1.5px #6b4a32, 0 1px 2px rgba(30, 18, 10, 0.45);
}

.marker-cat {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: #f2b23c;
  box-shadow: 0 0 0 1.5px #6b4a32, 0 1px 2px rgba(30, 18, 10, 0.45);
}

.marker-boat {
  width: 10px;
  height: 6px;
  border-radius: 2px 2px 4px 4px;
  background: #f3e2bd;
  box-shadow: 0 0 0 1.5px #4f7a78, 0 1px 2px rgba(30, 18, 10, 0.4);
}

/* A cream arrow that turns with the player's heading. */
.marker-player {
  z-index: 2;
  width: 11px;
  height: 13px;
  border-radius: 0;
  background: #fff6e2;
  clip-path: polygon(50% 0%, 100% 100%, 50% 76%, 0% 100%);
  box-shadow: none;
  filter: drop-shadow(0 0 1.2px rgba(38, 22, 12, 0.95)) drop-shadow(0 1.5px 2px rgba(30, 18, 10, 0.5));
}

.minimap-key {
  position: absolute;
  right: -3px;
  bottom: 3px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border: 1px solid rgba(242, 178, 60, 0.65);
  border-radius: 999px;
  background: rgba(24, 17, 13, 0.86);
  font-family: var(--font-body);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--hud-cream, #fff3dc);
  box-shadow: 0 2px 6px rgba(8, 5, 3, 0.4), inset 0 1px 0 rgba(255, 240, 214, 0.12);
}

@media (max-width: 1100px), (max-height: 680px) {
  .minimap {
    --minimap-size: 128px;
  }
}

@media (max-width: 640px) {
  .minimap {
    --minimap-size: 112px;
  }
}

/* No keyboard on a touch screen: the keycap is noise. */
@media (pointer: coarse) {
  .minimap-key {
    display: none;
  }
}

@media (pointer: coarse) and (orientation: portrait) {
  .minimap {
    --minimap-size: 104px;
  }
}

@media (pointer: coarse) and (orientation: portrait) and (max-height: 700px) {
  .minimap {
    --minimap-size: 90px;
  }
}

@media (pointer: coarse) and (orientation: landscape) {
  .minimap {
    --minimap-size: 96px;
  }
}
</style>
