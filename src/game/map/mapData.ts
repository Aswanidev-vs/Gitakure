/**
 * Shared map data for the Three.js snapshot and both Vue map surfaces.
 * World convention: +X is east, +Z is south, so increasing map Y moves south.
 */

export type MapMarkerKind =
  | 'player'
  | 'npc'
  | 'cat'
  | 'boat'
  | 'village'
  | 'campfire'
  | 'shrine'
  | 'pagoda'
  | 'bridge'
  | 'farm'
  | 'house'
  | 'dock'
  | 'bench'
  | 'poi';

export interface MapMarker {
  id: string;
  kind: MapMarkerKind;
  label: string;
  x: number;
  z: number;
  rotation?: number;
}

export interface MapViewport {
  width: number;
  height: number;
  padding?: number;
}

export interface MapPoint {
  x: number;
  y: number;
}

/** The authored terrain is a 256m square centered on the origin. */
export const WORLD_MAP_BOUNDS = Object.freeze({
  minX: -128,
  maxX: 128,
  minZ: -128,
  maxZ: 128,
});

/** Hand-authored locations are shared by the minimap and the full atlas. */
export const STATIC_MAP_MARKERS: readonly MapMarker[] = [
  { id: 'village', kind: 'village', label: 'Gitakure village', x: 18, z: -10 },
  { id: 'campfire', kind: 'campfire', label: 'Village campfire', x: 6, z: -2 },
  { id: 'bench', kind: 'bench', label: 'Riverside bench', x: 8.5, z: -1 },
  { id: 'shrine', kind: 'shrine', label: 'Kavu-Jinja shrine', x: -1, z: -48 },
  { id: 'pagoda', kind: 'pagoda', label: 'River pagoda', x: 0, z: -72 },
  { id: 'bridge', kind: 'bridge', label: 'Creek bridge', x: 18, z: -2 },
  { id: 'farm', kind: 'farm', label: 'Rice terraces', x: -20, z: 10 },
  { id: 'market', kind: 'house', label: 'Market stall', x: 10, z: 16 },
  { id: 'dock', kind: 'dock', label: 'Riverside dock', x: 9.5, z: 6 },
];

export type MapRoute = readonly (readonly [number, number])[];

function sampleRoute(minZ: number, maxZ: number, samples: number, xAt: (z: number) => number): MapRoute {
  return Array.from({ length: samples }, (_, index) => {
    const z = minZ + ((maxZ - minZ) * index) / (samples - 1);
    return [xAt(z), z] as const;
  });
}

/** Routes are sampled from the same functions used by the terrain. */
export const MAP_ROUTES = Object.freeze({
  river: sampleRoute(-128, 128, 25, (z) => Math.sin(z * 0.045) * 7.5),
  creek: sampleRoute(-26, 22, 9, (z) => 18 + Math.sin(z * 0.08) * 1.6),
  mainRoad: [
    [0, 38], [2, 18], [0, 0], [-4, -18], [-2, -36], [0, -52],
  ] as const,
  branchRoad: [
    [2, 6], [12, 2], [18, -2], [28, -8],
  ] as const,
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Project a world X/Z position onto a map viewport. Keeping the projection in
 * one pure function prevents the minimap and full map from drifting apart.
 */
export function worldToMap(x: number, z: number, viewport: MapViewport): MapPoint {
  const padding = viewport.padding ?? 0;
  const usableWidth = Math.max(0, viewport.width - padding * 2);
  const usableHeight = Math.max(0, viewport.height - padding * 2);
  const nx = (x - WORLD_MAP_BOUNDS.minX) / (WORLD_MAP_BOUNDS.maxX - WORLD_MAP_BOUNDS.minX);
  const nz = (z - WORLD_MAP_BOUNDS.minZ) / (WORLD_MAP_BOUNDS.maxZ - WORLD_MAP_BOUNDS.minZ);
  return {
    x: padding + clamp(nx, 0, 1) * usableWidth,
    y: padding + clamp(nz, 0, 1) * usableHeight,
  };
}
