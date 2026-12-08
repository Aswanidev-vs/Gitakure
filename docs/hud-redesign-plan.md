# HUD and map redesign plan

## Identity

Product UI designer with a field-guide/map overlay: the HUD serves the moment-to-moment state, while the map is a readable atlas of the place.

## Grounding

Gitakure is a peaceful low-poly countryside game for players who wander, meet villagers, and collect small memories. The existing `DESIGN.md` remains the source of truth for palette, typography, tone, and the field-note metaphor.

## Audit

- The current HUD has useful edge zoning and keyboard labels, but every surface uses the same dark rounded card treatment, which flattens priority.
- The map is decorative rather than navigational: its player pin uses hard-coded pixel math, landmarks are not data-driven, and live NPC/cat/boat positions are absent.
- The map modal and HUD use different visual languages: parchment atlas versus dark glass cards, with no shared marker or coordinate model.
- Player feedback is split across tiny vitals bars, a low-salience clock, and a utility dock that competes with gameplay instead of establishing a clear reading order.

## Direction delta

- Organizing principle: **field atlas**. The minimap is a live orientation instrument; the full map is the same instrument opened to read the whole valley.
- Structure: compact top-right map module, with the full map reusing the same routes, marker data, and projection function.
- Bold bet: live NPC, cat, and canoe markers are useful ambient information, so they update from the game snapshot rather than being approximated in the DOM.
- Kept quiet: no glow, gradient, or animated card effects in the HUD. Amber is reserved for the player and the current action; green and blue identify world features.

## Information hierarchy

```text
Top-left       day · season · weather · optional fps
Top-right      time, then live minimap with M affordance
Center-bottom  current interaction and key
Bottom-left    stamina / vitality with numeric values
Bottom-right   bag · notes · map · camera · menu
```

## Map contract

- Coordinate system: `+X` east, `+Z` south, `Y` ignored; the world map is the authored `256m × 256m` terrain square.
- `worldToMap()` is the only projection path and clamps out-of-range wilderness positions to the map edge.
- `GameSnapshot.mapMarkers` carries serializable static and dynamic markers at the existing 4 Hz snapshot cadence.
- The minimap and full map share `STATIC_MAP_MARKERS`, sampled river/road routes, and the same marker kind vocabulary.
- Navigation means map open/close, player-following, drag pan, wheel/button zoom, and recenter. Teleporting and route-finding stay out of this pass.

## Acceptance criteria

1. The player marker stays aligned with the actual Three.js X/Z position at the center and all four world edges.
2. Villagers, cat, and canoe move on both map surfaces as the game snapshot changes.
3. Minimap click, the `M` key, HUD Map, and touch Map all reach the same full map.
4. Full map pan, zoom, and recenter remain usable with keyboard, pointer, and reduced motion.
5. `bun run test`, `bun run typecheck`, and `bun run build` pass.
