# GITAKURE — World Building and Immersion Systems

## The Immersion Target

The target is **Where Winds Meet / Ghost of Tsushima level of immersion** without copying either game. This means:

- A **living world** that reacts to the player's presence
- **Weather as a character** — wind bends grass, petals, cloth; rain darkens materials; fog rolls through valleys
- **Guiding Wind** — a diegetic navigation system that *is* the world's weather responding to your intent
- **Hand-authored set pieces** — unique locations with bespoke geometry, unique interactions, unique rewards
- **Motion-captured animation** — weight, foot planting, cloth, facial expression
- **Voice + orchestral score** — character voices, adaptive music, foley
- **Photo mode** — freeze time, free camera, DOF, filters
- **A world that remembers you** — structures persist, NPCs remember, relationships deepen

---

## 1. Guiding Wind (diegetic navigation)

When the player sets an intention (tap the map, or a whisper), wind bends grass, cloth, and petals toward the destination. This is the world's weather responding to the player's intent.

### Implementation
- Global wind vector uniform in grass/vegetation shaders
- Particle stream (petals, leaves) flowing toward destination
- Camera subtly leans toward the wind direction
- Audio: soft wind sound that intensifies when facing the destination
- Visual: grass blades, cloth, hair, and petals all lean toward the target

### Why it matters
This single feature is 30% of Ghost of Tsushima's identity. It makes navigation **diegetic** — the world itself guides you, not a minimap marker.

---

## 2. Weather as a Character

Weather is not just visual — it changes gameplay:

| Weather | Visual effect | Gameplay effect |
|---|---|---|
| **Clear** | Warm golden light, crisp shadows | Normal movement, good visibility |
| **Rain** | Darkened materials, puddles, wet ground | Slower movement, filled rivers, better fishing |
| **Wind** | Bent grass/cloth, drifting petals | Affects fishing (ripples), carries seeds |
| **Fog** | Reduced visibility, muted colors | Creates mystery, dampens sound, hides threats |
| **Golden hour** | Warm amber light, long shadows | Enhanced colors, best photography |
| **Monsoon** | Heavy rain, flooded paths, lush vegetation | Flooded paths block traversal, lush growth |
| **Thinning** | Desaturated, misty, eerie | Threats appear, edges fray, scarce resources |

### Weather transitions
- Smooth transitions over 30-60 seconds (not instant)
- Audio changes: rain sound, wind intensity, bird silence
- Particle changes: rain drops, fog wisps, petal drift
- Material changes: wet surfaces darken, puddles form

---

## 3. Photo Mode

- **Freeze time** — pause the game world
- **Free camera** — orbit, pan, zoom freely
- **Depth of field** — adjustable focus distance and blur amount
- **Filters** — Kurosawa (B&W), warm, cool, vintage, golden hour, etc.
- **Hide/show UI** — toggle all HUD elements
- **Screenshot export** — `renderer.domElement.toBlob()` → download
- **Grid overlay** — rule of thirds, golden ratio
- **Time of day slider** — preview different lighting

---

## 4. Kurosawa Mode

A post-processing preset: desaturated, high-contrast, film grain, vignette. Toggle via settings or a quick key (K).

**Implementation:**
- Color grading: reduce saturation, increase contrast
- Film grain: animated noise overlay
- Vignette: darkened edges
- Slight sepia tone

---

## 5. Motion-Captured Animation

Replace procedural pose blending with real Mixamo CC0 animation clips:

### Core locomotion
- Idle, walk, run, jump, land, sit, stand, swim
- Turn-in-place (left/right)
- Jump, fall, land (with squash/stretch)

### Livelihood actions
- Fish cast, reel, catch
- Plant seed, harvest crop
- Cook (stir, add ingredient)
- Repair (hammer impact)
- Carry (item sway)
- Gift (hand over)
- Talk (gesture, nod, wave)

### Combat (mercy-first)
- Strike, heavy, dodge, dash, parry, spirit pulse
- Stagger, calm, relight

### Social
- Wave, bow, nod, shrug, think, celebrate
- Sit (various poses), stand, lean

### Facial animation
- Expressions: neutral, happy, smile, side, sad, surprised
- Eye tracking (look at player)
- Breathing (chest movement)

---

## 6. Real Audio

### Music
- Adaptive layers that swell/shrink with intensity
- Different tracks for: calm, action, night, festival
- Crossfade between layers based on game state

### Foley
- Footsteps (grass, stone, wood, water)
- Water (river, rain, puddles)
- Wind (gentle, strong, through trees)
- Birds (morning, evening, specific species)
- Crickets (night)
- Bells (shrine, temple)
- Lanterns (flicker, glow)
- Campfire (crackle, pop)

### Voice
- TTS or recorded lines for 3 memorable villagers
- Greeting, farewell, gift reaction, story
- Different voices per villager (pitch, accent, personality)

### Positional Audio
- Three.js PositionalAudio for spatial sound
- Footsteps louder when closer
- River sound fades with distance
- Wind direction affects sound panning

---

## 7. Hand-Authored Set Pieces

10-20 unique locations with bespoke geometry, unique interactions, and memorable silhouettes:

### Tier 1 (must have)
1. **Fox Den** — hidden path behind a waterfall, reward: fox companion
2. **Bamboo Strike** — timing challenge, reward: bamboo tool
3. **Hot Spring** — rest + conversation, reward: warmth buff
4. **Haiku Spot** — meditation + reward, unique vista
5. **Shrine** — prayer + blessing, culture-specific

### Tier 2 (should have)
6. **Overlook** — vista + discovery, golden beacon
7. **River Crossing** — broken bridge repair (already implemented)
8. **Tea House** — conversation + tea brewing
9. **Rice Terrace** — farming + harvest festival
10. **Lantern Nursery** — craft + place lanterns

### Tier 3 (nice to have)
11. **Pagoda** — climb + vista
12. **Cave** — exploration + crystals
13. **Waterfall** — hidden path + reward
14. **Grove** — meditation + wildlife
15. **Market** — trade + social

### Set piece design rules
- Each must be visible from 200-300m (unique silhouette)
- Each must have a unique interaction (not just "press F")
- Each must change the world when completed
- Each must have unique audio
- Each must have a unique reward (capability, not XP)

---

## 8. A World That Remembers You

### Persistent changes
- Structures built (work orders) persist and alter traversal
- Hearths woken (fast travel points)
- Villagers' schedules change based on player actions
- Relationships deepen through shared days
- Aspirations progress based on real world state
- The Living Ledger records the player's journey

### NPC reactions
- Villagers greet you differently based on friendship level
- Villagers' schedules change when you help them
- Villagers' homes physically change when you help them
- New villagers arrive when you wake hearths
- Villagers mention your deeds in dialogue

### Environmental reactions
- Trees grow back after gathering (re-dreamed)
- Paths become worn with use
- Lanterns stay lit (you placed them)
- Bridges you repaired stay repaired
- Gardens you planted bloom and spread

---

## 9. The "Half-Bitten" Anti-Pattern

### What made the old Gitakure "half-bitten"
- 25+ systems at 30% depth instead of 5 at 100%
- Procedural art that looked like a tech demo
- Statistical world generation with no authored moments
- Prototype-depth gameplay loops
- No real audio, no real animation, no real assets
- "Works" but doesn't "feel like a game"

### How to avoid it
1. **Pick 5 core systems and make them excellent** (see §7)
2. **Source real assets** for each system (three-ws MCP)
3. **Create 5 authored set pieces** (hand-built, unique)
4. **Implement 3 cinematic effects** (Guiding Wind, weather, photo mode)
5. **Test each system thoroughly** before moving to the next
6. **Never build a new system before finishing the current one**

### The test for "feels like a game"
- Can a player play for 30 minutes without getting bored?
- Does the world feel alive (reacts to player)?
- Are there memorable moments (set pieces)?
- Does the audio enhance the experience?
- Do the animations feel weighty and intentional?
- Can the player express themselves (photo mode, aspirations)?

If any answer is "no", the game is still "half-bitten." Fix it before moving on.