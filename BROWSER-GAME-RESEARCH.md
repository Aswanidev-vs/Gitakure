# Browser Game Deep Research — Gitakure (Virtual Dream Life)

**Scope:** How to build a browser game around the Gitakure idea, and the specific issues/risks in this codebase. Sources: Three.js official docs via Context7, threejsresources.com guides (r181–r186, verified), project code, and prior perf measurements (Radeon iGPU, 1280×720).

---

## 1. What a browser game actually is

A browser game is a web page that holds a 60 fps (or 50+) loop, renders with WebGL/WebGPU, and persists state to IndexedDB. It is **not** a desktop app: no install, no app store, no guaranteed GPU, no guaranteed memory, and the tab can be backgrounded, reloaded, or killed at any time. Three.js is a **rendering library, not a game engine** — it has no game loop, no physics, no editor, no asset pipeline. Gitakure already assembles its own stack (Vue/Pinia/Dexie + Three.js + custom GameLoop + GameplayRuntime + GameDirector), which is the right default for a project of this size.

The browser is also the distribution: a URL is the install. That is the whole point of the "Virtual Dream Life" pitch — a player clicks a link and is in the valley in seconds.

---

## 2. The frame budget (the hard constraint)

Target: **≥50 FPS = ≤20 ms/frame**, ideally 16.7 ms (60 fps). Measured baseline on the target Radeon iGPU:

| Metric | Value |
| --- | --- |
| Static mean | 72.50 fps (13.8 ms) |
| Moving mean | 65.49 fps (15.3 ms) |
| p90 static/moving | 16.7 / 16.8 ms |
| Frames >33.3 ms moving | 0.0% |
| Frames >100 ms | 0 |

A frame has **two budgets**: CPU prepares draw calls, runs game logic, updates matrices; GPU shades pixels. Fixing the wrong side wastes a day. Use `renderer.info` (calls, triangles, geometries, textures, programs), a stats panel, and Spector.js (WebGL only) to tell which. Halving the pixel ratio is the quick GPU test.

Gitakure's measured budgets (from `Game.ts` / `WorldManager`):
- Gameplay sim ≤2.5 ms/frame (fixed-tick slice, round-robin NPC updates)
- Draw calls ≤350 visible
- Visible triangles ≤180 k
- Real point lights = 4 (pooled via `PointLightPool`)
- Active AI agents ≤6 combatants, ≤24 simulated NPCs in ring
- Particles ≤600 GPU-instanced
- Active VFX ≤12
- Audio voices ≤8
- Shadow casters = player + nearest 12 props

**Rule:** every new mechanic ships with a `bun run perf` measurement (static + moving) and green typecheck/test/build.

---

## 3. Common browser-game issues (and how Gitakure handles them)

### 3.1 Memory leaks and disposal
Removing a mesh from the scene does **not** free GPU memory. Geometry, material and texture each need `dispose()`. Textures are *not* freed when their material is. React/Vue unmounting does not dispose objects you created with `new`. Single-page apps that swap views leak until the tab is killed.

**Gitakure status:** `WorldManager.dispose`, `BasinSystem.dispose`, `ThreatVisuals.dispose`, `ConstructionVisuals.dispose`, `TutorialMarker.dispose`, `SurgeFx.dispose` all traverse and dispose. `mergeGroupByCell` disposes source geometry after merging. **Risk:** `variantMaterial` caches twins by base UUID — if a base material is disposed, the twin dangles. Mitigation: never dispose shared `MAT` entries; only dispose per-landmark unique geometry. **Action:** add a `renderer.info.memory` assertion in perf harness (geometries/textures return to baseline after a 10-cycle open/close).

### 3.2 GC pauses and per-frame allocation
`new Vector3()` every frame creates garbage that pauses the main thread. Matrix updates on static objects should set `matrixAutoUpdate = false`.

**Gitakure status:** `npcBlockers` reused array, `CellBucket` reuse, `mergeGroupByCell` clones before baking. **Risk:** `BasinSystem.update` allocates `BasinInfo` and `new Rng` on basin cell change (acceptable, rare). `updateSurvival` previously allocated hearth arrays each frame — fixed via `nearestHearth()`/`litHearthCount()`. **Action:** audit hot paths with Chrome DevTools Performance; flag any `new` in `update()`.

### 3.3 WebGL context loss
The browser can lose the context (GPU reset, too many contexts, memory pressure). Three.js fires `webglcontextlost` / `webglcontextrestored`. Without handling, the game silently renders black.

**Gitakure status:** **Not handled.** `Renderer.ts` does not listen for context loss. **Action:** add listeners in `Renderer.ts`: on lost, stop the loop and show "Restoring…" overlay; on restored, rebuild textures/shaders (re-call `compileAsync`).

### 3.4 Mobile constraints
Mobile crashes come from **memory, not frame rate**. iOS Safari kills tabs at ~200–400 MB. Device pixel ratio of 3 = 9× pixels. Touch input, no hover, no right-click. Audio autoplay policy.

**Gitakure status:** `ResolutionScaler` caps pixel ratio; `DEFAULT_SETTINGS.graphics.pixelRatioCap = 1.5`; touch controls exist (`TouchControls.vue`, `virtualStick.ts`). **Risk:** textures 1024 px ground / 512 px surface × many materials → memory; no KTX2 compression. **Action:** add KTX2/Basis Universal for textures (quarter–eighth memory); cap DPR at 1.5 on mobile; test on iOS Safari specifically.

### 3.5 Audio autoplay
Browsers block audio until a user gesture. `AudioSystem` must be created/resumed on first click.

**Gitakure status:** `AudioSystem` constructed in constructor with settings; `playMotifNote` guards `if (!this.ctx) return`. **Risk:** if `ctx` is never resumed after a gesture, all audio is silent. **Action:** call `audioContext.resume()` on first pointerdown/keydown (already partially via `onFirstGesture`).

### 3.6 IndexedDB limits and migration
IndexedDB has per-origin quotas (often 50% of disk, but iOS Safari caps ~1 GB and can evict under pressure). Schema migrations must be idempotent and never wipe data.

**Gitakure status:** Dexie v1→v2→v3 migrations; v2 drops retired fields; v3 adds `deltas` table (additive). `migrateLegacySaves` is idempotent. **Risk:** storing full terrain per basin would explode; the delta approach is correct. **Action:** keep deltas tiny (edits + flags only), never store full geometry; add quota check before large writes.

### 3.7 Bundle size and first load
A 793 kB main bundle (252 kB gzip) is acceptable but large for a cold mobile load. Shader compilation stalls on first appearance of a material.

**Gitakure status:** `renderer.compileAsync` behind loading screen. **Risk:** new materials (culture accents, threat silhouettes) compile on first spawn → hitch. **Action:** pre-compile all materials at boot (already via `compileAsync` on the whole scene); ensure `ThreatVisuals` and `ConstructionVisuals` meshes are in the scene during compile (they are, added in constructor).

### 3.8 Tab visibility and render-on-demand
`requestAnimationFrame` slows in background tabs but still burns battery. Off-screen canvases waste GPU.

**Gitakure status:** `onVisibilityChange` stops the loop and saves. **Good.** But `IntersectionObserver` for off-screen canvas not implemented (less relevant for full-screen game). **Action:** keep as-is.

### 3.9 Determinism and frame independence
Physics/game logic must use fixed timestep, not frame delta, or behaviour varies by refresh rate.

**Gitakure status:** `GameLoop` uses fixed 1/60 step with accumulator and max catch-up ticks. `MovementSystem`, `CombatAI`, `SurvivalSystem` all use `dt`. **Good.**

### 3.10 Accessibility
Keyboard navigation, focus management, screen-reader labels, reduced motion, colour contrast, colour-blind safety.

**Gitakure status:** `useDialogFocus`, reduced-motion propagation, WCAG contrast tokens, `aria-label` on HUD elements, `aria-hidden` on decorative. **Risk:** colour-only state (health bar red) — mitigated by text values. **Action:** add `prefers-reduced-motion` media query check at boot (already via settings toggle).

---

## 4. Architecture: what Gitakure does right

| Decision | Why it's right |
| --- | --- |
| Three.js + Vue/Pinia/Dexie (not a full engine) | Direct control, small dependency list, the team owns the loop |
| `mergeGroupByCell` per material | Collapses 600+ draws to one per shared material |
| `PointLightPool` (4 real lights) | Constant shader light count, ~7 ms → ~0 on iGPU |
| `InstancedMesh` for repeated props | One draw call per prototype |
| `mergeRigMeshes` vertex-coloured toon | 92 → 11 meshes for the player |
| Medium default + legacy migration | Coherent preset without overriding intentional low |
| Water reflection high-only | Avoids 3× frame time on medium/low |
| Delta store (edits, not full terrain) | Infinite world with tiny saves |
| Fixed 1/60 timestep | Deterministic across refresh rates |
| `ResolutionScaler` (1.0 → 0.7) | Adaptive quality before effect drops |
| Pure-TS gameplay modules | Testable without WebGL, fast unit tests |

---

## 5. Specific issues in Gitakure (ranked by impact)

### P0 — Must fix before shipping

1. **WebGL context loss not handled.** A GPU reset on a long session renders black with no recovery. Add listeners in `Renderer.ts`.

2. **No KTX2 texture compression.** 1024 px ground + 512 px surface maps × many materials → ~50–100 MB GPU memory on mobile. Convert with `KTX2Loader` + Basis Universal (quarter–eighth memory).

3. **Memory leak verification absent.** No automated check that `renderer.info.memory` returns to baseline after open/close cycles. Add to perf harness or a vitest integration test.

4. **Tutorial conditions were broken** (fixed in this pass: gatheredReed/talkedToday now map to real verbs). But `gatheredReed` still counts `inventory.count('reed')` which is always 0 — only wood gathering produces 'wood'. The fallback to `dayLog.harvested` covers it, but the inventory path is dead. **Action:** remove the dead `inventory.count('reed')` / `'bamboo'` terms or implement actual reed/bamboo gathering.

5. **Combat hit resolution is one-sided.** `CombatSystem.light()` calls `resolveStrike` against threats, but `CombatAI.update` calls `onPlayerHit` only when a telegraph finishes in range. The player's strike does not stagger the threat unless `resolveStrike` sets `t.stagger()`. Let's verify: `CombatSystem.resolveStrike` sets `rec.mercyPromptOpen` and `t.staggered` but does it call `t.stagger()`? Need audit. **Action:** ensure a successful strike calls `threat.stagger(0.4)` and triggers hit-stop + FX.

6. **No real death/wake-at-hearth loop tested.** `onThreatHit` clamps health to 1 then `stats.sleep()` if ≤12. The `stats.sleep()` restores health but the player stays in place. **Action:** teleport to nearest lit hearth on wake, matching the "soft reset" design.

### P1 — Should fix

7. **Threats spawn too far and too rarely** (fixed: 10 m / 6 s). But `threatBudget` is `Math.round(intensity * 6)` and intensity during daytime is ~0.25 → budget 1–2. At night (intensity 0.8) budget 5. Good. But `spawnPulse` requires `intensity > 0.35`, so no daytime spawns. Consider lowering to 0.2 for a first-encounter rooter during the tutorial (already spawning a rooter manually in `updateScenario`).

8. **Work order completion still takes real minutes.** 0.25–0.75 days at default time speed (1 day = ~? minutes). Check `TimeSystem` rate. If 1 day = 10 real minutes, 0.25 days = 2.5 min. **Action:** verify and tune so a first structure completes in ~30–60 s of active play.

9. **No KTX2 textures.** Convert `textures.ts` canvas output to KTX2 at build time, or use `KTX2Loader` for any GLB textures.

10. **`variantMaterial` caches by base UUID** — if base material is disposed, twin dangles. Document that shared `MAT` entries must never be disposed.

11. **No Web Worker for heavy generation.** `WildernessSystem` builds chunks on the main thread within a 6 ms budget. For a 400 m traverse, this is fine. But `BasinSystem` merge (stage 1) can spike. **Action:** monitor; if spikes exceed 8 ms, move chunk generation to a worker.

12. **Audio context resume.** Verify `audioContext.resume()` is called on first gesture. If not, all audio is silent.

### P2 — Nice to have

13. **Post-processing on WebGPU.** The guide mentions WebGPURenderer + TSL. Gitakure uses WebGL. Not urgent, but WebGPU would reduce CPU draw-call overhead. Migration is a 6-month project.

14. **Render on demand.** For the menu vista (static scene), render only on change. Currently `loop.onRender` runs every frame. Minor battery win.

15. **`THREE.Timer` with `connect(document)`.** Replace `THREE.Clock` (deprecated r183) for hidden-tab time handling. Gitakure uses `TimeSystem` with its own clock, not `THREE.Clock`, so this is N/A. But `elapsedTime` in `Game.ts` uses `performance.now()` deltas — hidden-tab time still accumulates. **Action:** pause `elapsedTime` when `document.hidden`.

16. **Mobile touch feel.** `TouchControls.vue` exists but combat keys (R/X/C/Z) have no touch equivalents. **Action:** add on-screen combat buttons for touch.

17. **Colour-blind safety.** Threat telegraph rings use red (danger) and gold (mercy). Red/green colourblind players may not distinguish. **Action:** add shape differentiation (ring vs. dashed ring) in addition to colour.

---

## 6. Specific "feel like a game" gaps remaining

| Gap | Why it matters | Fix |
| --- | --- | --- |
| **No visible damage numbers** | Player can't tell how much they hit for | Add floating text FX (pooled, ≤6) |
| **No camera shake on hit** | Combat feels weightless | Add `cameraPunch(amount)` decaying offset in `Game.render` |
| **No hit-stop on player hit** | Getting hit doesn't register | Freeze loop for 80 ms on `onThreatHit` (already have `hitStopTimer`) |
| **No threat death/calm animation** | Threats just disappear | Add a "dissolve into motes" animation (scale down + fade) |
| **No mercy prompt UI** | Player doesn't know they can spare a staggered threat | Show "Press Z to calm" prompt when `mercyOpen` |
| **Work orders invisible until placed** | Player doesn't know B opens the board | Add a visible board mesh near campfire (already has interactable) + floating label |
| **No clear win condition** | Player doesn't know what they're working toward | Add a "Wake 3 hearths" aspiration as the first milestone, shown prominently |
| **Audio is sparse** | World feels empty | Add ambient music layer (AudioSystem motif), threat growls, lantern flicker sound |
| **No reward on surge victory** | Defeating the boss feels hollow | Spawn a burst of FX + Lumen shells + unlock a new basin route + toast |
| **Tutorial steps can stall** | Player gets stuck if they don't perform the verb | Auto-advance with a stronger hint after 45 s; offer Skip |

---

## 7. Recommended next steps (priority order)

1. **Fix P0 items 1, 4, 5, 6** (context loss, dead gather terms, combat hit resolution, death/wake loop) — 1–2 days.
2. **Add KTX2 texture compression** (P0 item 2) — 1 day.
3. **Add memory leak verification** to perf harness (P0 item 3) — half day.
4. **Implement hit feedback** (camera punch, hit-stop on player hit, damage numbers, mercy prompt UI) — 2 days.
5. **Tune work order timing** (verify TimeSystem rate, target 30–60 s per structure) — half day.
6. **Add threat calm animation + FX burst on surge victory** — 1 day.
7. **Add mobile combat buttons + colour-blind shape differentiation** — 1 day.
8. **Pre-compile all materials + pause elapsedTime when hidden** — half day.
9. **Add floating "Gather wood" / "Rest at hearth" labels** (already have interactables) — verify they show.
10. **Playtest the 3-minute loop** with a real user, measure where they stall.

---

## 8. Key references

- **Three.js performance:** instancing, batching, merging, LOD, frustum culling, texture memory, pixel ratio, disposal, CPU per-frame allocation, shader precompile.
- **Memory:** `geometry.dispose()`, `material.dispose()`, `texture.dispose()` (textures NOT freed by material dispose), `renderTarget.dispose()`, shared resource lifetime, `renderer.info.memory` leak detection, `renderer.dispose()` on teardown.
- **Hidden tabs:** `visibilitychange` → `setAnimationLoop(null)`, `THREE.Timer.connect(document)`, `IntersectionObserver` for off-screen.
- **Render on demand:** `requestAnimationFrame` with a pending flag, `controls 'change'` event, R3F `frameloop="demand"`.
- **Animation:** `AnimationMixer` for imported clips, GSAP for property tweens, `THREE.Timer` replaces `THREE.Clock` (r183).
- **Physics:** Rapier (WASM, default), cannon-es (JS, simple), Ammo.js/Jolt (heavy). Fixed timestep, simple colliders, trimesh for static, convex hull for dynamic.
- **Engines:** Three.js is not an engine. Rogue Engine (editor), Hology (code-first), Needle (Unity/Blender export). Most production games assemble their own stack.
- **Mobile:** memory is the killer, not frame rate. Cap DPR at 2 (or 1.5 on phones). KTX2 for textures. Touch input. Audio autoplay.

---

## 9. Bottom line

Gitakure's **architecture is sound**: merged cells, instanced props, pooled lights, vertex-coloured rigs, delta saves, fixed timestep, adaptive resolution. The 50+ FPS target is met (72.5/65.5 fps). The remaining gap to "feels like a game" is **feedback and stakes**: hit reactions, camera punch, damage numbers, visible construction progress, a clear win condition, and a 3-minute loop that never stalls. The fixes are small and surgical — mostly in `Game.ts` (hit response, camera punch, spawn tuning) and `Renderer.ts` (context loss) — and can be done in 3–5 days of focused work. No engine migration needed.
