<script setup lang="ts">
import { computed } from 'vue';
import { MAP_ROUTES, worldToMap, type MapMarker, type MapRoute } from '@/game/map/mapData';

const props = defineProps<{ markers: readonly MapMarker[] }>();

const emit = defineEmits<{ openMap: [] }>();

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
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" class="map-ground" />
        <path :d="routes.river" class="map-route map-river" />
        <path :d="routes.creek" class="map-route map-creek" />
        <path :d="routes.mainRoad" class="map-route map-road" />
        <path :d="routes.branchRoad" class="map-route map-road" />
        <path d="M9 73 25 69 31 84 15 91Z" class="map-terrace" />
        <rect x="48" y="38" width="16" height="16" rx="2" class="map-village" />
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
    <kbd class="minimap-key" aria-hidden="true">M</kbd>
  </button>
</template>

<style scoped>
.minimap {
  display: grid;
  justify-items: center;
  gap: 6px;
  width: 160px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--n-50);
  font: inherit;
  cursor: pointer;
  pointer-events: auto;
}

/* 160px square, opaque indigo backing, 1px boundary, kasavu hem on the bottom. */
.minimap-frame {
  position: relative;
  display: block;
  width: 160px;
  height: 160px;
  overflow: hidden;
  border: 1px solid var(--parchment-border);
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 6px;
  background: var(--n-800);
  transition: border-color var(--gk-motion-state) var(--gk-ease);
}

.minimap-frame::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--gk-hem-under);
}

.minimap:hover .minimap-frame {
  border-color: var(--n-200);
  border-bottom-color: var(--gk-hem);
}

.minimap-frame svg {
  display: block;
  width: 100%;
  height: 100%;
}

.map-ground {
  fill: var(--n-800);
}

.map-route {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.map-river {
  stroke: var(--parchment-border);
  stroke-width: 7;
}

.map-creek {
  stroke: var(--parchment-border);
  stroke-width: 3;
}

.map-road {
  stroke: var(--n-600);
  stroke-width: 1.6;
  stroke-dasharray: 2.5 1.7;
}

.map-terrace {
  fill: var(--n-600);
}

.map-village {
  fill: var(--n-600);
  stroke: var(--n-400);
  stroke-width: 0.8;
}

.map-marker {
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: var(--n-200);
  pointer-events: none;
}

/* Brass marks fixed places only — never a passing cat, never a goal. */
.marker-shrine,
.marker-pagoda,
.marker-campfire,
.marker-bench,
.marker-bridge,
.marker-farm,
.marker-house,
.marker-dock,
.marker-village,
.marker-poi {
  background: var(--accent-primary);
}

.marker-player {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--n-50);
}

.minimap-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--n-600);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--n-50);
}

@media (max-width: 640px) {
  .minimap {
    width: 132px;
  }

  .minimap-frame {
    width: 132px;
    height: 132px;
  }
}

/* No keyboard on a touch screen: the keycap is noise. */
@media (pointer: coarse) {
  .minimap-key {
    display: none;
  }
}
</style>
