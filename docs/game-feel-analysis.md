# Game Feel & Atmosphere Analysis

**Scope:** whole repository, read-only static analysis.
**Reference:** the ten images in `refer/` (gameplay shots `s1`–`s4`, `main-menu`, `invent`, `npc`, `mc-and-fmc`, and the two character sheets).
**Intent documents:** `DESIGN.md`, `gameobjective.md`, `README.md`.
**Method:** four parallel specialist passes (mechanics/game feel, atmosphere/visual cohesion, pacing/progression/audio, technical/structural), cross-validated against each other and against the code.
**Confidence:** high on structural and state-cohesion findings; medium on exact perceptual tuning (the passes were static reads, not play-tests). Startup numbers are quoted from `docs/audit.md`; asset sizes were measured on disk.

---

## 1. Verdict

Gitakure is not missing features. It already has a real world, a real player rig, farming, fishing, animals, cooking, family, seasons, weather, a save system and 300+ unit tests. What it is missing is the *connective tissue* that turns a collection of correct systems into one felt experience.

Four things consistently read as "tech demo" rather than "game":

1. **Actions don't land.** Every verb is silent and visually inert; feedback is a text toast.
2. **The world's clocks disagree.** Sky, sun, light, weather, seasons, HUD and audio each run their own timeline, so the most cinematic moments contradict themselves.
3. **The loop doesn't close.** Nothing the player does converts into a goal, a reward, or a change in the world.
4. **The first impression is a freeze.** The world is built eagerly behind the menu (~22 s), then thrown away and rebuilt on Begin, with no loading UI and a save-overwrite risk.

The foundation is good enough that these are mostly *wiring and ownership* problems, not rewrites.

---

## 2. The aesthetic contract

The reference art asks for a warm, hand-crafted anime countryside:

- **World:** soft Ghibli-esque lighting, saturated warm greens and golds, layered silhouettes, big expressive characters, a living village.
- **Interface:** cozy field-journal surfaces (parchment, ink, amber), clean readable HUD, deliberate hierarchy.
- **Mood:** inviting, unhurried, tactile. The world should feel like a place you can inhabit before it asks anything of you.

`DESIGN.md` codifies this: parchment neutrals, lantern amber `#d6923e`, leaf green `#5d7f67`, storybook typography, "readability before atmosphere", "the world earns the detail".

**Where the shipped build diverges from that contract:**

- The HUD uses a cool green glass surface that belongs to a different game than the warm parchment modals and the amber world (four competing surface languages).
- The render is technically clean but neutral: no warm grade, vignette or light shafts; weather and seasons barely change the image.
- Characters have detailed procedural faces that never express anything; the `setExpression` API has zero callers.
- The world is full of verbs that produce no sound, no particles and no facial reaction.

---

## 3. Root causes

Each root cause below explains *why* the experience lacks cohesion, with evidence and the class of fix. Detailed findings are in the register (§4).

### RC1 · The feedback spine is missing
**Severity: high.** This is the single largest "game feel" gap.

`GameplayContext` (`src/game/gameplay/types.ts:34-66`) exposes `ripple`, `toast` and `setAnim`, but no audio or particle API. `AudioSystem` has ambient layers plus only `playBell()`/`playWaterChime()` (`src/game/systems/AudioSystem.ts:139-216`), and no gameplay module calls them. The only in-world gameplay VFX is a fishing ripple (`src/game/gameplay/fishing/FishingSystem.ts:278-413`). There is no hit-stop, camera impulse or screen feedback anywhere (`timeScale`/`shake`/`flash` have no matches under `src/game`).

A catch, a harvest, a pet and a hunt are indistinguishable to the senses. In a cozy game, warmth *is* the small sounds and reactions. Fixing this one layer upgrades every system at once: add `audio` and `vfx` to `GameplayContext`, wire a small procedural SFX palette and pooled particle bursts, trigger expressions with auto-revert, and add a 40–60 ms time-scale dip on impactful actions.

### RC2 · Atmosphere systems run on separate clocks
**Severity: high.**

Sky, light, clouds, weather, seasons, HUD and audio each own a keyframe table or timer, and they have already drifted apart:

- At sunset the sun billboard is still ~18° above the horizon and the sky is orange, while the key light has already switched to blue "moonlight" (`src/game/rendering/Lighting.ts:92-144`, `sunMath.ts:9-12`, `SkySystem.ts:13-23`). The HUD shows a third phase.
- Night has no moon, yet is lit as moonlight, from slightly below the horizon (`SkySystem.ts:88-122`, `Lighting.ts:133-144`).
- Weather only changes fog density (`WeatherSystem.ts:17-23`); the HUD announces "Monsoon rain" while the sky stays clear with a visible sun.
- Fog density snaps 0.0045 → 0.03 in one frame (`Game.ts:1049`).
- Rain lives entirely above the camera, never touches the ground, and never ripples the river (`WeatherSystem.ts:45-111`).
- Seasons tint only some foliage materials (`WorldManager.ts:96-116`); terrain, wilderness grass, flowers and GLB plants stay green in winter (`TerrainSystem.ts:299-386`, `WildernessSystem.ts:97-115`).
- Clouds never drift and are weather-blind (`CloudSystem.ts:68-110`).
- Water and seasonal petals ignore scene fog (`WaterSystem.ts:32-101`, `SeasonalParticles.ts:186-192`).

**Why it breaks immersion:** a place feels real when its signals agree. Here the sky says sunset, the light says night, the HUD says dusk, and the rain is invisible. The fix is architectural: one atmosphere clock (sun elevation, sky colors, light color/intensity, cloud tint, fog) consumed by sky, lights, clouds, fog, water, weather and HUD.

### RC3 · The loop is open
**Severity: high.**

The world is beautiful and the verbs exist, but almost nothing connects them:

- No goal layer is presented. Field notes are the only collection goal and they pay nothing (`Game.ts:408-422`, `FieldNotesModal.vue:12-45`).
- Landmarks are infinite item dispensers; nothing is consumed or regrows (`Game.ts:551-565`, `:645-646`).
- There is no economy: the market gives goods free, and `coins` was removed from the save (`db.ts:41`, `Game.ts:645-664`).
- Relationship points are an uncapped clicker: 2 points per talk, Partner at 70, no daily gate despite `lastTalkDay` being stored (`FamilySystem.ts:33-34, 493-503`).
- Two conflicting friendship scales disagree in the same minute (`FriendshipSystem.ts:21-27` vs `FamilySystem.ts:23-29`).
- Family exists only as a panel: no spouse or child ever appears in the world (`FamilySystem.ts:3-10, 297-624`).
- GitHub keepsakes are inert props with a fake `[E]` prompt and no discoverable memory card (`GitHubWorldSystem.ts:33-58`, `Game.ts:1431-1437`).
- Many items have no source or no sink; one recipe is impossible (`InventorySystem.ts:16-69`, `recipes.ts:45`).

**Why it breaks immersion:** immersion is sustained by *anticipation* and *consequence*. The player has nothing to look forward to and nothing changes because of them. The charter forbids pressure, but it does not forbid gentle purpose: notes that unlock things, villagers who ask for things, keepsakes that tell a story, a spouse who exists.

### RC4 · Input and interface ownership is undefined
**Severity: high.**

- Gameplay panels are not part of the pause watcher (`App.vue:109-124`); the simulation keeps running. Space always jumps, Tab is globally hijacked for inventory, E/F always triggers world interaction (`MovementSystem.ts:458-469`, `App.vue:256-260`, `Game.ts:932-937`).
- The fishing Strike button is mouse-only; a keyboard-only player cannot finish a catch (`FishingPanel.vue:196-202`).
- Interaction selection is nearest-only with no priority or hysteresis (`InteractionSystem.ts:84-99`); the cooking hearth sits exactly on the campfire anchor and always wins, so "Rest by the campfire" is unreachable (`Game.ts:512-527`, `CookingSystem.ts:63-69`). Radii range from 1.1 m (cat) to 4.0 m (hunting grounds).
- The prompt key is contradictory (`[E]` drawn, F primary in code/docs) and the prompt is drawn twice (world label + HUD pill) (`InteractionSystem.ts:65,97`, `Game.ts:486-489`, `GameplayHUD.vue:148-157`).
- Four surface languages: cool green HUD glass, warm brown gameplay panels, parchment modals, dark green GitHub modal, plus the menu's own style.
- The display font never renders: Georgia precedes Shippori Mincho, and Zen Kaku 600/700 are synthesized (`styles.css:20`, `index.html:33`).
- Inventory slot buttons have no accessible name (`InventoryModal.vue:91-101`).
- Toast and interaction pill overlap by ~28 px; panels cover the vitals (`ToastLine.vue:38-58`, `GameplayHUD.vue:381-397`).

**Why it breaks immersion:** the interface stops behaving like a mode and starts behaving like a sticker. Every one of these is small; together they make the game feel unowned. Fix with one input-context stack (focused panel gets first refusal, movement locked while a modal panel is open), one interaction arbiter, one token set, one prompt surface.

### RC5 · The first impression is a 22-second freeze
**Severity: critical.**

`App.vue:275-301` constructs and awaits the full `Game` while the menu is up. `docs/audit.md` measures one **22,756 ms** main-thread task and **24,182 ms** Begin → HUD. There is no progress event and no disabled Begin (`GameBridge.ts:29-39`, `MainMenu.vue` has no loading prop; `starting` is never bound at `App.vue:54`).

Begin then disposes that world and rebuilds it (`App.vue:156-208`), so a new player pays twice. Clicking Begin during the first build disposes a Game mid-start (`Game.ts:385-393` checks `disposed` only after `buildWorld()`), and the fresh save is written before the replacement succeeds (`App.vue:164-192`), with the backup held only in memory.

**Why it reads as a tech demo:** the first thing a player experiences is a frozen page, then a second wait, then a hard cut. The fix is to stream the build with progress, reuse the menu world for New Journey (or don't build it until chosen), guard the start, and confirm before replacing a save.

### RC6 · The body in the world isn't polished
**Severity: medium–high.**

- One-shot poses can leak past their timer and freeze locomotion (`AnimationStateMachine.ts:172-205`, `Player.ts:224-230`).
- Walk↔run and sit↔stand swap without a crossfade (`Player.ts:206-210`, `:179-182`).
- Ledge falls don't exist (`fallOffLedge` has no callers), so coyote time never fires in practice (`MovementSystem.ts:214-220`).
- Bridge decks override the ground beneath them regardless of player height (`MovementSystem.ts:313-331`).
- Speed is commanded, not measured, so the run animation and stamina drain while blocked by a tree (`MovementSystem.ts:549-569`).
- Animated character shadows freeze between 2 m refreshes (`Renderer.ts:37-42`, `Lighting.ts:160-195`).
- The camera ignores terrain occlusion, never recenters, and pops the avatar on mode switch (`CameraController.ts:216-253`, `Game.ts:1296-1300`).
- The canoe is not a vehicle: throttle/steer exist but are never passed, and boarding locks WASD (`Boat.ts:81-99`, `Game.ts:855-863, 1132`).
- Fishing is a shallow unreadable hold/release with no bite cue, no leash, and a 2 s reel pose for a 5 s fight (`tension.ts:17-27`, `FishingSystem.ts:319-369`).
- Hunting is an automatic 2.6 s timer with a hoe-swing animation (`HuntingSystem.ts:354-377`).
- Water entry/exit has no splash, sound or pose transition (`MovementSystem.ts:531-567`).
- No footsteps.

These are the moments the player is *always* in. Individually small; collectively they make the avatar feel like a puppet rather than a body.

### RC7 · The day/season rhythm is incoherent
**Severity: high.**

- A season is 240 s while a day is 600 s, so 2.5 seasons pass per day (`TimeSystem.ts:7`, `SeasonSystem.ts:9`). The HUD can show "Day 1 Summer" then "Day 1 Autumn".
- A new journey starts at sunset (`0.725`), i.e. 45 s before night, with no accessible sleep (`TimeSystem.ts:21`, `Game.ts:203`).
- Seasons and weather keep running in the menu while time is frozen (`Game.ts:1032, 1044-1048`).
- Season progress isn't persisted; weather isn't restored (`SeasonSystem.ts:20-62`, `Game.ts:366-379`).
- Season has no gameplay effect at all: crops, weather, NPC lines and audio ignore it.
- The campfire rest is unreachable, and if reached it teleports the clock without restoring stats or advancing seasons (`Game.ts:518-525`).
- No dawn card, no season-turn moment, no "what ripened" summary (`TimeSystem.onTick` is unused).

**Why it breaks immersion:** a day/night/season cycle is the heartbeat of a countryside game. Here it is a wallpaper timer that disagrees with itself and never asks anything of the player.

### RC8 · Structural debt suppresses polish
**Severity: medium.**

- Asset caches (GLB, clips, palette) outlive the Game and are never released, while `SceneManager.dispose` force-disposes shared palette materials that are meant to outlive it (`AssetManager.ts:16`, `AssetLoader.ts:97`, `SceneManager.ts:33-49`). Ownership is contradictory, so memory reports can't be trusted.
- The shipped payload is ~38 MB; ~19.4 MB (animation JSON + character models) is unreachable at runtime, and the 17 MB of runtime GLBs are uncompressed through a bare `GLTFLoader` (`AssetLoader.ts:148-243`, `AssetManager.ts:17`).
- Per-tick allocations: cylinder spreads, NPC body arrays, Pose objects, camera vectors (`MovementSystem.ts:117`, `Game.ts:1053, 1100-1107`, `Player.ts:284-296`, `CameraController.ts:129-228`).
- The cylinder set is marked dirty every tick even when unchanged (`Game.ts:1041`, `MovementSystem.ts:334-340`).
- `window.__gitakure` debug/cheat hooks and the dev workshop ship in production (`Game.ts:222-250`, `vite.config.ts:41-44`).
- Dead features and lying settings: `showWeather` never read, Music toggle unimplemented, keepsake flow unfinished, several unused APIs (`types/index.ts:48`, `AudioSystem.ts:9`, `githubStore.ts:82-90`).
- `Game.ts` is a 1,523-line god class.
- Engine/startup/save/UI paths have no tests; there is no CI.

**Why it matters for feel:** every point above makes the next polish pass slower, riskier and harder to verify. It is not directly visible to the player, except as recurring regressions (start/dispose race, save corruption, menu pause) and as memory/stutter over long sessions.

---

## 4. Prioritized issue register

Severity reflects impact on the felt experience. `file:line` evidence is from the specialist passes.

### Critical (first impression / data loss)

| # | Issue | Evidence | Fix |
|---|---|---|---|
| 1 | 22.8 s eager world build behind the menu, no progress UI | `App.vue:275-301`; `Game.ts:140-255, 348-401`; `WorldManager.ts:44-78`; `docs/audit.md:22, 44-55` | Phase the build, yield between phases, emit progress, render menu vista first |
| 2 | Begin disposes and rebuilds the entire world | `App.vue:156-208` | `Game.resetJourney()` reusing the menu Game; or don't build until chosen |
| 3 | New Journey overwrites the only save before success; backup is memory-only | `App.vue:164-192`; `repositories/index.ts:19-31` | Two-slot/atomic save, switch after success, confirm reset |

### High

| # | Issue | Evidence | Fix |
|---|---|---|---|
| 4 | Build not cancellable; Begin during build disposes a starting Game | `Game.ts:385-393`; `WorldManager.ts:81-90` | Abort token, guard Begin until ready |
| 5 | Every gameplay verb silent/inert; no audio/VFX/expression hooks | `gameplay/types.ts:34-66`; `AudioSystem.ts:139-216`; `Player.ts:150-152` | Feedback spine in GameplayContext |
| 6 | Panels don't own input; Space jumps mid-minigame; mouse-only fishing strike | `App.vue:109-124, 256-260`; `MovementSystem.ts:458-469`; `FishingPanel.vue:196-202` | Input-context stack, lock movement, Space for strike/reel |
| 7 | Interaction arbiter: no priority/hysteresis; campfire rest permanently shadowed by cooking hearth | `InteractionSystem.ts:84-99`; `Game.ts:512-527`; `CookingSystem.ts:63-69` | Priority + hysteresis + separated anchors |
| 8 | Sunset sky and night lighting disagree; three clocks | `Lighting.ts:92-144`; `sunMath.ts:9-12`; `SkySystem.ts:13-23`; `GameplayHUD.vue:44-51` | One atmosphere clock |
| 9 | Weather is visually inert | `WeatherSystem.ts:17-23`; `Game.ts:1019, 1048-1049` | Weather→sky/cloud/light/fog/water modifier |
| 10 | Seasons barely change the world and are shorter than days | `SeasonSystem.ts:8-17`; `WorldManager.ts:96-116`; `TimeSystem.ts:7` | Register terrain/grass/flowers, seasonal tint/snow, day-based seasons |
| 11 | Fog snaps between weather states | `Game.ts:1049`; `WeatherSystem.ts:17-23` | Ease target density/color |
| 12 | No first-run guidance; goal layer absent | `App.vue:325-360`; `GameplayHUD.vue:160-204`; `db.ts:41` | Diegetic intro, first note, one greeting |
| 13 | New journey starts at sunset; night empty; no accessible sleep | `TimeSystem.ts:21`; `Game.ts:203, 512-527` | Morning start, rest/sleep, night activity |
| 14 | Uncapped relationship clicker; two friendship scales | `FamilySystem.ts:33-34, 493-503`; `FriendshipSystem.ts:21-27` | Daily cap, one scale |
| 15 | Infinite resource nodes; no economy; many dead items | `Game.ts:551-565, 645-664`; `InventorySystem.ts:16-69` | Collected set/regrowth, barter, sinks |
| 16 | GitHub keepsakes inert | `GitHubWorldSystem.ts:33-58`; `Game.ts:1431-1437`; `githubStore.ts:82-90` | Interactable memory card, dedupe, persist |
| 17 | Canoe has no control; boarding locks movement | `Boat.ts:81-99`; `Game.ts:855-863, 1132` | Route input to throttle/steer, paddle pose, wake, audio |
| 18 | Fishing minigame shallow/unreadable | `tension.ts:17-27`; `FishingSystem.ts:319-369` | Fish-specific pull curves, bite cue, leash, landing beat |
| 19 | Payload: ~19.4 MB unreachable, 17 MB runtime GLBs uncompressed | `AssetLoader.ts:148-243`; `AssetManager.ts:17` | Remove unused, meshopt-compress runtime GLBs |
| 20 | Asset cache ownership contradictory; leaks across New Journey | `AssetManager.ts:16`; `AssetLoader.ts:97`; `SceneManager.ts:33-49` | One owner per resource, dispose from Game |
| 21 | Wilderness streaming hitches (one whole chunk per frame) | `WildernessSystem.ts:119-146, 223-244` | Millisecond budget, idle detail, reuse ground |

### Medium (high-value polish)

| # | Issue | Evidence | Fix |
|---|---|---|---|
| 22 | Night has no moon but is moonlit | `SkySystem.ts:88-122`; `Lighting.ts:133-144` | Moon billboard opposite sun, feed direction |
| 23 | Character/NPC shadows freeze | `Renderer.ts:37-42`; `Lighting.ts:160-195` | Update on animated caster movement |
| 24 | Hard shadows, 48 m shadow box | `Renderer.ts:38`; `Lighting.ts:11-16` | PCFSoft/VSM, cascades, distance fade |
| 25 | Clouds static, single-sided, weather-blind | `CloudSystem.ts:68-110` | Camera-follow drift, opacity by weather, DoubleSide |
| 26 | Rain above camera, no splashes/wet ground | `WeatherSystem.ts:45-111` | Ground-anchored streaks, ripples, wet tint |
| 27 | Saved weather discarded; `setWeather` no-op | `Game.ts:366-379, 1366-1369` | Eased `setWeather`, apply on load |
| 28 | No grade/vignette/god rays; weak bloom | `Game.ts:288-304` | Quality-gated warm grade, vignette, sun shafts, stronger bloom |
| 29 | Water/petals ignore fog; water ignores night | `WaterSystem.ts:32-141`; `SeasonalParticles.ts:186-192` | Fog chunks, night factor |
| 30 | One-shot poses leak; walk/run and sit/stand pop | `AnimationStateMachine.ts:172-205`; `Player.ts:179-210, 224-230` | Clear one-shot on force, crossfades |
| 31 | Ledge falls absent → coyote unreachable | `MovementSystem.ts:214-220` | Detect drops, integrate gravity |
| 32 | Bridge deck overrides ground under it | `MovementSystem.ts:313-331` | Height-gated deck |
| 33 | Speed commanded, not measured | `MovementSystem.ts:549-569` | Feed displacement/dt to anim/stamina |
| 34 | Camera terrain occlusion, no recenter, avatar pop on mode switch | `CameraController.ts:216-253`; `Game.ts:1296-1300` | Boom raycast, auto-recenter, fade avatar |
| 35 | Farming watering one-and-done; sow invisible; stage pop | `plotLogic.ts:181-241`; `FarmingSystem.ts:216-239, 433-452` | Cap banked growth, sow pose, scale-pop |
| 36 | Animals have no colliders/presence | `AnimalSystem.ts:248-296`; `Game.ts:1053` | Register colliders, hearts/hop, product meshes |
| 37 | Hunting is an auto-timer with wrong pose | `HuntingSystem.ts:354-377` | Real hold input, knife pose, alert reactions |
| 38 | Cooking is a progress bar | `recipes.ts:17-19, 164-173`; `CookingSystem.ts:73-231` | Stir/timing beat, fire flare, taste moment |
| 39 | Family arc is panel-only; multiple children instantly | `FamilySystem.ts:3-10, 64-67, 552-571, 297-624` | Daily talk cap, child cost, spouse/child in world |
| 40 | NPC world talk does nothing; lines never evolve | `Game.ts:712-729`; `NPC.ts:266-327` | Grant daily point, remember topic, threshold beats |
| 41 | Dialogue single-slot, overwritable, wrong portraits | `DialogueBox.vue:7-24`; `App.vue:76-80` | Queue, correct portraits, typewriter, log |
| 32b | Panels can stack; focus may close wrong one | `GameplayRuntime.ts:51-58, 88-108`; `FishingSystem.ts:245-248` | One open path, topmost focus |
| 43 | Dialogue doesn't lock movement; static NPC faces | `App.vue:216-223`; `NPC.ts:125-133` | Freeze movement, expressions per line |
| 44 | HUD vitals update at 4 Hz | `Game.ts:1246-1254`; `GameplayHUD.vue:131-146` | Render-rate stats event |
| 45 | No water entry/exit feedback | `MovementSystem.ts:531-567` | Splash, ripple, sound, pose blend |
| 46 | No footsteps/landing feedback | `AudioSystem.ts:139-164` | Surface-aware footstep events, landing puff |
| 47 | No interaction/strike input buffering | `Game.ts:932-937`; `FishingSystem.ts:49, 335-345` | 100–150 ms buffers |
| 48 | Gamepad can't interact | `MovementSystem.ts:479-493` | Map face buttons, rumble |
| 49 | No music; Music toggle lies | `AudioSystem.ts:5-9`; `SettingsModal.vue:247-253` | Generative score or remove toggle |
| 50 | No core SFX; campfire silent | `AudioSystem.ts:173-216`; `Campfire.ts` | Procedural one-shots, crackle layer |
| 50b | Audio ignores location/season/events; mislabeled buses | `AudioSystem.ts:86-164, 218-221`; `SettingsModal.vue:232-244` | Distance gains, season layers, fix labels, resume |
| 52 | Menus/panels four visual languages; font never renders | `GameplayHUD.vue:219-225`; `FishingPanel.vue:212-233`; `InventoryModal.vue:146-155`; `styles.css:20` | One token set, radius scale, Shippori-first or Georgia-only |
| 53 | Duplicate prompt; HUD overlaps | `Game.ts:486-489`; `GameplayHUD.vue:148-157, 381-397`; `ToastLine.vue:38-58` | One prompt surface, explicit bottom stack |
| 54 | Inventory slots unnamed for screen readers | `InventoryModal.vue:91-101`; `ItemGlyph.vue:10` | `aria-label` with item name and count |
| 55 | No menu↔game transition; sleeping jumps the sun | `App.vue:325-332`; `Game.ts:518-525` | Fade/blend, wake card |
| 56 | Cottage prompt 15 m from the cottage | `Game.ts:530-539`; `VillageGenerator.ts:188-195` | Anchor at the entrance or move the cottage |
| 57 | Mixed toon/standard shading across world | `materials.ts:9-54`; `TerrainSystem.ts:90-95`; `VegetationSystem.ts:220-239` | One shading family or a deliberate rule |
| 58 | Per-tick allocations; cylinder dirty every tick | `MovementSystem.ts:117, 334-340`; `Game.ts:1041, 1053, 1100-1107`; `Player.ts:284-296`; `CameraController.ts:129-228` | Preallocate, version counter |
| 59 | Debug hooks + workshop in production | `Game.ts:222-250`; `vite.config.ts:41-44` | Gate behind DEV/debug flag |
| 60 | Dead settings/features; `gameError` never cleared | `types/index.ts:48`; `App.vue:56, 204, 299`; `AudioSystem.ts:9` | Implement or remove; clear/ log errors |
| 61 | Save schema unversioned; corrupt save can half-load | `db.ts:7-17`; `Game.ts:357-383`; `repositories/index.ts:6-32` | Version + migrations + validated load + toast |
| 62 | Save/load can touch different rows; no save on unload | `repositories/index.ts:8, 19`; no `pagehide` handler | Fixed primary key, save on visibility/pagehide, manual save |
| 63 | Engine/startup/save/UI paths untested; no CI | no test imports `Game`, `App.vue`, `GameLoop`; `tsconfig.json:21` | Headless loop/bridge/repo tests, Playwright smoke, CI |
| 64 | CDN + blocking Google Fonts, no fallback | `index.html:20-35`; `vite.config.ts:45-49` | Bundle/self-host, font-display swap, boot error UI |
| 65 | `Game.ts` god class (1,523 lines) | `src/game/core/Game.ts` | Extract bootstrapper, save, input, debug, companions |

### Low (condensed)

- Menu version v1.4 vs package 3.0.0 (`MainMenu.vue:74`, `package.json:3`).
- Unique materials/textures leak on teardown (`Boat.ts:110-117`, `Campfire.ts:126-137`, `GitHubWorldSystem.ts:134-141`).
- `drawCalls` telemetry reads the last post pass and is never displayed (`Game.ts:1178, 1237`).
- Every prop prototype loads even with zero instances; scatter samples radius-uniform (`InstancedProps.ts:144-152`, `TerrainSystem.ts:450-463`).
- `user-scalable=no` blocks zoom (`index.html:5-8`).
- No WebGL context-loss recovery.
- Large-chunk warning raised to 2500 KB (`vite.config.ts:39`).
- Cat teleports at 16 m with no collision (`Cat.ts:118-133`).
- Menu camera breathing ignores reduced motion (`CameraController.ts:148-176`).
- Animal flee ends the instant sprint stops (`rules.ts:99-105`).
- Toast is a single slot and overwrites rewards (`GameplayRuntime.ts:66-69`).
- Health 0 has no consequence; `PlayerStats.sleep()` is never called (`PlayerStats.ts:59-83`).
- Dropping a tool is irreversible and unconfirmed (`InventoryModal.vue:33-35, 115-122`).
- Hotkeys 1–6 open panels anywhere, bypassing stations (`App.vue:89-96`).
- Fishing re-publishes the whole play state every tick while reeling (`FishingSystem.ts:361`).
- Map omits activity spots; farm marker offset (`mapData.ts:51-61`, `plotLogic.ts:69-72`).
- Prompt says E, code says F primary (`InteractionSystem.ts:97`, `SettingsModal.vue:291`).
- Minimap and atlas use different greens/route styles (`Minimap.vue:58, 140, 155-169` vs `WorldMapModal.vue:180, 325, 331-334`).
- Small low-contrast secondary HUD text (`Minimap.vue:127-131`, `GameplayHUD.vue:264-267`).
- `color-scheme: dark` on parchment UI (`styles.css:2`).
- Map interactive SVG is `role="img"` with unfocusable markers (`WorldMapModal.vue:164-198`).
- Mountain backdrop unlit/time-of-day blind (`TerrainSystem.ts:423-431`).
- Terrain palette duplicated (`TerrainSystem.ts:5-17` vs `304-314`).
- Hero props excluded from shadows (`props.ts:255-260, 319-325, 361-366`).
- Possible horizon seam between streamed ground and 300 m mountain ring (`TerrainSystem.ts:33-42, 392`; `WildernessSystem.ts:14-18`).
- Fireflies day-visible, terrain-blind, origin-centered (`FireflySystem.ts:23-95`).
- Dialogue art fidelity inconsistent; NPC "same face syndrome" (`DialogueBox.vue:42-56`, `CharacterPortrait.vue:12-29, 103-113`).
- Settings/state loaded twice at boot (`App.vue:278-286`, `Game.ts:357-383`).
- Dish mid-cook lost on reload (`CookingSystem.ts:128-138`, `recipes.ts:156-162`).
- Inventory "Use" silently does nothing for most items (`InventoryModal.vue:119-121`, `Game.ts:1383-1388`).

---

## 5. Roadmap

### Now: first impression and trust (highest leverage)
1. Stream the world build with progress; disable Begin until ready; reuse the menu Game for New Journey; abort in-flight builds.
2. Two-slot/atomic save with a confirmation before replacing; clear and surface errors; save on unload.
3. Gate debug hooks and the workshop out of production.

**Expected outcome:** the game opens in seconds, Begin is instantaneous, and a click can no longer destroy a journey. This alone removes the strongest "tech demo" signal.

### Next: make the world answer back
4. Feedback spine: audio + VFX + expressions in `GameplayContext`; wire cast, bite, catch, till, water, harvest, pet, feed, collect, cook, hunt, gift, propose.
5. Input-context stack; one interaction arbiter with priority/hysteresis; fix the campfire anchor; bind fishing to Space; gamepad interact.
6. One atmosphere clock driving sky, sun/moon, lights, clouds, fog, water, weather and HUD. Make weather change the world; ease fog; make seasons shape terrain and gameplay.
7. Fix the clock and sleep loop: day-based seasons, persisted season/weather, frozen in menus, campfire rest unshadowed, fade-to-morning sleep that restores stats.

### Next: close the loop
8. Diegetic spine: morning start, first note, one greeting, activity markers revealed on discovery.
9. Notes unlock things; daily talk cap; one friendship scale; gift choice; one-shot/regrowing nodes; barter; item sinks.
10. Family in the world (spouse/children), keepsake memory cards, NPC lines that evolve.

### Later: body, interface, atmosphere polish
11. Animation/state fixes, ledge falls, bridge gating, measured speed, camera occlusion/recenter, avatar fade, canoe control, fishing/hunting/cooking depth.
12. One UI token set; font fix; remove duplicate prompt; fix HUD overlaps; inventory a11y.
N13. Warm grade, vignette, god rays, softer shadows, moon, rain streaks/ripples/wet ground, fog-aware water/petals.
14. Resource ownership policy, payload reduction, per-tick allocation cleanup, engine tests and CI.

---

## 6. What is already working

- **Cozy charter is structurally respected:** no combat pressure, no decay, no lost items on failure, "free to do nothing" honored.
- **The world is genuinely inhabitable:** day/night sky, eased seasonal foliage and particles, weather fog/rain, fireflies, water ripples, a river, a village, a shrine, bamboo, paddies.
- **Movement foundation:** damped acceleration, camera-relative input, slopes, swimming, substepped collision, spatial hash, coyote time, jump buffering, landing squash.
- **Animation architecture:** one authority for state, one-shot priority, procedural fallback and pose crossfades.
- **Camera:** damped follow, orbit/zoom, ground clamp, occlusion raycast, eased mode blend and a framed menu vista.
- **Interaction UX:** diegetic world prompt, facing on use, state-driven labels.
- **Procedural art:** shared palette and toon ramp, painterly terrain, mountain silhouette, expressive canvas-textured anime faces.
- **Render discipline:** composer with MSAA, half-res GTAO, quality-gated FXAA, adaptive resolution (pure, tested), `compileAsync`, texel-snapped shadows.
- **Architecture:** typed `GameBridge` with no Three.js objects in Pinia, fixed 60 Hz loop with catch-up clamp, reduced-motion support, careful disposal of most engine objects.
- **Testing:** 300+ unit tests over gameplay, procedural, physics and streaming; a perf harness that refuses to mistake a software rasterizer for a GPU.
- **Writing:** the GitHub interpreter's tone ("A season of rest. The valley remembers your stillness.") is excellent raw material.

---

## 7. Method & confidence

- Four parallel read-only specialist passes, each required to cite `file:line`; findings were then cross-checked against each other. Where two passes found the same underlying issue (e.g. campfire rest unreachable, startup freeze, weather inert), it is reported once here.
- No runtime play-test was performed in this pass. Perceptual severity ratings are therefore estimates; the structural claims are code-verified.
- Startup timings are quoted from `docs/audit.md` (same machine, production build). Asset sizes were measured on disk.
- Commit hash is intentionally not cited: the working tree may move between passes.
