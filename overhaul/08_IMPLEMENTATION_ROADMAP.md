# GITAKURE — Implementation Roadmap

## Phase 1: Foundation (Weeks 1-2)

### 1.1 Wire GLTF Characters
- [ ] Load arissa.glb + aj.glb via GltfCharacterLoader
- [ ] Replace procedural buildFemaleCharacter/buildMaleCharacter with GLTF
- [ ] Use embedded animation for idle
- [ ] Test: character renders correctly, feet on ground, correct scale

### 1.2 Bake Animation Clips
- [ ] Use apply_animation to bake: idle, walk, run, wave, celebrate, dodge, jump, nod, bow, shrug
- [ ] Save as JSON in public/assets/animations/
- [ ] Wire into clipLoader.ts
- [ ] Test: animations play correctly, no foot sliding

### 1.3 Source Polyhaven Props
- [ ] Search catalog for: brass pot, ceramic vase, lantern, bench, basket, rope, barrel, crate
- [ ] Download 20-30 props matching Gitakure style
- [ ] Add to asset-manifest.json
- [ ] Replace procedural props in VillageGenerator
- [ ] Test: props render correctly, collision works

### 1.4 Wire GLTF into Player.ts
- [ ] Replace procedural rig with GLTF character
- [ ] Use baked clips for all animation states
- [ ] Remove procedural animation system (or keep as fallback)
- [ ] Test: all animation states work, no regressions

---

## Phase 2: Immersion (Weeks 3-4)

### 2.1 Guiding Wind
- [ ] Global wind vector uniform in grass/vegetation shaders
- [ ] Particle stream (petals, leaves) flowing toward destination
- [ ] Camera subtly leans toward wind direction
- [ ] Audio: soft wind sound
- [ ] Test: wind visibly guides player to destination

### 2.2 Weather as Character
- [ ] Rain: darkened materials, puddles, wet ground
- [ ] Wind: bent grass/cloth, drifting petals
- [ ] Fog: reduced visibility, muted colors
- [ ] Golden hour: warm amber light, long shadows
- [ ] Audio: rain, wind, bird silence
- [ ] Test: weather changes gameplay (movement, fishing, visibility)

### 2.3 Photo Mode
- [ ] Freeze time
- [ ] Free camera (orbit, pan, zoom)
- [ ] Depth of field (adjustable focus + blur)
- [ ] Filters (Kurosawa, warm, cool, vintage)
- [ ] Hide/show UI
- [ ] Screenshot export
- [ ] Test: photo mode works, screenshots download

### 2.4 Kurosawa Mode
- [ ] Color grading (desaturated, high contrast)
- [ ] Film grain (animated noise)
- [ ] Vignette (darkened edges)
- [ ] Toggle via settings or key
- [ ] Test: Kurosawa mode looks cinematic

---

## Phase 3: Content (Weeks 5-6)

### 3.1 Authored Set Pieces (5 minimum)
- [ ] Fox Den (hidden path, reward)
- [ ] Bamboo Strike (timing challenge, reward)
- [ ] Hot Spring (rest + conversation, reward)
- [ ] Haiku Spot (meditation + reward, vista)
- [ ] Shrine (prayer + blessing, culture-specific)
- [ ] Each with bespoke geometry, unique interaction, unique reward
- [ ] Test: each set piece is memorable and rewarding

### 3.2 Memorable Villagers (3 minimum)
- [ ] 3 villagers with 30+ lines each
- [ ] Multi-day arcs
- [ ] Visible home transformation when helped
- [ ] Different voices (pitch, accent, personality)
- [ ] Test: villagers feel like real characters

### 3.3 TTS Voice Lines
- [ ] Top up credits ($0.001/line)
- [ ] Generate voice lines for 3 villagers
- [ ] Wire into dialogue system
- [ ] Test: voice lines play correctly

### 3.4 Free Music + Foley
- [ ] Source free music (freesound.org, incompetech.com)
- [ ] Add positional audio (Three.js PositionalAudio)
- [ ] Footsteps, water, wind, birds, crickets, bells
- [ ] Test: audio enhances the experience

---

## Phase 4: Polish (Weeks 7-8)

### 4.1 Particle Effects
- [ ] Fire (campfire, torch)
- [ ] Smoke (soft, slowly turning)
- [ ] Dust (footsteps, wind)
- [ ] Petals (sakura, maple)
- [ ] Rain (drops, splashes)
- [ ] Sparks (embers, fire)

### 4.2 KTX2 Texture Compression
- [ ] Convert textures to KTX2 at build time
- [ ] Use KTX2Loader for GLB textures
- [ ] Test: memory usage reduced

### 4.3 Memory Leak Verification
- [ ] Add renderer.info.memory assertion in perf harness
- [ ] Verify geometries/textures return to baseline after open/close
- [ ] Test: no memory leaks

### 4.4 Mobile Touch
- [ ] Touch combat buttons (strike, parry, pulse)
- [ ] Colour-blind shape differentiation
- [ ] Test: playable on mobile

### 4.5 Performance Verification
- [ ] Run perf harness (static + moving)
- [ ] Verify ≥50 FPS on Radeon iGPU
- [ ] Test: no regressions

---

## Phase 5: Ship (Week 9)

### 5.1 Final Verification
- [ ] Typecheck clean
- [ ] All tests pass
- [ ] Build succeeds
- [ ] Browser smoke test (0 console errors)
- [ ] Perf harness (≥50 FPS)
- [ ] Push to remote

### 5.2 Documentation
- [ ] Update README.md
- [ ] Update game-guide.md
- [ ] Document all systems
- [ ] Document asset pipeline

### 5.3 Deployment
- [ ] Deploy to Wasmer
- [ ] Test on multiple browsers
- [ ] Test on mobile
- [ ] Final smoke test

---

## Success Criteria

The overhaul is complete when:

1. **A player can play for 30 minutes without getting bored**
2. **The world feels alive** (reacts to player)
3. **There are memorable moments** (set pieces)
4. **The audio enhances the experience**
5. **The animations feel weighty and intentional**
6. **The player can express themselves** (photo mode, aspirations)
7. **Performance is ≥50 FPS** on target hardware
8. **All tests pass** and build succeeds
9. **No console errors** in browser smoke test
10. **The game feels like a real game**, not a tech demo

### The test for "feels like a game"

If a player says *"this feels like a real game"* after 5 minutes, the overhaul succeeded. If they say *"this is a tech demo"*, it failed. The difference is **content depth** — real assets, real animations, real audio, real set pieces, real characters. Not more systems. Not more code. **More craft.**