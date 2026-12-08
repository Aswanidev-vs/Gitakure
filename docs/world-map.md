# World Map & Asset Placement

Companion to `docs/audit.md` §8. All heights are the shipped `TerrainSystem`
at seed 1, executed by the audit; distances are to the **main-river
centreline** unless noted. Convention implied by the code: **+X east, −Z north,
Y up**.

Key constants: terrain 256×256 at 96 segments; wilderness chunk 32 m, stream
radius 2, unload radius 4; merge cell 32 m; main river `x = sin(0.045z)·7.5`,
half-width 7, surface y = −0.55; creek `x = 18 + sin(0.08z)·1.6` for
z ∈ (−26, 22), half-width 3.8, surface y = −0.22.

## Zones

| Zone | Coordinates / range | Terrain (measured) | Currently occupied by |
| --- | --- | --- | --- |
| Authored home region | x,z ∈ [−128, 128] | 256×256 mesh | Terrain, village, home vegetation/props; wilderness suppressed inside (exactly 8×8 chunks) |
| Wilderness stream | Outside the home square | analytic `sampleHeight` | Streamed ground, trees, ring detail; 35-49 chunks retained in practice (audit W5) |
| Village plateau | centre **(18, −10)**, radius 24 | centre h = −0.71 (creek); along x=18, z∈[−26,22] h ≈ −0.72…0.23 | 4 minka at `(-11,8)`, `(10,16)`, `(-13,-14)`, `(11,-18)`; torii `(-1,-38)`; shrine `(-1,-48)`; pagoda `(0,-72)`; creek bridge `(18,-2)`; 5 lanterns; campfire `(6,-2)`; bench `(8.5,-1)`; dock/boat `(0.16,2)/(1.46,2.5)`; paddy `(30,-8)`; quarry; cottage `(32,-16)`; fences |
| Main river | all z | bed ≈ −1.40 at z=0; surface −0.55 | 16×520 water, south bridge `(7.14,28)`, dock/boat, floating lanterns, bank rocks |
| Village creek | z ∈ (−26, 22) | bed lerped to −0.75; surface −0.22 | 6.8×48 water, arch bridge `(18,-2)`, submerged bamboo, fence endpoints |
| Rice-terrace zone | x ∈ (−54, −10), z ∈ (−15, 45) | min −1.52, max 0.35, mean −0.39; 49 % > −0.35; 1.1 % > 0.2 | stepped terrain, west farmstead `(-22,16)`, west paddy `(-16,14)`, houses `(-11,8)`, `(-13,-14)`, bamboo, pines |
| Main road | `(0,38)→(2,18)→(0,0)→(-4,-18)→(-2,-36)→(0,-52)` | ≈ −0.05 at z=−27 | torii, lanterns, shrine pavilion; road runs into the pavilion |
| Branch road | `(2,6)→(12,2)→(18,-2)→(28,-8)` | crosses the creek at (18,−2) | creek bridge, dock area, tree ring at terminus |
| Grove / meadow | grove when `fbm2(...) > 0.54` | continuous | tree mix, ground tint; grove examples `(28,-12)`, `(-30,-30)`; meadow `(22,-10)` |
| Mountain backdrop | cylinder radius 300, height 34 | — | back-sided silhouette |

## Kerala placements

| Asset | Recommended | Terrain | Why |
| --- | --- | --- | --- |
| Coconut palm | River bank at ~8.5 m: `(14.4,20)` 0.53; `(-14.4,-20)` 0.40; `(16,35)` 1.03; `(-15.8,-40)` 0.26; `(2.6,-20)` 0.16 | 0.16-1.03 | Outside the 7 m carve; tighten the palm filter from 18 m to ~9 m (only one palm survives today, at 17.4 m) |
| Bamboo | `(26,12)` 0.54 and `(26,20)` 0.55; west `(-22,-22)` 0.44 or `(-26,-18)` 0.46 | 0.44-0.55 | Existing clusters `(-14,-12)`/`(22,16)` put stalks in a house and the creek |
| Rice paddy | Keep `(30,-8)` 0.72; add `(-8,26)` 0.01 or `(-30,25)` 0.00 | 0.00-0.72 | Flat, above water, away from creek; the current west paddy `(-16,14)` is at −0.79 |
| Laterite / clay-tile house | Keep `(10,16)` 0.31 and `(-22,16)` 0.00; add `(-10,30)` −0.13 or `(12,24)` 0.31 | −0.13 / 0.31 | Meadow, outside creek; `(12,24)` is 5.4 m from the bank |
| Backwater boat | Float at `(6, −0.50, 6)`; dock on the east bank `(9.5, 6)` 0.64 | dock 0.64; water −0.55 | Replaces the submerged `(0.16,2)/(1.46,2.5)` |

## Japanese placements

| Asset | Recommended | Terrain | Why |
| --- | --- | --- | --- |
| Kominka | `(28,-14)` 0.79 (6 m from the branch-road terminus); `(-30,-30)` 0.58; optional `(-20,-40)` 0.24 | 0.24-0.79 | Grove, flat, road-accessible, away from the existing Japanese houses |
| Torii | `(-3,-27)` −0.05, straddling the main road | −0.05 | Road weight 0; between village and shrine |
| Stone lantern | `(2.5,-38)` −0.23; `(-0.5,-27)` −0.13 | −0.23 / −0.13 | Avoid the west side: `(-4.5,-38)` is −0.58 and `(-5.5,-27)` −1.06 |
| Terraced paddy | Northern row z ≈ −14: `(-38,-14)` 0.23, `(-36,-14)` 0.23, `(-40,-14)` 0.22, `(-34,-14)` 0.21, `(-42,-14)` 0.21 | 0.19-0.23 | The only terrace band above the 0.2 paint threshold; south of z≈0 drops below the water line |

## Avoid

- The 14 m-wide main river: `|x − sin(0.045z)·7.5| < 7`.
- The 7.6 m creek: `|x − (18 + sin(0.08z)·1.6)| < 3.8` for z ∈ (−26, 22).
- The four house pads and the bench/campfire clearing around `(6,-2)`/`(8.5,-1)`.

## In-game map

The live map uses `src/game/map/mapData.ts` as its source of truth. `worldToMap`
projects the authored 256m square into both the HUD minimap and the full atlas;
the projection clamps wilderness positions at the visible edge. `GameSnapshot`
publishes static places plus the player, five villagers, cat, and canoe at the
existing 4Hz snapshot cadence. The `M` key, HUD Map control, minimap, and touch
Map control open the same full map, which supports drag-pan, zoom, and recenter.
