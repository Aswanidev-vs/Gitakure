# GITAKURE — Gameplay and Systems Specification

## Core Gameplay Loops

### The Four Daily Rhythms

1. **Calm (any time):** gather timber, reed, coir, clay, herbs, rice; fish; cook; talk; wander. Gathering is *re-dreamed* over seasons, never permanently depleted.

2. **Impact:** craft tools and garments; place **Work Orders**, hire named workers, wake structures that alter traversal, safety, economy and society.

3. **Action (dusk):** seasonal threats arrive as light thins. Protect what you built, relight paths, calm wildlife, occasionally fight.

4. **Hearth (night):** shared meals, conversation, music, courtship, children, rest, Ledger entries. Relationships advance through *shared days*, not gift-spam counters.

### Four Invented Seasons

| Season | World change | Resources | Threat | Social beat |
|---|---|---|---|---|
| **Budding** | Reeds sprout, terraces regreen | Herbs, seed, young reed | Rooters near fields | Planting ceremonies, new apprentices |
| **High Sun** | Long days, clear water | Fish, fruit, clay | Heat, bold drifters | Elyra market fairs, courtship, bridge builds |
| **Drift** | Wind rises, maple and motes travel | Timberfall, silk, salt | Glasswind, lost travellers | Moth migrations, story exchanges |
| **Thinning** | Dusk lengthens, edges fray | Glowmoss, dream-shards | The Thinning, shades, scarcity | Arvale lantern festivals, Surali Rite of One Light, weddings |

Seasons change the world without resetting it: structures persist and need care, which builds attachment.

### Aspirations Replace Quests & XP

Self-chosen life directions with no failure state and no exclusive locks:
- *"Wake the sleeping village of Morrow-Basin"*
- *"Raise a household whose child takes my trade"*
- *"Chart every culture's hearth-network"*
- *"Keep the lantern road lit through a full Thinning"*
- *"Become the valley's trusted Broker of Warmths"*

Milestones are inferred from **real world state** (structures built, relationships formed, places charted) and unlock *capabilities* (recipes, boats, work-order categories, invitations to rites). Holding several, finishing none, or releasing one is equally valid.

---

## Immersion Systems

### Guiding Wind (diegetic navigation)

When the player sets an intention (tap the map, or a whisper), wind bends grass, cloth, and petals toward the destination. This is the world's weather responding to the player's intent.

**Implementation:**
- Global wind vector uniform in grass/vegetation shaders
- Particle stream (petals, leaves) flowing toward destination
- Camera subtly leans toward the wind direction
- Audio: soft wind sound that intensifies when facing the destination

### Weather as a Character

Weather is not just visual — it changes gameplay:
- **Rain**: darkens materials, creates puddles, fills rivers, makes paths slippery
- **Wind**: bends grass/cloth, carries petals, affects fishing (ripples)
- **Fog**: reduces visibility, creates mystery, dampens sound
- **Golden hour**: warm light, long shadows, enhanced colors
- **Monsoon**: heavy rain, flooded paths, lush vegetation

### Photo Mode

- Freeze time
- Free camera (orbit, pan, zoom)
- Depth of field (adjustable focus + blur)
- Filters (Kurosawa, warm, cool, vintage, etc.)
- Hide/show UI elements
- Screenshot export

### Kurosawa Mode

A post-processing preset: desaturated, high-contrast, film grain, vignette. Toggle via settings or a quick key.

---

## Core Systems (5 at 100% depth)

### 1. Movement + Traversal
- Walk, run, jump, glide, climb, horse
- Smooth acceleration/deceleration
- Terrain-aware foot grounding
- No foot sliding
- Camera: third-person follow with orbit, zoom, survey mode

### 2. Interaction + Gathering
- Gather (wood, reed, coir, clay, herbs, rice)
- Fish (cast, reel, catch)
- Cook (stir, add ingredient, eat)
- Plant (seed, water, harvest)
- Repair (hammer, build)
- Talk (greet, gift, conversation)

### 3. Relationship + Dialogue
- 3 memorable villagers with 30+ lines each
- Multi-day arcs
- Visible home transformation when helped
- Friendship levels: stranger → acquaintance → friend → close friend → partner
- Gift system (flowers, tea, food, crafted items)

### 4. World Building + Impact
- Work orders (hire workers, build structures)
- Structures alter traversal, safety, economy, society
- Visible changes persist (delta store)
- Seasonal changes (structures need care)

### 5. Atmosphere + Immersion
- Weather as character (rain, wind, fog, golden hour)
- Guiding Wind (diegetic navigation)
- Particle effects (fireflies, dust, petals, rain, smoke)
- Real audio (music, foley, voice)
- Photo mode (freeze, free cam, DOF, filters)
- Kurosawa mode (B&W, film grain, vignette)

---

## Hand-Authored Set Pieces (10-20)

Each set piece must have:
- Bespoke geometry (not procedural)
- Unique interaction (not just "press F")
- Unique reward (capability, not XP)
- Memorable silhouette visible from 200-300m
- Unique audio
- World change when completed

### Tier 1 (must have)
1. **Fox Den** — hidden path behind waterfall, reward: fox companion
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

---

## Non-Punitive Stakes

- Weather creates tension (rain floods paths, wind breaks bridges)
- Wildlife creates choices (calm or fight)
- Dusk creates urgency (Thinning approaches)
- Never: permadeath, resource wipe, punitive respawn
- Always: soft reset to nearest hearth, health restored, no progress lost

---

## The "Half-Bitten" Anti-Pattern

### What made the old Gitakure "half-bitten"
- 25+ systems at 30% depth instead of 5 at 100%
- Procedural art that looked like a tech demo
- Statistical world generation with no authored moments
- Prototype-depth gameplay loops
- No real audio, no real animation, no real assets

### How to avoid it
1. Pick 5 core systems and make them excellent
2. Source real assets for each system (three-ws MCP)
3. Create 5 authored set pieces (hand-built, unique)
4. Implement 3 cinematic effects (Guiding Wind, weather, photo mode)
5. Test each system thoroughly before moving to the next
6. Never build a new system before finishing the current one

### The test for "feels like a game"
- Can a player play for 30 minutes without getting bored?
- Does the world feel alive (reacts to player)?
- Are there memorable moments (set pieces)?
- Does the audio enhance the experience?
- Do the animations feel weighty and intentional?
- Can the player express themselves (photo mode, aspirations)?