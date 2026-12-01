# Gitakure — Diagnosis & Redesign Plan

Worktree: `E:\Gitakure-redesign` · branch `redesign/cozy-world` · base `1b7f575` (Phase 44)

---

## 1. Diagnosis: why it is slow and why it looks flat

Three performance phases (43, 44, and the Phase 36 payload cut) all moved the needle and
all ended with the same admission in `track.md`: **"Not measured on a real GPU."** The
optimisations were aimed at the layer that was already fine. The untouched layer is the
one that costs.

### 1.1 The real cost is draw calls in the village and on the characters

| Layer | Meshes | Merged? | Shadow casters |
|---|---|---|---|
| Wilderness chunks (24 live) | 250–380 | yes, per chunk | yes |
| Instanced props (13 specs) | ~19 draws / 456 instances | instanced | no |
| **Village — 6 houses** | **900–1500** | **no** | **yes** |
| Village landmarks (2 shrines, 2 torii, 2 bridges, pagoda, 7 lanterns, fences, campfire, bench, dock, paddy, boat, cottage) | 300–500 | no | yes |
| **Characters — 1 player + 5 NPCs + cat** | **~330** | **no** | **yes** |
| Terrain, water, sky, particles | ~10 | n/a | partial |

`createHouse` alone emits **150–250 meshes**: one roof build is
`2 signs × 4 curve segments × (1 deck + 8 ribs)` = **72 meshes** (`house.ts:240-271`),
before muntins, brackets, jali bars, railing posts and noren panels. Six houses is
~1200 draws. The player character is ~105 meshes (`CharacterFactory.ts:256`), each NPC
~30 (`NPC.ts:101-252`).

Every one of those casts a shadow, so the colour pass and the 2048² shadow pass each
submit **1200–1800 draws per frame** — and they keep submitting behind the main menu
(`Game.ts:216-217`, `Game.ts:647`). That is the 12 fps.

Triangles were never the problem. Phase 44 cut 1.04 M → 565 k tris and fps did not move,
because submission, not rasterisation, is the bottleneck.

### 1.2 Merge-by-material abolished frustum culling

`WorldManager.mergeGroupByMaterial` (`WorldManager.ts:178-222`) collapses the entire
256 m home region into roughly one mesh per material. Those meshes have world-spanning
bounding spheres, so:

- the camera pass can never cull them — the whole island draws from any angle;
- the shadow pass rasterises the whole village into the 2048 map every frame, ignoring
  the ±28 m shadow frustum (`Lighting.ts:41-45`).

Merging was the right reflex applied at the wrong granularity. The fix is to merge
**per 32 m cell**, keeping tight bounds, so culling works again.

A second defect in the same function: it calls
`mesh.geometry.applyMatrix4(mesh.matrixWorld)` on the **shared** geometry instance
(`WorldManager.ts:197`). The sakura petal carpet reuses one `petalGeo` across ~201
meshes (`VegetationSystem.ts:330-343`) and the GLB scatter clones the same five
geometries (`VegetationSystem.ts:384`), so transforms accumulate onto one buffer and
props progressively drift and skew.

### 1.3 Thirty-six dynamic point lights in a forward toon shader

20 static (`house.ts:230`, `props.ts:153`, `ghibliCottage.ts:105`, `torii.ts:140`,
`bridge.ts:185`, `shrine.ts:140`, `Campfire.ts:46`) plus up to 16 river lanterns
(`WorldManager.ts:124`, cap at `:133`). Every fragment of every toon and standard
material loops all of them.

Worse: `numPointLights` is part of the WebGLProgram cache key, so each time a river
lantern spawns or expires (`WorldManager.ts:131-141`) **every program in the scene is
invalidated and recompiled**. That is the stutter while walking the river.

### 1.4 Shadows re-render every frame, and crawl

`shadowMap.autoUpdate` is never touched, so it defaults to true. It has to update,
because `sun.target` is re-pointed at the player every tick (`Game.ts:874` →
`Lighting.ts:116-120`). There is no texel snapping, so the 2.8 cm/texel shadow map
crawls as the target moves, and `bias -0.0005 / normalBias 0.02` produces peter-panning
on lanterns and fence posts.

### 1.5 The post chain is both expensive and the reason it looks milky

`Game.ts:129-142`: `RenderPass → UnrealBloomPass → OutputPass → FXAAPass`, four
full-screen **HalfFloat** passes at up to 8.3 Mpx, plus five half-res bloom mip pairs.

Two consequences:

- **`antialias: true` is a no-op.** The scene renders through `EffectComposer`, whose
  render targets are created without `samples` (`EffectComposer.js:69`), so there is zero
  MSAA. All AA is FXAA, which is why foliage edges shimmer.

Tone mapping is *not* applied twice — since r155 inline tone mapping only runs when
rendering to screen, so `OutputPass` is the single conversion and the 0.85 exposure is
correct. The flatness has other causes:

- **The toon ramp floor is 80/255** (`materials.ts:13`), so the darkest band is barely
  darker than the midtone. Shadow sides keep almost no modelling — this is the single
  biggest reason the world reads flat.
- **`RoomEnvironment` IBL at 0.28** (`Lighting.ts:50-59`) adds uniform studio fill on top
  of the hemisphere light, flattening stylized surfaces further.
- **No ambient occlusion of any kind** — only a blobby contact shadow
  (`entities/contactShadow.ts:23`), so objects float and contacts do not darken.
- **`PCFShadowMap` with peter-panning** (`bias -0.0005 / normalBias 0.02`) plus a
  crawling, unsnapped target: shadows read as detached and noisy rather than grounding.
- **128² textures repeated 2–3×** (`textures.ts:99,139,188`) on 9 m roofs, with
  **anisotropy never set**, so every large surface is blurry and shimmers at grazing angles.
- **Two sky domes**: the `SceneManager` dome writes raw `gl_FragColor` with no tone mapping
  or colour-space includes (`SceneManager.ts:40-52`) and draws over `SkySystem`'s correct
  dome — wrong sky gamma. The sun disc has `depthTest: false` (`SkySystem.ts:135,150`), so
  it glows through mountains and clouds.

### 1.6 The fixed-step loop is a death spiral

`GameLoop.ts:47-54` allows **up to 15 catch-up ticks per rendered frame**. At 20 fps a
single frame runs 15 complete `Game.update()` bodies (`Game.ts:795-911`), each of which:

- allocates `npcs.map(...)` twice and a `.filter(...)` per NPC (`Game.ts:840,886,890`);
- rebuilds `[...this.cylinders, ...dynamic]` — every trunk collider in the world — **per
  substep** (`MovementSystem.ts:484`) and scans it linearly with no spatial index
  (`MovementSystem.ts:84-123`);
- re-runs `setTimeOfDay` for sky, clouds and lighting (`Game.ts:801-803`);
- uploads 900 rain particles from the CPU (`WeatherSystem.ts:100-111`).

So the slower the frame, the more work the next frame inherits.

### 1.7 Chunk generation is synchronous, uncached, and has no hysteresis

`WildernessSystem.ts:110-113` builds exactly one chunk per frame, on the main thread, with
no worker (zero `Worker`/`postMessage` in `src`). One chunk costs 121 `heightAt` +
121 `groundColorAt`, and each `groundColorAt` calls `slopeAt` → 4 × `sampleHeight`
(4-octave fbm + a 112-iteration road scan, `TerrainSystem.ts:213-223,429-436`), plus up
to 28 rejection probes per prop in `pickPoint` (`WildernessSystem.ts:386-401`), then a
full `mergeGeometries`. That is a 5–15 ms hitch, five times per boundary crossing.

Unload uses the identical radius with no hysteresis and no cache
(`WildernessSystem.ts:131-135`), so walking back and forth across a boundary
regenerates the same chunks forever. Detail density is computed once from the
then-current ring (`:254-255,270,285`) and never refreshed, so a chunk built at ring 2
stays permanently bald when you walk into it.

### 1.8 Assets: 128 MB of VRAM for 25 k triangles, and no loading feedback

`public/glb/` is 16 files / 16.68 MB containing **24 embedded 1024² PNGs** ≈ 128 MB
decoded VRAM — for 25,442 triangles. `Rock Medium.glb` is 1,036 KB for **244 tris**
(4.2 KB per triangle). No Draco, no meshopt, no KTX2 anywhere.

`AssetManager.ts:17` is a bare `GLTFLoader`; `onProgress` is ignored (`:24`), and the
`measureRegistry(onProgress)` plumbing in `AssetRegistry.ts:119` is **never called**, so
the player stares at a static main menu for the whole 16.7 MB download.

Repo weight: `glb/` is 80 files / 109 MB, of which **92 MB is never read by any build
step**. `AssetRegistry.ts` declares 38 assets and **22 point at files that do not
exist**. Both are dead.

Style clash: procedural assets are `MeshToonMaterial` with a 4-band ramp; imported GLB
props keep their PBR `MeshStandardMaterial` and photographic 1024² textures
(`InstancedProps.ts:179`), so two lighting models are interleaved in one scene.

### 1.9 Philosophy drift

`gameobjective.md:31-39` is the charter: *"Relaxation over productivity. Exploration
over achievement. Atmosphere over objectives. The player must always be free to do
nothing."* Eight of twenty systems contradict it — `QuestSystem`, `EnergySystem`,
`EconomySystem`, `SkillSystem`, `CookingSystem`, `MiningSystem`, `FarmSystem`,
`FishingSystem`. `QuestSystem` (targets, `claim`, coin rewards) and `EnergySystem`
(stamina gates, exhaustion slow) are direct violations.

Smaller contradictions: `MainMenu.vue:53` ships a **"New Journey"** button while
`DESIGN.md:58` lists *journey* as a word this brand refuses; `GameplayHUD.vue:70,76`
hardcodes `Lv. 1` and 100 % life, and no life system exists.

### 1.10 Root cause of the process failure

No browser measurement harness exists. `tests/wilderness-perf.test.ts` asserts a mesh
count, not a frame time. Every performance claim in `track.md` is an inference. This is
the first thing the redesign fixes, because otherwise phase 45 repeats phases 36/43/44.

---

## 2. Stack decision

**Keep the stack.** `gameobjective.md:67-73` bans React, Next.js, Phaser, a required
backend, Blender and unnecessary frameworks; `DESIGN.md:69` bans a second renderer. The
existing ownership split is correct and is not the problem.

| Concern | Choice | Change |
|---|---|---|
| Build / scripts / deps | Bun + Vite | none |
| 3D | Three.js `0.187.0` | none |
| DOM UI | Vue 3 + bespoke components | none |
| State | Pinia, plain data only | tighten the boundary |
| Persistence | Dexie (IndexedDB) | per-domain rows, dirty flags |
| Physics | hand-rolled, but spatially indexed | rewrite the broad phase |
| Worker | **new** — `Web Worker` for world generation | new |
| Measurement | **new** — Playwright frame-time harness | new |

The one new dependency is Playwright as a dev-only measurement tool. Nothing ships to the
client that is not already there.

---

## 3. World generation and terrain streaming

### 3.1 One uniform lattice, not a home slab plus a donut

Today the world is a single 256 m mesh with a tree-only annulus outside it. Replace it
with **one 32 m chunk lattice covering everything**, home region included. The authored
village becomes a *content overlay* on the chunks it intersects, not a separate mesh.

Each chunk carries its own terrain LOD and its own merged content, with tight bounds.

### 3.2 Three detail rings with hysteresis

| Ring | Distance | Terrain segments | Content |
|---|---|---|---|
| 0 | 0–32 m | 16 (512 tris) | full: grass, flowers, undergrowth, props, colliders |
| 1 | 32–64 m | 8 (128 tris) | trees + large props only, no grass |
| 2 | 64–96 m | 4 (32 tris) | merged silhouette: trunks + canopy blobs, one mesh |
| — | >96 m | not loaded | fog is ≥ 92 % opaque here |

Unload at ring 3 (radius 4) so crossing a boundary does not thrash. Keep an LRU cache of
64 retired chunks; a re-entered chunk is re-instantiated from its cached geometry, not
regenerated.

### 3.3 Generation in a worker, budgeted by time

The terrain kernel (`heightAt`, `sampleHeight`, `slopeAt`, `groundColorAt`,
`roadWeightAt`, `biomeAt`, `riverCenterAt`) is pure math with no Three.js dependency
beyond `Color`. Extract it into `src/world/kernel/` with no DOM imports, and run it in a
`Web Worker`.

The main thread receives flat `{ positions, colors, indices }` buffers and only uploads.
The queue is budgeted in **milliseconds per frame** (2 ms default), not "one chunk per
frame", so a slow machine simply builds fewer chunks and never hitches.

### 3.4 Make the sampler cheap

`slopeAt` currently costs 4 × `sampleHeight`. Cache a height grid per chunk and derive
slope from neighbouring grid samples instead. Replace the 112-iteration `roadDistanceAt`
scan with a coarse spatial hash of road samples. This alone removes most of the
generation cost, in the worker and on the main thread.

### 3.5 Merge per chunk, instance within chunk

- Merge by material **inside** each 32 m chunk. Bounds stay tight; culling works.
- Repeated props (grass, flowers, pebbles, ferns) become one `InstancedMesh` per chunk
  per prototype.
- Never bake a matrix into a shared geometry. Clone first, or bake into a scratch clone.

### 3.6 Determinism and persistence

Chunk content is a pure function of `(worldSeed, cx, cz)`. Nothing about a chunk is
saved. Revisiting is identical by construction, which satisfies `MEMORY.md:5` and
`DESIGN.md:86` without a save-size cost.

---

## 4. Settlements and civilization

The current village is six hand-placed houses at literal coordinates, and the wilderness
beyond contains trees only. That is the "empty procedural map" the brief rejects.

### 4.1 A region layer above the chunk layer

Add a **region lattice** at 256 m. Each region is a pure function of
`(worldSeed, rx, rz)` and yields:

- a terrain character (river valley, terrace, grove, meadow, ridge, backwater);
- a **settlement plan** or `null` — most regions have none, which is the point;
- a road-graph node with links to the 2–4 nearest neighbouring regions.

Because a region is derived, not stored, the world is infinite, consistent, and free.

### 4.2 Settlement siting, not scatter

A region gets a settlement only if it passes a habitability test: fresh water within
`d`, slope below `s`, not on the flood line, and a road link that makes geographic sense.
Isolated farmsteads pass a looser test than villages. This produces the natural
distribution the brief asks for — hamlets of 1–3 homes, villages of 8–20, occasional
market towns — instead of uniform random buildings.

### 4.3 A modular kit plus a village grammar

Hand-author a **kit** of parts, each a merged, tight-bounds prototype:
wall bay, veranda, curved roof (Japanese *irimoya* / Kerala *padippura* eave flare),
foundation plinth, fence run, gate, well, stone lantern, market stall, paddy plot,
footbridge, shrine, torii, dock, canoe, campfire ring, bench, notice board.

A seeded **grammar** then lays out a plan: a village green or crossroads, houses facing
it, a path network that links to the region's road node, fields on the fertile side,
shrine on the high ground, dock on the water. Variation comes from part choice, roof
material, storey count, rotation, age (weathering tint) and garden contents — not from
novel geometry.

The plan is a compact JSON value (list of `{ part, x, z, rot, variant, seed }`). It is
what gets persisted for discovered settlements, so a revisit is byte-identical and the
save cost is a few hundred bytes per village.

### 4.4 Architectural identity: fuse, do not juxtapose

The reference art is ~90 % Japanese; Kerala survives only as palm silhouettes. Re-proportion
rather than add a second style:

- **Roofs** keep the Japanese silhouette but shift to terracotta and laterite maroon
  (`#A9543C` / `#8E3F2F`) with exposed dark rafters — reads as both.
- **Waist** replaces some *obi* with a *mundu* / kasavu off-white-and-gold wrap, keeping
  the knot and trailing ends so the silhouette language survives.
- **Planting** interleaves coconut palm, banana, areca and elephant-ear into the sakura
  treeline; red laterite paths and backwater canals instead of stone-lined streams.
- **Props** add clay *kalash*, brass lamps, coir rope, a teashop counter, a country boat,
  chappals — same low-poly treatment.
- **NPC palette** introduces off-white + gold and deep maroon so both traditions share
  the cream / terracotta / olive base. Red stays reserved for the player's companion.

### 4.5 Landmarks and history

Regions carry a deterministic chance of one landmark: an old bridge, a ruined wall, an
abandoned structure, a wayside shrine, an ancient path, a banyan-like great tree. These
are what make the world read as having existed for generations, and they cost one merged
mesh each.

---

## 5. NPCs and simulation

### 5.1 One rig, many people

Replace ~330 unrigged primitive meshes with **one shared low-poly humanoid rig**
(22–28 bones, one 1024² atlas, 1.5–3 k tris) and 6–8 archetype skins: elder man, elder
woman, child, young woman, farmer, weaver, boatman, shopkeeper. Silhouette and clothing
carry the identity; the skeleton is shared.

Animation comes from **retargeted clips**, not hand-written Euler math. The three.ws
library exposes `walk`, `jog`, `turn`, `av-walk-feminine`, `soldier-walk` and others, and
`apply_animation` retargets a clip onto a caller-supplied rig — so our own stylized rig
gets real motion cycles. `text_to_animation` can generate the idles we actually need
(sitting by a river, grinding grain, mending a net, pouring tea).

### 5.2 Three simulation tiers

| Tier | Range | Cost |
|---|---|---|
| Near | ≤ 48 m | full: skinned anim, collision, prop interaction, cross-NPC talk |
| Mid | 48–120 m | schedule position only, 4 Hz, no skinning, no collision |
| Far / unloaded | > 120 m | **no state at all** — position is an analytic function of `(npcId, worldTime)` |

Because an unloaded NPC is derived from its schedule and the world clock, it needs no
persistence and no catch-up simulation. A player who leaves and returns finds the farmer
in the field, because the schedule says so — not because we simulated eight hours.

### 5.3 Routines that read as life

Each NPC gets a home, a workplace, and 3–5 scheduled destinations with dwell times, keyed
to time of day, weather and season. Children play near the green; farmers work the paddy
by day and return at dusk; elders sit by the river in the evening; the shopkeeper opens
the stall in the morning. Two NPCs may share a destination and exchange a line.

This is authored data per archetype, not a general behaviour system. It is enough to make
the world feel inhabited and cheap enough to run for hundreds of NPCs across the lattice.

---

## 6. Assets

### 6.1 Go fully procedural, delete the GLB props

The 16 shipped GLBs cost 16.68 MB and ~128 MB VRAM for 25 k triangles, clash stylistically
with the toon world, and duplicate generators we already have. **Remove them**, along with
the 109 MB `glb/` archive and the dead `AssetRegistry.ts` (22 of its 38 paths are broken).

Replace with procedural pebbles, ferns, clover and grass tufts built from the existing
`procedural/geometry.ts` primitives, sharing the `MAT` palette.

### 6.2 Where three.ws actually fits

The catalogue was searched. Its CC0 props are realistic Poly Haven scans and its characters
are 3–100 MB Mixamo humans — **both unusable** for a stylized low-poly countryside. The
genuinely valuable surface is motion:

- `list_animations` → `apply_animation` — retarget `walk`, `jog`, `turn`,
  `av-walk-feminine`, `soldier-walk` onto our rig.
- `text_to_animation` — generate the specific idles the world needs.
- `validate_model` / `optimize_model` / `inspect_model` — gate any GLB we do adopt
  (glTF-Validator, triangle budget, texture size, draw-call suggestions).

Adopting a three.ws character would mean adopting its art direction. We keep ours.

### 6.3 Budgets, enforced

| Class | Tris | Draws | Texture |
|---|---|---|---|
| Player / NPC | 1.5–3 k | 1 skinned + 1 face | shared 1024² atlas |
| House module | 300–800 | 1 per material per chunk | shared 256² |
| Vegetation | 80–600 | 1 instanced per chunk | shared 256² |
| Prop | 100–600 | 1 instanced per chunk | shared 256² |
| Terrain chunk | 32–512 | 1 | vertex colour + detail 256² |

A build-time check fails the build if `public/` exceeds **4 MB** or if any single mesh
exceeds its class budget.

### 6.4 Loading

Staged async build with real progress: kernel warm-up → terrain ring 0 → village overlay →
distant rings. The player stands in a finished world within ~1.5 s and the rest streams in.
No GLB decode means no 16.7 MB blocking download.

---

## 7. Rendering and performance

Ordered by expected impact. Each item names the file it replaces.

1. **Rebuild the toon ramp and drop the studio IBL.** An 8-step ramp with the floor near
   40/255 instead of 80/255, and `scene.environmentIntensity` 0.28 → 0.10 (or remove the
   PMREM entirely and let hemisphere + fill carry the ambient). (`materials.ts:13`,
   `Lighting.ts:50-59`) — *this is most of the "looks flat" complaint. Tone mapping itself
   is already correct: since r155 `OutputPass` is the single conversion and 0.85 is fine.*
2. **Merge per chunk, not per world.** Replaces `WorldManager.mergeGroupByMaterial`
   (`:178-222`) and `WildernessSystem.mergeChunkVegetation` (`:319-372`). Restores
   frustum culling in both the camera and shadow passes.
3. **Batch the village and the characters.** Merge each house into one mesh per material
   at build time (`house.ts`), and collapse the player/NPC bodies to one skinned mesh.
   Target: village ≤ 40 draws, characters ≤ 2 draws each.
4. **Fixed 4-light pool.** Two nearest lanterns + campfire + one spare, reassigned as the
   player moves. All other lanterns are emissive-only. Light count never changes at
   runtime, so programs are never recompiled. (`WorldManager.ts:119-141`, `props.ts:152`)
5. **MSAA instead of the no-op flag.** Composer render target with `samples: 4` on
   medium/high; drop `FXAAPass` there and keep it only on the low preset.
   (`Game.ts:129-142`)
6. **Shadows on demand.** `shadowMap.autoUpdate = false`; refresh when the player moves
   > 2 m or the sun angle changes beyond a threshold. Snap the target to texel increments
   to stop crawl. Tighten the frustum to ±24 m. (`Lighting.ts:36-47`, `Game.ts:874`)
7. **Break the fixed-step spiral.** Clamp catch-up to 2 ticks; drop the remainder. Decouple
   render from sim so a slow frame does not queue more work. (`GameLoop.ts:47-54`)
8. **Kill per-tick allocation.** Preallocate scratch vectors and collider arrays; replace
   `[...cylinders, ...dynamic]` with a uniform XZ hash for the broad phase.
   (`MovementSystem.ts:484`, `Game.ts:840,886,890`)
9. **Rain on the GPU.** Move the 900-particle CPU sim into the water/particle shader.
   (`WeatherSystem.ts:100-111`)
10. **Stop rendering behind the menu.** Suspend the loop, or render one frame per second,
    while `MainMenu` is up. (`Game.ts:216-217,647`)
11. **Water cost.** One 16×160 plane for the river; the 48 m creek drops to 16×24.
    Terminate transparency with fog. (`WaterSystem.ts:102`)
12. **Grass budget.** 3 000 instances × 30 tris is 90 k tris of 15 cm grass. Cut to
    1 200 instances in ring 0 only, 12 tris each.
13. **Texture and ramp quality.** 256² procedural textures, `anisotropy` 4–8,
    an 8-step toon ramp with a lower floor than the current 80/255 so shadow sides
    keep colour. (`textures.ts`, `materials.ts:13`)
14. **One sky dome with correct colour management.** Delete the `SceneManager` dome that
    writes raw `gl_FragColor` (`SceneManager.ts:40-52`); keep `SkySystem`'s. Sun disc
    `depthTest: true` so it stops glowing through mountains. (`SkySystem.ts:135,150`)
15. **Fog hides the seam.** Tune `FogExp2` so opacity at 96 m is ≥ 0.92 in clear weather.
    (`WeatherSystem.ts:17-23`)
16. **Add contact grounding.** Half-resolution GTAO on medium/high, or baked vertex AO in
    the procedural builders. Objects currently float.
17. **Camera depth range.** near 0.2, far 400. (`CameraController.ts:50`)

### 7.1 Frame budget

Target on a 2020-era integrated GPU at 1080p, medium preset:

| Metric | Budget |
|---|---|
| Frame time | ≤ 16.6 ms (60 fps) |
| Draw calls, colour pass | ≤ 220 |
| Draw calls, shadow pass | ≤ 120 |
| Triangles | ≤ 350 k |
| Point lights | 4 |
| Post passes | 3 (render, bloom half-res, output) |
| JS per frame | ≤ 4 ms |
| Chunk build | ≤ 2 ms/frame, worker-side |

---

## 8. GitHub integration

### 8.1 Auth recommendation

A PAT pasted into a browser is readable by any XSS on the page and cannot be scoped or
rotated safely. But `gameobjective.md` forbids *requiring* a backend.

**Recommendation: a `GitHubAuthProvider` interface with two adapters.**

- **Default — no token.** Public REST, 60 req/h, one request per session, result cached in
  IndexedDB. Sufficient, because the game only needs a coarse summary once.
- **Optional — GitHub App OAuth via a thin relay.** A single serverless function
  (Cloudflare Worker) exchanges the OAuth code for a short-lived user token scoped to
  `read:user` + `public_repo`. The token lives in memory for the session and is never
  persisted. The game remains fully playable with the relay absent.

Never request `repo` scope. Never write a token to IndexedDB, `localStorage` or a log.

### 8.2 What is fetched

One call per session, not a live feed:

- `/users/:u` — account age, public repo count.
- `/users/:u/repos?per_page=100&sort=pushed` — languages, topics, archived state.
- `/repos/:u/:r/releases` for the top few repos — milestones.

No per-commit polling. No contribution-graph scraping. `additions`/`deletions` are
currently hardcoded to `0` (`github-service.ts:89-90`) — either wire them or drop them.

### 8.3 Mapping: organic, capped, never decaying

The charter is explicit: `gameobjective.md:761` *"Do not generate one building per
repository or one object per commit"*; `:774-776` gradual discovery; `:778` *"No
productivity rankings or penalties."*

The interpreter already honours this — at zero commits it returns *"A season of rest. The
valley remembers your stillness."* (`github-interpreter.ts:113-116`). Keep that stance and
extend it:

| Signal | World expression |
|---|---|
| Account age | the **maturity** of your garden — established trees vs saplings |
| First public repo | a **sapling** at your gate, planted once |
| Primary language | **material accents** on your workshop (wood, brass, terracotta, indigo) |
| Longest quiet period | a **bench or lookout** with a view — rest is commemorated, not penalised |
| Releases / milestones | **permanent landmarks** on a footpath, one per release, capped |
| Open-source involvement | a **lantern** you may place for other travellers |

Rules that make it feel organic rather than a tracker:

- At most **one** new element per session, chosen from a summary, never from a delta.
- Nothing is ever removed. A break from development changes nothing.
- No counters, no streaks, no percentages anywhere in the UI.
- The whole system is optional and the world is complete without it
  (`gameobjective.md` §GitHub, `track.md:120`).

### 8.4 World Chronicle

A `memories` table (already in `db.ts:52-57`) becomes the **World Chronicle**: an ordered
list of `{ date, kind, seed, text }` written in plain, warm prose. Each entry is a
permanent, readable memory in the world — a book at home, a page the player can revisit.
This is the "personal memories over competition" pillar made concrete.

### 8.5 Separation

Per brief §11, the world never depends on GitHub:

```
world/        kernel, chunks, regions, settlements   — pure, no GitHub
sim/          time, weather, season, npcs, animals   — pure, no GitHub
life/         player, relationships, chronicle       — pure, no GitHub
github/       auth provider, fetch, interpreter      — optional adapter
progression/  chronicle + world expressions          — reads github/, optional
```

`Game.ts:1106-1108` currently re-fetches what `githubStore.ts:43` already fetched. One
fetch, one owner.

---

## 9. Persistence

Replace the single whole-state blob (`repositories/index.ts:11-30`, written every 15 s via
a full-table scan) with **per-domain rows and dirty flags**:

| Store | Contents | Write policy |
|---|---|---|
| `settings` | graphics, audio, controls | on change |
| `player` | position, appearance, inventory | 10 s if dirty |
| `chronicle` | memory entries | on append |
| `relationships` | per-NPC friendship | on change |
| `settlements` | discovered region plans | on discovery |
| `githubMeta` | last summary, no token | on fetch |

World and chunk geometry are never stored — they are derived. A save is a few kilobytes.
Dexie `version()` migrations are declared up front (the charter requires it at
`gameobjective.md:799`).

---

## 10. What is kept, what is cut

**Kept from the existing build**

- The terrain sampler API as a pure kernel (`TerrainSystem` height/colour/biome/road).
- The `MAT` palette cache and shared toon ramp (`materials.ts`).
- The procedural generators (`geometry.ts`, `props.ts`, buildings, vegetation).
- `InstancedProps`' spec-table + band-sampler design.
- The chunk-streaming idea and one-chunk-per-frame pacing (replaced by a time budget).
- Sky / cloud / sun keyframe palettes and `sunMath` sharing one sun vector.
- Time, Season, SeasonalFoliage, Weather, Audio, VillagerPreferences.
- The typed `GameBridge` contract — no Three.js objects in Pinia.
- The `GithubInterpreter`'s explicit anti-ranking stance.
- The authored village as a *fixed* landmark set, now expressed as a region plan.

**Cut**

`EnergySystem`, `QuestSystem`, `EconomySystem`, `SkillSystem`, `CookingSystem`,
`MiningSystem`, `FarmSystem`, `FishingSystem`, `FestivalSystem`'s coin grant, the
`glb/` archive, `AssetRegistry.ts`, `InstancedProps`' GLB specs, the HUD's fake
`Lv. 1` / 100 % life, the "New Journey" label.

Replaced by zero-fail ambient interactions: sit, stand, wade, listen, sketch, share tea,
give a gift, watch the fire, sleep. No cooldown, no reward, no fail state.

---

## 11. Delivery plan

Each phase ends with `typecheck`, `build`, `test`, **and the frame-time harness** — and
the measured numbers go into `track.md`. No phase is reported done on inference.

| Phase | Deliverable | Gate |
|---|---|---|
| **45** | Playwright frame-time harness; baseline recorded for the current build | baseline numbers in `track.md` |
| **46** | Terrain kernel extracted, worker-driven chunk build, time-budgeted queue, per-chunk merge, hysteresis + LRU | no frame > 33 ms while crossing 10 boundaries |
| **47** | Rendering fixes 1, 5, 6, 13, 14, 15, 17 (tone map, MSAA, shadows, textures, sky, fog, camera) | ≥ 30 fps at 1080p medium; no double tone map |
| **48** | Village kit + grammar, per-chunk batching, 4-light pool (fixes 2, 3, 4) | village ≤ 40 draws; ≥ 45 fps |
| **49** | Rigged character + retargeted clips, tiered NPC sim, schedules | ≤ 2 draws per character; ≥ 50 fps with 12 NPCs visible |
| **50** | Region lattice, settlement siting, road graph, landmarks | 6 distinct settlements within 400 m of spawn |
| **51** | Loop, collision, rain, menu fixes (7, 8, 9, 10, 11, 12) | JS ≤ 4 ms/frame; ≥ 55 fps |
| **52** | Asset purge, procedural replacements, budgets + build check | `public/` ≤ 4 MB; first frame ≤ 1.5 s |
| **53** | Persistence split, dirty flags, migrations | save ≤ 8 KB; no write unless dirty |
| **54** | GitHub provider + interpreter + World Chronicle | works with no token, no relay, offline |
| **55** | Cut the eight filler systems; ambient interactions | no quest, energy, coin or XP string in the UI |
| **56** | Art pass against `refer/`: palette, roof, planting, NPC skins | greyscale silhouette test passes |

---

## 12. Open questions

1. **Character art.** The references are painted anime at ~7 heads. A 1.5–3 k-tri rig at
   that proportion is achievable, but the faces will be texture-only. Confirm that is
   acceptable versus a slightly more stylized, larger-headed proportion that reads better
   at browser resolution.
2. **Scope of "family / children".** Phase 49 delivers the rig and schedules. Parenting
   needs a relationship and life-stage model that is not yet designed. Confirm it is
   post-56 work.
3. **GitHub relay hosting.** The optional relay assumes a serverless host is available.
   If not, the no-token path is the only path and rate limits apply.
4. **Texture-only faces vs blend shapes.** Expressions are currently a canvas redraw. A
   small blend-shape set would look better and cost one extra draw. Confirm preference.