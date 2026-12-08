<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { MAP_ROUTES, type MapMarker, type MapRoute, worldToMap } from '@/game/map/mapData';

const props = defineProps<{
  open: boolean;
  markers: readonly MapMarker[];
}>();

const emit = defineEmits<{ close: [] }>();

const mapSurface = ref<SVGSVGElement | null>(null);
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
  void nextTick(() => mapSurface.value?.focus());
});
</script>

<template>
  <div v-if="open" class="map-backdrop" @click.self="emit('close')">
    <section class="map-card" role="dialog" aria-modal="true" aria-labelledby="map-title">
      <header class="map-header">
        <div>
          <p class="map-kicker">Field atlas</p>
          <h2 id="map-title">Gitakure valley</h2>
          <p class="map-subtitle">Drag to look around · scroll to zoom · R to recenter</p>
        </div>
        <button class="close-map-btn" type="button" aria-label="Close map" @click="emit('close')">×</button>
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
          <rect width="800" height="520" fill="#91ae76" />
          <g :transform="mapTransform" class="map-layer">
            <path d="M24 128 Q 170 62 320 118 T 560 90 T 776 120" class="ridge-line" />
            <path :d="routes.river" class="atlas-route atlas-river" />
            <path :d="routes.creek" class="atlas-route atlas-creek" />
            <path :d="routes.mainRoad" class="atlas-route atlas-road" />
            <path :d="routes.branchRoad" class="atlas-route atlas-road" />
            <path d="M92 366 250 346 320 454 140 490Z" class="atlas-terrace" />
            <path d="M118 391 268 369M144 420 292 399M166 450 311 431" class="atlas-terrace-lines" />
            <rect x="334" y="230" width="132" height="102" rx="38" class="atlas-village" />
            <path d="M400 215v130M335 280h130" class="atlas-grid" />

            <g v-for="marker in mapMarkers" :key="marker.id" :transform="markerTransform(marker)" class="atlas-marker">
              <title>{{ marker.label }}</title>
              <circle v-if="marker.kind === 'shrine' || marker.kind === 'pagoda'" r="10" class="marker-sacred" />
              <rect v-else-if="marker.kind === 'npc'" x="-5" y="-5" width="10" height="10" rx="5" class="marker-npc" />
              <rect v-else-if="marker.kind === 'cat' || marker.kind === 'boat'" x="-6" y="-6" width="12" height="12" rx="2" class="marker-companion" />
              <rect v-else x="-6" y="-6" width="12" height="12" rx="3" :class="`marker-${marker.kind}`" />
            </g>

            <g v-if="playerMarker" :transform="markerTransform(playerMarker)" class="atlas-player">
              <title>You are here</title>
              <circle r="16" class="player-ring" />
              <path d="M0 -12 8 8 0 4 -8 8Z" />
            </g>
          </g>
        </svg>

        <aside class="map-legend" aria-label="Map legend">
          <div class="legend-heading">Reading the valley</div>
          <div class="legend-row"><span class="legend-swatch player-swatch"></span><span>You</span></div>
          <div class="legend-row"><span class="legend-swatch villager-swatch"></span><span>Villagers</span><strong>{{ villagers.length }}</strong></div>
          <div class="legend-row"><span class="legend-swatch place-swatch"></span><span>Places</span></div>
          <div class="legend-row"><span class="legend-swatch water-swatch"></span><span>River and creek</span></div>
        </aside>
      </div>

      <footer class="map-actions-bar">
        <button class="map-action-btn" type="button" @click="setZoom(zoomLevel - 0.12)" aria-label="Zoom out">−</button>
        <span class="zoom-readout">{{ Math.round(zoomLevel * 100) }}%</span>
        <button class="map-action-btn" type="button" @click="setZoom(zoomLevel + 0.12)" aria-label="Zoom in">+</button>
        <button class="map-action-btn recenter-btn" type="button" @click="recenter">Recenter on you</button>
        <button class="map-action-btn" type="button" @click="emit('close')"><kbd>Esc</kbd><span>Close</span></button>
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
  padding: 20px;
  background: rgba(15, 19, 16, 0.76);
  font-family: var(--font-body, 'Zen Kaku Gothic New', system-ui, sans-serif);
}

.map-card {
  width: min(960px, 96vw);
  overflow: hidden;
  border: 1px solid rgba(43, 33, 26, 0.38);
  border-radius: 8px;
  background: #f6eee2;
  color: #2b211a;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.44);
}

.map-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid rgba(43, 33, 26, 0.2);
}

.map-kicker {
  margin: 0 0 2px;
  color: #9a5a2e;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

h2 {
  margin: 0;
  font: 600 26px/1.1 var(--font-display, Georgia, serif);
}

.map-subtitle {
  margin: 6px 0 0;
  color: #5e5042;
  font-size: 12px;
}

.close-map-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(43, 33, 26, 0.28);
  border-radius: 6px;
  background: transparent;
  color: #2b211a;
  font-size: 24px;
  line-height: 1;
  cursor: pointer;
}

.close-map-btn:hover,
.close-map-btn:focus-visible,
.map-action-btn:hover,
.map-action-btn:focus-visible {
  border-color: #9a5a2e;
  background: rgba(154, 90, 46, 0.1);
}

.close-map-btn:focus-visible,
.map-action-btn:focus-visible,
.map-surface:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.map-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 174px;
  gap: 16px;
  padding: 16px 20px 18px;
}

.map-surface {
  display: block;
  width: 100%;
  min-height: 320px;
  max-height: min(60vh, 520px);
  overflow: hidden;
  border: 1px solid rgba(43, 33, 26, 0.35);
  border-radius: 4px;
  background: #91ae76;
  cursor: grab;
  touch-action: none;
}

.map-surface.is-dragging { cursor: grabbing; }
.atlas-route { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.atlas-river { stroke: #4f94ad; stroke-width: 24; }
.atlas-creek { stroke: #6aaec0; stroke-width: 10; }
.atlas-road { stroke: #ddbd88; stroke-width: 7; stroke-dasharray: 12 7; }
.ridge-line { fill: none; stroke: rgba(75, 105, 61, 0.46); stroke-width: 18; }
.atlas-terrace { fill: rgba(211, 180, 106, 0.72); stroke: rgba(110, 91, 48, 0.6); stroke-width: 2; }
.atlas-terrace-lines { fill: none; stroke: rgba(150, 122, 61, 0.62); stroke-width: 2; }
.atlas-village { fill: rgba(109, 78, 55, 0.45); stroke: rgba(67, 49, 38, 0.68); stroke-width: 2; }
.atlas-grid { stroke: rgba(246, 238, 226, 0.26); stroke-width: 1; }
.atlas-marker { stroke: #f6eee2; stroke-width: 1.5; }
.marker-sacred { fill: #b75e4b; }
.marker-npc { fill: #d8d2bd; }
.marker-companion { fill: #e2ad72; }
.marker-village { fill: #9a5a2e; }
.marker-campfire,
.marker-bench,
.marker-bridge,
.marker-farm,
.marker-house,
.marker-dock,
.marker-poi { fill: #5d7f67; }
.atlas-player path { fill: #d6923e; stroke: #2b211a; stroke-width: 2; }
.player-ring { fill: rgba(214, 146, 62, 0.18); stroke: #d6923e; stroke-width: 2; stroke-dasharray: 4 4; }

.map-legend {
  align-self: start;
  display: grid;
  gap: 10px;
  padding: 12px;
  border-left: 1px solid rgba(43, 33, 26, 0.18);
  color: #5e5042;
  font-size: 12px;
}

.legend-heading {
  margin-bottom: 2px;
  color: #2b211a;
  font: 600 16px/1.2 var(--font-display, Georgia, serif);
}

.legend-row {
  display: grid;
  grid-template-columns: 12px 1fr auto;
  align-items: center;
  gap: 8px;
}

.legend-row strong { color: #2b211a; font-variant-numeric: tabular-nums; }
.legend-swatch { width: 9px; height: 9px; border: 1px solid #2b211a; border-radius: 50%; }
.player-swatch { background: #d6923e; }
.villager-swatch { background: #d8d2bd; }
.place-swatch { border-radius: 2px; background: #5d7f67; }
.water-swatch { border: 0; border-radius: 0; background: #4f94ad; }

.map-actions-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid rgba(43, 33, 26, 0.2);
}

.map-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 44px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid rgba(43, 33, 26, 0.26);
  border-radius: 5px;
  background: transparent;
  color: #2b211a;
  font: 500 13px/1 var(--font-body, system-ui, sans-serif);
  cursor: pointer;
}

.zoom-readout {
  min-width: 46px;
  color: #5e5042;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.map-action-btn kbd {
  padding: 2px 5px;
  border: 1px solid rgba(43, 33, 26, 0.25);
  border-radius: 3px;
  background: rgba(43, 33, 26, 0.08);
  font: 600 11px/1 var(--font-body, system-ui, sans-serif);
}

@media (max-width: 760px) {
  .map-body { grid-template-columns: 1fr; }
  .map-legend { grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid rgba(43, 33, 26, 0.18); border-left: 0; }
  .legend-heading { grid-column: 1 / -1; }
  .recenter-btn { flex: 1; }
}

@media (max-width: 520px) {
  .map-backdrop { padding: 10px; }
  .map-header, .map-body { padding-left: 12px; padding-right: 12px; }
  .map-actions-bar { flex-wrap: wrap; padding-left: 12px; padding-right: 12px; }
  .map-action-btn.recenter-btn { order: 5; width: 100%; }
  h2 { font-size: 22px; }
}

@media (prefers-reduced-motion: reduce) {
  .close-map-btn,
  .map-action-btn { transition: none; }
}
</style>
