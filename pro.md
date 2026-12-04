# pro.md — my read on Gitakure

An honest assessment after reading the docs, the code and the rendered frames. Not a
summary of what the project says about itself; what I think is actually true, where the
tension is, and what I would do about it.

---

## 1. The concept is coherent and unusually well defended

`gameobjective.md:31-39` states the charter plainly: *relaxation over productivity,
exploration over achievement, atmosphere over objectives, personal memories over
competition, freedom over progression* — and "the player must always be free to do
nothing." That last clause is the strongest sentence in the whole repo. It is a real
design constraint, not a mood, because it forbids the mechanics most games reach for by
default.

Very few projects have that. Most "cozy game" pitches say the same thing and then ship a
quest log.

## 2. The GitHub idea is the only genuinely differentiated thing here

Take GitHub out and Gitakure is one of several hundred peaceful farming-and-exploration
games. Keep it and there is nothing else like it.

What makes it work conceptually is that it reframes the input. Most gamification *adds*
work: streaks, daily targets, badges. This takes work the developer has **already done** —
years of it, sunk cost — and converts it into a place. That is a fundamentally different
emotional proposition, and it is generous rather than extractive.

The interpreter's zero-commit branch already gets this exactly right
(`github-interpreter.ts:113-116`): *"A season of rest. The valley remembers your
stillness."* That single line is better product thinking than most of the systems in the
game.

**The risk to watch:** the moment the world starts responding to *new* activity, it becomes
a tracker again. The charter already forbids decay — hold that line absolutely. Never
remove anything, never rank, never show a number.

## 3. The project is drifting into the game it says it isn't

Twenty systems exist. Eight of them are the conventional loop the charter rejects:
`QuestSystem` (targets, `claim`, coin rewards), `EnergySystem` (stamina gates, exhaustion
slows), `EconomySystem`, `SkillSystem` (XP, levels, perks), `CookingSystem`,
`MiningSystem`, `FarmSystem`, `FishingSystem`.

This is not a small drift. `QuestSystem` and `EnergySystem` are *direct* violations — one
creates obligations, the other punishes. `MainMenu.vue:53` ships a **"New Journey"** button
while `DESIGN.md:58` lists *journey* as a word this brand refuses. `GameplayHUD.vue:70,76`
hardcodes `Lv. 1` and 100% life, and no life system exists.

Each of these arrived as one reasonable feature. Together they turn a place into a job.
That is the single biggest threat to the project, and it is a design threat, not a
technical one.

My view: cut all eight. Replace them with ambient, zero-fail interactions — sit, wade,
listen, sketch, share tea, give a gift, watch the fire, sleep. No cooldown, no reward, no
fail state. The world, the villagers and the seasons already carry enough.

## 4. "Infinite world" is currently a small world with a long empty tail

The home region is a hand-authored 256 m square. Beyond ±128 m, streamed 32 m chunks
contain **trees and nothing else** — no settlements, no landmarks, no people. So the
promise of an endless countryside is really a village plus a forest that repeats.

The brief's hardest requirement — *"the world must never feel empty, artificial, or
lifeless"* — is the one the architecture has not addressed at all.

The fix is not more procedural scatter. It is a **region layer** above the chunk layer: a
256 m lattice where each region derives terrain character, a road-graph node, and a
settlement plan or `null`. Most regions have nothing, which is correct; some have a hamlet
of three houses, fewer have a village, very few have a market town. Site them on
habitability — water, slope, flood line, road connection — so placement makes geographic
sense.

That single change converts "infinite but empty" into "infinite and occasionally
inhabited", and it costs almost nothing because a region is derived from a seed, not
stored.

## 5. The architecture is better than its reputation

Credit where it is due, because several decisions are genuinely good and should survive any
rewrite:

- **`TerrainSystem`'s sampler API** (`heightAt` / `slopeAt` / `groundColorAt` /
  `roadWeightAt` / `biomeAt` / `riverCenterAt`) is a pure, seed-driven, seamless terrain
  kernel. Every system places objects through it. That is the right seam, and it is what
  makes worker-side generation possible later.
- **`GameBridge` as a typed, plain-data boundary** — no Three.js objects in Pinia. Most
  Vue-and-Three projects get this wrong and pay for it in reactivity overhead.
- **The `MAT` palette cache** — shared materials keyed by colour and options, so shader
  programs are reused instead of recompiled per mesh.
- **Deterministic coordinate seeding** for chunks (`worldSeed + cx * 92821 + cz * 68917`).
  Revisiting a place is identical by construction, with zero save cost.

These are not beginner decisions. The project's problems are not architectural; they are
accumulation.

## 6. The performance story is a process failure, not a code failure

Forty-four phases. Three separate performance passes (36, 43, 44). Each one measured
something, fixed it, and moved on — and each ended in `track.md` with *"Not measured on a
real GPU."*

When I finally measured it properly, the premise turned out to be wrong. The plan assumed
the village submitted ~1,200 draws per frame. It didn't:
`WorldManager.mergeGroupByMaterial` was **already** merging it. Collapsing the generators
from ~1,700 meshes to ~120 cut build-time meshes and memory, not submitted draws — which
rose 281 → 329.

And my own first measurement of the "fix" (64.6 fps) was a single lucky sample. Honest
repeats: baseline 51.2 / 52.9 / 55.1 versus merged 50.1 / 51.0 / 50.9. **Unchanged within
noise.**

The lesson is not "the code is slow." It is that **a performance claim without a
repeatable measurement is a guess wearing a lab coat.** The harness now exists
(`tools/perf/harness.mjs`, `bun run perf`), and the project rule is now: never quote a
single sample on this machine.

There is still no gameplay-moving measurement, which means no performance work can yet be
called a win. That is the next task and it gates everything else.

## 7. The art direction is three styles half-present

This is the most visible problem and the least discussed.

| Layer | What it actually is |
|---|---|
| Geometry | genuinely low-poly — house 2,056 tris, bridge 5,384, cottage 472 |
| Shading | smooth `MeshToonMaterial` with an 8-band ramp — cel, not faceted |
| References (`refer/`) | painted anime key art, ~7 heads, airbrushed gradients |
| Name | "low-poly" in `package.json`, `README.md`, `DESIGN.md` |

So the silhouettes are low-poly, the shading is cel, and the target is painted. Three
directions at once, which is why the frames read as soft *and* blocky simultaneously.

The good news is that the cheapest option is also the most coherent. `MeshToonMaterial` has
no `flatShading` property in r187 (I checked `@types/three`), but flatness does not have to
come from the shader: de-index the geometry and `computeVertexNormals()` writes the face
normal to all three vertices. Facets become normals rather than a fragment derivative.
Cost: nothing. Result: facets read on roofs, canopies, rocks and plaster, **and the pink
sakura stay pink.**

I tested the obvious alternative — `MeshLambertMaterial` with `flatShading: true`. Facets
read, but without the ramp's 40/255 floor the shadowed surfaces pick up the lavender
hemisphere tint and the whole canopy goes mauve. The ramp was doing double duty: cheap
shading *and* palette protection.

**My recommendation:** commit to faceted low-poly for environment and architecture, and
keep toon-with-baked-normals for characters. Do not chase the painted reference — matching
airbrushed anime in a browser at 60 fps is the most expensive of the three paths and the
one most likely to fail.

## 8. UI and game feel: how it looks now, and how to make it immersive

The scene is the product. Right now the interface competes with it.

### What is actually on screen

`GameplayHUD.vue` puts **six separate chrome clusters** over a full-bleed canvas:

| Where | What | Problem |
|---|---|---|
| Top left `:67-84` | 52px portrait, **`Lv. 1` badge**, "life" bar, "energy" bar | `Lv. 1` and life at `width: 100%` are **hardcoded** (`:70,76`) — no level or life system exists |
| Top right `:87-135` | time/weather chip, 92px circular minimap, fps | the minimap is a **hand-drawn SVG** (`:116-128`) — it is not the world you are standing in |
| Bottom left `:138-140` | interaction bubble | fixed to the corner, disconnected from the object you are looking at |
| Bottom centre `:149` | `WASD move · Shift run · Space jump · F interact · I bag · M map · P pause` | a permanent wall of text that never leaves |
| Bottom centre `:152-162` | 4-slot hotbar — Firewood, Lantern, Blossom, **Pickaxe** | a pickaxe advertises the mining game the charter rejects; `active` is hardcoded to slot 0 (`:156`) |
| Bottom right `:165-186` | Map / Inventory / Menu buttons | three more labelled boxes |

Every one of them shares `background: rgba(32,24,19,0.78)` with
`backdrop-filter: blur(8px)` and `box-shadow: 0 8px 22px` (`:202-213`).

### Why that fights immersion

- **The minimap lies.** A static SVG that does not change as you walk is the single most
  immersion-breaking element in the build. The player learns within a minute that the map
  is decoration, and after that the whole interface reads as decoration.
- **Fake numbers create a hunt for a system that isn't there.** `Lv. 1` and a full life bar
  promise progression and danger. A player looking for a level-up that never comes is
  being mildly lied to — and it is the exact pressure the charter forbids.
- **Six clusters box the world in.** For a game whose entire value is *looking at a place*,
  the frame should be nearly empty. This is the interface equivalent of putting a
  spreadsheet around a painting.
- **`backdrop-filter: blur(8px)` on six elements is a real per-frame cost.** Each one
  forces the compositor to re-blur a region of a canvas that changes every frame. That is
  the most expensive thing in the HUD and it buys nothing the palette can't do with a
  slightly more opaque backing.
- **Nothing is diegetic.** No information lives in the world. Every fact arrives in a
  rectangle at the edge of the screen.
- **`.circular-minimap:hover { transform: scale(1.05) }` (`:364`)** and the hotbar's
  `translateY(-2px)` are hover-scale effects on things that are not live data — motion
  that announces nothing.

### How to make it immersive

**1. Anchor prompts to the world, not the corner.** three.js ships `CSS2DRenderer` and
`CSS2DObject` (`three/addons/renderers/CSS2DRenderer.js`) precisely for HTML labels bound
to scene-graph positions; the renderer assigns z-index by distance automatically. Put the
"Sit by the fire" prompt on a `CSS2DObject` parented to the campfire, so it appears next to
the fire and drifts with the camera. For labels that must scale with distance or sit inside
the post chain, use a `THREE.Sprite` with `SpriteMaterial` and a `CanvasTexture` — sprites
stay camera-facing without a second renderer.

**2. Make the minimap real.** The `TerrainSystem` sampler (`heightAt`, `riverCenterAt`,
`roadWeightAt`, `biomeAt`) is already a pure function of world coordinates, so a 128²
canvas can be repainted from it in about a millisecond — or render a small orthographic
camera into a `WebGLRenderTarget` and blit it. Either way the map must show where you
actually are, and it should reveal itself as you explore rather than being complete.

**3. Delete `Lv.` and the life bar.** Replace them with three things that are true: the
place name ("West Bank", "Kavu Shrine"), the season, and the time. A place name that fades
in when you cross into a new region does more for belonging than any number, and it costs
one line of type.

**4. Collapse to three elements.** A time/season chip, one contextual prompt, one menu
button. Everything else — inventory, map, settings — lives behind the menu. The world
becomes the interface.

**5. Drop `backdrop-filter` entirely.** A warm backing at `rgba(28,22,17,0.62)` with a
hairline border reads the same over a bright sky and costs nothing per frame.

**6. Retire the permanent controls line.** Show it once on first entry, then only from the
pause screen or `?`. A player who has moved ten metres does not need it.

**7. Remove the pickaxe and the energy bar.** They describe a different game. If a hotbar
survives at all it should hold what the player actually carries.

**8. Make the chrome time-aware through tokens, not new components.** One `--hud-accent`
custom property that shifts from lantern amber at golden hour to a cool blue-grey at night.
The interface then belongs to the same clock as the sky, for the price of one variable.

**9. Let audio carry what the HUD used to.** `AudioSystem` already has wind, water, birds
and crickets. If the world sounds like evening, the interface does not need a "night" chip
shouting it.

**10. Honour `prefers-reduced-motion` and drop hover-scale.** `DESIGN.md:48` already
requires it; `:364` and `:496` currently break the spirit of it.

### The target frame

```
┌──────────────────────────────────────────────┐
│  ☾ 8:42 PM · Autumn            ·  ·  ·       │  one chip, top right
│                                              │
│                                              │
│                 the world                    │  nothing else
│                    (fire)  Sit a while       │  prompt anchored in-world
│                                              │
│  ·  ·  ·                          ☰          │  menu only, bottom right
└──────────────────────────────────────────────┘
```

Four small marks at the edges and a name that fades in when you arrive somewhere. That is
the whole interface. Everything the player needs is in the world or one click away, and
the frame stops arguing with the view.

---

## 9. Characters are now the weakest asset in the frame

The buildings went from ~200 meshes to 10 and gained a real curved roof, post-and-beam
walls, kumiko lattice and deep eaves. Next to them the player is a black blob head on a
green box, and one NPC is a floating torso sunk into the grass.

There is **no skeleton and no `AnimationMixer` anywhere in the codebase** — poses are
hand-written Euler math per state, and expressions are a canvas redraw. Five NPCs, no
simulation tiers, no distance culling.

This is the highest-leverage remaining work, and it is tractable: one shared 22–28 bone
rig, 6–8 archetype skins, and clips retargeted onto that rig (the three.ws library exposes
`walk`, `jog`, `turn`, `av-walk-feminine` and `apply_animation` retargets a clip onto a
caller-supplied rig). Then three simulation tiers — near full, mid schedule-only at 4 Hz,
far derived analytically from schedule plus world clock so it needs no state at all.

## 10. The world needs people with somewhere to be

Five NPCs with three waypoints each is not a civilization. The brief asks for villagers
with homes, destinations, routines that shift with weather and season, children playing,
elders by the river, farmers walking home at dusk.

That is authored data, not a behaviour system — a home, a workplace, three to five
scheduled destinations with dwell times, per archetype. It is cheap enough to run for
hundreds of NPCs across the region lattice, and it is the difference between a village and
a set.

The tiered simulation is what makes it affordable: an unloaded NPC is a pure function of
`(npcId, worldTime)`, so a player who leaves and returns finds the farmer in the field —
not because eight hours were simulated, but because the schedule says so.

## 11. Asset policy is currently the opposite of the stated policy

`gameobjective.md` says: don't download duplicates, don't ship unrelated placeholder assets,
quality over quantity. Reality:

- `glb/` — 80 files, 109 MB, **92 MB never read by any build step**
- `AssetRegistry.ts` — 38 entries, **22 pointing at files that do not exist**; the module
  has zero consumers
- `public/glb/` — 16.68 MB containing 24 embedded 1024² PNGs, ≈128 MB VRAM, for **25,442
  triangles**
- `Rock Medium.glb` — 1,036 KB for **244 triangles** (4.2 KB per triangle)

The imported GLBs are also PBR while everything else is toon, so two lighting models are
interleaved in one scene.

Go fully procedural, delete the archive and the dead registry. Procedural assets cost
kilobytes, share the palette, and can be art-directed as one thing. This is not a loss —
the shipped GLBs contribute pebbles and ferns.

## 12. Persistence is one blob, and the world is not in it

A single `gameState` row is serialised in full every 15 seconds via a full-table scan. The
world and chunks are correctly *not* stored — they are derived, which is right.

Split it per domain (settings, player, chronicle, relationships, discovered settlements)
with dirty flags. A save becomes a few kilobytes and only happens when something changed.
Discovered settlement *plans* are a few hundred bytes each; the meshes are always derived.

## 13. GitHub auth needs a decision, and the safe answer is boring

A PAT pasted into a browser is readable by any XSS on the page and cannot be scoped or
rotated safely. But `gameobjective.md` forbids *requiring* a backend.

Resolution: a `GitHubAuthProvider` interface with two adapters. Default to **no token at
all** — public REST, one call per session, result cached — because the game only needs a
coarse summary once. Offer an optional GitHub App OAuth relay for higher rate limits, with
a short-lived token held in memory and never persisted. Never request `repo` scope. The
world must remain complete and playable with no account, no token and no network.

Two bugs to fix regardless: `Game.ts:1106-1108` re-fetches what `githubStore.ts:43`
already fetched, and `additions`/`deletions` are hardcoded to `0`
(`github-service.ts:89-90`), so that signal is dead either way.

## 14. What I would bet on, and what I would cut

**Bet on:** the GitHub chronicle, the region lattice with inhabited settlements, one rigged
character system with tiered simulation, and faceted low-poly as a committed style. Those
four together are a game nobody else has.

**Cut:** `EnergySystem`, `QuestSystem`, `EconomySystem`, `SkillSystem`, `CookingSystem`,
`MiningSystem`, `FarmSystem`, `FishingSystem`, the festival coin grant, the `glb/`
archive, `AssetRegistry.ts`, the HUD's fake level and life bar, and the "New Journey"
label.

**Keep unchanged:** the sampler API, `GameBridge`, the `MAT` cache, deterministic seeding,
Time/Season/Weather/Audio, `VillagerPreferences`, and the interpreter's refusal to rank.

## 15. Blunt verdict

The engineering is competent and the philosophy is genuinely good. What is missing is not
capability — it is **willingness to delete**.

Forty-four phases of additive feature work produced twenty systems, three failed
performance passes, 109 MB of dead assets and an art direction split three ways. Every one
of those was a reasonable individual decision. The project's real problem is that nothing
was ever taken away.

The concept is strong enough to survive the cuts. A peaceful, inhabited, deterministic
countryside where a developer's existing work becomes a garden, with no quests and no
numbers — that is a real thing, and there is nothing else like it.

The version of Gitakure that works is **smaller** than the one that exists now. That is
the whole recommendation.

## 16. Hand-off prompt: the overhaul

Everything below this line is written to be pasted into a coding harness as-is. It is
self-contained on purpose: the harness has not read this document.

---

### Mission

Overhaul Gitakure — a browser 3D countryside life sim (Three.js r187 + Vue 3 + Vite +
Pinia + Dexie, Bun) — so that it looks intentional, runs smoothly, and feels like an
inhabited place rather than a procedural map with a HUD bolted on.

The product promise: a peaceful place where a developer's existing work becomes a garden,
with no quests, no numbers and no fail states. "The player must always be free to do
nothing."

### Non-negotiable constraints

1. Do not add React, Next.js, Phaser, Babylon, a second renderer, Blender, or a required
   backend. Three.js stays the only 3D renderer; Vue 3 stays the only DOM layer.
2. Do not put Three.js objects, meshes, cameras or materials into Pinia state. The
   `GameBridge` plain-data boundary is load-bearing.
3. Do not add any progression, quest, energy, currency, XP, level, streak, achievement or
   fail-state system. If you find one, delete it (see Cut list).
4. Do not introduce decay of any kind. Nothing the player has earned is ever removed.
5. Do not ship external CDN dependencies. The build must run from static files.
6. Do not create new materials per mesh. Use the shared `MAT` palette cache in
   `src/game/procedural/materials.ts`.
7. Do not restyle or refactor code outside your assigned workstream.

### Ground truth to read before writing anything

- `gameobjective.md` — the charter. Sections on forbidden dependencies, asset policy,
  GitHub constraints.
- `DESIGN.md` — palette tokens, type scale, 4px grid, motion rules, anti-patterns.
- `pro.md` sections 3, 7, 8, 9, 10, 11 — the specific defects you are fixing.
- `src/game/world/TerrainSystem.ts` — the sampler API every system places through.
- `src/game/procedural/materials.ts`, `buildings/mergeParts.ts`,
  `buildings/roofSurface.ts` — the established asset pattern. Follow it.
- `tools/perf/README.md` — the measurement harness.

### Measured starting point (do not re-derive, but do re-measure)

- 533k triangles, 329 draw calls, 60 shader programs, 1280x720.
- 50.1 / 51.0 / 50.9 fps across three runs on AMD Radeon iGPU (ANGLE/D3D11).
- Buildings already merged per material: house 10 meshes / 2,056 tris, bridge 9 / 5,384,
  torii 9 / 1,044, shrine 15 / 1,036, cottage 10 / 472, pagoda 6 / 708, lantern 2 / 128.
- 5 NPCs, ~30 meshes each, **no skeleton and no AnimationMixer anywhere in the codebase**.
- `public/glb/` 16.68 MB / 25,442 tris; `glb/` 109 MB of which 92 MB is never read;
  `AssetRegistry.ts` has 22 broken paths of 38 and zero consumers.

### Workstreams

Do them in order. Each ends with the verification protocol.

**A. Character rig and animation.** Replace the ~105-mesh procedural player and the 5
unrigged NPCs with one shared low-poly humanoid: 22–28 bones, one 1024² atlas, 1.5–3k tris,
6–8 archetype skins (elder man, elder woman, child, young woman, farmer, weaver, boatman,
shopkeeper). Build the rig as a GLB, then retarget clips onto it with
`SkeletonUtils.retargetClip(target, source, clip, options)` from
`three/addons/utils/SkeletonUtils.js` — options include `trim`, `scale`, `offset`,
`localOffsets` and a `names` map from target bone names to source bone names. Bind the
resulting clip to a `THREE.AnimationMixer` **on the SkinnedMesh itself**, not an ancestor,
because that is what `retargetClip` outputs. Blend with
`action.crossFadeTo(next, duration, true)` (warping on) and always
`setEffectiveWeight(1)` + `setEffectiveTimeScale(1)` on the incoming action before
fading. Update mixers with the frame delta in the render loop.
Acceptance: player and each NPC are ≤ 2 draw calls; ≥ 6 clips playing and crossfading
without popping; 147 existing tests still pass.

**B. NPC simulation tiers.** Near (≤48 m) full skinned animation, collision and prop
interaction. Mid (48–120 m) schedule position only at 4 Hz, no skinning. Far (>120 m) no
state at all — position is a pure function of `(npcId, worldTime)`. An NPC who is unloaded
must be exactly where their schedule says when the player returns.
Acceptance: a test that walks a NPC out of range and back and asserts the derived position
matches the schedule; visible NPC count unchanged.

**C. Region and settlement layer.** Add a 256 m region lattice above the chunk lattice.
Each region derives from `(worldSeed, rx, rz)`: terrain character, a road-graph node with
links to the 2–4 nearest neighbours, and a settlement plan or `null`. Site settlements on
habitability — fresh water within a threshold, slope below a threshold, above the flood
line, road-connected. Most regions have nothing. A few have a hamlet of 1–3 homes, fewer a
village of 8–20, very few a market town. Build from the existing modular kit plus a seeded
grammar; store the plan (a few hundred bytes), never the meshes.
Acceptance: 6 visually distinct settlements within 400 m of spawn; revisiting a region
after unloading reproduces it byte-identically.

**D. UI/UX overhaul.** The current HUD has six chrome clusters, a **hardcoded `Lv. 1` and
life bar**, a **minimap that is a static SVG unrelated to the world**, a permanent controls
wall, and a pickaxe in the hotbar. Replace with:
- Diegetic prompts: `CSS2DRenderer` + `CSS2DObject` from
  `three/addons/renderers/CSS2DRenderer.js`, parented to the object being interacted with,
  so the prompt sits beside the fire and drifts with the camera. It z-orders by distance
  automatically. Use `THREE.Sprite` + `SpriteMaterial` + `CanvasTexture` for labels that
  must live inside the post chain.
- A real minimap painted from the `TerrainSystem` samplers (`heightAt`, `riverCenterAt`,
  `roadWeightAt`, `biomeAt`) onto a 128² canvas, revealing as the player explores.
- Delete `Lv.`, the life bar, the energy bar and the pickaxe. Replace with place name,
  season and time — a name that fades in on entering a region.
- Collapse to three elements: time/season chip, contextual prompt, menu button.
- Remove `backdrop-filter` entirely (six blurred regions over a changing canvas is the
  most expensive thing in the HUD). Use `rgba(28,22,17,0.62)` plus a hairline border.
- Retire the permanent controls line; show it once on first entry and from the pause menu.
- One `--hud-accent` custom property that shifts amber → cool blue-grey with the sun.
- Remove `:hover { transform: scale(1.05) }` and the hotbar `translateY(-2px)`; honour
  `prefers-reduced-motion`.
Acceptance: ≤ 3 persistent HUD elements; no `backdrop-filter`; no hardcoded level or life;
minimap reflects real coordinates; keyboard focus visible; contrast ≥ 4.5:1.

**E. Interactions.** Zero-fail ambient verbs only: sit, stand, wade, listen, sketch, share
tea, give a gift, light a lantern, sleep, watch the fire. No cooldown, no reward, no
counter. Each is a `CSS2DObject` prompt plus one retargeted clip.
Acceptance: 8 verbs working end to end; no numeric reward anywhere in the code path.

**F. Asset policy.** Go fully procedural. Delete the `glb/` archive and
`AssetRegistry.ts`; replace the 13 GLB prop specs in `InstancedProps.ts` with procedural
pebbles, ferns, clover and grass tufts built from `procedural/geometry.ts`. Add a build
check that fails if `public/` exceeds 4 MB or any single mesh exceeds its class budget.
For motion, the three.ws library has 113 retargetable presets that fit this world exactly —
`walk`, `jog`, `turn`, `stepback`, `av-walk-feminine`, `idle`, `av-idle-breath`,
`av-idle-male`, `av-idle-female`, `av-waiting`, `av-chilling`, `av-leaning-wall`,
`av-listening-music`, `sitloop`, `sitidle`, `standup`, `digging`, `farm-dig-plant`,
`farm-watering`, `farm-plant-tree`, `farm-pick-fruit`, `farm-holding-walk`,
`farm-kneeling-idle`, `wave`, `nod`, `think`, `point`, `shrug`, `pray`, `bow`,
`torch-light`, `falltolanding`. Use `three-ws_list_animations` to confirm names,
`three-ws_apply_animation` to retarget onto your rig, `three-ws_text_to_animation` for
custom idles, and `three-ws_validate_model` / `three-ws_optimize_model` /
`three-ws_inspect_model` to gate any GLB you adopt. Note: the three.ws CC0 props are
realistic Poly Haven scans and its characters are 3–100 MB Mixamo humans — both clash with
a stylized low-poly world. Use three.ws for **motion and validation**, not for props.
Acceptance: `public/` ≤ 4 MB; first frame ≤ 1.5 s; no GLB in the runtime path.

**G. Measurement.** Extend `tools/perf/harness.mjs` to drive movement (hold W for N
seconds, then strafe) so the shadow and culling wins are actually observable. The current
static bench camera cannot see either.
Acceptance: a gameplay-moving profile committed to `track.md`.

### Cut list — delete these outright

`EnergySystem`, `QuestSystem`, `EconomySystem`, `SkillSystem`, `CookingSystem`,
`MiningSystem`, `FarmSystem`, `FishingSystem`, the festival coin grant, the `glb/` archive,
`AssetRegistry.ts`, the HUD level badge and life bar, the "New Journey" label
(`DESIGN.md` bans the word *journey*), and the fake minimap SVG.

### Verification protocol — non-optional

1. `npx vue-tsc --noEmit` — must be clean. `noUnusedLocals` and `noUnusedParameters` are on.
2. `npx vitest run` — all must pass. Update assertions that encode old mesh counts to the
   new invariant; never weaken a test into a no-op.
3. `bun run build` — must succeed.
4. `node tools/perf/harness.mjs --project <dir> --seconds 20` — run **three times** and
   report all three. **Never quote a single sample.** This machine has a wide noise band:
   the same build measured 64.6 fps once and 50.1 / 51.0 / 50.9 on three repeats.
5. Screenshot the menu and gameplay in headless Chromium and look at them. Do not report a
   visual change as done without having seen it.
6. Append a phase entry to `track.md` with the exact commands, the three-run numbers, and
   anything you could not verify.

### Definition of done

Every workstream's acceptance criteria met; verification protocol run and recorded; no
item from the cut list still present; `pro.md` section 8's target frame achieved (≤ 3
persistent HUD elements, no `backdrop-filter`, no hardcoded level or life); and the
three-run frame timing shows no regression versus 50.1 / 51.0 / 50.9.

### Do not

- Do not quote a single frame-time sample.
- Do not add a dependency to make a number look better.
- Do not add a feature that is not in a workstream.
- Do not delete something because it is inconvenient — the cut list is exhaustive.
- Do not report success on inference. If you could not run it, say so.

---

*Written after reading `DESIGN.md`, `gameobjective.md`, `track.md`, `MEMORY.md`, the
`refer/` images, and the source; and after measuring both builds with
`tools/perf/harness.mjs`. Every number above is either quoted from a file or measured, and
the performance figures are three-run medians.*