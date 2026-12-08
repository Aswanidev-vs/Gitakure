<script setup lang="ts">
import { computed } from 'vue';
import { MAP_ROUTES, worldToMap, type MapMarker, type MapRoute } from '@/game/map/mapData';

const props = defineProps<{ markers: readonly MapMarker[] }>();

const emit = defineEmits<{ openMap: [] }>();

const miniViewport = { width: 100, height: 100, padding: 3 } as const;

const playerMarker = computed(() => props.markers.find((marker) => marker.kind === 'player'));
const playerPoint = computed(() => {
  const player = playerMarker.value;
  return player ? worldToMap(player.x, player.z, miniViewport) : null;
});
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
    aria-label="Open live valley map. Player, villagers, cat, and canoe positions update automatically."
    @click="emit('openMap')"
  >
    <span class="minimap-heading">
      <span>Valley map</span>
      <kbd class="keycap">M</kbd>
    </span>
    <span class="minimap-frame" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" fill="#7c9863" />
        <path :d="routes.river" class="map-route river-route" />
        <path :d="routes.creek" class="map-route creek-route" />
        <path :d="routes.mainRoad" class="map-route road-route" />
        <path :d="routes.branchRoad" class="map-route road-route" />
        <path d="M9 73 25 69 31 84 15 91Z" class="terrace-patch" />
        <circle cx="56" cy="46" r="9" class="village-patch" />
        <circle v-if="playerPoint" :cx="playerPoint.x" :cy="playerPoint.y" r="12" class="player-zone" />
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
    <span class="minimap-foot">Open the live map</span>
  </button>
</template>

<style scoped>
.minimap {
  display: grid;
  gap: 6px;
  width: 184px;
  padding: 8px;
  border: 1px solid rgba(216, 210, 189, 0.24);
  border-radius: 6px;
  background: rgba(27, 33, 29, 0.86);
  color: #f6eee2;
  font: inherit;
  text-align: left;
  cursor: pointer;
  pointer-events: auto;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.minimap:hover {
  background: rgba(27, 33, 29, 0.96);
  border-color: rgba(214, 146, 62, 0.62);
}

.minimap:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.minimap-heading,
.minimap-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.minimap-heading {
  padding: 0 2px;
  color: #f6eee2;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.minimap-foot {
  padding: 0 2px;
  color: rgba(246, 238, 226, 0.62);
  font-size: 10px;
}

.minimap-frame {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid rgba(246, 238, 226, 0.28);
  border-radius: 4px;
  background: #7c9863;
}

.minimap-frame svg {
  display: block;
  width: 100%;
  height: 100%;
}

.map-route {
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}

.river-route {
  stroke: #75b1c1;
  stroke-width: 7;
}

.creek-route {
  stroke: #75b1c1;
  stroke-width: 3;
}

.road-route {
  stroke: #d9ba83;
  stroke-width: 2;
  stroke-dasharray: 2.5 1.7;
}

.terrace-patch {
  fill: rgba(214, 178, 100, 0.62);
  stroke: rgba(110, 91, 48, 0.56);
  stroke-width: 0.8;
}

.village-patch {
  fill: rgba(107, 76, 54, 0.55);
  stroke: rgba(246, 238, 226, 0.3);
  stroke-width: 0.6;
}

.player-zone {
  fill: rgba(214, 146, 62, 0.16);
  stroke: rgba(246, 238, 226, 0.72);
  stroke-width: 0.7;
  stroke-dasharray: 1 1.5;
}

.map-marker {
  position: absolute;
  width: 7px;
  height: 7px;
  border: 1px solid rgba(246, 238, 226, 0.9);
  border-radius: 50%;
  pointer-events: none;
}

.marker-player {
  width: 12px;
  height: 12px;
  border: 2px solid #f6eee2;
  border-radius: 2px;
  background: #d6923e;
  clip-path: polygon(50% 0, 100% 100%, 50% 72%, 0 100%);
}

.marker-npc {
  background: #d8d2bd;
}

.marker-cat {
  border-radius: 2px;
  background: #e2ad72;
}

.marker-boat {
  border-radius: 2px;
  background: #8aa6b5;
}

.marker-shrine,
.marker-pagoda {
  background: #b75e4b;
}

.marker-campfire,
.marker-bench,
.marker-bridge,
.marker-farm,
.marker-house,
.marker-dock,
.marker-village,
.marker-poi {
  width: 6px;
  height: 6px;
  border-radius: 2px;
  background: #5d7f67;
}

.keycap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 1px solid rgba(246, 238, 226, 0.24);
  border-radius: 3px;
  background: rgba(246, 238, 226, 0.12);
  color: rgba(246, 238, 226, 0.88);
  font: 600 10px/1 inherit;
}

@media (max-width: 640px) {
  .minimap {
    width: 148px;
    padding: 6px;
  }

  .minimap-foot {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .minimap {
    transition: none;
  }
}
</style>
