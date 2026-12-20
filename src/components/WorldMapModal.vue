<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MAP_ROUTES, type MapMarker, type MapRoute, worldToMap } from '@/game/map/mapData';
import { useDialogFocus } from '@/composables/useDialogFocus';

const props = defineProps<{
  open: boolean;
  markers: readonly MapMarker[];
}>();

const emit = defineEmits<{ close: [] }>();

const mapCard = ref<HTMLElement | null>(null);
const mapSurface = ref<SVGSVGElement | null>(null);
useDialogFocus(mapCard, () => props.open, () => mapSurface.value);
const zoomLevel = ref(1);
const pan = ref({ x: 0, y: 0 });
const followPlayer = ref(true);
const dragging = ref(false);
const pointerId = ref(-1);
const lastPointer = ref({ x: 0, y: 0 });

const mapViewport = { width: 800, height: 520, padding: 24 } as const;
const playerMarker = computed(() => props.markers.find((marker) => marker.kind === 'player'));
const villagers = computed(() => props.markers.filter((marker) => marker.kind === 'npc'));

function pointFor(x: number, z: number) {
  return worldToMap(x, z, mapViewport);
}

function routePath(route: MapRoute): string {
  return route.map(([x, z], index) => {
    const point = pointFor(x, z);
    return `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
  }).join(' ');
}

const routes = computed(() => ({
  river: routePath(MAP_ROUTES.river),
  creek: routePath(MAP_ROUTES.creek),
  mainRoad: routePath(MAP_ROUTES.mainRoad),
  branchRoad: routePath(MAP_ROUTES.branchRoad),
}));

const mapMarkers = computed(() => props.markers.filter((marker) => marker.kind !== 'player'));

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function boundedPan(value: { x: number; y: number }): { x: number; y: number } {
  return {
    x: clamp(value.x, mapViewport.width * (1 - zoomLevel.value), 0),
    y: clamp(value.y, mapViewport.height * (1 - zoomLevel.value), 0),
  };
}

const followTransform = computed(() => {
  const player = playerMarker.value;
  if (!player) return { x: 0, y: 0 };
  const point = pointFor(player.x, player.z);
  return boundedPan({
    x: mapViewport.width / 2 - point.x * zoomLevel.value,
    y: mapViewport.height / 2 - point.y * zoomLevel.value,
  });
});

const mapTransform = computed(() => {
  const offset = followPlayer.value ? followTransform.value : boundedPan(pan.value);
  return `translate(${offset.x.toFixed(2)} ${offset.y.toFixed(2)}) scale(${zoomLevel.value})`;
});

function markerTransform(marker: MapMarker): string {
  const point = pointFor(marker.x, marker.z);
  const rotation = marker.kind === 'player' ? ((marker.rotation ?? 0) * 180) / Math.PI : 0;
  return `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) rotate(${rotation.toFixed(2)})`;
}

function setZoom(next: number): void {
  const previous = zoomLevel.value;
  zoomLevel.value = clamp(next, 1, 1.8);
  if (followPlayer.value || previous === zoomLevel.value) return;
  const ratio = zoomLevel.value / previous;
  pan.value = boundedPan({
    x: mapViewport.width / 2 - (mapViewport.width / 2 - pan.value.x) * ratio,
    y: mapViewport.height / 2 - (mapViewport.height / 2 - pan.value.y) * ratio,
  });
}

function recenter(): void {
  followPlayer.value = true;
  pan.value = { x: 0, y: 0 };
}

function onWheel(event: WheelEvent): void {
  event.preventDefault();
  setZoom(zoomLevel.value + (event.deltaY < 0 ? 0.12 : -0.12));
}

function onPointerDown(event: PointerEvent): void {
  const target = event.currentTarget;
  if (!(target instanceof SVGSVGElement)) return;
  event.preventDefault();
  if (followPlayer.value) pan.value = followTransform.value;
  followPlayer.value = false;
  dragging.value = true;
  pointerId.value = event.pointerId;
  lastPointer.value = { x: event.clientX, y: event.clientY };
  target.setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value || event.pointerId !== pointerId.value) return;
  const target = event.currentTarget;
  if (!(target instanceof SVGSVGElement)) return;
  const rect = target.getBoundingClientRect();
  const scaleX = mapViewport.width / Math.max(1, rect.width);
  const scaleY = mapViewport.height / Math.max(1, rect.height);
  pan.value = boundedPan({
    x: pan.value.x + (event.clientX - lastPointer.value.x) * scaleX / zoomLevel.value,
    y: pan.value.y + (event.clientY - lastPointer.value.y) * scaleY / zoomLevel.value,
  });
  lastPointer.value = { x: event.clientX, y: event.clientY };
}

function onPointerUp(event: PointerEvent): void {
  if (event.pointerId !== pointerId.value) return;
  dragging.value = false;
  pointerId.value = -1;
}

function onKey(event: KeyboardEvent): void {
  if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    setZoom(zoomLevel.value + 0.12);
  } else if (event.key === '-') {
    event.preventDefault();
    setZoom(zoomLevel.value - 0.12);
  } else if (event.key.toLowerCase() === 'r') {
    event.preventDefault();
    recenter();
  }
}

watch(() => props.open, (open) => {
  if (!open) return;
  zoomLevel.value = 1;
  pan.value = { x: 0, y: 0 };
  followPlayer.value = true;
});
</script>

<template>
  <div v-if="open" class="map-backdrop" @click.self="emit('close')">
    <section ref="mapCard" class="map-card" role="dialog" aria-modal="true" aria-labelledby="map-title" tabindex="-1">
      <header class="map-header">
        <div class="map-heading">
          <p class="map-kicker">Field atlas</p>
          <h2 id="map-title">Gitakure valley</h2>
          <p class="map-subtitle">Drag to look around · scroll to zoom · R to recenter</p>
        </div>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <div class="map-body">
        <svg
          ref="mapSurface"
          class="map-surface"
          :class="{ 'is-dragging': dragging }"
          viewBox="0 0 800 520"
          role="img"
          aria-label="Live map of Gitakure valley"
          tabindex="0"
          xmlns="http://www.w3.org/2000/svg"
          @wheel="onWheel"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @keydown="onKey"
        >
          <rect width="800" height="520" class="atlas-field" />
          <g :transform="mapTransform" class="map-layer">
            <path d="M24 128 Q 170 62 320 118 T 560 90 T 776 120" class="ridge-line" />
            <path :d="routes.river" class="atlas-route atlas-river" />
            <path :d="routes.creek" class="atlas-route atlas-creek" />
            <path :d="routes.mainRoad" class="atlas-route atlas-road" />
            <path :d="routes.branchRoad" class="atlas-route atlas-road" />
            <path d="M92 366 250 346 320 454 140 490Z" class="atlas-terrace" />
            <path d="M118 391 268 369M144 420 292 399M166 450 311 431" class="atlas-terrace-lines" />
            <rect x="334" y="230" width="132" height="102" rx="6" class="atlas-village" />
            <path d="M400 215v130M335 280h130" class="atlas-grid" />

            <g v-for="marker in mapMarkers" :key="marker.id" :transform="markerTransform(marker)" class="atlas-marker">
              <title>{{ marker.label }}</title>
              <rect v-if="marker.kind === 'shrine' || marker.kind === 'pagoda'" x="-6" y="-6" width="12" height="12" rx="2" class="marker-sacred" />
              <rect v-else-if="marker.kind === 'npc'" x="-5" y="-5" width="10" height="10" rx="2" class="marker-npc" />
              <rect v-else-if="marker.kind === 'cat' || marker.kind === 'boat'" x="-6" y="-6" width="12" height="12" rx="2" class="marker-companion" />
              <rect v-else x="-6" y="-6" width="12" height="12" rx="2" :class="`marker-${marker.kind}`" />
            </g>

            <g v-if="playerMarker" :transform="markerTransform(playerMarker)" class="atlas-player">
              <title>You are here</title>
              <path d="M0 -12 8 8 0 4 -8 8Z" />
            </g>
          </g>
        </svg>

        <aside class="map-legend" aria-label="Map legend">
          <div class="legend-heading">Reading the valley</div>
          <div class="legend-row"><span class="legend-swatch player-swatch"></span><span class="legend-name">You</span></div>
          <div class="legend-row"><span class="legend-swatch villager-swatch"></span><span class="legend-name">Villagers</span><strong class="legend-figure">{{ villagers.length }}</strong></div>
          <div class="legend-row"><span class="legend-swatch place-swatch"></span><span class="legend-name">Fixed places</span></div>
          <div class="legend-row"><span class="legend-swatch water-swatch"></span><span class="legend-name">River and creek</span></div>
        </aside>
      </div>

      <footer class="map-actions-bar">
        <div class="zoom-group">
          <button class="map-action-btn" type="button" @click="setZoom(zoomLevel - 0.12)" aria-label="Zoom out">−</button>
          <span class="zoom-readout">{{ Math.round(zoomLevel * 100) }}%</span>
          <button class="map-action-btn" type="button" @click="setZoom(zoomLevel + 0.12)" aria-label="Zoom in">+</button>
        </div>
        <button class="quiet-btn recenter-btn" type="button" @click="recenter">Recenter on you</button>
        <button class="quiet-btn" type="button" @click="emit('close')"><kbd class="keycap">Esc</kbd><span>Close</span></button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.map-backdrop {
  position: fixed;
  inset: 0;
  z-index: 480;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--gk-scrim);
  font-family: var(--font-body);
}

/* The Leaf at modal scale: opaque indigo, 1px boundary, radius 12, one shadow. */
.map-card {
  display: flex;
  flex-direction: column;
  width: min(880px, 94vw);
  max-height: min(90vh, 760px);
  overflow: hidden;
  border: 1px solid var(--parchment-border);
  border-radius: 12px;
  background: var(--n-800);
  color: var(--n-50);
  box-shadow: var(--gk-shadow);
  animation: leaf-in var(--gk-motion-modal) var(--gk-ease);
}

@keyframes leaf-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

.map-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--n-600);
}

.map-heading {
  min-width: 0;
}

.map-kicker {
  margin: 0 0 2px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: 0.02em;
  color: var(--n-400);
}

h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-50);
}

.map-subtitle {
  margin: 4px 0 0;
  max-width: 68ch;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

.text-close {
  flex: none;
  min-width: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.text-close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

.map-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 176px;
  gap: 16px;
  padding: 16px 20px;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.map-surface {
  display: block;
  width: 100%;
  min-height: 300px;
  max-height: min(58vh, 500px);
  overflow: hidden;
  border: 1px solid var(--parchment-border);
  border-radius: 6px;
  background: var(--n-950);
  cursor: grab;
  touch-action: none;
}

.map-surface.is-dragging { cursor: grabbing; }

/* The atlas is cloth: one indigo field, features as flat threads of the world's
   own materials, and brass reserved for fixed places. */
.atlas-field { fill: var(--n-950); }
.atlas-route { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.atlas-river { stroke: #3e6e74; stroke-width: 22; }
.atlas-creek { stroke: #6fa0a0; stroke-width: 8; }
.atlas-road { stroke: #a55b3e; stroke-width: 5; stroke-dasharray: 12 7; }
.ridge-line { fill: none; stroke: var(--n-600); stroke-width: 18; }
.atlas-terrace { fill: none; stroke: #7c9a45; stroke-width: 2; }
.atlas-terrace-lines { fill: none; stroke: #7c9a45; stroke-width: 1.5; }
.atlas-village { fill: var(--n-600); stroke: var(--n-400); stroke-width: 1.5; }
.atlas-grid { stroke: var(--n-400); stroke-width: 1; }
.atlas-marker { stroke: var(--n-950); stroke-width: 1.5; }
.marker-sacred { fill: var(--accent-secondary); }
.marker-npc { fill: var(--n-200); }
.marker-companion { fill: var(--n-100); }
.marker-village { fill: var(--accent-primary); }
.marker-campfire,
.marker-bench,
.marker-bridge,
.marker-farm,
.marker-house,
.marker-dock,
.marker-poi { fill: var(--accent-primary); }
.atlas-player path { fill: var(--n-50); stroke: var(--n-950); stroke-width: 2; }

.map-legend {
  align-self: start;
  display: grid;
  gap: 10px;
  padding-left: 16px;
  border-left: 1px solid var(--n-600);
}

.legend-heading {
  margin-bottom: 2px;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.legend-row {
  display: grid;
  grid-template-columns: 12px 1fr auto;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

.legend-name { color: var(--n-200); }
.legend-figure { font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--n-50); }
.legend-swatch { width: 10px; height: 10px; border: 1px solid var(--n-950); border-radius: 2px; }
.player-swatch { background: var(--n-50); }
.villager-swatch { background: var(--n-200); }
.place-swatch { background: var(--accent-primary); }
.water-swatch { border: 0; border-radius: 0; background: #3e6e74; }

.map-actions-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--n-600);
}

.zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: auto;
}

.map-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.map-action-btn:hover {
  background: var(--n-600);
}

.zoom-readout {
  min-width: 52px;
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  color: var(--n-50);
  text-align: center;
}

.quiet-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.quiet-btn:hover {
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
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

@media (max-width: 760px) {
  .map-body { grid-template-columns: 1fr; }
  .map-legend {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding-left: 0;
    padding-top: 12px;
    border-left: 0;
    border-top: 1px solid var(--n-600);
  }
  .legend-heading { grid-column: 1 / -1; }
  .recenter-btn { flex: 1; }
}

@media (max-width: 520px) {
  .map-header, .map-body, .map-actions-bar {
    padding-left: 12px;
    padding-right: 12px;
  }
  .map-actions-bar { flex-wrap: wrap; }
  .quiet-btn.recenter-btn { order: 5; width: 100%; }
}
</style>
