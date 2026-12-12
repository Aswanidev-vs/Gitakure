# Transformation Baseline (Phase 0)

**Branch:** `dev` · **Baseline commit:** `ae12952` · **Date:** 2026-12-12
**Purpose:** the feature-preservation contract for the Gitakure transformation.
No redesign code lands until a change can be checked against this document.

## 1. Measured baseline

| Gate | Result |
|---|---|
| `bun run typecheck` | clean |
| `bun run test` | 31 files, **332 tests pass** |
| `bun run build` | succeeds (~4 s) |
| Browser loop (Chromium, production build) | talk → buy seed → deliver → rest → inspect beds; zero page errors |
| Save/reload persistence | goal, day, summary, world change all restore |
| Source size | 120 TS/Vue files, ~27k LOC (`src/` 1.2 MB) |
| Shipped assets | `public/` 37 MB (GLBs), `dist/` 38 MB |

Runtime: bun. Three.js `0.187.0`, Vue `3.5.45`, Pinia, Dexie. No new framework.

## 2. Architecture map

```
App.vue (Vue shell: menu/HUD/modals, keyboard ownership)
  │  GameBridge (serializable commands/events only — no Three.js objects)
  ▼
Game.ts (orchestrator: renderer, scene, loop, world build, save)
  ├─ WorldManager ─ TerrainSystem · WaterSystem · VegetationSystem
  │                 VillageGenerator · WildernessSystem · InstancedProps
  │                 SeasonalParticles/Foliage · Fireflies
  ├─ entities ─ Player · NPC · Cat · Boat · Campfire
  ├─ systems ─ Movement · Interaction · Inventory · Friendship
  │            Time · Weather · Season · Audio · GitHubWorld
  └─ GameplayRuntime (module router)
       ├─ GameDirector ── current goal, action results, world changes (serializable)
       ├─ Fishing · Farming · Animals · Hunting · Cooking · Family
       └─ FeedbackSystem ─ sound/pose/ripple/text seam
```

Key contracts other systems depend on:

- `TerrainSystem.heightAt(x,z)`, `riverCenterAt(z)` — used by movement, camera, NPCs, map.
- `WorldManager.colliders`, `walkableArches`, vegetation/prop/village `trunks` — collision registration.
- `InteractionSystem` + `Interactable { id, label, position, radius, priority?, sit?, enabled? }` — one prompt surface, F primary.
- `GameplayContext` — modules never reach into `Game.ts`; `director`, `feedback`, `reportAction` route consequences.
- `PlayState` (`src/types/gameplay.ts`) — the only gameplay snapshot crossing to Pinia.
- Dexie `gameState` row — player, world, inventory, friendships, landmarks, gameplay (incl. director).

## 3. Feature-preservation matrix (signed off — two independent audits reconciled)

Audit sources: world/character audit and UI/gameplay audit (2026-12-12), cross-checked
against `docs/audit.md` and `docs/game-feel-analysis.md`. Headline 🔴 items:
cooking Eat unreachable, seed naming collision, saved weather overwritten by the
tick, unwired GLB clip backend, dead `setExpression`.

Status: ✅ working · 🟡 working, needs improvement · 🟠 partial · 🔴 broken/stub

| Feature | State | Planned action |
|---|---|---|
| Procedural terrain + river + height samplers | ✅ | Preserve; improve material/biome blending |
| Procedural vegetation / instanced GLB props | ✅ | Preserve; seasonal coverage + placement polish. GLB layers are fail-soft (missing asset → silently skipped) |
| Village, bridges, shrine, paddies (VillageGenerator) | 🟡 | Preserve; fences/pagoda/dock currently walk-through (no colliders); house AABBs ignore rotation |
| Terrain palette (`groundColorAt` vs `paintVertexColors`) | 🟡 | Duplicated palette logic — dedupe to one source |
| Wilderness streaming (5×5 chunks) | 🟡 | Preserve; budget per-chunk build spikes |
| Player rigs (Mika/Traveler), procedural faces | 🟡 | Preserve; `setExpression` exists but has **zero production callers** — wire it via feedback |
| Animation state machine + player controller | 🟡 | Preserve; crossfades, one-shot leak fixes. Legacy `setAnim('sit')` bypasses ASM; `fish` pose unreachable |
| Movement (coyote, buffering, swimming, substep collision) | ✅ | Preserve; ledge falls, measured speed |
| Camera (follow/orbit/zoom/menu vista) | 🟡 | Preserve; occlusion, recenter, mode-switch pop |
| Interaction arbiter (priority + hysteresis) | ✅ | Preserve; extend feedback per verb |
| GameDirector day loop (seed request → beds) | 🟡 | Works, then ends permanently (`goal → null`, never re-arms). Keep gentle; add soft recurring intentions later |
| Fishing | 🟡 | State machine real; add bite cue, leash, keyboard strike |
| Farming | ✅ | Preserve; watering-stage readability polish only |
| Animals / hunting | 🟡 | Rules real; add presence/colliders, input timing |
| Cooking | 🔴 | **`cooking.eat` has no UI caller** — panel promises restoration that never happens; inventory Use on a dish is flavour-only. Fix first |
| Family | 🟠 | Talk grants +2/click with no daily gate (`lastTalkDay` recorded, never checked); spouse/children are records only |
| Friendship (two scales) | 🟠 | One ledger, contradictory thresholds (close friend at 4 vs Partner at 70) — unify + daily gate |
| Seed naming | 🔴 | Market sells `seed` ("Sakura Seeds") but the quest treats it as *paddy* seed; farming uses `seed_rice`. Rename/align |
| Time/weather/seasons | 🟡 | One atmosphere clock; day-based seasons. **Saved weather overwritten every tick**; `setWeather` command effectively broken; season elapsed not persisted |
| Interaction prompts | 🟠 | Several are dialogue-only fakes ("Enter the cottage", shrine prayer "restores you" with no stat change). Make real or re-label |
| Audio ambience | 🟡 | Footsteps, campfire, location mixing; music toggle does nothing; rain sits on SFX bus not ambience |
| Menu (live 3D vista) | ✅ | Preserve; streamed loading progress |
| HUD/panels/dialogue | 🟡 | One token set; font stack; panel focus ownership |
| Inventory / settings / field notes / map | 🟡 | Preserve; orphan items (`ore`, legacy dishes, lore) have no source/use; dead settings: `showWeather` never read, `camera.fov` never applied, reset-defaults incomplete |
| Save/load (Dexie, versioned) | 🟡 | Preserve schema; **no save on unload/hide** (up to 15 s lost); `gameplay` blob untyped end-to-end. Menu shows stale `v1.4` vs package `3.0.0` |
| GitHub keepsakes | 🟠 | Memory cards, dedupe, persistence |
| GLB clip backend (`bindMixer`, `clipsMatchRig`, `clipLoader`) | 🔴 stub | Implemented + tested, never called by `Game`. Procedural poses are the real backend — keep or wire deliberately, do not pretend |
| Unused exports (`createGrassTuft`, `loadClips`, dead `fish` pose) | 🔴 stub | Remove dead code per OCD rule, or wire with a caller |
| Asset pipeline (manifest + GLB cache) | 🟡 | Ownership/disposal clarity; payload trim |
| Debug/perf hooks (`window.__gitakure`) | ✅ | Preserve for harness; gate in prod later |

## 4. MCP capability findings

- **Context7** (`/mrdoob/three.js`, `/vuejs/docs`): consulted for disposal patterns
  (`geometry.dispose(); material.dispose(); texture.dispose()` — removing a mesh
  does **not** free GPU resources) and Vue typed `defineProps`/`defineEmits`.
  Rule: consult Context7 before using any new Three.js/Vue API.
- **three-ws**: animation catalog exists (113 presets incl. farming), but
  `apply_animation`/`text_to_animation` require a **public rigged humanoid GLB URL**;
  `text_to_animation` errors with `GCP_TEXT2MOTION_URL unset` on this deployment.
  Decision: procedural rigs stay authoritative; three-ws used only for verified
  needs (e.g. a catalog prop) with the asset pipeline, never a duplicate avatar.

## 5. Phase plan and gates

| Phase | Work | Exit gate |
|---|---|---|
| 0 | This baseline + inventories | Gates green; matrix signed off |
| 1 | Foundations: atmosphere clock, streamed build, asset ownership | Tests + browser loop green |
| 2 | World/procedural overhaul | Screenshots, collision + streaming tests |
| 3 | Characters/animation polish | Anim/interaction tests, captures |
| 4 | Gameplay/camera/audio feel | Keyboard-only + muted comprehensibility |
| 5 | Menu/UI unification | Desktop/mobile/reduced-motion review |
| 6 | Performance + QA | Moving-gameplay profile on target hardware |

Rule for every phase: preserve public interfaces and save compatibility unless a
migration is written and tested first. A feature is preserved only when it still
**works**, not when its files merely exist.
