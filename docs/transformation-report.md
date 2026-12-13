# Gitakure Transformation — Technical Report

**Branch:** `dev` · **Range:** `ae12952` → `e9276ce` (+ this report) · **Date:** 2026-12-13
**Baseline:** `docs/transformation-baseline.md` (feature-preservation matrix)

## Summary

A phased evolution of the existing game — no framework changes, no rebuilt
subsystems, procedural generation preserved and improved in place. Every
change landed behind the existing interfaces (`GameBridge`, `PlayState`,
`GameplayContext`, Dexie saves) and was verified by unit tests plus real
Chromium browser flows.

## Architecture changes

| Area | Change |
|---|---|
| Progression | `GameDirector` owns one gentle intention at a time; typed `GoalState`/`ActionResult`/`WorldChange`/`GamePhase` in `PlayState`; director state serializes with the save. First-day loop (Devan's seed → beds → rest → inspect) plus recurring gentle intentions. |
| Input | `InputContext` stack: panels/dialogue/modals own F/G/jump; one prompt surface (projected world label, clickable); interaction arbiter with priority + hysteresis. |
| Atmosphere | Three independent keyframe tables (sky, stepped light bands, clouds) replaced by one `AtmosphereClock` sample; weather dims/greys the whole scene; night gained its moon disc; fog eases. |
| Startup | Streamed build with named phases + progress card; Begin/Continue disabled while building; `Game.resetJourney()` reuses the menu-built world (modules disposed/re-registered, state reset in place) with backup-restore safety. |
| Relationships | One canonical friendship scale (10/25/45/70) shared by gifts, NPC dialogue and family tiers; daily talk gates in panel and world. |
| Family in world | Spouse (same figure) re-homes to the cottage on marriage; children appear as figures in the yard with schedules and talk prompts. |
| Seasons/weather | 3-day seasons derived from day length; weather + season-elapsed persistence; seasonal ground tints (frost/autumn/monsoon multipliers); rain ripples on the river; wet-ground sheen. |
| Feedback/audio | `FeedbackSystem` seam (sound/pose/ripple/text) extended to bite/catch/splash/till/water/pet/feed; procedural voices (splash, pluck, thud, pickup, deliver); stride footsteps by surface; campfire crackle by distance; generative music pad behind the toggle. |
| Colliders | Fences, pagoda and dock solid (dock deck walkable); rotation-aware building AABBs. |
| Items | Orphan audit: ore source (quarry, daily-limited) + gift sinks, meat recipe, wool/feather gifts, food restoration on Use, readable book/scroll. |
| Settings honesty | `showWeather`, `camera.fov` (UI + bridge command), music toggle wired; reset-to-default matches `DEFAULT_SETTINGS`. |

## Preservation

- Save schema unchanged except additive optional `WorldState.seasonElapsed`;
  older saves load unchanged (verified in browser save/reload flows).
- Procedural terrain/vegetation/village/characters retained and improved;
  the GLB clip backend remains deliberately unwired (procedural poses are
  the production backend — documented, not pretended).
- Debug/perf hooks (`window.__gitakure`) intact for the harness.
- three-ws: investigated; retargeting requires a public rigged GLB and
  `text_to_animation` is unconfigured on this deployment, so no external
  assets were introduced. Context7 consulted for Three.js/Vue APIs.

## Verification

| Gate | Result |
|---|---|
| `bun run typecheck` | clean |
| `bun run test` | 33 files, **375 tests pass** |
| `bun run build` | succeeds |
| Browser flows (Chromium) | full day loop; save/reload persistence; married-save family figures; collider probes (fence push-out, dock standing); loader overlay + disabled Begin; settings controls; clean boots, zero page errors |
| Perf harness (`tools/perf/results-gameplay.json`, `results-traverse.json`) | ANGLE / AMD Radeon iGPU (hardware-accelerated). Gameplay (entered via Begin, holding W through the village): **mean 74.5 fps, p99 16.8 ms, worst 58.3 ms, 1 frame >33 ms (0.1%)**. Traverse (teleported 400,400, settled, then walking): **mean 74.8 fps, worst 25.0 ms, 0 frames >33 ms**. Wilderness chunk builds are time-sliced at 6 ms/frame. Harness waits for menu-button enablement before clicking (busy-gated buttons made the DOM click a no-op) and records `enteredVia`. Draw-call telemetry reads the final composer pass (known artifact), so it is not used as a draw-count measure. |

## Remaining limitations (honest list)

- Seasons affect crops, requests, ground and foliage, but remain
  timer-driven (day-based), not calendar/event-driven.
- A single wilderness chunk build can still exceed the 6 ms budget on
  low-end hardware (the budget caps stacking, guarantee-first).
- Audio tuning constants (river range, village hush, crackle density)
  are judgement calls awaiting an ear-test pass; creek-aware water
  audio is not wired at the callsite (main river only).
- `gameplay` save blob remains untyped end-to-end (per-module guards).
- New Journey reuses the world, but a first-ever boot still builds the
  valley behind the menu (now with progress + yields, not a freeze).
