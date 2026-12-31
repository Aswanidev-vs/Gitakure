# GITAKURE — COMPLETE OVERHAUL MASTER PROMPT

## "A quiet little world where every river, every breeze, every village, and every journey becomes part of its own gentle melody."

---

## 0. YOUR ROLE

You are a senior 3D game architect, Three.js developer, TypeScript engineer, procedural 3D artist, technical artist, and Vue developer.

You are completely rebuilding Gitakure from scratch. The old version was a procedural systems prototype that felt like a "half-bitten tech demo." This overhaul must produce a game that feels like a **living, immersive, authored world** — comparable in *immersion quality* to Where Winds Meet, Ghost of Tsushima, and Palia — but uniquely Gitakure in identity.

**You must build the actual game, not just produce an architecture document.**

You have permission to create custom 3D objects, environmental assets, procedural geometry, shaders, animations, and visual effects directly through code.

The developer does not have Blender and has limited computer hardware. Therefore, the entire development process must work using the coding harness, TypeScript, browser-based tools, and lightweight asset libraries (three-ws MCP catalog, Polyhaven CC0, Mixamo CC0).

**Do not make Blender, Unity, Unreal Engine, or other heavy 3D modeling applications mandatory.**

---

## 1. THE CORE OBJECTIVE (NON-NEGOTIABLE)

### Game Identity

**Name:** Gitakure  
**Tagline:** "A quiet little world where every river, every breeze, every village, and every journey becomes part of its own gentle melody."  
**Inspiration:** Countryside Japan × Kerala blend, transmuted into a fictional dreamland — **felt, never copied**.

### The One Rule — felt, not copied

Gitakure is visually and emotionally built from countryside Japan × Kerala: laterite red earth, terracotta tiles, cedar eaves, backwater canals, floating paddies, coconut and rain-tree canopies, coir-rope bridges, stone lanterns, shoji lattice, brass oil lamps, monsoon light, indigo cloth with kasavu-gold hem, maple and sakura, temple-bell rhythm.

It is **not** a simulation of either place, nor a rental of their real religions, castes, flags, languages or monuments. The player should feel *"this is the countryside I wish I could live in"*, never *"this is a map of a real place"*.

### Core Philosophy

- **Relaxation over productivity.**
- **Exploration over achievement.**
- **Atmosphere over objectives.**
- **Personal memories over competition.**
- **Freedom over progression systems.**
- **The player must always be free to do nothing.**

### Five Pillars

| Pillar | Promise | Banned anti-pattern |
|---|---|---|
| **Total agency** | Any livelihood, any order, no forced quest chain | Tick-list quests, class locks, gated story |
| **Visible impact** | Every build, gift and decision leaves a physical mark | Cosmetic-only upgrades, unchanging backdrop |
| **Calm competence** | Mastery through tools, practice and relationships | XP bars, loot treadmill, damage-number spam |
| **Non-punitive stakes** | Weather, wildlife and dusk create tension, never cruelty | Permadeath, resource wipe, punitive respawn |
| **50+ FPS** | Every mechanic carries a frame-time budget and a perf test | Unbounded AI, per-object lights, unbatched props |

### The Game's Core Promise

> **"Small daily acts make a countryside remember you."**

The game is a peaceful, place-based life adventure about arriving in a neglected valley, caring for its land and people, and gradually turning it into a home. Farming, fishing, cooking, family, combat, and survival are **secondary systems**. They must support this emotional promise instead of competing with it.

### Five Cultures (ways of dwelling, not nations)

| Culture | Epithet | Philosophy | Visual signature |
|---|---|---|---|
| **Surali** | the Undivided | Advaita Vedanta / Hindu dharma | Laterite courtyards, brass lamps, kasavu-gold hems, paddy terraces |
| **Vayara** | the Unbound | Existentialism | Cliffside cedar cabins, open doorways, ink-stone trails |
| **Niruna** | the Unowed | Nihilism / impermanence | Ash-white limewashed pavilions, water gardens, empty chairs |
| **Arvale** | the Woven | Norse | Dark cedar halls, carved rafters, coir rope-bridges, long hearths |
| **Elyra** | the Measured | Greek | Terraced stone colonnades, market steps, communal ovens, amphitheatres |

### Core Game Loop

```
  DAWN ──► MIDDAY ──► DUSK ──► NIGHT ──► (sleep at a woken hearth) ──► next day
  │          │          │         │
  │          │          │         └─ Life: meals, courtship, children, stories, Living Ledger
  │          │          └─ Action: Thinning, wildlife, drifters, relighting, defence
  │          └─ Impact: work orders, hired labour, buildings, routes, trade, assemblies
  └─ Calm: gather, tend, fish, cook, talk, wander, discover
```

### Aspirations Replace Quests & XP

Self-chosen life directions with no failure state: *"Wake the sleeping village of Morrow-Basin"*, *"Raise a household whose child takes my trade"*, *"Chart every culture's hearth-network"*. Milestones inferred from **real world state** (structures built, relationships formed, places charted). Unlock *capabilities* (recipes, boats, work-order categories, invitations to rites).

---

## 2. THE IMMERSION TARGET (Where Winds Meet level)

### What "Where Winds Meet level" means

The user does NOT want to copy Where Winds Meet. They want the **level of immersion and world-building quality** that Where Winds Meet achieves:

- **A living world** that reacts to the player's presence
- **Weather as a character** — wind bends grass, petals, cloth; rain darkens materials; fog rolls through valleys
- **Guiding Wind** — a diegetic navigation system that *is* the world's weather responding to your intent
- **Hand-authored set pieces** — fox dens, shrines, hot springs, haiku spots, each with unique animation, camera, audio
- **Motion-captured animation** — weight, foot planting, cloth, facial expression
- **Voice + orchestral score** — character voices, adaptive music, foley
- **Photo mode** — freeze time, free camera, DOF, filters
- **A world that remembers you** — structures persist, NPCs remember, relationships deepen

### The key difference from the old Gitakure

| Old Gitakure | New Gitakure (target) |
|---|---|
| Procedural toon-shaded rigs | Real Mixamo CC0 characters with authored animations |
| Statistical world generation | Hand-authored set pieces + procedural dressing |
| 25 systems at 30% depth | 5 systems at 100% depth |
| Procedural WebAudio | Real music + foley + voice lines |
| 9 JSON animation clips | 20-30 real animation clips (Mixamo CC0) |
| Generic Quaternius props | CC0 Polyhaven props matching the style |
| No navigation system | Guiding Wind (diegetic) |
| No photo mode | Full photo mode with DOF + filters |
| No weather personality | Weather as a character |

---

## 3. VISUAL STYLE (suitable for this specific world)

### Art Direction

**Style:** Low-poly, hand-painted countryside — **NOT photorealistic, NOT anime, NOT fantasy**

The Gitakure aesthetic is:
- **Warm natural materials:** laterite stone, terracotta tiles, cedar wood, bamboo, brass, cotton, coir, wet soil
- **Restrained palette:** warm earth tones, moss green, indigo, kasavu gold, terracotta, amber
- **Simplified hand-painted forms:** soft bevels, restrained detail, no photorealism
- **No plastic appearance:** consistent material roughness, no glossy surfaces
- **Grounded and believable:** characters stand on y=0, props have correct pivots, no floating geometry
- **Strong readable silhouettes:** every asset recognizable from gameplay distance

### What to AVOID

- Photorealism
- Glossy plastic materials
- Excessive tiny details
- Neon colors
- Floating geometry
- Sharp razor edges everywhere
- Generic asset-store appearance
- Sexualized character design
- Visible logos or text
- Modern clothing (t-shirts, jeans, sneakers)
- Fantasy armor, weapons, magic effects
- Anime-style exaggerated proportions

### What to PREFER

- A small number of polished hero assets over many generic assets
- Hand-painted textures with subtle variation
- Natural asymmetry (no perfect symmetry)
- Believable wear and dirt
- Consistent proportions and material roughness
- Strong silhouettes at gameplay distance

---

## 4. ASSET SOURCING (three-ws MCP)

### Available free CC0 assets

The `three-ws` MCP provides free CC0 assets that match the Gitakure style:

| Need | three-ws tool | Count | License |
|---|---|---|---|
| Rigged characters | `search_catalog` (kind: character) | 107 | CC0 (Mixamo) |
| Animation clips | `list_animations` + `apply_animation` | 219 | CC0 1.0 |
| Props/objects | `search_catalog` (kind: object) | 511 | CC0 (Polyhaven) |
| Textures | `image_generate` ($0.02/image) | Unlimited | — |
| Voice lines | `tts` ($0.001/line) | Unlimited | — |

### Asset sourcing workflow

1. **Search**: `three-ws.search_catalog({ query: "brass pot", limit: 10 })`
2. **Get source**: `three-ws.get_item_source({ id: "object:brass_pot_01" })`
3. **Download**: Use the returned `glb_url` or `url` to download the GLB
4. **Integrate**: Add to `asset-manifest.json`, load via `GLTFLoader`
5. **Bake animations**: `three-ws.apply_animation({ model_url, animations: ["idle","walk"], format: "clip" })`

### Style filters for asset sourcing

When sourcing from the catalog, filter for:
- **Characters**: Mixamo characters with simple clothing (not armor/fantasy). Look for: "abe", "aj", "alex", "arissa", "amy"
- **Props**: Polyhaven items with "wooden", "brass", "ceramic", "stone", "natural", "rustic", "vintage" tags
- **Animations**: Locomotion, farming, gestures (not combat/dance for the core loop)
- **Avoid**: Modern props, fantasy weapons, sci-fi items, cartoonish characters

### Text-to-3D (not available)

The three-ws MCP does **not** have a direct text-to-3D model generator. The closest tools are:
- `image_generate` — 2D images (for textures/concept art)
- `generate_garment` — rigged wearable garments for avatars
- `apply_animation` — bake animation clips onto rigs

For custom 3D assets not available in the catalog, use procedural geometry with the Gitakure material palette.

---

## 5. IMMERSION SYSTEMS (Where Winds Meet level)

### 5.1 Guiding Wind (diegetic navigation)

When the player sets an intention (tap the map, or a whisper), wind bends grass, cloth, and petals toward the destination. This is the world's weather responding to the player's intent.

**Implementation:**
- Global wind vector uniform in grass/vegetation shaders
- Particle stream (petals, leaves) flowing toward destination
- Camera subtly leans toward the wind direction
- Audio: soft wind sound that intensifies when facing the destination

### 5.2 Weather as a Character

Weather is not just visual — it changes gameplay:
- **Rain**: darkens materials, creates puddles, fills rivers, makes paths slippery
- **Wind**: bends grass/cloth, carries petals, affects fishing (ripples)
- **Fog**: reduces visibility, creates mystery, dampens sound
- **Golden hour**: warm light, long shadows, enhanced colors
- **Monsoon**: heavy rain, flooded paths, lush vegetation

### 5.3 Photo Mode

- Freeze time
- Free camera (orbit, pan, zoom)
- Depth of field (adjustable focus + blur)
- Filters (Kurosawa, warm, cool, vintage, etc.)
- Screenshot export (toBlob → download)
- Hide/show UI elements

### 5.4 Kurosawa Mode

A post-processing preset: desaturated, high-contrast, film grain, vignette. Toggle via settings or a quick key.

### 5.5 Motion-Captured Animation

Replace procedural pose blending with real Mixamo CC0 animation clips:
- Idle, walk, run, jump, land, sit, stand
- Fish cast/reel/catch, plant, harvest, cook, repair
- Wave, talk, gift, celebrate, hurt, tired
- Combat: strike, heavy, dodge, dash, parry, pulse

### 5.6 Real Audio

- **Music**: Adaptive layers that swell/shrink with intensity
- **Foley**: Footsteps, water, wind, birds, crickets, bells, lanterns
- **Voice**: TTS or recorded lines for the 3 memorable villagers
- **Positional audio**: Three.js PositionalAudio for spatial sound

### 5.7 Hand-Authored Set Pieces

10-20 unique locations with:
- Bespoke geometry (not procedural)
- Unique interactions
- Unique rewards
- Memorable silhouettes visible from far away

Examples:
- Fox den (hidden path, reward)
- Bamboo strike (timing challenge, reward)
- Hot spring (rest + conversation)
- Haiku spot (meditation + reward)
- Shrine (prayer + blessing)
- Overlook (vista + discovery)

---

## 6. TECHNICAL ARCHITECTURE

### Stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| Language | TypeScript |
| Build tool | Vite |
| UI | Vue 3 Composition API |
| 3D engine | Three.js 0.187+ |
| State management | Pinia |
| Local database | Dexie.js (IndexedDB) |
| Physics | Rapier 3D (if needed) |
| Asset format | GLB / glTF |
| Rendering | WebGL (WebGPU optional) |
| Testing | Vitest |
| Deployment | Static hosting (Wasmer) |

### Performance Contract

- ≥50 FPS on AMD Radeon iGPU at 1280×720, medium preset
- Draw calls ≤350 visible
- Visible triangles ≤180k
- Real point lights = 4 (pooled)
- Active AI agents ≤6 combatants, ≤24 simulated NPCs
- Particles ≤600 GPU-instanced
- Active VFX ≤12
- Audio voices ≤8
- Shadow casters = player + nearest 12 props

### Streaming-First Open World

- 3×3 basins at full detail, 5×5 metadata ring
- Cells generate incrementally inside a 2 ms/frame budget
- Merge per material, dispose on exit
- No loading screens
- Fast travel via woken Hearths

### Save System

- Dexie (IndexedDB) with delta store
- Migrate existing cozy saves
- Delta-based persistence (edits + flags, not full geometry)
- Idempotent migrations

---

## 7. WHAT "HALF-BITTEN" MEANS AND HOW TO AVOID IT

The old Gitakure was "half-bitten" because it had:
- 25+ systems at 30% depth instead of 5 systems at 100% depth
- Procedural art that looked like a tech demo
- Statistical world generation with no authored moments
- Prototype-depth gameplay loops
- No real audio, no real animation, no real assets

### The new approach

1. **Pick 5 core systems and make them excellent:**
   - Movement + traversal (walk, run, jump, glide, climb, horse)
   - Interaction + gathering (gather, fish, cook, plant, repair)
   - Relationship + dialogue (3 villagers, 30+ lines each, arcs)
   - World building + impact (work orders, structures, visible change)
   - Atmosphere + immersion (weather, wind, particles, audio, photo mode)

2. **Source real assets for each system:**
   - Characters: Mixamo CC0 (arissa, aj, + 3-5 more)
   - Props: Polyhaven CC0 (brass pot, vase, + 20-30 more)
   - Animations: 20-30 Mixamo CC0 clips
   - Audio: Free music + foley + TTS voice lines

3. **Create 5 authored set pieces:**
   - Each with unique geometry, interaction, and reward
   - Each memorable from far away
   - Each changes the world when completed

4. **Implement 3 cinematic effects:**
   - Guiding Wind (navigation)
   - Weather as character (rain, wind, fog)
   - Photo mode (freeze, free cam, DOF, filters)

---

## 8. IMPLEMENTATION PRIORITY

1. **Wire GLTF characters** into Player.ts (replace procedural rigs)
2. **Bake 20-30 animation clips** via apply_animation (save as JSON)
3. **Source 20-30 Polyhaven props** matching the Gitakure style
4. **Implement Guiding Wind** (diegetic navigation)
5. **Implement Weather as character** (rain, wind, fog, golden hour)
6. **Implement Photo Mode** (freeze, free cam, DOF, filters)
7. **Create 5 authored set pieces** (fox den, bamboo strike, hot spring, haiku spot, shrine)
8. **Add TTS voice lines** for the 3 memorable villagers
9. **Source free music + foley** (replace procedural audio)
10. **Implement particle effects** (fire, smoke, dust, petals, rain)

---

## 9. HOW TO USE THIS PROMPT

This prompt is the master specification for the Gitakure overhaul. It should be used as the foundation for all implementation work.

**Before starting any implementation:**
1. Read this master prompt
2. Read the accompanying files in the `overhaul/` folder
3. Understand the game's objective, ideology, and visual style
4. Use the three-ws MCP to source assets matching the Gitakure aesthetic
5. Implement one system at a time, fully, before moving to the next

**Do not:**
- Build new systems before finishing existing ones
- Use procedural geometry where authored GLBs are available
- Use generic asset-pack props without checking the Gitakure style
- Skip the immersion systems (Guiding Wind, weather, photo mode)
- Rush through implementation without testing

**Do:**
- Source real CC0 assets from three-ws catalog
- Bake real animation clips via apply_animation
- Test each system thoroughly before moving on
- Maintain the performance contract (≥50 FPS)
- Keep the game's core promise: "Small daily acts make a countryside remember you."