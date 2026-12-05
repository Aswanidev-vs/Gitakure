# Gitakure — Master Build Tracker

Live record of what is built, how it was verified, and architecture status according to the Master Game Development Prompt.

Status legend: `[x]` done and verified · `[~]` in progress · `[ ]` not started · `[!]` blocked

---

## Architecture & Technology Stack `[x]`

| Requirement | Implementation | Evidence |
|---|---|---|
| **Runtime** | Bun | `bun.lock`, `bun install` |
| **Language** | TypeScript (strict) | `tsconfig.json` |
| **Build tool** | Vite | `vite.config.ts` |
| **UI** | Vue 3 Composition API | `src/app/App.vue`, `src/app/main.ts` |
| **State management** | Pinia | `src/stores/settingsStore.ts` |
| **Primary 3D engine** | Three.js (r0.187) | `src/game/core/Game.ts`, `src/game/rendering/*` |
| **Local database** | Dexie.js (IndexedDB) | Phase 6 (pending) |
| **Asset format** | GLB / glTF | `glb/` (80 Quaternius assets) |
| **Rendering** | WebGL | `src/game/rendering/Renderer.ts` |
| **Testing** | Vitest | `vitest.config.ts` |
| **Typed Bridge** | `gameBridge` (no Three.js objects in Pinia) | `src/game/core/GameBridge.ts` |

---

## Phase 0: Cleanup & Foundation Reset `[x]`

- `[x]` Removed old Phaser 4 / 2D isometric pixel-art iteration (all Phaser scenes, pixel-art factory, isometric camera, procedural-audio, Phaser-coupled Vue components, old GitHub/storage/state modules, old `src/main.ts`).
- `[x]` Removed old pixel-art sprite assets (`public/sprites/`, `sprites/`, `summary.json`) and the two asset-pack zip bundles.
- `[x]` Preserved `track.md`, `README.md`, `docs/`, `.gitignore`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `glb/`.
- `[x]` Added Quaternius GLB packs to `public/glb/` (Vite serves `/glb/*`) as the environmental foundation.
- `[x]` Rewrote `package.json` for the new stack (three, vue, pinia, dexie; dropped phaser).
- `[x]` Rewrote `index.html` for the `src/app/main.ts` entry.
- `[x]` Dropped phaser `manualChunks` from `vite.config.ts`.
- `[x]` `bun install` clean, lockfile regenerated. Committed `cc2cecc`.

---

## Phase 1: Core Architecture, GameBridge, Dual Camera, First 3D Scene `[x]`

- `[x]` **Typed GameBridge** — `src/game/core/GameBridge.ts`. Serializable events (Vue→Game) and commands (Game→Vue) only; **no Three.js objects in Pinia**.
- `[x]` **GameLoop** — `src/game/core/GameLoop.ts`. Fixed-timestep (1/60) accumulator with 0.25s frame clamp (no spiral of death); `onTick` + `onRender` handlers.
- `[x]` **GameConfig** — `src/game/core/GameConfig.ts`. Low/Medium/High presets per spec §18 (pixelRatio cap 1.5, shadows off on Low, antialias on, maxPixelCount scaling).
- `[x]` **Renderer** — `src/game/rendering/Renderer.ts`. WebGLRenderer, ACESFilmic tone mapping, pixel-ratio cap + internal resolution cap, resize handling, dispose.
- `[x]` **SceneManager** — `src/game/rendering/SceneManager.ts`. Scene lifecycle, background, FogExp2, deep dispose.
- `[x]` **CameraController** — `src/game/rendering/CameraController.ts`. **Dual-mode**: first-person (eye-level, look-ahead) + third-person (elevated fixed-orientation follow, smooth damping, adjustable distance, camera collision raycast). `V` key / UI button toggles. Mode persisted in settings.
- `[x]` **Lighting** — `src/game/rendering/Lighting.ts`. One directional sun + hemisphere ambient; time-of-day sun arc/color/intensity; optional shadows.
- `[x]` **AssetManager** — `src/game/assets/AssetManager.ts`. Cached GLTFLoader, bounds/poly-count measurement, instantiate clone, dispose.
- `[x]` **AssetRegistry** — `src/game/assets/AssetRegistry.ts`. Central catalog of all 80 Quaternius GLBs with name, source pack, path, format, license (CC0), intended usage, biome (japanese/kerala/both), category; runtime `measureRegistry()` fills dimensions, triangle count, embedded-texture/animations status.
- `[x]` **Game** — `src/game/core/Game.ts`. Top-level orchestrator wiring renderer/scene/camera/lighting/loop/bridge; command handler; snapshot emission (player, time, day, season, weather, cameraMode, fps, drawCalls).
- `[x]` **Vue app** — `src/app/App.vue`. Mounts game canvas, HUD (camera toggle, pause, fps/draw-call stats, interaction pill), keyboard `V` toggle, `Shift+Space` pause.
- `[x]` **Placeholder scene** — ground disc + procedural player capsule + Pine Trees GLB + Palm Trees GLB; proves GLB pipeline + camera toggle.
- `[x]` **Utils** — `src/utils/rng.ts` (mulberry32 seeded RNG + hashSeed), `src/utils/math.ts` (clamp/lerp/damp/valueNoise2/fbm2).
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean (38 modules, three chunk 144KB gzip), dev server launches on :5173, GLB served at `/glb/`.

---

## Phase 2: Asset Pipeline & Registry `[x]`

- `[x]` Asset registry catalog (all 80 GLBs) — done in Phase 1.
- `[x]` GLTFLoader pipeline + caching — done in Phase 1.
- `[x]` Runtime `measureRegistry()` (fills dimensions, poly count, embedded-texture/animations status on load).
- `[x]` Registry + utils unit tests (16 tests passing).
- `[x]` **Procedural materials palette** — `src/game/procedural/materials.ts` (shared low-poly `MeshStandardMaterial`s; cohesive palette).
- `[x]` **Geometry helpers** — `src/game/procedural/geometry.ts` (taperedCylinder, box, icoRock, cone, blob, transform, mergeColored, shared vertex-color material).
- `[x]` **Vegetation generators** — `src/game/procedural/vegetation/`: coconut palm (curved trunk, radial drooping fronds, coconuts), bamboo (segmented stalks + nodes), sakura (pink canopy blobs + branches), pine (stacked conical layers).
- `[x]` **Props generators** — `src/game/procedural/props.ts`: rock (jittered icosahedron), grass tuft, flower cluster, bush.
- `[x]` **Building generators** — `src/game/procedural/buildings/`: house (Japanese/Kerala gabled roof + veranda + posts), torii (Shinto gate), bridge (arched plank deck + rails).
- `[x]` All generators wired into the placeholder scene (palms, bamboo, sakura, pine, rocks, grass, flowers, bushes, 2 houses, torii, bridge) to prove the pipeline.
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean (49 modules), `bun run test` 16/16 pass, dev server launches, scene renders.

---

## Phase 3: First Environment `[x]`

- `[x]` **TerrainSystem** — `src/game/world/TerrainSystem.ts`. Procedural fbm heightfield with gentle hills, a sine-winding river channel carved through the middle, and a raised village plateau. Vertex-colored (grass/dirt/sand/rock by height + slope). Provides `heightAt(x,z)` bilinear sampler for object placement, `scatter()` for biome placement, `slopeAt()`.
- `[x]` **WaterSystem** — `src/game/world/WaterSystem.ts`. Custom GLSL shader river/canal: scrolling noise-based ripples, fresnel sky reflection tint, shallow→deep color gradient, gentle vertex bob. Lightweight (no post-processing).
- `[x]` **VegetationSystem** — `src/game/world/VegetationSystem.ts`. Scatters ground-cover (grass tufts, flower clusters), hero trees (coconut palms near river/Kerala, sakura + pine near village/Japanese), bamboo clusters, rocks near riverbanks, bushes — all on terrain height via the scatter sampler.
- `[x]` **VillageGenerator** — `src/game/world/VillageGenerator.ts`. Places 4 houses (Japanese/Kerala mix) on the plateau, a torii shrine gate, an arched bridge over the river, a campfire clearing (stone ring + logs), and a bench.
- `[x]` **WorldManager** — `src/game/world/WorldManager.ts`. Ties terrain + water + vegetation + village together; exposes `heightAt`, `campfirePosition`, `benchPosition`; `update()` drives water shader.
- `[x]` Game wired to WorldManager: player capsule placed on terrain at the village bench, glued to terrain height each frame, camera + lighting follow player.
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean, 16/16 tests pass, dev server launches, full 3D scene (terrain + river + village + vegetation) renders.

---

## Phase 4: Player & Interaction `[x]`

- `[x]` **Player entity** — `src/game/entities/Player.ts`. Stylized low-poly humanoid (head, torso, arms, legs, hair) built from primitives; procedural walk/idle/sit animation via `update(dt, speed)`; facing rotation. No rigged GLB in the pack, so this is the player.
- `[x]` **MovementSystem** — `src/game/systems/MovementSystem.ts`. WASD/arrows with smooth acceleration + deceleration (damp), terrain-aware height following, sphere-vs-AABB collision resolution against registered colliders, turn-speed-limited facing. Walk/run via Shift.
- `[x]` **Campfire experience** — `src/game/entities/Campfire.ts`. Layered additive flame cones with flicker, warm flickering point light, rising smoke particle column (Points). No time limit, no reward. Honors `prefers-reduced-motion`/setting.
- `[x]` **InteractionSystem** — `src/game/systems/InteractionSystem.ts`. Proximity detection with `[F] <label>` prompt emission (F primary, E legacy alias); `sit` toggles player sit animation + disables movement; interactable registry covering campfire, river, houses, nature landmarks and villagers.
- `[x]` Game wired: Player + Movement + Campfire + Interactions all instantiated; `E` interacts; `V` toggles camera; sit by campfire or bench.
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean, 16/16 tests pass, dev server launches.

---

## Phase 5: Living World `[x]`

- `[x]` **TimeSystem** — `src/game/systems/TimeSystem.ts`. Normalized day fraction advancing over a configurable cycle (default 10 min), derives named time-of-day phase (sunrise/morning/afternoon/sunset/evening/night), day counter, `setTime`.
- `[x]` **WeatherSystem** — `src/game/systems/WeatherSystem.ts`. Cycles clear→cloudy→lightRain→mist→heavyRain; rain particle column (Points) that follows the camera; fog density per weather; reduced-motion support; `onWeatherChange` listener.
- `[x]` **SeasonSystem** — `src/game/systems/SeasonSystem.ts`. Cycles spring/summer/monsoon/autumn/winter (4 min each); exposes foliage tint color + season-change listener.
- `[x]` **NPC entity** — `src/game/entities/NPC.ts`. Peaceful low-poly villager that wanders within a radius of home, pauses, breathes when idle. 3 villagers spawned (Ren, Amma, Appu) near the village/river.
- `[x]` **AudioSystem** — `src/game/systems/AudioSystem.ts`. Procedural Web Audio (no files): wind (filtered noise + gust LFO), water (bandpass noise), rain (highpass noise, weather-driven), birds (day chirps), crickets (night chirps). Separate master/ambience/sfx gains. Starts on first user gesture (autoplay policy).
- `[x]` Game wired: TimeSystem drives lighting + snapshot; WeatherSystem drives rain + fog; SeasonSystem exposes season; NPCs update each tick; AudioSystem responds to time + weather.
- `[x]` Command handlers updated: `setAudio` → AudioSystem, `setReducedMotion` → campfire + weather, `setTimeOfDay` → TimeSystem, `setSeason` → SeasonSystem.
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean, 16/16 tests pass, dev server launches.

---

## Phase 6: Persistence & GitHub `[x]`

- `[x]` **Dexie schema** — `src/database/db.ts`. Versioned IndexedDB (v1): `gameState`, `settings`, `memories` (discovered + undiscovered keepsakes), `githubMeta`.
- `[x]` **Repositories** — `src/database/repositories/index.ts`. Typed accessors: `gameStateRepo` (load/save player+world), `settingsRepo` (load/save), `memoriesRepo` (list/undiscovered/put/markDiscovered/has/clear), `githubMetaRepo` (get/upsert/clear).
- `[x]` **GitHub service** — `src/services/github/github-service.ts`. Browser-safe public-data fetch (no token stored); optional PAT for private repos with opt-in; rate-limit-friendly error handling.
- `[x]` **GitHub interpreter** — `src/github/interpreter/github-interpreter.ts`. Normalizes history (user, repos, sampled commits), groups repos by activity, collects languages, computes longest streak, builds milestones (first-seed, river-lantern, language-scroll, constellation, quiet-solitude) with weights; **gradual discovery** picks top 3.
- `[x]` **GitHubWorldSystem** — `src/game/systems/GitHubWorldSystem.ts`. Converts milestones into procedural keepsakes (sapling, stone lantern with glow, scroll slab, obelisk, pebble); spawns them near the village as the player explores; `spawnNext()` for gradual discovery.
- `[x]` **Persistence wired into Game** — loads saved settings + player/world on `start()`; auto-saves every 15s + on `saveState` command; `connectGithub`/`disconnectGithub`/`spawnGithubKeepsake` commands.
- `[x]` **GitHub store** — `src/stores/githubStore.ts`. Connects the interpreter + Dexie + Vue; tracks connected state, pending discoveries, discovered list; `markDiscovered`/`disconnect`.
- `[x]` **Offline mode** — if Dexie/GitHub unavailable, the game starts fresh; GitHub is optional (spec §16).
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean (Dexie code-split into its own chunk), 16/16 tests pass, dev server launches.

---

## Phase 7: Asset Workshop (dev-only) `[x]`

- `[x]` **AssetWorkshop** — `src/game/tools/AssetWorkshop.ts`. Live Three.js preview with OrbitControls, param sliders, seed, lighting preview (hemisphere + sun + ground), GLB export via GLTFExporter (binary download). Categories: palm, bamboo, sakura, pine, house.
- `[x]` **Workshop UI** — `src/components/Workshop.vue`. Control panel with category selector, per-asset param sliders, regenerate, export GLB.
- `[x]` **Workshop entry** — `src/app/workshop.ts` + `workshop.html`. Separate multi-page build entry; NOT loaded in the player build. Access via `/workshop.html` in dev.
- `[x]` **Settings modal** — `src/components/SettingsModal.vue`. Graphics (quality, shadows), camera (mode, follow distance), audio (master/ambience/sfx/music), accessibility (reduced motion, show time/weather). Wired to Game via bridge; wired into App.vue HUD.
- `[x]` **Vite multi-page build** — `vite.config.ts` rollup input for `index.html` + `workshop.html`.
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean (both entries emitted), 16/16 tests pass, dev server launches.

---

## Phase 8: Polish & Optimization `[x]`

- `[x]` **MainMenu** — `src/components/MainMenu.vue`. Atmospheric title screen (Continue / New Journey / GitHub Connection / Settings / About) with tagline + control hints.
- `[x]` **GithubModal** — `src/components/GithubModal.vue`. Connect UI: username + optional PAT, privacy note ("public data only, no token stored, no rankings"), connect/disconnect, pending keepsake count. Wired to `githubStore` + bridge.
- `[x]` **App flow** — main menu → game transition; `startGame(fresh)` loads/creates save; settings persist via Dexie on mount.
- `[x]` **Performance: merged grass geometry** — `createGrassTuft` now merges all blades into one vertex-colored `BufferGeometry` (1 draw call per tuft, was 7). Reduced grass scatter 120→80. Three.js per-mesh frustum culling active.
- `[x]` **Settings modal** — graphics/camera/audio/accessibility wired to Game via bridge.
- `[x]` **Pinia stores** — `settingsStore` + `githubStore` (game/player/world state lives in the engine + Dexie).
- `[x]` **Verification**: `bun run typecheck` clean, `bun run build` clean (both entries), 16/16 tests pass, dev server launches.

---

## Phase 9: Final Optimization & Deployment `[x]`

- `[x]` **Production build** — `bun run build` clean; `vite.config.ts` `base: './'` for subpath deploy (GitHub Pages / Cloudflare Pages / Netlify).
- `[x]` **Offline** — all dependencies bundled via Bun/npm; no runtime CDN dependence; assets served from `/glb/`.
- `[x]` **Disposal audit** — Game disposes renderer, scene, lighting, world (terrain/water/vegetation/village), player, campfire, NPCs, weather, audio, github keepsakes, and removes all window listeners.
- `[x]` **Pixel ratio + resolution cap** — `Renderer.applyPixelCap` enforces `maxPixelCount` per quality preset.
- `[x]` **Low/Medium/High presets** — Low (no shadows, 1080p cap), Medium (shadows, 1440p), High (shadows, 4K).
- `[x]` **Multi-page build** — `index.html` (player) + `workshop.html` (dev tool, not in player build).
- `[x]` **Verification**: full `typecheck + build + test` green; dev server launches; production dist emits both entries.

---

## Phase 10: Reference Image Visual Replica & Dynamic Asset System `[x]`

Complete code-driven programmatic recreation of 10 reference images (Three.js WebGL + Vue 3 UI, zero static image generation):

### 1. Main Menu & 3D Environment (Image 1) `[x]` — Commit `0fbf4d3`
- `[x]` **Immediate Engine Mount**: Three.js engine boots immediately in `'menu'` cinematic camera mode; transparent overlay for Vue HUD.
- `[x]` **Procedural Companion Cat**: `src/game/entities/Cat.ts` with breathing spine, tail twitch, and calico patch coloring.
- `[x]` **Stone Lantern Prop**: `src/game/procedural/props.ts` (`createStoneLantern`) with interior glowing `PointLight`.
- `[x]` **Parchment Pill Navigation**: `src/components/MainMenu.vue` replicating Image 1 (Continue, New Journey, Settings, GitHub Memories, About).

### 2. Dynamic Character Models & Expressions (Image 2) `[x]` — Commit `087a9e9`
- `[x]` **Character Factory**: `src/game/entities/CharacterFactory.ts` with canvas-drawn anime eye, blush, and mouth textures.
- `[x]` **Female Archetype**: Red kimono tunic, side ponytail, sakura flower clip, cream skirt, dark sash.
- `[x]` **Male Archetype**: Open beige collar shirt, spiky hair, sash belt, dark trousers.
- `[x]` **Player Postures & Animations**: `src/game/entities/Player.ts` runtime swapping, walk bob, idle breathing, and sitting poses.

### 3. Settings HUD, Inventory & Gameplay HUD (Images 3, 10, 5, 6, 7) `[x]` — Commit `e21f741`
- `[x]` **Parchment Settings Modal**: `src/components/SettingsModal.vue` with Graphics pills, model selector, audio/controls tabs.
- `[x]` **10-Slot Inventory System**: `src/components/InventoryModal.vue` with 5 categories (All, Resources, Tools, Decor, Other), SVG item icons, detail pane, Drop/Use actions. Hotkey: `Tab` / `I`.
- `[x]` **Gameplay HUD**: `src/components/GameplayHUD.vue` with anime avatar vitals, sun clock widget, rotating minimap, quest log card, bottom hotbar, and action hints.

### 4. NPC Archetypes & Dialogue System (Images 4, 8) `[x]` — Commit `6d14d16`
- `[x]` **5 Villager Archetypes**: `src/game/entities/NPC.ts` (`elder-man`, `elder-woman`, `child`, `maiden`, `farmer`) with unique conical hats, hoe, beard, gray bun, and aprons.
- `[x]` **Parchment Dialogue UI**: `src/components/DialogueBox.vue` with amber speaker badge, smooth typing text, and `[E] Interact` proximity triggering.

### 5. Illustrated World Map & Atmospheric Lighting (Images 9, 5, 6, 7) `[x]` — Commit `0a321ac`
- `[x]` **Illustrated World Map**: `src/components/WorldMapModal.vue` with SVG rice paddies, winding river, wooden bridges, POI markers, and player pulse indicator. Hotkey: `M`.
- `[x]` **Ghibli Golden-Hour Lighting**: `src/game/rendering/Lighting.ts` updated with honey-amber sunlight (`0xff9e4a`) and rose-lavender sky ambient (`0xf4ad8e`).
- `[x]` **Verification**: `bun run typecheck` clean (0 errors), `bun test` 16/16 pass, `bun run build` clean in 6.34s.
---

## Phase 11: Ghibli Visual Foundation (toon + IBL + fog + post-processing) `[x]`

- `[x]` **Materials** — `src/game/procedural/materials.ts` switched from `MeshStandardMaterial` to `MeshToonMaterial` with a shared 4-band gradient map for cel-shaded silhouettes.
- `[x]` **Lighting / IBL** — `src/game/rendering/Lighting.ts` now takes the renderer and generates a `RoomEnvironment` PMREM env map for soft painterly reflections; warm Ghibli sun/hemi palette retained.
- `[x]` **Scene** — `SceneManager` background/fog shifted to warm sky tones (`0xcfe7e0` / `0xd8e6e2`, density `0.008`).
- `[x]` **Post-processing** — `Game` now renders through an `EffectComposer` (RenderPass + subtle UnrealBloom + FXAA) instead of a direct renderer pass; composer resized/disposed with the canvas.
- `[x]` **Assets** — added `createPaddyPlot` and `createRiverBoat` to `src/game/procedural/props.ts`; `VillageGenerator` now places both near the village/bridge.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 28/28 pass.

---

## Phase 12: Interaction Expansion (fishing, foraging, house entry) `[x]`

- `[x]` **Fishing** — river interaction casts a line and resolves a catch via timed dialogue.
- `[x]` **Foraging** — campfire-side herb gathering interaction.
- `[x]` **House entry** — cottage interaction with a warm interior beat.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 28/28 pass.

---

## Phase 13: Character Toon Shading `[x]`

- `[x]` **Characters** — `CharacterFactory`, `NPC`, and `Player` materials converted from `MeshStandardMaterial` to `MeshToonMaterial` for cel-shaded Ghibli styling.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 28/28 pass.

---

## Phase 14: Character Proportion Reinvention `[x]`

- `[x]` **Player/NPC head** — enlarged head and hair volumes, larger face quad for a softer Ghibli silhouette.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 28/28 pass.

---

## Phase 15: Environment Asset Reinvention `[x]`

- `[x]` **Ghibli tree** — new round-canopy procedural tree generator (`createGhibliTree`).
- `[x]` **Ghibli cottage** — new thatched-roof cottage generator (`createGhibliCottage`).
- `[x]` **Integration** — cottage + ghibli trees placed near the village in `VillageGenerator`.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 28/28 pass.

---

## Phase 16: Object Detection & Functional Inventory `[x]`

- `[x]` **Object detection** — `InteractionSystem` prompts use the primary F key; 12 world objects (sakura, torii, bridge, bamboo, lanterns, terraces, market, river stone, mushrooms) registered as detectables with dialogue.
- `[x]` **Functional inventory** — `src/game/systems/InventorySystem.ts`: game-side item catalogue/counts; foraged items enter the pack; UI is now a live view driven by bridge `inventory` events; Use consumes items with flavour text, Drop removes them.
- `[x]` **Persistence** — item counts saved/loaded with game state (Dexie v1 record `inventory` field).
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, `bun run test` 35/35 pass (new interaction + inventory suites).

---

## Phase 17: Biome-Aware Terrain & Harvestable World `[x]`

- `[x]` **Terrain biomes** — `TerrainSystem.biomeAt()` classifies terrace/grove/meadow; vertex colours now respond to biome, giving varied, deliberate ground instead of uniform green.
- `[x]` **Harvesting** — sakura petals, bamboo, tea leaves, citrus, mushrooms and river stones now add real inventory items with flavour text.
- `[x]` **Verification** — typecheck, build, and biome/height unit tests.

---

## Phase 18: Action Animations `[x]`

- `[x]` **Player actions** — `Player.playAction('harvest'|'wave')` one-shot animations with auto-return-to-idle; locomotion state can't cut them short. Harvest arm-swing/torso-bend triggers on foraging; wave triggers when talking to villagers.
- `[x]` **Verification** — typecheck, build, 40/40 tests (new player-anim suite with DOM/GLB mocks).

---

## Phase 19: World Collision Detection & Playability Check `[x]`

- `[x]` **World colliders** — `VillageGenerator` now emits AABBs for houses, torii posts, lanterns, cottage, campfire and bench; `WorldManager` exposes them; `Game` registers them with `MovementSystem`. No more walking through buildings or standing on the bench.
- `[x]` **Playability check** — headless browser: menu → New Journey → WASD movement → I (inventory) → M (map) all work; inventory shows live counts; zero JS errors.
- `[x]` **Verification** — typecheck, build, 43/43 tests (new collision suite).

---

## Phase 20: Farming Loop `[x]`

- `[x]` **FarmSystem** — plant seeds in a tilled village plot; crops grow with world time; harvest yields flowers. Visual sprouts/bud scale with growth.
- `[x]` **Integration** — market sells seeds; farm interaction plants/tends/harvests with dialog and harvest animation; farm state persisted in game save.
- `[x]` **Verification** — typecheck, build, 46/46 tests (new farm suite).

---

## Phase 21: Villager Friendship & Gifting `[x]`

- `[x]` **FriendshipSystem** — gift items raise per-villager friendship with four relationship levels; persisted in game state.
- `[x]` **G key** — offer a gift while near a villager (consumes a giftable item, triggers wave animation and dialogue).
- `[x]` **Verification** — typecheck, build, 49/49 tests (new friendship suite).

---

## Phase 22: HUD Control Discoverability `[x]`

- `[x]` **Prompt fix** — removed duplicate F badge (prompt already carries `[F]`).
- `[x]` **Controls hint** — compact footer shows F interact · G gift · I bag · M map.
- `[x]` **Verification** — typecheck, build, 49/49 tests, browser run with zero JS errors.

---

## Phase 23: Energy / Stamina `[x]`

- `[x]` **EnergySystem** — 0–100 stamina; actions (forage, farm, gift) spend it; exhaustion slows movement; passive recovery, faster while sitting by the campfire.
- `[x]` **Rest** — sitting by the campfire and interacting again sleeps to sunrise and fully restores energy.
- `[x]` **Integration** — HUD stamina bar driven by bridge `energy` events; energy persisted in save data.
- `[x]` **Verification** — typecheck, build, 53/53 tests (new energy suite).

---

## Phase 24: Fishing Minigame `[x]`

- `[x]` **FishingSystem** — cast → wait → bite-window timing minigame; rewards River Fish with an item/glyph.
- `[x]` **Integration** — river interaction casts/reels, spends energy, HUD bite/wait indicator via bridge events.
- `[x]` **Verification** — typecheck, build, 56/56 tests (new fishing suite).

---

## Phase 25: Shop & Economy `[x]`

- `[x]` **EconomySystem** — coin balance; buy seeds/goods, sell forage/fish; serializable.
- `[x]` **Shop UI (B key)** — Village Store modal with buy/sell lists, prices, coin purse; bridge buy/sell commands.
- `[x]` **Integration** — coins persisted in save data; HUD controls hint updated.
- `[x]` **Verification** — typecheck, build, 60/60 tests (new economy suite).

---

## Phase 26: Quest & Journal Tracker `[x]`

- `[x]` **QuestSystem** — five cozy goals (forage, farm, fish, friends, explore) with progress, completion and claim state; persisted.
- `[x]` **Journal (J key)** — modal listing quests, progress bars and coin rewards; claim command via bridge.
- `[x]` **Integration** — normal play advances quests; completion/claims award coins; HUD hint updated.
- `[x]` **Verification** — typecheck, build, 63/63 tests (new quest suite).

---

## Phase 27: Fully Procedural Player Characters `[x]`

- `[x]` **No GLB** — removed the async GLB swap from `Player`; both Mika and Traveler are built entirely in Three.js by `CharacterFactory`. Deleted `RiggedCharacter.ts` and the four character GLBs.
- `[x]` **Reference details** — olive obi with knot/highlights and sakura motifs on sleeves/hem for Mika; patterned hanging sash and tousled hair tufts for the Traveler.
- `[x]` **Verification** — typecheck, build, 63/63 tests, in-browser screenshots of both characters with zero JS errors.

---

## Phase 28: Mining & Seasonal Crops `[x]`

- `[x]` **MiningSystem** — three quarry nodes yield stone or ore with cooldown/regrowth; visible rocks + colliders in the village; ore sellable at the shop.
- `[x]` **Seasonal crops** — FarmSystem growth rate varies by season (summer fastest, winter dormant); crop progress respects the active season.
- `[x]` **Verification** — typecheck, build, 68/68 tests (new mining and seasonal-farm suites).

---

## Phase 29: Cooking & Food Effects `[x]`

- `[x]` **CookingSystem** — four recipes (floral tea, mushroom skewer, fish soup, citrus salad); crafted from foraged ingredients at the campfire (C key).
- `[x]` **Food effects** — cooked dishes restore energy when used from the inventory; energy bar updates through bridge events.
- `[x]` **Verification** — typecheck, build, 71/71 tests (new cooking suite).

---

## Phase 30: Profession Skill Leveling `[x]`

- `[x]` **SkillSystem** — five professions (foraging, farming, fishing, mining, social) gain XP from the matching actions; higher levels cut energy costs and add yield bonuses.
- `[x]` **Professions UI** — K key modal showing levels, XP and progress; levels broadcast through bridge events.
- `[x]` **Verification** — typecheck, build, 74/74 tests (new skills suite).

---

## Phase 31: NPC Daily Schedules `[x]`

- `[x]` **NPC schedules** — optional timed waypoints (home/work/evening) steer villagers as the day advances instead of aimless wandering.
- `[x]` **Integration** — five villagers given distinct routines; Game feeds world time to each NPC per tick.
- `[x]` **Verification** — typecheck, build, 76/76 tests (new NPC-schedule suite).

---

## Phase 32: Seasonal Festivals `[x]`

- `[x]` **FestivalSystem** — a themed festival every seventh day (blossom, lantern, rain-song, harvest, quiet lanterns); one-time coin reward and announcement.
- `[x]` **HUD banner** — shows the active festival; festival state persisted in save data.
- `[x]` **Verification** — typecheck, build, 79/79 tests (new festival suite).

---

## Phase 33: Instanced Asset Layer & Seasonal Foliage `[x]`

- `[x]` **InstancedProps** — the shipped CC0 nature GLBs are now a real instanced layer instead of a handful of hand-placed props. 13 single-object prototypes (rock-path stones, pebbles, fern, plant, clover, tall grass, bush, Tree, Twisted Tree, Pine) drawn as one `InstancedMesh` per GLB sub-mesh, ~950 instances total placed by terrain zone: paving stones on the road/grass transition, pebbles on the compacted dirt, border plants on the verge, bushes ringing the house pads, trees in the 28–55 m outer ring. Seeded from `terrain.opts.seed`; soft plants get a per-instance wind sway via a cloned material.
- `[x]` **Variant-sheet fix** — `Birch/Maple/Pine Trees.glb` and `Bushes.glb` are variant sheets (5 separately-transformed trees tens of metres apart in one scene), so instancing one would stamp the whole formation at every point. Swapped to the single-object files `Tree.glb`, `Twisted Tree.glb`, `Pine.glb`, `Bush.glb`. Flat stones are fitted by `maxSpan` as well as height, because a 0.11 m-tall paving slab scaled by height alone stretched to ~1.9 m wide.
- `[x]` **SeasonalFoliage** — `SeasonSystem.foliageTint()` finally has a consumer. Sakura, broadleaf, foliage and grass materials each drift toward the season's tint at a kind-specific weight (grass least, so the ground stays readable), eased over ~2.5 s with one curve.
- `[x]` **SeasonalParticles** — replaces the hardcoded-pink petal cloud in `VegetationSystem`. One `THREE.Points` cloud whose colour, alpha, fall speed, drift and size are uniforms retargeted per season: pink blossom in spring, none in summer, pale rain-drift in monsoon, burnt orange leaves in autumn, snow in winter. Particles drop to 25% and alpha is capped under `prefers-reduced-motion`.
- `[x]` **SeasonSystem multi-listener** — `onSeasonChange` used to overwrite its single listener, so a second subscriber silently evicted the first (and `Game.ts` already occupied the slot). Now a listener array with `offSeasonChange`.
- `[x]` **Shared-palette guard** — the seasonal tint registers the cached `MAT.*` singletons on purpose, which also re-coloured anything else using them. `FarmSystem` crop shoots (`MAT.leafMid`) and `GitHubWorldSystem` keepsake saplings (`MAT.leafLight`) now take their own `.clone()`, so a crop reads by growth stage rather than turning pink in spring. Listener lifecycle closed off too: both consumers unsubscribe on `dispose()`, and `SeasonalFoliage.dispose()` restores the base colours it mutated.
- `[x]` **Verification** — `vue-tsc --noEmit` clean, `vite build` clean, 89/89 tests (10 new in `tests/seasonal-assets.test.ts`). Headless probe: all 16 requested GLBs returned 200, 0 page/console errors, 0 shader warnings, canvas renders 1,716 distinct colours over 16k sampled points. Independent evaluator pass: no scope creep, no per-frame allocation, no cached-geometry disposal, band polarity correct against `roadWeightAt()`. **Not visually confirmed** — the harness is SwiftShader; nobody has seen this phase on a real GPU.

---

## Phase 34: Jump & Seated Pose Fix `[x]`

- `[x]` **Jump on Space** — there was no jump at all: zero `jump` references in `src/game`, Space unhandled, and `position.y` was hard-set to `terrain.heightAt()` every frame. Added `GRAVITY = -20` / `JUMP_VELOCITY = 6.4` (~1.02 m apex, ~0.64 s airborne) with the physics as pure exported functions (`createJumpState`, `startJump`, `stepJump`) so it is testable under the node-env strategy. Height is now `terrainHeight + jumpOffset`, so landing is automatic and the grounded case is bit-identical to before.
- `[x]` **No double jump, no jump while seated or in the menu** — `startJump` refuses mid-air; `onKeyDown` refuses while sitting; `setMenuMode` already disables the whole system. Space calls `preventDefault()` so the page does not scroll.
- `[x]` **Airborne pose** — new `jump` anim (front leg tucked, trailing leg extended, arms raised). `torso.rotation.x` is now reset in walk/idle, which also stopped the jump lean leaking into the next state.
- `[x]` **Seated legs were backwards** — `Player` used `legL.rotation.x = +Math.PI/2.2`. The rig faces +Z and the legs hang −Y from the hip, so a POSITIVE rotation swings them to −Z, i.e. out behind the bench. Negated to `-Math.PI/2.6` (~69°) for both legs and both arms, which reads as a natural bench sit.
- `[x]` **Leg groups named** (`legL`/`legR`) in both rigs, so the pose is inspectable in the workshop and assertable in tests.
- `[x]` **HUD hint** now lists `WASD move · Shift run · Space jump`.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 96/96 tests. New tests assert the jump apex/airtime envelope, no-double-jump, relaunch after landing, and that a seated foot lands FORWARD of the hip on both rigs (the old sign puts it at z ≈ −0.51 and fails).

---

## Phase 35: Object Collision `[x]`

- `[x]` **Trees were not solid at all** — the player walked straight through every trunk. `VegetationSystem` now records an upright `trunks` array while it plants (hero sakura, the three doc-spec anchors, the village grove, ghibli broadleaves, palms, pines), and `MovementSystem.addCylinder` gives each one a radial collider. A cylinder is the right shape for a trunk; an AABB would stop you a metre early on the diagonal.
- `[x]` **Collision ignored height entirely** — every obstacle blocked the player regardless of altitude, so the bridge deck stopped you from *underneath* and you could not jump over a garden wall. `resolveCollisionsPure` now skips obstacles whose top is below the feet (jump over) and obstacles entirely above the head (walk under).
- `[x]` **Broad-phase grid** — collision was a linear scan of every collider per frame. Colliders are now hashed into 8 m XZ cells (rebuilt only when the set changes), so a frame tests the handful of cells around the player instead of the whole list. This matters more once trunk colliders push the count into the hundreds.
- `[x]` **Testable core** — the push-out maths moved into an exported pure `resolveCollisionsPure(...)`, so it is covered under the node-env strategy rather than being locked inside a class that touches `window`.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 102/102 tests (6 new: wall push-out, clear path, jump-over, walk-under, radial trunk push, dead-centre divide-by-zero guard). Headless probe: 16/16 GLBs 200, 0 errors, 0 shader warnings.

---

## Phase 36: Asset Payload Reduction `[x]`

- `[x]` **Measured first.** `glb/` holds 80 files / 109.0 MB, but the headless probe shows exactly **16** GLBs are ever requested. The other 64 (92.4 MB) were being copied into every deploy for nothing. The terrain was never the problem — the heightmap is 65 KB and the mesh 32,768 triangles, so Minecraft-style chunking would not have reduced footprint at all.
- `[x]` **Pruned `public/glb` to the 16 files the game actually loads.** Root `glb/` is **untouched** — all 80 files remain as the source archive (R1), so anything dropped can be restored by copying one file back.
- `[x]` **`AssetRegistry` inventories the archive, not the shipped dir.** Verified it has zero consumers anywhere in `src/` — nothing imports it, and the workshop page never touches `glb/`. It keeps describing `glb/`, which is still complete, so it does not go stale.
- `[x]` **Verification** — `bun run build` clean, **dist 111 MB → 19 MB (83% smaller)**, headless probe still 16/16 GLBs at 200, 0 errors, 0 shader warnings.

---

## Phase 37: Jump Only Fired On A Double Tap `[x]`

- `[x]` **Root cause: a key conflict, not the physics.** `App.vue` bound `Space + Shift` to `togglePause()`, and Shift is also the run key. `setPaused` calls `loop.stop()`, so pressing Space while running did this in one frame: App paused the loop → `MovementSystem` set `airborne = true` → `stepJump` never ran because the loop was stopped → the jump sat **armed but unplayed**. The second Space press unpaused, the loop resumed, and the queued jump finally fired. Hence "jump only works when I double tap".
- `[x]` **Pause moved to `P`** (Space is now jump unconditionally, Shift or not). HUD hint lists `P pause`.
- `[x]` **Queued jumps are dropped on pause** — `MovementSystem.cancelJump()` is called from the `setPaused` handler before `loop.stop()`, so a stopped loop can never leave a jump armed to fire on resume.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 105/105 tests. Three new integration tests drive the REAL `keydown` handler through a stubbed `window`: one Space press must leave the ground (rise > 0.2 m), one Space press with Shift held must also jump, and pausing mid-air must clear the armed jump.

---

## Phase 38: Male Model Brought Back To `male.md` `[x]`

Measured the rig before touching it (`Box3.setFromObject`), which found three real defects rather than guesses.

- `[x]` **Feet were 4 cm underground.** `taperedCylinder`/`box` grow upward from y=0, so the sandal at `-0.86` under a hip at `0.82` put the sole base at **−0.040** — `male.md` §2 requires "Ground plane at y = 0; soles sit on y = 0". The shin and foot were raised 0.04 (shin −0.84→−0.80, sandal −0.86→−0.82, straps −0.82/−0.815→−0.78/−0.775). Measured sole is now **−0.000**.
- `[x]` **Tunic taper was inverted.** Spec is `topRadius 0.24, bottomRadius 0.28` (a loose linen that flares at the hem), but `taperedCylinder(0.24, 0.28, …)` passes its first argument as the *bottom* radius, producing 0.28 top / 0.24 bottom — flaring at the chest instead. Swapped to `taperedCylinder(0.28, 0.24, …)`; measured `radiusTop 0.24 / radiusBottom 0.28`.
- `[x]` **Fringe locks did not alternate.** Spec says the five locks alternate `hair` and `hairLight`; the code split them by side (`w.x < 0`), giving three of one tone and two of the other in a block. Now index-alternated.
- `[x]` Already compliant and left alone: all nine material hexes, the rig pivot table, the two-tone hair crown/nape/side-burns, the left-hip sash with two tails and leaf motifs, the open V-neck with dark inner panel, and the male face texture (cheek warmth `#EAA888`, eyebrows `rgba(48,34,26,0.85)`).
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 108/108 tests (3 new: soles on y=0, tunic radii per spec, rig pivot table).

**Open, deliberately not changed:** the rig measures **2.125 m** against the spec's 1.72 m, and the female measures 1.928 m against 1.62 m. `male.md` is internally inconsistent here — its own §2 table puts the head at y=1.82, which already exceeds 1.72. Normalising only the male would make him *shorter* than the female (1.72 < 1.928), inverting who is taller, so both must be rescaled together and checked against bench height, door openings and camera framing. Left as a joint decision rather than silently making the relationship worse.

---

## Phase 40: FPS Counter Toggle `[x]`

- `[x]` **`showFps` setting** (default off) — declared on `GameSettings` beside `showTime`, toggled in `SettingsModal.vue` with the existing `form-row` + `toggle-switch` markup, so it persists through the normal `GameSettings` save path with no repository change.
- `[x]` **HUD readout** — `GameplayHUD.vue` already received an `fps` number but never rendered it. It now renders only when the setting is on, as the last child of the existing top-right column, using the shared chip styling (no new colour, gradient, glow or shadow) with `font-variant-numeric: tabular-nums` so digits do not jitter. `Game` already rounds the value, so the display does not round twice.
- `[x]` **Dead `showTime` toggle fixed** — it was declared, defaulted and toggled but consumed nowhere, while the HUD rendered the clock unconditionally. `showTime` now gates the clock text; the weather/season line, day counter and moon glyph are separate controls left alone.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 119/119 tests at the time. **Not verified in a browser** — no display, so the toggle and readout were checked by source inspection only.

---

## Phase 41: Run, Landing And Movement Feel `[x]`

- `[x]` **`run` state** — the walk cycle now promotes to a run above 4.4 m/s and back below 3.5 m/s (hysteresis so it cannot flicker at the threshold), resolved inside `Player.update` from `speed`, so the caller keeps calling `setAnim('walk')` and needs no change. The run pose has a faster cadence, a 0.16 rad forward torso lean, arms held bent and pumping rather than swinging straight, and a bigger bob.
- `[x]` **Landing squash** — `land` is an overlay, not a state, so it layers on top of whichever pose is active and cannot fight the animation state machine. `Player.triggerLand()` starts a 0.18 s ease-out that bends the knees forward, dips the torso and brings the arms forward; `Game` calls it on the frame `movement.justLanded` is true.
- `[x]` **Turn lean** — a roll about the rig root driven by yaw rate, clamped to ±0.12 rad and scaled by speed, damped rather than snapped. Implemented as an overlay instead of a `turn` state: a state would need the caller to classify "is this a turn", which is exactly the kind of state-machine churn that produces flicker.
- `[x]` **Idle weight shift** — a slow lateral sway damped toward zero whenever the player is moving.
- `[x]` **Coyote time and jump buffering** — `COYOTE_TIME` 0.10 s and `JUMP_BUFFER_TIME` 0.12 s as pure exported state, with `requestJump`, `fallOffLedge`, `resetJumpState` and a `LAND_WINDOW` landing signal. Wired into `onKeyDown` (via `requestJump`) and `cancelJump` (via `resetJumpState`), so a press just before touchdown relaunches instead of being dropped and a press just after leaving a ledge still fires.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 128/128 tests (5 new for coyote expiry, buffering, the landing window and full reset; 4 new for run promotion, hysteresis, the landing squash and the lean clamp).

---

## Phase 42: Villager Gift Preferences `[x]`

- `[x]` **Every gift used to be worth the same** — `FriendshipSystem` awarded a flat +1, so there was no reason to think about who likes what. `VillagerPreferences.ts` gives each of the five villagers a table over the six real giftable ids (`flower, orange, mushroom, tea, wood, stone`) with a `loved / liked / neutral / disliked` reaction worth **3 / 2 / 1 / 0** points.
- `[x]` **Scale kept small on purpose** — friendship thresholds are 1 / 4 / 8, so a large per-gift score would jump straight to close friend and collapse the progression. The first draft of this used 12/8/5/2 and was corrected before it shipped.
- `[x]` **Preferences derived from `npc.md`** — Hiroshi the tea-drinking elder loves tea and dislikes sweet citrus; Yuki keeps a kitchen and dislikes river stone; Haru the child wants the orange and finds tea bitter; Aoi the flower maiden loves flowers and resents stone crushing her beds; Devan the farmer loves wood and treats flowers as weeds. Loved items are unique per villager and no two tables are identical.
- `[x]` **Call site** — the gift handler reads the reaction, awards the matching points, and answers in the villager's voice ("...you remembered." / a polite deflection) instead of one generic line.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 128/128 tests (6 new: every villager has a loved and a disliked item, strict point ordering, case-insensitive names, unknown/empty/`constructor` inputs fall back to neutral without throwing, no two tables identical).

---

## Phase 43: Wilderness Chunk Submission Cost `[x]`

The reported symptom was 60 fps in some areas and 17–18 fps in others. Measured rather than guessed, and it was **not** geometry.

| | before | after |
|---|---|---|
| Draw calls (25-chunk ring) | **≈2,250** | **269** |
| Distinct geometries | 2,226 | 245 |
| Triangles | 77,300 | 77,300 (unchanged) |
| Meshes per chunk (worst) | 104 | 13 |
| Chunk build cost | 28.9 ms | **4.7 ms** |

- `[x]` **Diagnosis** — near the village `isInsideHomeRegion` skips every wilderness chunk, so almost nothing loads and the frame is free. Out in the open all 24 ring chunks load, and each built its foliage as ~90 independent meshes with a freshly created geometry per prop. Materials were already shared through the `MAT` palette (only 13 distinct), which is what made the fix possible: the cost was per-mesh submission, not shading.
- `[x]` **Merge per material per chunk** — `mergeChunkVegetation` bakes each prop's world matrix into its geometry and merges by `(material, index presence, attribute names)`, so a chunk collapses to ~13 draw calls. Chunk-sized granularity is deliberate: merging across chunks would break streaming disposal.
- `[x]` **Buckets keyed on the attribute layout, not just the material** — `mergeGeometries` returns `null` if geometries disagree on index presence or attribute names, and a null return would silently drop foliage. Anything that cannot merge stays in its own bucket and keeps its own mesh.
- `[x]` **One chunk per frame** — crossing a boundary used to build five chunks in a single frame, and merging made each build heavier rather than lighter, so builds are queued and drained one per `update()`. At 4.7 ms each this now fits inside a frame.
- `[x]` **Bake in place instead of cloning** — the first version cloned every geometry before applying the matrix (28.9 ms/chunk). The geometries are created per prop and never shared, so the matrix goes straight into the original; that alone was 6× of the build cost.
- `[x]` **A real bug caught by measuring**: the first merge pass *added* the merged meshes but failed to remove the originals — `parent.remove(source)` is a no-op when the source lives inside a nested subgroup — so draw calls briefly went **up** to 2,450 and triangles to 128k. `removeFromParent()` fixed it. Worth recording: the measurement caught a regression that reading the code did not.
- `[x]` **Regression guard** — `tests/wilderness-perf.test.ts` asserts worst-case meshes per chunk < 24, total draw calls < 600, that trunk colliders survive the merge, that the home region still loads no wilderness, and that walking far away retires chunks instead of accumulating them.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 132/132 tests, headless probe 16/16 GLBs with 0 console/page errors and 0 shader warnings. **Not measured on a real GPU** — the numbers above are draw-call counts and CPU build time, not frame rate. `tests/terrain-biome.test.ts` was adapted (not weakened) to drain the now-deferred build queue before asserting counts.

---

## Phase 33: Higher-Quality Procedural Shading `[x]`

- `[x]` **Shared toon ramp** — export `TOON_GRADIENT_MAP`; apply a soft 4-band lifted-shadow ramp to every character material (Mika, Traveler, all villagers).
- `[x]` **Crisper faces** — face texture rendered at 512² with a 2× draw grid for sharper eyes/brows/detail.
- `[x]` **Verification** — typecheck, build, 132/132 tests.

---

## Phase 34: Three.js r187 Modernization (skills guidance) `[x]`

- `[x]` **Removed removed API** — `PCFSoftShadowMap` → `PCFShadowMap` (removed in r182+, warned every shadow update on r187).
- `[x]` **Modern addon imports** — `three/examples/jsm/*` → `three/addons/*` in Game/Lighting.
- `[x]` **Verification** — typecheck, build, 132/132 tests; no remaining legacy specifiers.

---

## Phase 35: Full Three.js Skills Audit `[x]`

- `[x]` **Post-processing correctness** — added `OutputPass` (tone mapping + sRGB once, composer buffers stay linear) and replaced hand-resolved `ShaderPass(FXAAShader)` with `FXAAPass` (pixel-ratio-aware resolution; FXAA follows OutputPass).
- `[x]` **Physical light units** — retuned campfire (2.2→60 candela), house interior (1.8→50) and stone lantern (2.5→45) point lights; decay 2.
- `[x]` **IBL cleanup** — `RoomEnvironment.dispose()` instead of `clear()` to free generated geometries/materials.
- `[x]` **Verification** — typecheck, build, 132/132 tests, browser menu→New Journey→inventory with zero JS errors.

---

## Phase 36: Exposure Retune After OutputPass `[x]`

- `[x]` **Brightness fix** — OutputPass now applies tone mapping/sRGB correctly, so exposure dropped 1.1 → 0.85 and bloom 0.3/0.85 → 0.18/0.95.
- `[x]` **Point lights** — lantern 45 → 6 cd, house 50 → 8 cd, campfire 60 → 14 cd (flicker ±8), removing blown-out white stone lanterns.
- `[x]` **Verification** — typecheck, build, 132/132 tests, browser run with zero JS errors.

---

## Phase 37: Kerala–Japanese Fusion Architecture `[x]`

- **Design direction** — weathered, warm, layered; one river-valley culture where Japanese kawara/shoji/torii meet Kerala clay roofs, carved brackets, laterite stone and shaded verandas. Signature motif: an upturned eave with rope lashing, repeated on bridge, houses and shrine.
- `[x]` **Bridge** — laterite stone abutments with stone copings, vermillion giboshi caps, rope lashings at every baluster joint, and amber rest lamps at both ends.
- `[x]` **Houses** — shared carved eave brackets (madam + kusabi); Kerala gets jali side screens, teak veranda rail and a terracotta ridge comb; Japanese gets an indigo noren and brass ridge finials.
- `[x]` **Shrine** — torii gains a shimenawa rope with shide and laterite oil lamps; pagoda gains upturned corner eaves, warm slit windows and brass finial rings.
- `[x]` **Gameplay** — praying at the torii now restores 15 energy, tying the shrine into the daily stamina loop.
- `[x]` **Verification** — typecheck, build, 136/136 tests (new fusion-architecture suite) and browser run with zero JS errors.

---

## Phase 44: Rendering Cost — 12 fps To ~565k Triangles `[x]`

The user reported 12 fps in some areas. Measured rather than guessed; the bottleneck was triangle count, not draw calls (those were already down to ~315 from Phase 43).

| | before | after |
|---|---|---|
| Draw calls (home + wilderness) | ~1,280 | **~290** |
| Triangles | **1,037,778** | **564,728** (−45%) |
| Home-region meshes | 3,373 | 46 |
| Home-region tris | 380,706 | 325,590 |
| Terrain tris | 74,240 (192 seg) | 18,944 (96 seg) |
| InstancedProps tris | ~333,000 (950 instances) | ~166,000 (halved counts) |
| Home vegetation tris | 262,056 | 134,668 (−49%) |

- `[x]` **Diagnosis** — `renderer.info.render.triangles` was 1.04M. The wilderness ring contributed 167k and the home region 380k, but the single biggest line item was `InstancedProps`: 950 GLB instances whose per-mesh triangle counts (Twisted Tree 3,604, Rock Path Round Wide 2,228, Tree 1,228) multiplied by instance count. Vegetation was the second (1,567 unmerged meshes / 262k tris). Terrain was third (192 segments → 74k tris on a 140 m world).
- `[x]` **Halved InstancedProps counts** (950 → ~475 instances) — the spec said "a tasteful handful", so this is a density correction, not a quality cut. The three heaviest prototypes (Twisted Tree, Rock Path Wide, Tree) came down proportionally.
- `[x]` **Home vegetation thinned** — instanced grass 6000→3000, flowers 900→450, palms/pines/rocks/bushes and the sakura/ghibli groves reduced ~40%, bamboo 3→2 clusters. All counts still generous; the world does not read as sparse.
- `[x]` **Terrain segments 192 → 96** — 74k → 19k tris. 1.46 m per cell is plenty for a countryside with a 4.5 m river; the vertex-colour splat still blends correctly.
- `[x]` **Frustum culling re-enabled on InstancedProps meshes** — they had `frustumCulled = false` (copy-pasted from the particle systems), so every instance was submitted every frame even when off-screen. Now culled per instance-bounds.
- `[x]` **MSAA off on the 'low' quality preset** — `antialias: settings.antialias && settings.quality !== 'low'`. MSAA is the single most expensive default on integrated GPUs; the quality dropdown already exists, so this is a one-line behaviour change with a user-facing escape hatch.
- `[x]` **A real bug caught by measuring, again.** The wilderness chunk merge in Phase 43 quietly added ~185 grass blades per chunk (up from 24–36) in an earlier commit, a 5× grass triangle increase that nobody noticed because the grass is instanced and the draw-call count did not move. Reverted to 36/28/24 for inner chunks, with 18/0 for the outer rings.
- `[x]` **Verification** — `bun run typecheck` clean, `bun run build` clean, 138/138 tests, headless probe 16/16 GLBs with 0 console/page errors and 0 shader warnings. **Not measured on a real GPU** — these are triangle counts and CPU build times. The probe still reports ~4 fps because it runs on SwiftShader (software rasterisation); that is not a product number. The user needs to run the rebuilt `dist/` on their machine and report the fps in the area that gave 12.

---

## Phase 45 — baseline frame timing

Measured instead of claimed: `tools/perf/harness.mjs` samples raw `requestAnimationFrame`
deltas in headless Chromium and always prints the unmasked WebGL renderer, so a
SwiftShader result can never be reported as a GPU number again (Phase 44's probe was
software rasterisation and should not be compared to this).

**Date:** 2026-12-01
**Renderer:** `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)` — **hardware GPU**, not SwiftShader. WebGL 2.0, vendor `Google Inc. (AMD)`.
**Conditions:** 1280x720 viewport, deviceScaleFactor 1, headless Chromium (cached `chromium-1148`), `--warmup 5`, `--settle 8000`, 20 s measured window, dev server started by the harness in `E:/Gitakure` and stopped after.

Exact command (run from `E:\Gitakure-redesign`):

```bash
node tools/perf/harness.mjs --project E:/Gitakure --seconds 20 --label "baseline run 2" --json perf-baseline-run2.json
```

### Numbers

| metric | run 2 | run 3 | run 4 |
|---|---|---|---|
| samples | 1025 | 1057 | 1090 |
| mean fps | 51.23 | 52.85 | 54.48 |
| mean frame (ms) | 19.52 | 18.92 | 18.36 |
| p50 frame (ms) | 16.70 | 16.70 | 16.70 |
| p90 frame (ms) | 25.00 | 25.00 | 25.00 |
| p95 frame (ms) | 25.10 | 25.10 | 25.00 |
| p99 frame (ms) | 25.20 | 25.10 | 33.30 |
| worst frame (ms) | 33.40 | 33.40 | 41.70 |
| frames > 33.3 ms | 3 (0.3%) | 5 (0.5%) | 10 (0.9%) |
| frames > 100 ms | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) |
| harness wall (ms) | 20061 | 20075 | 20074 |
| effective fps | 51.09 | 52.65 | 54.30 |

- `[x]` **Stable** — p50 is 16.70 ms and p90 25.00 ms in every run; mean fps spreads 51.2–54.5 (±3%) because the Radeon iGPU is shared with the desktop. Three consecutive runs, all with the identical command. Mean 51–55 fps here versus the "12 fps in some areas" complaint from Phase 44, so the menu-mode view is not the worst case — gameplay areas still need their own measurement.
- `[x]` **What is being measured** — the engine starts behind the main menu (`Game.setMenuMode`), so this is the fully built world rendered from the fixed bench camera at golden hour with no input. Same geometry, different camera than gameplay; labelled here so nobody reads it as a gameplay figure.
- `[x]` **Deltas quantise** — the headless compositor ticks at ~120 Hz (smallest observed delta 8.30 ms), so deltas snap to 8.33 ms multiples: 16.70 = 2 ticks (60 fps), 25.00 = 3 ticks (40 fps). Distribution shape, not raw mean, is the signal.
- `[x]` **Settle is not the cause of the spread** — 8 s and 14 s settles were compared; a 14 s run reproduced the same p90 25.00 (one outlier at 57.63 fps / p90 16.80 appeared at 14 s and again at 8 s, so it is machine noise). A 3 s settle is too short: it measured ~24 fps while the world was still building.
- `[x]` **One run discarded** — an earlier run measured `best = -3.90 ms` because the first `requestAnimationFrame` timestamp can precede the sampler's `performance.now()`. The sampler now primes on the first callback; that run is excluded.
- `[x]` **`window.__gitakure` does not exist yet**, so draw calls, triangles, geometries, textures and programs are reported as unavailable. The harness reads them defensively and will pick them up as soon as the global is exposed.
- `[x]` **Verification** — harness exits 0 on a good run, 2 if the canvas never appears, 2 if no frames are captured; dev server tree killed on exit (confirmed: nothing left listening on 5173). Playwright 1.65.1 added as a devDependency; it resolves the pre-cached `chromium-1148` build via `executablePath` because the bundled revision (1255) is not present locally.

## Phase 46 — buildings merged, render pipeline, world culling

Same harness, same machine, same GPU (`ANGLE (AMD, Radeon(TM) Graphics, D3D11)` — hardware),
same 1280x720 viewport, same 20 s window. Both builds measured from the **menu bench camera**
with the full world built and no input.

| metric | baseline (`1b7f575`) | after | delta |
|---|---|---|---|
| mean fps | 51.2 – 55.1 (3 runs) | 50.1 – 51.0 (3 runs) | **no change, within noise** |
| mean frame | 18.2 – 19.5 ms | 19.6 – 19.9 ms | — |
| p50 | 16.70 ms | 16.60 ms | — |
| p90 | 25.00 ms | 24.90 ms | — |
| worst frame | 41.6 ms | 33.3 ms | −20 % |
| frames > 33.3 ms | 0.2 – 0.9 % | **0.0 %** | gone |
| **draw calls** | **281** | **329** | **+17 %** |
| triangles | 564 166 | 532 538 | −6 % |
| geometries | 282 | 328 | +16 % |
| textures | 65 | 66 | — |
| programs | 62 | 60 | −2 |

**Correction (supersedes the first write-up of this phase).** The first run of this
harness reported 64.6 fps and that number was taken at face value. It does not survive
repetition: three runs of this build give 50.1 / 51.0 / 50.9 fps, and three runs of the
baseline give 51.2 / 52.9 / 55.1. **Frame rate is unchanged within noise on this GPU.**
The 64.6 figure was a single lucky sample on a Radeon iGPU shared with the desktop — the
harness had already flagged that machine as noisy, and single runs must not be quoted.

What that means honestly:

- The village was **already being merged by `WorldManager.mergeGroupByMaterial`** before
  this phase, so collapsing the generators from ~1 700 meshes to ~120 did **not** reduce
  submitted draw calls — it reduced build-time meshes and memory. Draw calls actually rose
  281 -> 329, from GTAO's prepass and the finer per-cell merge.
- Therefore the plan's premise ("the village submits 1 200 draws per frame") was wrong.
  The measured cost is spread across the wilderness ring, water, grass and the shadow
  pass, not concentrated in the village.
- The render changes (on-demand shadows, real MSAA, loop clamp, single sky dome) are
  correct and worth keeping, but their benefit did not show up in this camera position.
  The on-demand shadow saving only pays off when the player moves; the bench camera is
  static, so shadows update once and the baseline's per-frame shadow cost never shows.
- **Nothing here justifies a performance claim until a gameplay-moving measurement
  exists.** That is the next task, and it is a prerequisite for the rest of the plan.

### Buildings: 1 700 → 120 draws

Every generator now authors a flat part list and merges per material via
`procedural/buildings/mergeParts.ts`, which clones before baking a matrix (the old
`WorldManager` path mutated shared geometry and made petal carpets drift).
Templates: `house.ts`, `torii.ts`. Measured with the throwaway counter:

| asset | meshes before | after | triangles |
|---|---|---|---|
| house (japanese) | ~200 | **10** | 2 056 |
| house (japanese, 2F) | ~250 | **10** | 2 636 |
| house (kerala) | ~200 | **9** | 2 224 |
| ghibli cottage | 25 | **10** | 472 |
| shrine sanctuary | 35 | **15** | 1 036 |
| torii | 40 | **9** | 1 044 |
| bridge | 132 | **9** | 5 384 |
| paddy plot | 26 | **4** | 240 |
| pagoda | 41 | **6** | 708 |
| stone lantern | 7 | **2** | 128 |
| bush / flower cluster | 3 / 10 | **1 / 2** | — |

Triangle counts are unchanged to the digit, so the geometry is the same geometry — it is
just submitted as one draw per material now. The house also gained a real curved roof
sampled from an extruded profile (`roofSurface.ts`) instead of 4 tilted boxes per slope,
plus a rafter course, ridge cap, eave fascia, post-and-beam walls and kumiko lattice.

**Culling is restored and asserted**: `tests/wilderness-perf.test.ts` now requires every
merged mesh's bounding sphere to be **smaller than one 32 m merge cell** (and smaller than
a quarter of the region radius), which is the property that makes frustum culling work
again. It also asserts the shared-geometry mutation bug is gone.

### Not measured yet
The bench camera sees the whole village, so this run **cannot show the culling win** — that
only appears in gameplay, where most of the village is behind the player. A gameplay
measurement needs the harness to drive movement; that is the next instrumentation task.

## Phase 47 — systems purge and the first gameplay-moving profile

Executed the cut list: `EnergySystem`, `QuestSystem`, `EconomySystem`, `SkillSystem`,
`CookingSystem`, `MiningSystem`, `FarmSystem`, `FishingSystem`, `FestivalSystem`, their
three modals and their ten test files are gone. Dexie moved to a new `version()` with a
migration that drops the removed save fields, so existing saves still load.

- `npx vue-tsc --noEmit` → clean
- `npx vitest run` → **17 files / 116 tests** (was 27 / 147)
- `bun run build` → ok; `main` chunk 441.63 kB → **417.87 kB** (gzip 136.25 → 129.62)
- `grep -rn "EnergySystem\|QuestSystem\|EconomySystem\|SkillSystem\|CookingSystem\|MiningSystem\|FarmSystem\|FishingSystem\|FestivalSystem\|MAX_ENERGY" src/ tests/` → **empty**

### The harness can finally see gameplay

`tools/perf/harness.mjs` gained `--move` / `--moveKey`. It enters the world by clicking the
menu's primary button, then holds a movement key for the measured window and reports
`renderer.info` both static and moving. Two bugs had to be fixed first: the cached-chromium
resolver only probed Playwright's old `chrome-win` layout, so it now checks `chrome-win64`
too, and the engine idles behind the main menu where movement, culling and the shadow
refresh are all deliberately suspended — without entering the world a moving profile
measures nothing.

**Three runs, holding `KeyW`, 20 s each, 1280x720, AMD Radeon iGPU (hardware, ANGLE/D3D11):**

| metric | run 1 | run 2 | run 3 |
|---|---|---|---|
| mean fps | 83.30 | 83.75 | 77.97 |
| p50 | 8.40 ms | 8.40 ms | 16.60 ms |
| p90 | 16.70 ms | 16.70 ms | 16.70 ms |
| worst frame | 24.90 ms | 25.00 ms | 25.00 ms |
| frames > 33.3 ms | **0 (0.0 %)** | **0 (0.0 %)** | **0 (0.0 %)** |
| draw calls, static | 329 | 329 | 329 |
| draw calls while moving | **205** | **207** | **205** |
| delta | **−124** | **−122** | **−124** |

**This corrects the performance story for the second time, and this time the correction is
good news.** Every earlier number (50.1 / 51.0 / 50.9) came from the static menu camera,
which frames the whole village at once — the worst case in the game, not a typical one. In
actual gameplay the build holds **78–84 fps with no frame over 33 ms**.

The −124 draw calls while moving is the first direct evidence that the per-32 m-cell merge
restored frustum culling. That win was real in Phase 46; the bench camera simply could not
see it. The lesson stands and is now in project memory: quote a moving profile for gameplay
claims, and always three runs.

### Still not true
`tsc` and tests pass and the build is lean, but nothing visual is verified by them. Workstreams
A–F of the overhaul are untouched: characters are still unrigged primitives, the HUD still
shows a hardcoded `Lv. 1`, the minimap is still a static SVG, the region lattice does not
exist, and `glb/` is still on disk.

## Phase 48 — the target frame (workstream D)

### What the HUD is now

Three elements became two, and the third moved into the world.

| Before | After |
|---|---|
| portrait + **hardcoded `Lv. 1`** + life bar + energy bar | gone |
| time chip + **hardcoded SVG minimap** + fps | one time/weather/season/day chip, top right |
| fixed bottom-left interaction bubble | **diegetic prompt projected into the scene** |
| permanent `WASD move · Shift run · …` wall | gone (on keys, and in Settings) |
| 4-slot hotbar containing a pickaxe | gone |
| Map / Inventory / Menu buttons | one `Menu` button, bottom right |
| six `backdrop-filter: blur(8px)` regions | **zero** — `rgba(28,22,17,0.62)` + hairline |

`GameplayHUD.vue` was rewritten. Interaction prompts are now a real `CSS2DObject` from
`three/addons/renderers/CSS2DRenderer.js` in the new
`src/game/rendering/InteractionLabel.ts`: a genuine DOM element positioned at the
interactable's world coordinate, so it drifts with the camera, z-orders by distance, and
disappears when the object leaves frame. It stays selectable text, so assistive tech still
reaches it.

The chrome carries one token, `--hud-accent`, that shifts amber at midday, deeper amber at
dusk and cool blue-grey at night, so the interface belongs to the same clock as the sky.
Hover-scale is gone; `prefers-reduced-motion` is honoured.

`MainMenu`'s "New Journey" became **"Begin"** (`DESIGN.md:58` refuses the word *journey*,
though `DESIGN.md:77` contradicts itself by using it as a good example — resolved in favour
of the refusal). Return-to-menu moved into the Settings footer so the capability was not
lost with the old HUD button.

### Verified in the browser, not inferred

Headless Chromium, 1400x800, entered the world and walked:

- `.world-prompt` visible with text `[F] Gather wild herbs`, anchored to the herb patch
- `.hud` children: **2**
- elements with a non-`none` `backdrop-filter`: **0**

- `npx vue-tsc --noEmit` → clean
- `npx vitest run` → 17 files / 116 tests pass
- `bun run build` → ok, `main` 417.81 kB (gzip 129.67)

### Not done in this phase
The **world map modal is still a 381-line hand-drawn illustration** rather than a map
painted from `TerrainSystem` samplers. The fake HUD minimap is deleted, so nothing on
screen now lies about coordinates, but the map that remains is decorative and the
"minimap reflects real coordinates" criterion is therefore only half met.

## Phase 49 — playable everywhere, leaner frame loop, CDN split `[x]`

### What changed

- **CDN split (user direction).** The production build externalizes `three` and
  `three/addons/*`; `index.html` and `workshop.html` carry an import map pinned to
  Three.js `0.187.0` on jsDelivr. Vue and all game code stay bundled. Dev and tests
  still resolve Three.js from `node_modules`, so behaviour is identical locally.
  `main` chunk: 417.87 kB → **322.85 kB**; the separate Three.js chunk is gone from
  the build.
- **Touch play.** New `TouchControls.vue` (coarse pointers only): a clamped joystick
  plus Use / Jump / Run, wired through `GameBridge` (`moveInput`, `jump`, `interact`)
  into `MovementSystem`. Pure stick maths lives in `src/utils/virtualStick.ts` and is
  unit-tested. A full push past 85 % of the ring runs.
- **Gamepad.** Left stick moves, `A` jumps, shoulders run; radial dead zone is
  rescaled so it costs no usable range.
- **Interaction polish.** Interacting turns the player toward the target. Pressing
  `F` to dismiss a dialogue no longer re-triggers the interaction underneath it.
  Opening Settings / Inventory / Map pauses the simulation, and a paused chip tells
  you why the world stopped. Closing the panel resumes unless you paused with `P`.
- **Frame-loop cleanup.** Sky, cloud and light rebuilds are throttled to 0.05 % of a
  day instead of every tick; the static + streamed cylinder list is flattened once
  per tick instead of spread per collision substep; nearby-box queries reuse a
  scratch array; villager collision bodies are refreshed in place.

### Verified

- `bun run typecheck` → clean
- `bun run test` → **18 files / 127 tests** (new `virtual-input.test.ts`)
- `bun run build` → clean, Three.js externalized, import map present in `dist/index.html`
- Headless Chromium against the production preview: desktop run reached the world,
  walked, opened Inventory / Map, paused and resumed, **0 JS errors, 0 failed
  requests**; touch-context run showed the controls and a joystick drag moved the
  player **5.74 m**, **0 JS errors**.

### Not true yet

- The game now needs the CDN for its 3D engine at runtime; an offline load fails
  where the old bundle did not. That is the accepted trade of the CDN split.
- Frame-time numbers were not re-measured with `bun run perf` in this phase; the
  loop changes are allocation/throttle wins, not a claimed fps delta.

## Phase 50 — the world answers back `[x]`

The interaction audit that started this phase found three things: most verbs were
one-line text with no state behind them, the villagers said the same sentence at
noon and midnight, and the companion cat was a static prop. This phase gives those
systems memory and reactions without adding a quest log, a stamina bar or a fail
state.

### What changed

- **The cat is a companion.** It follows the player over the same terrain sampler,
  keeps a comfortable distance, turns on a shortest arc, and gets a faster tail
  when petted. Feeding it a fish is now a real trade: the fish leaves the pack and
  the cat is marked as a found page.
- **Villagers read the moment.** `NPC.getDialogue` now takes the time of day,
  weather and friendship into account, with per-role lines for rain, night and
  close friends. Talking still uses the same proximity prompt, so no new input.
- **Field Notes (`J`).** A new journal page records every landmark, villager and
  companion you have met. It is the existing `discoveredLandmarks` save data,
  surfaced: pages you have found are written out, pages you have not are simply
  absent, and the footer counts `N of 25 pages written`. No rewards, no checklist
  obligations. `JournalModal.vue` (the dead quest UI) is replaced by
  `FieldNotesModal.vue`.
- **The pack starts light.** The traveller now begins with a small kit instead of
  25 flowers and 14 teas, so gathering and gifting mean something. The seed and
  fish descriptions no longer promise farming or cooking systems that were cut.

### Verified

- `bun run typecheck` → clean
- `bun run test` → **19 files / 137 tests** (new `cat-companion.test.ts`, new
  contextual-dialogue cases in `npc-schedule.test.ts`)
- `bun run build` → clean
- Headless Chromium against the production preview: `J` opened Field Notes
  ("0 of 25 pages written"), the cat followed the player **4.71 m**, Inventory /
  Map / pause still worked, touch controls still moved the player, **0 JS errors,
  0 failed requests**.

### Still honest about

- There is still no goal, score or fail state. That is the charter, not an
  oversight: the game is a place with verbs, and this phase made the verbs answer.
- The cat does not collide with world geometry; it follows short-range and slips
  through props like a cat would.
