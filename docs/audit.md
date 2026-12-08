# Whole-Repo Audit

Date: 2026-12-08 · Repo: `E:\Gitakure` · Branch: `dev`
Method: three parallel read-only code audits + one measured startup profile in
Chromium on the integrated Radeon GPU + an asset inventory of `glb/`,
`public/glb/` and the three-ws catalog.

**Scope note:** the working agreement for this pass forbids editing `.ts`,
`.js`, `.vue`, `.html` or `.css` because another agent is refactoring the code
in parallel. Everything below is therefore a report plus exact fixes, not an
applied source change. Asset and documentation changes are allowed and were
made (`public/assets/`, `asset-manifest.json`, `docs/`).

---

## 0. Top 12

| # | Area | Finding | Severity |
| --- | --- | --- | --- |
| 1 | Rendering | `composer?.render() ?? renderer.render(...)` double-renders: `EffectComposer.render()` returns `void`, so the raw pass always runs last and wipes bloom/GTAO/FXAA/tone-mapping (`Game.ts:1092`, verified) | Critical |
| 2 | Save data | Menu ticks capture the bench pose and autosave it every 15 s: "Continue" resumes at the bench and the real save is overwritten (`Game.ts:992-996,1047-1049`, verified) | Critical |
| 3 | Startup | One **22,756 ms** main-thread task builds the entire world behind the menu; nothing 3D renders until it finishes | Critical |
| 4 | Startup | "Begin" disposes the menu game and **builds the whole world a second time** (`App.vue:111-126`) | Critical |
| 5 | Settings | Queued settings commands are flushed **inside the Game constructor before renderer/camera exist** → `TypeError`, game fails to boot (`Game.ts:115` vs `118-120`, `GameBridge.ts:77-82`) | Critical |
| 6 | Save data | Saved season is loaded into `world` but never applied to `SeasonSystem`, then overwritten to spring (`Game.ts:301,954`) | High |
| 7 | NPCs | NPCs never follow terrain and their collider top is stale → floating villagers, pass-through/mid-air blocking (`NPC.ts:345,420-421,451`) | High |
| 8 | Boating | The canoe's "Step ashore" anchor stops tracking the boat while boating → player trapped in the drifting canoe (`Game.ts:1036`) | High |
| 9 | Startup | Saved settings are read *after* the renderer/composer are built and never re-applied (`Game.ts:269-270`) | High |
| 10 | Save safety | New Journey overwrites the existing save **before** the replacement game succeeds; errors are swallowed (`App.vue:111-126`) | High |
| 11 | World | `InstancedProps.buildBands` (~29M road-distance checks) + terrain paint (~6.3M), synchronously (`InstancedProps.ts:220-272`, `TerrainSystem.ts:290-375`) | High |
| 12 | Map | Opens (M) but is a static illustration: player props unused, no HUD/touch button, no landmarks | Medium |

Also: the new `player_mito.glb` needs `MeshoptDecoder` (verified loader error), and no start guard exists for clicking Begin during the initial build.

---

## 1. Startup and loading (measured)

Profile: headless Chromium, Radeon integrated GPU, 1280×720, production build.

```
to DOMContentLoaded     1,307 ms
to menu ready           2,040 ms
Begin -> HUD           24,182 ms
heap after menu        28.1 MB
heap in game           52.5 MB
long tasks             8
  total                24,285 ms
  max                  22,756 ms   <-- world build
  over 200 ms          4
GLBs fetched           16 files / 17,487,264 B
draw calls             324
```

### Is it memory?

**No.** The whole game sits at ~52 MB of JS heap after startup. The 110 MB
figure is the unserved source library `glb/`; the runtime fetch is 17 MB of
GLBs. The lag is CPU time on the main thread, not memory pressure.

### What actually happens

1. Vue mounts the menu (fast, ~2 s).
2. `App.vue` `onMounted` then constructs **the full game** and starts it while
   the menu is still up (`App.vue:191-217`): WebGL context, composer/GTAO/bloom,
   lighting, terrain (256×256 plane, 96 segments), village, vegetation,
   instanced props, wilderness, player + 5 NPC rigs (six 512×512 face canvases),
   campfire, cat, lantern, interactions.
3. `WorldManager.build()` loads 3 vegetation GLBs, then 13 prop GLBs
   (`WorldManager.ts:79-88`), then merges thousands of meshes per cell
   (`WorldManager.ts:226-278`).
4. The render loop only starts after all of that (`Game.ts:287-289`), so the
   first frame is also when every shader compiles (no `compileAsync` anywhere).
5. On "Begin", `startGame(true)` writes a save, disposes the game and repeats
   steps 2-4 (`App.vue:111-126`).

### Ranked root causes

1. Eager full-world build before any gameplay, with no loading UI.
2. Second full build on New Journey instead of reusing the menu game.
3. `InstancedProps.buildBands` and terrain painting (see table above).
4. Merge-by-cell geometry work (~3,000 meshes → hundreds).
5. Shader compilation deferred to the first rendered frame.
6. Serialized phases that could overlap: vegetation GLBs finish before prop
   GLBs start; settings/state DB reads happen twice.
7. Character rigs/face canvases built synchronously.
8. CDN Three.js + blocking Google Fonts CSS (`index.html:20-39`,
   `vite.config.ts:28`).

### Cheap wins, in order

- Start the renderer and draw the menu/sky first, then stream the world in
  behind a progress indicator.
- Reuse the menu `Game` for New Journey (reset state) instead of dispose+rebuild.
- Fetch the 16 GLBs in parallel with the terrain/village work.
- `renderer.compileAsync(scene, camera)` before `loop.start()`.
- Load settings/state once, before the `Game` exists.
- Guard `startGame` with a `starting` flag and write the fresh save only after
  the new game is running.

---

## 2. Critical correctness bugs

### 2.1 Queued settings command crashes the constructor
`App.vue:182-189` registers watchers on the reactive `settings`; saved settings
are assigned at `App.vue:195-199`, and `await nextTick()` at `:205` flushes
them **before** `new Game(...)` at `:208`. `GameBridge.emit` queues commands
until a handler exists (`GameBridge.ts:68-74`), and `Game.ts:115` registers the
handler at the top of the constructor, immediately flushing the queue
(`GameBridge.ts:77-82`) before `this.renderer` (`Game.ts:118`) and
`this.camera` (`:120`) are assigned. A queued `setQuality` or
`setFollowDistance` then dereferences `undefined`.

Fix: register `onCommand` at the end of the constructor, or ignore commands
until an `initialized` flag is set.

### 2.2 Settings loaded too late
`Game.start()` re-reads settings and state (`Game.ts:269-271`) after the
renderer, composer, lighting, camera and audio were built from the earlier
values. They are assigned but never re-applied. If the first settings read
throws, the shared `catch` at `App.vue:193-202` also skips it and the game
starts on `DEFAULT_SETTINGS` (low quality).

### 2.3 New Journey can destroy a save and still fail
`App.vue:114` overwrites the save, then `:117-122` builds the replacement; the
`catch` at `:123-125` is silent and `started.value = true` still runs at `:127`.

### 2.4 No start guard
Clicking Begin while the initial `g.start()` is still awaiting GLBs disposes
the game mid-build; the in-flight `start()` continues and sets
`running = true` and starts the loop again (`Game.ts:288-289`). If it later
rejects, `App.vue:212-213` disposes the *new* game.

### 2.5 Dead map controls / dead settings controls
See §4 and §6. `SettingsModal`'s Render Scale, Bloom and Motion Blur controls
are local refs that never reach the game (`SettingsModal.vue:13-15, 44-46, 221-253`).

---

## 3. Startup resource inventory

- Runtime GLBs: the **16 files in `public/glb/`**, 17,487,264 B, all referenced
  by `InstancedProps.ts:43-57` and `VegetationSystem.ts:355-375`.
- Source library: `glb/` = 80 files, ~110 MB, not served and not copied to
  `dist`.
- `AssetRegistry.ts` lists 38 assets, but **22 of them are absent from
  `public/glb/`**. `measureRegistry()` loads all 38 in parallel and swallows
  failures (`AssetRegistry.ts:119-139`). The registry is currently dead code
  (no importers), so this is an inventory/dead-code problem, not a runtime
  failure. If it is ever revived, fix the list first.
- `measureRegistry()` and `disposeAssetCache()` are exported and never called
  (`AssetRegistry.ts:119`, `AssetManager.ts:60`); the GLB cache is never
  released.

---

## 4. World map: status and exact fix

**Verdict: opens, but decorative.** `M` toggles it (`App.vue:158-163`), `Esc`
closes it (`:144-157`), it pauses the world (`:89-100`) and zoom works
(`WorldMapModal.vue:12-16, 40`).

What is broken:

- `WorldMapModal` declares `playerX`/`playerZ` (`WorldMapModal.vue:4-8`) but
  never uses them; the pin is hard-coded at `translate(460, 240)`.
- `App.vue` never passes them and does not even keep player position from the
  snapshot (`App.vue:51-58`), although `GameSnapshot.player` carries it
  (`GameBridge.ts:8`).
- No map button in `GameplayHUD` (`GameplayHUD.vue:51-84`) or `TouchControls`,
  so touch users cannot open it.
- No landmarks/field notes are plotted.

Exact patch (apply when source edits are allowed):

1. `App.vue`: `const playerPos = ref({ x: 0, z: 0 })`; in the snapshot handler
   `playerPos.value = { x: e.snapshot.player.x, z: e.snapshot.player.z }`.
2. `App.vue:277-280`: `:player-x="playerPos.x" :player-z="playerPos.z"`.
3. `WorldMapModal.vue`: project the 256 m home region into the 800×520
   viewBox, e.g. `x = 400 + playerX * 1.2`, `y = 260 + playerZ * 0.9`,
   clamped to 24..776 / 24..496, and bind it to the pin transform.
4. Add `Map` buttons to the HUD and touch controls.

---

## 5. UI / UX findings

- Settings are **never persisted**: the only `settingsRepo.save` is in the
  `saveState` handler, and `saveState` is never emitted. `App.vue:106-109`.
- Applying settings emits the same `setQuality`/`setFollowDistance` commands
  twice: once from `SettingsModal.apply` (`:49-57`) and again through the App
  watchers (`App.vue:182-189`). `setQuality` rebuilds the whole composer, so
  that is two full rebuilds.
- `settings` keeps the original Pinia object while `settingsStore.settings` is
  replaced twice (`App.vue:22, 108, 198`) → identity split.
- `InteractionLabel`'s CSS2D DOM is appended per game and never disposed:
  `Game.dispose()` omits `interactionLabel.dispose()` (`InteractionLabel.ts:64`).
- `cameraMode` ref goes stale when changed from Settings, so the next `V` press
  appears to do nothing (`App.vue:26, 74-78`).
- Dialogue portrait mapping checks `jiro`/`kashi`, but NPCs are `Hiroshi`/`Yuki`
  (`DialogueBox.vue:15-24` vs `Game.ts:540-544`).
- `characterGender` is written but never read (`App.vue:33, 300`); the player is
  always female.
- `prompt` is stored but never rendered (`App.vue:34, 59-61`).
- "Return to menu" leaves Settings open and paused state behind
  (`SettingsModal.vue:386`).
- GitHub history is fetched twice (Pinia store + Game) (`GithubModal.vue:20-24`,
  `githubStore.ts:39-79`, `Game.ts:1079-1085`).
- `ready` is sent twice and has no listener (`Game.ts:178, 292`).
- Per-milestone `await has()/put()` in a loop → N sequential IndexedDB
  transactions (`githubStore.ts:57-72`).

---

## 6. Dead code

- `AssetRegistry.REGISTRY`, `measureRegistry`, `disposeAssetCache` (no
  importers).
- `SettingsModal` refs `renderScale`, `bloomEnabled`, `motionBlurEnabled`
  (`:13-15`), and `showWeather` has no consumer.
- `prompt`, `characterGender` in `App.vue`.
- `WorldMapModal` `playerX`/`playerZ` props.
- Redundant `computed(() => props.items)` wrappers in `InventoryModal.vue:11`,
  `GithubModal.vue:6`.

---

## 7. Asset / three-ws findings

- No mesh-generation or rigging tools are exposed in this three-ws deployment
  (`mesh_forge`, `rig_mesh`, `forge_avatar` absent); `text_to_animation` is
  unconfigured (`GCP_TEXT2MOTION_URL` unset). See `docs/asset-pipeline.md`.
- Sourced and saved: one rigged player avatar (Ready Player Me, 67 joints,
  12,166 tris, validated 0 errors), one Mixamo NPC, six CC0 props/crops, nine
  CC0 Mixamo-keyed clips, and six retargeted player clips (53/53 bones).
- `player_mito.glb` requires `EXT_meshopt_compression`; `AssetManager.ts:17`
  uses a bare `GLTFLoader`, so integration must add `MeshoptDecoder`.
  Verified in Chromium with the game's own Three.js r187 import map: the bare
  loader fails with `THREE.GLTFLoader: setMeshoptDecoder must be called before
  loading compressed files`; after
  `loader.setMeshoptDecoder(MeshoptDecoder)` the same file loads as 10 skinned
  meshes / 67 bones. The saved `walk` clip has 53 tracks over 52 bone names.
- `public/glb` is exactly the 16 runtime assets; the 22 missing registry
  entries are catalog-only.

---

## 8. World, placement and asset inventory

Coordinate convention: +X east, **−Z north**, Y up. Terrain 256×256 at 96
segments, village plateau centre `(18, −10)`, chunk 32 m. Full zone table and
placement recommendations: **`docs/world-map.md`**.

### High

- **W1. Village landmarks ignore the river carve.** The pagoda at
  `(0, 2.5, −72)` sits 0.75 m from the river centreline (7 m half-width); the
  terrain there is −1.97, so it floats 4.47 m and rises out of the water
  (`VillageGenerator.ts:94-96`). Lanterns at `(−3.5,6)`, `(−4.5,−35)`,
  `(2.5,−35)` float 0.62 / 0.73 / 0.42 m; the shrine lantern floats 0.31 m; the
  torii `(−1,−38)` floats 0.26 m and the shrine pavilion `(−1,−48)` 0.46 m
  (`VillageGenerator.ts:81-126`).
- **W2. Dock and boat are submerged.** The dock deck is 0.30 m below the
  river surface and the boat 0.28 m (`VillageGenerator.ts:151-168`; water at
  −0.55, deck at −0.85).
- **W3. Bamboo grows inside a house and in the creek.** Four stalks are
  1.3-3.6 m from the house at `(−13,−14)`; three are in the creek at
  `(20,18.3)` with ground below the water surface (`VegetationSystem.ts:130-146`).
- **W4. Rice-terrace paint and scatter rules are effectively dead.** The paddy
  colours require `h > 0.2` in the west rectangle; measured over 2,640 samples
  the max is 0.35 and only **1.1 %** qualify, while 49 % are above the −0.35
  water line (`TerrainSystem.ts:262,338` vs `:108,160-165`).
- **W5. Wilderness streaming keeps 35-49 chunks** (7×5 to 7×7) instead of the
  intended 5×5, because chunks at rings 3-4 stay in the scene until > 4
  (`WildernessSystem.ts:14-18,173-177`). At ~13 draw calls per chunk that is
  ~450-1,050 draw calls instead of ~325; the repo's own test bound is 81
  (`tests/wilderness-perf.test.ts:149`). A 64-chunk retired cache also keeps
  GPU geometry alive (`WildernessSystem.ts:20,529-543`).

### Medium

- **W6. One house floats 1.14 m** at `(−11,8)` (terrain −0.79 vs pad 0.35)
  (`VillageGenerator.ts:62-64`).
- **W7. `heightAt()` is bilinear but the terrain is triangulated**: up to
  **2.00 m** disagreement, 29 cells > 0.5 m (`TerrainSystem.ts:113-133` vs
  `:75-88`).
- **W8. Only one Kerala palm survives, 17.4 m from the river** at
  `(24.5,42.5)`, because the filter is hard-coded to `sin(z*0.045)*7.5`
  instead of `riverCenterAt` (`VegetationSystem.ts:115-128`).
- **W9. Scatter is structure-blind**: a rock lands 1.6 m from a house, and the
  instanced tree ring can overlap the shrine, torii, south bridge and cottage
  (`VegetationSystem.ts:148-178`, `InstancedProps.ts:54-72`).
- **W10. `InstancedMesh` instance buffers leak** on chunk disposal and detail
  upgrades (`WildernessSystem.ts:545-561`, `VegetationSystem.ts:424-432`).
- **W11. Failed GLB loads are cached forever** (`AssetManager.ts:19-32`).
- **W12. River lanterns add/remove `PointLight`s**, forcing shader recompiles
  and up to 22 point lights with the village lanterns (`WorldManager.ts:120-147`).
- **W13. Bridges are shorter than the water**: south bridge 11 m across a 14 m
  channel; creek bridge 6.5 m across a 7.6 m carve (`VillageGenerator.ts:238-246,105-111`).
- **W14. GitHub interpreter** reports the most-recently-pushed repo's language
  as "primary", samples "first commit" from a few repos, and fetches 5 repos
  serially (`github-interpreter.ts:16-81,121-132`).
- **W15. Detail upgrades can rebuild one chunk twice**
  (`WildernessSystem.ts:179-184,545-554`).

### Low (condensed)

Creek water narrower and phase-shifted vs the carve (`WorldManager.ts:54-56`,
`WaterSystem.ts:20`); fences cross the creek and sit on one sampled height
(`VillageGenerator.ts:311-347`); duplicated magic constants for the terrace
rectangle, river formula, house pads and seasonal anchors; fabricated
`instanceCount` (`VegetationSystem.ts:183`); double geometry disposal
(`VegetationSystem.ts:424-432`); `hasEmbeddedTexture` can never detect a
texture (`AssetRegistry.ts:141-153`); unsafe `disposeAssetCache`
(`AssetManager.ts:60-80`); grove density ignores the seed
(`WildernessSystem.ts:274-282`); flowers missing from occupancy
(`:355-378`); merged wilderness forces shadow flags (`:467-470`); summer
particles rasterised at alpha 0 (`SeasonalParticles.ts:40,82-95`);
`mergeGroupByCell` keeps only material 0 of a multi-material mesh
(`WorldManager.ts:237-270`); every prop prototype loads even with zero
instances (`InstancedProps.ts:143-151`); scatter samples radius uniformly, not
area (`TerrainSystem.ts:444-447`).

Lighting: the shadow frustum is only 48 m across, so props beyond 24 m never
cast shadows, and every >2 m player move re-renders the full 2048² shadow pass
(`Lighting.ts:11-13,159-194`).

### Asset inventory

| Folder | Files | Size | Notes |
| --- | --- | --- | --- |
| `glb/` | 80 | ~109 MiB | 38 canonical (48 MiB) + 42 suffix variants (61 MiB) |
| `public/glb/` | 16 | 16.7 MiB | byte-identical copies of 16 canonical source GLBs |

Every one of the 16 served files is referenced by code and vice versa; no
orphans on either side. The 22 registry-only entries and the 42 variants are
not served. `AssetRegistry` is dead at runtime (see §6), so this inventory
mismatch is latent rather than a 404 storm today.

---

## 9. Engine, rendering and systems

Snapshot: `Game.ts` and `Player.ts` were being edited by the parallel refactor
during this audit (last read 12:21), so line numbers may have shifted. Durable
findings live in stable files.

### Critical

- **E1. Every frame is rendered twice and post-processing is discarded.**
  `EffectComposer.render()` returns `void` (verified in three 0.187), so
  `this.composer?.render() ?? this.renderer.instance.render(...)`
  (`Game.ts:1092`) always runs the raw render afterwards. The raw pass clears
  the canvas, so bloom, GTAO, FXAA and OutputPass tone-mapping are never
  visible; the scene is rasterised 2-3× per frame (GTAO adds a normal/depth
  pass) and the `drawCalls` stat only reflects the raw pass.
  Fix: `if (this.composer) this.composer.render(); else this.renderer...`.
- **E2. Menu mode overwrites and autosaves the player state.**
  The loop keeps running in the menu: `setMenuMode(true)` seats the avatar on
  the bench (`Game.ts:808`), then the unconditional capture at `:992-996`
  stores bench position/menu rotation, and the 15 s autosave at `:1047-1049`
  persists bench position, golden-hour time and possibly the next day. Continue
  then restores from that overwritten `playerState` (`:822`).
  Fix: skip capture/autosave while `isMenuMode`, or snapshot/restore state
  around the menu.

### High

- **E3. Saved season is never applied to `SeasonSystem`.** `Game.ts:301` loads
  it into `world`, but `SeasonSystem.setSeason` is only called from the
  `setSeason` command (`:1214`); `:954` then overwrites `world.season` with the
  fresh system's `spring`, and the next autosave writes spring to disk.
- **E4. NPCs never follow terrain.** Direction Y is zeroed (`NPC.ts:411-412`),
  so `nextPosition.y` stays at spawn height forever; three NPCs are spawned
  with explicit non-terrain Y (`Game.ts:585-589`). `collisionBody.top` uses the
  same stale Y (`NPC.ts:451`), so the player can pass through or be blocked
  mid-air. Fix: sample `terrain.heightAt` per step and build the collider from
  the real Y.
- **E5. Canoe anchor stops tracking while boating.** The "Step ashore"
  interactable is a position clone (`Game.ts:689`) refreshed only when
  `!this.boating` (`:1036`). After ~2.4 m of drift it is out of range and
  `setSitting(true)` has no other release. Returning to the menu also leaves
  `boating`/`sitting` set.

### Medium

- **E6. Animated shadows stutter.** `shadowMap.autoUpdate = false`
  (`Renderer.ts:42`) and `needsUpdate` is set only on a >2 m move or >0.01 rad
  sun turn (`Lighting.ts:181,193`). NPC/cat/player limb shadows freeze and jump.
- **E7. Saved shadow toggle is discarded at boot.** The renderer is built from
  `resolveGraphics(quality)` (`Game.ts:137`), and loaded settings are assigned
  but never re-applied (`:300`, `GameConfig.ts:29-31`).
- **E8. Sitting survives the menu.** `MovementSystem.disable()` clears keys but
  not `sitting` (`MovementSystem.ts:399-409`); after returning from the menu
  while seated, WASD and jump stay blocked.
- **E9. Interaction anchors drift from landmarks.** The cottage anchor is
  ~15 m from the generated cottage `(32,-16)`, the paddy anchor 5.7 m from the
  paddy, and the `market` anchor sits inside a house collider so its 2.4 m
  radius can never be reached (`Game.ts:460,570,572`).
- **E10. NPC disposal leaks materials and face textures.** `NPC.dispose`
  frees geometry only (`NPC.ts:477-484`); dozens of unique
  `MeshToonMaterial`s and a 512² texture per NPC become unreachable after
  `group.clear()`.
- **E11. Player model swap leaks the old rig.** `Player.ts:110-115` removes the
  old root without disposing geometry/materials/maps.
- **E12. Composer passes are not disposed on final teardown.**
  `Game.dispose` calls `composer.dispose()` (`:1350`) but not the per-pass loop
  used by the rebuild path (`:236`), so GTAO/bloom targets leak per New Journey.
- **E13. `InteractionLabel` is never disposed.** `Game.dispose` omits
  `interactionLabel.dispose()` (`InteractionLabel.ts:64-70`), leaving the CSS2D
  div and last prompt in the container.
- **E14. CSS2D full-scene traversal per frame.** `InteractionLabel.ts:60-62`
  hands the whole world to `CSS2DRenderer`, which traverses it to find one
  label. Render a tiny dedicated scene instead.
- **E15. Per-tick NPC allocations.** `new THREE.Vector3` in `setWorldTime`
  (`NPC.ts:354`) and the movement path (`:411,430,436`): 5 NPCs × 60 Hz.
- **E16. Per-tick Pose allocations.** `Player.ts:229,244,250,294` creates 2-3
  objects every tick and spreads an already-fresh pose.
- **E17. `gameplayContext()` rebuilds closures and an `Rng` every tick.**
  `Game.ts:702-719,1000`: a new seeded RNG resets to the same stream each
  frame.
- **E18. Sun direction pops at noon and sunset.** The azimuth sign flips at
  `t = 0.5` and the golden-hour elevation floor collapses at 0.75+
  (`sunMath.ts:6-18`).
- **E19. `start()` can resurrect a disposed Game.** There is no `disposed`
  flag, so a `start()` awaiting `buildWorld()` continues after `dispose()` and
  restarts the loop on disposed resources (`Game.ts:293-320` vs `:1321`).

### Low (condensed)

Per-tick camera vectors (`CameraController.ts:129,155,160,187,210`); the cat
follows raw terrain instead of bridge/deck surfaces and its bench Y is
overwritten (`Game.ts:651,1022`, `Cat.ts:146`); G always gifts the first
catalog item, wood (`Game.ts:831`); one-shot pose phase is hard-coded to 0.9 s
(`Player.ts:428,448`); `setWeather` is a no-op (`Game.ts:1217-1219` vs `:943`);
`teleport` ignores Y and jump state (`:1221-1224`); duplicate `ready` and dead
bridge variants (`:205,323`, `GameBridge.ts:30,36-37,50`); boat disposal frees
shared `MAT` singletons (`Boat.ts:110-120`); Space can jump while swimming
(`MovementSystem.ts:459` vs `:360-363`); `AudioContext` is never resumed and the
music setting is unused (`AudioSystem.ts:27-48,216-218`); rain per-drop
velocities are dead data (`WeatherSystem.ts:39,104,120`); unreachable cleanup
in `InteractionLabel.dispose` (`:66-69`); `window.__gitakure` retains the last
Game after dispose (`Game.ts:209-220`); saved rotation is never restored
(`:378`); a save near the origin is treated as a new game (`:369`); menu time
keeps drifting (`:788,918`); `SeasonSystem.setSeason` accepts invalid input
(`SeasonSystem.ts:56-60`); `setSitting` doesn't reset the jump buffer
(`MovementSystem.ts:399-409`); gift level grammar (`Game.ts:850`).

Dead APIs with no references: `CameraController.toggleMode/setFov`,
`SceneManager.setBackground/setFog`, `TimeSystem.onTick`,
`GitHubWorldSystem.pendingCount/placedCount/getKeepsake`, `Renderer.renderer`
getter, `CharacterFactory.faceMaterial`, `Player.setExpression`,
`GAME_DEFAULT_SETTINGS`, plus the unused `playAction` command and
`playState` event (`Game.ts:1299`, `GameBridge.ts:30-50`).

### Engine audit's top five

1. Double render (`Game.ts:1092`).
2. Menu autosave corruption (`Game.ts:992-996,1047-1049`).
3. Saved season overwritten (`Game.ts:301,954`).
4. NPC terrain/collider mismatch (`NPC.ts:345,420-421,451`).
5. Canoe trap (`Game.ts:1036`).
