# Gitakure — Indie-Level Upgrade Plan

> **Goal:** Elevate Gitakure from a strong collection of working systems inside a scenic world into a cohesive, tactile, deeply alive cozy indie game (inspired by the feel of *A Short Hike* and *Spiritfarer* — never copying assets, names, or mechanics), while strictly preserving:
> - Peaceful Japanese × Kerala countryside identity (no combat, fail-states, grind, or rankings)
> - Existing `DIRECTION.md` (Backwater Dusk) UI tokens, Three.js + Vue 3 + Pinia + Dexie architecture
> - Zero new runtime dependencies, zero Blender requirement, low draw-call budgets
> - All 528 existing passing Vitest tests (backward-compatible saves)

---

## Codebase Audit: Highest-Leverage Gaps Found

1. **Unwired Canoe Controls (`src/game/core/Game.ts`, `src/game/entities/Boat.ts`)**
   - `Boat.update(dt, elapsed, surfaceY, throttle, steer)` already supports momentum, turning, and roll — but `Game.ts` drifts it endlessly along `+Z` with zero player steering, no bank bounds, no oar wake ripples, and no paddle sound.
2. **Dead Feature — Floating River Lanterns (`src/game/world/WorldManager.ts`)**
   - `spawnRiverLantern(x, z)` is fully implemented (capped, animated, river-centering, disposed) with **zero callers in `Game.ts`**.
3. **Missing World-Space Micro-VFX (`src/game/systems/FeedbackSystem.ts`)**
   - Action feedback has sound + pose + water ripple + toast, but **no particle burst** for footsteps, jump/landing puffs, water splashes, harvest/gather sparkles, till soil clods, petting hearts/motes, or lantern launches.
4. **Fireflies Always Full Brightness (`src/game/rendering/FireflySystem.ts`)**
   - `FireflySystem` runs at fixed `opacity: 0.85` even at bright noon instead of transitioning from faint golden motes by day to luminous firefly swarms at dusk/night.
5. **Thin Gifting & NPC Social Reactivity (`src/game/core/Game.ts`, `src/game/entities/NPC.ts`)**
   - `onGiftKey` (`G`) picks the first arbitrary giftable item in bag insertion order (ignoring `VillagerPreferences` loved/liked items!), skips `FeedbackSystem` (no sound/VFX), lacks a gentle daily-gift rhythm, and doesn't trigger villager reaction expressions (`happy`/`surprised`). Villagers also stay silent/still until `[F]` is pressed instead of subtly glancing/waving when you walk close.
6. **Stale Opening Progression & Generic Rest Summary (`src/game/gameplay/GameDirector.ts`)**
   - After `devan-seed` → `check-beds` → `cat-fish` / seasonal errand, progression quietens down with no gentle recurring villager errands.
   - `restAtCampfire()` displays generic `"You wake with the sunrise, fully rested."` instead of a poetic summary built from what the player *actually* did that day.
   - Ringing the Suzu shrine bell prints an Omikuji line but confers no subtle, peaceful mechanical resonance.
7. **Daylight Ambience & Character Feel (`src/game/entities/Player.ts`, `src/game/rendering/CameraController.ts`, `src/game/world/`)**
   - No daytime ambient wildlife (fluttering garden butterflies/dragonflies that vanish during rain and night).
   - No jump launch stretch / landing squash on the player rig or idle look-around fidget.
   - No subtle speed-responsive FOV breathing on sprint/paddle (within the blueprint 45–50° band).
   - Lantern point light / glow does not softly warm up at dusk/night vs bright noon.
8. **Static Music Drone & Flat Weather Mix (`src/game/systems/AudioSystem.ts`)**
   - Music layer is a constant 3-note sine drone rather than a sparse, meditative pentatonic motif (*Ma* silence, keyed to season and day/night).
   - Rain doesn't hush birds or crickets, and key indie cues are missing (`playPurr`, `playPaddle`, `playJump`, `playLantern`).

---

## Implementation Roadmap & Phase Checklists

---

### Phase 1 — Tactile Game Feel, Responsive Canoe & World VFX

**Why:** First-30-seconds feel determines whether a game reads as handcrafted indie vs. tech demo.

**Changes:**
1. **`src/game/world/WorldFxSystem.ts`** (new, lightweight single-`THREE.Points` ring buffer, zero per-frame allocations, reduced-motion safe):
   - Supports bursts: `dust`, `splash`, `soil`, `sparkle`, `petal`, `ember`, `heart`.
   - Fixed capacity (e.g., 160 particles), recycled in place, soft radial canvas sprite, single draw call.
2. **Wire `WorldFxSystem` into `WorldManager.ts` & `FeedbackSystem.ts` / `Game.ts`**:
   - Emit footstep dust puffs (grass/path) and water droplets (swimming/water landing) synced to the existing stride accumulator.
   - Emit jump launch / land dust or splash puffs.
   - Trigger `soil` on `till`, `splash` on `water`/`splash`/`catch`, `sparkle` on `gather`/`bell`, `petal`/`heart` on `pet`/`feed`/`deliver`.
3. **Drivable Canoe (`src/game/entities/Boat.ts` + `src/game/core/Game.ts` + `src/game/systems/MovementSystem.ts`)**:
   - Expose read-only steering/throttle intent (`getMoveInput()`) from `MovementSystem` (shares keyboard + virtual stick + gamepad seamlessly).
   - Pass throttle & steer into `Boat.update()`, softly steering back inside the river channel banks and clamping `Z` to navigable river bounds (`[-70, 70]`) so players can explore upstream and downstream without escaping the world.
   - Emit periodic oar wake ripples + subtle splash VFX/audio while paddling.
   - Handle `F` / click cleanly to step ashore onto the nearest safe bank height (left or right).
4. **Character & Camera Polish (`src/game/entities/Player.ts`, `src/game/rendering/CameraController.ts`)**:
   - Add crisp non-destructive **squash & stretch** on jump launch and landing (modulates `currentRig.root.scale`, preserving unit tests on bone rotations!).
   - Add subtle idle head look-around drift when standing idle > 2.5s.
   - Add smooth sprint/paddle **FOV kick** capped strictly inside `45–50°` (disabled under `reducedMotion`).

**Phase 1 Checklist:**
- [x] `WorldFxSystem` created (single draw call, pooled, zero per-frame allocation, disposes cleanly)
- [x] Footstep dust / water puffs + landing puff + gameplay feedback bursts wired in `Game.ts`
- [x] `MovementSystem.getRawInput()` exposes keyboard/touch/gamepad vector safely for canoe steering
- [x] Canoe supports live paddling, turning, bank clamping, Z bounds, oar ripples, and safe bank dismount
- [x] Player squash-and-stretch on jump/land + idle head fidget implemented
- [x] Camera dynamic speed FOV kick (clamped inside 45–50° and reduced-motion aware) implemented
- [x] `bun run typecheck` passes & `bun run test` passes (528/528 green)

---

### Phase 2 — Interconnected Gameplay Loop, Living Journal & Shrine/Lantern Rituals

**Why:** Cozy indie games shine when every small action echoes through dialogue, rest, villagers, and the world.

**Changes:**
1. **`DayJournal` + Poetic Day-End Summary (`src/game/gameplay/GameDirector.ts`)**:
   - Add serializable `dayLog` (`talked`, `gifted`, `fished`, `harvested`, `cooked`, `shared`, `lanterns`, `bellRung`, `paddled`) — defaults cleanly on old saves!
   - Add `recordActivity(kind)` and `buildDaySummary(season, blessing)` generating a warm, natural 1-sentence closing reflection from *real* verbs performed today (e.g., *"You spoke with 2 neighbors, released a lantern on the water, and caught something for the fire."*). Reset `dayLog` cleanly on day advance.
2. **Shrine Daily Blessing (`GameDirector.ts`, `PlayerStats.ts`, `Game.ts`)**:
   - Ringing the Suzu shrine bell selects one peaceful blessing for the day (`calm-waters`, `light-step`, `sunlit-earth`, `artisan-hands`), persisted safely in `SavedDirector`.
   - `light-step`: gentle 20% lower sprint/swim stamina drain; `sunlit-earth`: +25% stamina restored when resting/sipping tea/eating; `calm-waters`: gentle bonus passive stamina recovery by water/idle; `artisan-hands`: bonus friendly aura on crafting/gifting notes.
3. **Smart Villager Gifting, Expressions & Proximity Greeting (`src/game/systems/VillagerPreferences.ts`, `src/game/entities/NPC.ts`, `src/game/core/Game.ts`)**:
   - Add pure helper `pickBestGiftFor(villager, itemIds)` preferring loved → liked → neutral → disliked.
   - Add daily gift cap (`npcGiftDay` map) so spam-pressing `G` gives a warm conversational response instead of infinite points.
   - Wire distinct NPC facial reactions on gifts (`happy` / `smile` / `shy` or `surprised`) + `FeedbackSystem` sound/VFX (`heart` or `petal` burst on loved/liked gifts!).
   - Subtle proximity glance/greeting turn (`<= 4.2m`, cooldown) when player walks near an idle villager so the village feels inhabited and aware.
4. **Optional Recurring Village Requests (`GameDirector.ts`)**:
   - After `devan-seed` → `check-beds` and current seasonal errand finish, gently offer rotating cozy neighbor favors (e.g., *Tea for Hiroshi*, *Mushroom for Yuki*, *Flower for Aoi*, *Citrus for Haru*, *River lantern at dusk*) — fully ignorable, zero quest-list pressure.
5. **Interactive River Lantern Release (`src/game/core/Game.ts` → `WorldManager.spawnRiverLantern`)**:
   - Register a serene riverside lantern-launch anchor near the bridge/bench (`[F] Set a river lantern adrift`).
   - Spawns a glowing floating lantern on the current, emits ripple + water chime + warm ember puff, logs `lanterns` in `DayJournal`, and gives a gentle poetic line (with a special extra-warm line at dusk/night!).

**Phase 2 Checklist:**
- [x] `DayJournal` + `buildDaySummary` added in `GameDirector.ts` (backward-compatible serialization)
- [x] Suzu shrine bell grants a peaceful daily blessing wired to `PlayerStats` & `GameDirector`
- [x] `pickBestGiftFor()` added and wired into `onGiftKey` with daily gift limit, NPC facial reactions, and particle/audio feedback
- [x] Subtle NPC proximity glance/turn added when player passes near an idle villager
- [x] Rotating optional neighbor favors wired after opening arc in `GameDirector.ts`
- [x] Riverside lantern launch interactable wired to existing `WorldManager.spawnRiverLantern()` + `DayJournal`
- [x] `restAtCampfire()` uses the real `DayJournal` summary and logs a crisp morning transition
- [x] `bun run typecheck` passes & `bun run test` passes

---

### Phase 3 — Living Atmosphere, Daylight Wildlife & Time-of-Day Magic

**Why:** Visual storytelling comes from the world changing around you — dusk lighting up, wildlife retreating from rain, lanterns feeling warm against cool twilight.

**Changes:**
1. **Atmosphere-Driven Fireflies (`src/game/rendering/FireflySystem.ts` + `WorldManager.ts`)**:
   - Accept `sunStrength` (0..1) and `raining` boolean inside `FireflySystem.update(elapsed, sunStrength, raining)`.
   - Bright noon: whisper-quiet warm pollen motes (low opacity ~0.16, slightly slower drift); dusk/night: glowing luminous swarm (opacity ~0.95); rain: gently sheltered/dimmed.
   - Respect `reducedMotion` (static/minimal drift).
2. **Ambient Daylight Butterflies / Dragonflies (`src/game/world/WildlifeFx.ts`, new)**:
   - Lightweight single-`InstancedMesh` (or dual-wing simple flap shader/matrix update) of ~18–24 village butterflies & river dragonflies fluttering around flower beds, shrine garden, and river edge.
   - Single draw call, zero per-frame allocations, cleanly hidden during rain/night (`sunStrength < 0.3` or `raining`), respects `reducedMotion`.
3. **Time-Responsive Stone Lantern Warmth (`src/game/core/Game.ts`, `src/game/procedural/props.ts`)**:
   - Softly modulate the bench stone lantern's `PointLight` intensity from subtle daylight glow to rich warm golden dusk/night illumination using `atmosphere.sunStrength` (no material recompilation, zero extra lights!).
4. **Canoe Wake, Rain Sheen & Ambient Wiring (`src/game/core/Game.ts`)**:
   - Ensure river lantern count / dusk warmth harmonizes with fireflies and campfire glow.
   - Connect `reducedMotion` toggle cleanly to `WorldFxSystem`, `FireflySystem`, and `WildlifeFx`.

**Phase 3 Checklist:**
- [x] `FireflySystem` fades smoothly from daylight pollen motes to luminous dusk/night fireflies and dims in rain
- [x] `WildlifeFx` ambient butterflies/dragonflies added (single draw call, hide at night/rain, dispose cleanly)
- [x] Bench stone lantern light eases smoothly warmer at dusk/night via `sunStrength`
- [x] `reducedMotion` propagated to `WorldFxSystem`, `FireflySystem`, and `WildlifeFx`
- [x] `bun run typecheck` passes & `bun run test` passes

---

### Phase 4 — Procedural Indie Audio Identity, Automated Tests & Full QA

**Why:** Procedural soundscape + *Ma* (intentional silence) transforms visuals into emotion, and automated tests guarantee nothing regresses.

**Changes:**
1. **Upgraded Procedural `AudioSystem.ts` (zero audio files)**:
   - **Pentatonic Seasonal Music Box / Koto Motif** (replaces static constant drone when `music` is enabled): gentle spaced notes picked from season-tuned scales (`spring` Hirajoshi/Insen, `summer` Yo pentatonic, `monsoon` soft minor pentatonic, `autumn` golden Dorian pentatonic, `winter` crystal high fifths), with generous pauses and softer dusk/night voice!
   - **Weather-Aware Mix**: birds hush softly during light/heavy rain; crickets quiet slightly in heavy downpour.
   - **New Foley Cues**: `playPurr()` (soft warm modulated purr on cat pet/feed), `playPaddle()` (gentle wooden sweep + splash for canoe), `playJump()` (light breathy lift), `playLantern()` (delicate paper flutter + harmonic belllet).
   - Wire all new cues cleanly in `Game.ts` (`FeedbackSystem` + `toggleBoat` + paddling cadence + jump launch + cat greet + lantern release).
2. **Unit & Integration Test Suite (`tests/indie-upgrade.test.ts`, new)**:
   - `DayJournal` verb tracking, `buildDaySummary`, day reset, serialization & legacy save compat.
   - Shrine daily blessing activation + `PlayerStats` gentle modifier (`staminaDrainFactor`, `restoreBonus`).
   - `pickBestGiftFor()` preference priority + unknown villager fallback.
   - `Boat` steering/throttle velocity, roll, and bank clamp behavior.
   - `FireflySystem` opacity curve (noon vs dusk vs rain) + `WorldFxSystem` burst pooling & disposal.
   - `WildlifeFx` visibility rules (clear day vs rain vs night).
3. **Final Verification Gate**:
   - `bun run typecheck` clean (0 errors)
   - `bun run test` — all existing 528 + new tests pass
   - `bun run build` clean (production bundle builds cleanly)
   - `git status` / diff audit (strictly scoped, no stray temp modifications)

**Phase 4 Checklist:**
- [x] Seasonal pentatonic music motif replaces static drone in `AudioSystem.ts` (respects `music` toggle)
- [x] Weather-aware bird/cricket hushing wired in `AudioSystem.ts`
- [x] `playPurr()`, `playPaddle()`, `playJump()`, and `playLantern()` implemented and wired in `Game.ts`
- [x] `tests/indie-upgrade.test.ts` added covering all new pure/system behaviors
- [x] `bun run typecheck`, `bun run test`, and `bun run build` all pass cleanly
