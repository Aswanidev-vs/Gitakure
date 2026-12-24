# Gitakure — Virtual Dream Life

> **"A quiet little world where every river, every breeze, every village, and every journey becomes part of its own gentle melody."**

## Game Design Document · Overhaul Specification · v4 (Locked Direction)

**Status:** Design locked; implementation ready
**Platform:** Browser WebGL (Three.js 0.187 + Vue 3.5 + Pinia + Dexie)
**Performance contract:** ≥50 FPS stable on AMD Radeon iGPU at 1280×720, medium preset (measured baseline: 59.8 FPS static / 61.7 FPS moving)
**Design authority:** Supersedes `DIRECTION.md` and all prior cozy-walking-sim goals. The procedural engine, merge/instancing pipeline, and performance discipline are retained; the setting, cultures, asset vocabulary, and gameplay loops are rebuilt.

---

## 0. Locked Decisions

| Decision | Locked choice |
| --- | --- |
| **Name** | **Gitakure** (world and game) |
| **Tagline** | *"A quiet little world where every river, every breeze, every village, and every journey becomes part of its own gentle melody."* |
| **Inspiration** | Countryside **Japan × Kerala** blend, transmuted into a fictional dreamland — felt, never copied |
| **Culture names** | **Surali · Vayara · Niruna · Arvale · Elyra** — short, singable, divine, fresh (§1.4) |
| **World structure** | **Genuine open world, streaming-first** — infinite walkable basins from day one, depth layered on top (§8) |
| **Saves** | **Migrate existing cozy saves** into the delta store — no player loses their journey (§6.4) |
| **Combat prominence** | **~15%, protective and mercy-first** — a verb of care, never a progression engine (§3) |

### The One Rule — felt, not copied
Gitakure is visually and emotionally built from **countryside Japan × Kerala**: laterite red earth, terracotta tiles, cedar eaves, backwater canals, floating paddies, coconut and rain-tree canopies, coir-rope bridges, stone lanterns, shoji lattice, brass oil lamps, monsoon light, indigo cloth with a kasavu-gold hem, maple and sakura, temple-bell rhythm. It is *not* a simulation of either place, nor a rental of their real religions, castes, flags, languages or monuments. The player should feel *"this is the countryside I wish I could live in"*, never *"this is a map of a real place"*. Both inspirations are fused into one shared visual grammar so the world reads as coherent, not two zones stitched together.

### Five Pillars
| Pillar | Promise | Banned anti-pattern |
| --- | --- | --- |
| **Total agency** | Any livelihood, any order, no forced quest chain | Tick-list quests, class locks, gated story |
| **Visible impact** | Every build, gift and decision leaves a physical mark | Cosmetic-only upgrades, unchanging backdrop |
| **Calm competence** | Mastery through tools, practice and relationships | XP bars, loot treadmill, damage-number spam |
| **Non-punitive stakes** | Weather, wildlife and dusk create tension, never cruelty | Permadeath, resource wipe, punitive respawn |
| **50+ FPS** | Every mechanic carries a frame-time budget and a perf test | Unbounded AI, per-object lights, unbatched props |

---

## 1. World Design & Exploration

### 1.1 Cosmology: The Unwritten Basins
Gitakure is an endless archipelago of **Basins** — terraced bowls of laterite and moss linked by backwater canals, coir-rope bridges, stone steps and sky-cart roads, suspended in luminous mist. Each basin is ~256 m across (matching the current terrain cell) and belongs to a **Macro-Region** of 3×3 basins sharing climate and dominant culture. Two moons cross the sky on offset calendars, governing tides, moth migrations and the depth of **The Thinning** (§3.3).

### 1.2 Infinite Procedural Generation (Streaming-First)
- **Seed:** one world seed + deterministic hash of `(regionX, regionZ, basinX, basinZ)`.
- **Biome/culture field:** continuous seeded noise produces climates and cultural influence zones, blending at borders so hybrid villages arise naturally.
- **Streaming ring:** 3×3 basins at full detail, 5×5 metadata ring (names, culture, routes, player edits). Cells generate **incrementally inside a 2 ms/frame budget** (extending the existing chunk-build-budget mechanism), merge per material, and dispose on exit. A basin is never a dead end — the horizon is always walkable.
- **Landmarks:** 1–3 hash-derived sites per basin (sleeping village, lantern nursery, sunken causeway, hill shrine, drifter camp), reproducible from seed so returning restores everything you built.
- **No loading screens:** walking, ferrying or sky-cart streams cells seamlessly. Fast travel is *social* — stepping between woken **Hearths** (§5.4).

### 1.3 Six Dream Climates
| Climate | Japan × Kerala sensory fusion | Resources | Rhythm / hazard |
| --- | --- | --- | --- |
| **Backwater Reeds** | Still amber canals, floating paddies, coir jetties, firefly nurseries | Reed, coir, glowmoss, riverfish, clay | Long Rain floods low paths; best fishing |
| **Laterite Terraces** | Red-earth hill steps, cedar eaves, mossy stone lanterns, terraced rice | Rice, laterite, timber, herb, bamboo | Glasswind on high paths; chimes guide you |
| **Ember Groves** | Coconut-like canopies, clay-tile verandas, warm fruit, incense smoke | Emberfruit, timber, resin, clay | Dry Warmth; untended hearths can spread fire |
| **Cedar Mistwood** | Deep cedar and maple, shoji-lit workshops, hanging rope bridges | Cedar, maple-wood, silk, herb | Canopy Shade; lanterns essential after dusk |
| **Salt-Mirror Flats** | Shallow reflective tidal flats, salt crusts, distant torii-like gates | Salt, shell, reed, fish | Mirage; compasses lie, landmarks and bells guide |
| **The Quiet Edge** | Desaturated border where paths fray into mist | Shed fragments, dream-shards | Thinning; shades wander until relit |

### 1.4 Five Cultures — Divine, Fresh, Singable
All five live inside the **shared countryside Japan × Kerala visual language**. They are **ways of dwelling**, not nations with borders: affiliation changes through marriage, apprenticeship or migration, and border villages blend two or three ways at once. Each name is three open syllables with a distinct opening sound (S / V / N / A / E) — easy to say aloud, memorable on a map, and carrying a soft, sacred, musical cadence that belongs to Gitakure's melody.

| Culture | Say it | In-world epithet | Philosophy | Material & architectural signature | Livelihood & rite |
| --- | --- | --- | --- | --- | --- |
| **Surali** | su-RA-li | *the Undivided* | **Advaita Vedanta / Hindu dharma** — river and reflection are not two; action without attachment to reward; the whole is the self | Laterite courtyards around one shared well/axis, paddy terraces that mirror the sky, brass oil lamps, kasavu-gold hems, carved threshold stones | Rice, oil, herb-gardens, healing; *the Rite of One Light* (light one lamp to light all) |
| **Vayara** | va-YA-ra | *the Unbound* | **Existentialism** — no written fate, no given purpose; meaning is made by the hand; "bad faith" is refusing to choose | Cliffside cedar cabins with wide rain-porches, open doorways with no lintels, ink-stone trails, weathered timber | Charting, trail-making, solitary crafts, sturdy tools; *the Unwritten Beginning* |
| **Niruna** | ni-RU-na | *the Unowed* | **Nihilism / impermanence** — nothing is owed, nothing lasts, so kindness costs nothing and cruelty is pointless | Ash-white limewashed pavilions open to mist, water gardens deliberately allowed to silt, empty chairs kept for absent friends | Mending, funerary lanterns, quiet infusions, ink; *the Empty Chair* |
| **Arvale** | ar-VA-le | *the Woven* | **Norse** — the thread is woven before you, but how you hold it is yours; guest-right is sacred; build for the seventh winter | Heavy dark cedar post-and-beam halls, carved rafters, coir rope-bridges, long central hearths, lanterns hung like runes | Carpentry, boatbuilding, smithing, halls, lantern-chain defence; *Oath-Binding* and *Guest-Right* |
| **Elyra** | e-LY-ra | *the Measured* | **Greek** — a life is a conversation in public; excellence is craft in the open; hospitality to strangers is law; measure in all things | Terraced stone-and-plaster squares with open colonnades, shaded market steps, communal clay ovens, amphitheatre gathering terraces | Markets, festivals, brokers, cooks, medicine, music; *Assembly*, *Xenia* and *Agon* |

**Philosophy as mechanics (not flavour text):**

| Culture | Mechanic expression |
| --- | --- |
| **Surali** | *Undivided Use* — key objects serve two roles (a lamp is tool + offering, a paddy is food + mirror); karma-as-consequence replaces XP; releasing an aspiration is honoured, not failure |
| **Vayara** | *Aspirations, not quests* — start anywhere, choose any livelihood, no pre-written destiny; the Choice Ledger records what you chose and refused |
| **Niruna** | *Re-dreaming* — resources and mistakes are reversible; nothing permanently lost; mercy combat aims at cessation of harm, not triumph |
| **Arvale** | *Work Orders, Oaths & Hearths* — the Life Web of promises; guest-right gives real gameplay benefits; cyclical renewal through Thinning → relighting → festival |
| **Elyra** | *Civic Assemblies, Fairs & Agons* — public debate and mediation resolve disputes; friendly harvest/lantern/building contests; the communal hearth as civic centre |

**Philosophical tensions drive branching decisions:** Surali want the flooded paddy tended; Niruna want it left to silt and return to mist. Arvale want the lantern road fortified; Elyra want a public market along it. Vayara refuse to settle, testing everyone's guest-right. None are good vs evil — each is a genuine way to live with real beauty and real cost.

### 1.5 Freedom of Livelihood
No class, no main quest, no correct order. On one day a player can repair a coir bridge, herd moth-flocks, cook a festival meal, court a neighbour, chart a distant basin, and drive a rooter from a paddy. Livelihoods are **practices** that deepen through use; the world opens more opportunities where you invest attention, without closing any other door.

---

## 2. Integrated Gameplay Loops

```
  DAWN ──► MIDDAY ──► DUSK ──► NIGHT ──► (sleep at a woken hearth) ──► next day
  │          │          │         │
  │          │          │         └─ Life: meals, courtship, children, stories, Living Ledger
  │          │          └─ Action: Thinning, wildlife, drifters, relighting, defence
  │          └─ Impact: work orders, hired labour, buildings, routes, trade, assemblies
  └─ Calm: gather, tend, fish, cook, talk, wander, discover
                    ▲
     SEASONAL & ASPIRATION LOOP (Budding → High Sun → Drift → Thinning)
```

### 2.1 Four Daily Rhythms
1. **Calm (any time):** gather timber, reed, coir, clay, herbs, rice; fish; cook; talk; wander. Gathering is *re-dreamed* over seasons, never permanently depleted.
2. **Impact:** craft tools and garments; place **Work Orders**, hire named workers, wake structures that alter traversal, safety, economy and society.
3. **Action (dusk):** seasonal threats arrive as light thins. Protect what you built, relight paths, calm wildlife, occasionally fight.
4. **Hearth (night):** shared meals, conversation, music, courtship, children, rest, Ledger entries. Relationships advance through *shared days*, not gift-spam counters.

### 2.2 Four Invented Seasons
| Season | World change | Resources | Threat | Social beat |
| --- | --- | --- | --- | --- |
| **Budding** | Reeds sprout, terraces regreen | Herbs, seed, young reed | Rooters near fields | Planting ceremonies, new apprentices |
| **High Sun** | Long days, clear water | Fish, fruit, clay | Heat, bold drifters | Elyra market fairs, courtship, bridge builds |
| **Drift** | Wind rises, maple and motes travel | Timberfall, silk, salt | Glasswind, lost travellers | Moth migrations, story exchanges |
| **Thinning** | Dusk lengthens, edges fray | Glowmoss, dream-shards | The Thinning, shades, scarcity | Arvale lantern festivals, Surali Rite of One Light, weddings |

Seasons change the world without resetting it: structures persist and need care, which builds attachment.

### 2.3 Aspirations Replace Quests & XP
Self-chosen life directions with no failure state and no exclusive locks: *"Wake the sleeping village of Morrow-Basin"*, *"Raise a household whose child takes my trade"*, *"Chart every culture's hearth-network"*, *"Keep the lantern road lit through a full Thinning"*, *"Become the valley's trusted Broker of Warmths"*. Milestones are inferred from **real world state** (structures built, relationships formed, places charted) and unlock *capabilities* (recipes, boats, work-order categories, invitations to rites). Holding several, finishing none, or releasing one is equally valid.

### 2.4 Survival Without Cruelty
Four soft gauges — **Warmth, Nourishment, Rest, Poise** — slow you, shorten parry windows and tint the vignette, but **no gauge kills you**. At zero the world gently intervenes (a passing sky-cart, a villager's veranda, a waking at the nearest lit hearth). Recovery is social and environmental: a warm meal, a shared bath, a friend's porch, a lamp, a song.

### 2.5 The Gentle Melody (Tagline as a System)
*"Every river, every breeze, every village, and every journey becomes part of its own gentle melody."*

Each basin carries a **generative local motif** mixed by `AudioSystem` with a tiny fixed voice budget (≤8 voices, no streaming cost):
- **River** — water level, current and rain set the low ostinato (canal lap, paddy trickle, monsoon swell).
- **Breeze** — climate and season set the air layer (wind chimes in Laterite Terraces, reed rustle in Backwater Reeds, cedar eaves in Cedar Mistwood).
- **Village** — woken structures, lit hearths and resident cultures add instruments (Surali brass lamp-bell, Arvale carved drum and rafter-chime, Elyra market flute, Niruna quiet glass, Vayara ink-stone tap).
- **Journey** — the Living Ledger turns your real verbs into notes: a bridge adds a sustained interval, a shared meal a warm cadence, a child growing up a recurring phrase, a relit lantern a returning motif.

Audible in the world (diegetic chimes, bells, water, footsteps) and visible in the Ledger as a small hand-drawn melodic line of the days you lived — no score, no combo, no progression pressure. Leave a basin and return, and its melody has kept playing without you, changed by what the villagers built in the meantime. This is how Gitakure remembers you without ever grading you.

---

## 3. Combat & Interaction (~15% of Play, Protective)

### 3.1 Ideology
Combat is a **verb of care**, not a progression engine. Gitakure's battlefield is the home you built and the people you know: you stand between a rooter and a paddy, hold a lantern line through the Thinning, or disarm a desperate drifter. No loot gating, no kill quests, no XP, no damage-number spam. **Every encounter has a mercy-first resolution and an honoured martial resolution.** It occupies roughly 15% of play — tactile, responsive, never loud. Optional **Calm Mode** removes hostiles entirely without removing any other system.

### 3.2 Action Kit
| Input | Action | Feel |
| --- | --- | --- |
| LMB / R1 | **Light strike** | Fast 3-hit chain, low stamina |
| Hold LMB / R2 | **Heavy strike** | Telegraphed wind-up, high stagger |
| Space / B | **Dodge-roll** | 0.28 s i-frames, cancels heavy recovery |
| Shift / L1 (timed) | **Parry** | Generous 0.22 s window; refunds stamina, opens mercy prompt |
| Q / L2 | **Dash** | Traversal + gap close |
| E / Triangle | **Spirit Pulse** | Lantern-light burst: calms shades, stuns wildlife, reveals hidden paths, breaks Thinning fray |
| F / X | **Interact** | Unified with existing `[F]` interactable system |

Weapons are tools: woven staff, curved sickle, lamp-spear, clay-bow / sling, coir-wrapped gloves. Repair at a Thing-Mender, never break mid-fight. Short hit-stop (35–60 ms), directional knockback, no gore, clear 0.5–0.9 s telegraphs.

### 3.3 Natural & Dream Threats
| Threat | Behaviour | Mercy resolution | Martial resolution |
| --- | --- | --- | --- |
| **Rooter** | Charges if startled near crops | Feed, or Spirit Pulse to herd away | Parry charge → stagger → drive off |
| **Glass Deer** | Timid, flees, sheds antlers | Follow quietly for shed pieces | Not a combat target |
| **Moth-Herd** | Follows light, gives silk | Lead with lantern to pasture | Not a combat target |
| **Drifter** | Steals supplies when desperate | Feed, hire, offer hearth-right → becomes a villager | Disarm / defeat non-lethally; reconcile later |
| **Hollow** | Dusk-shade formed from forgotten objects | Spirit Pulse + relight nearby lantern → dissolves into a mote | Light strikes banish temporarily |
| **Long Rain / Glasswind** | Weather hazard | Shelters, drainage, chime-guides, hearth rest | Endure with warm garments and routes |
| **Thinning Surge** | Seasonal dusk event | Wake hearths and lantern chain before nightfall | Hold a lit perimeter with parry + pulse |

**Drifters are the bridge between action and life sim:** an enemy today can be a carpenter, spouse or companion tomorrow. Defeating them never locks reconciliation.

### 3.4 Non-Punitive Failure
Defeat = "the thread slips": wake at the nearest lit hearth, lose 1–3 dream-shards (cosmetics/heirlooms only), carried bundle returned. Structures can be weathered or damaged but **never permanently destroyed**; repair uses materials and hired labour.

---

## 4. Economy & Agency

### 4.1 Multi-Use Supply Chains
Every item has at least two uses (craft, cook, gift, barter, build, ritual) — nothing becomes vendor trash.

```
RAW ─────────► PROCESSED ──────────► CRAFTED ──────────► COMMUNITY
timber         plank, charcoal        tools, boat         bridge, hall
reed / coir     woven cloth, thatch    garments, sails     canopy walkway
laterite/clay   fired tile, ceramic    lantern, bowl        hearth, kiln
rice / grain    flour, rice-cake       feast, offering      festival store
riverfish       smoked fish, oil       meal, lamp oil       trade cargo
herb/glowmoss   salve, tonic, dye      warmth-garment       infirmary
fiber / silk    thread, rope, net      bowstring, hammock   sky-cart rig
shell / salt    salt-cure, glaze       preserved food       Lumen shells
```

### 4.2 Currency & Exchange
**Lumen shells** are produced naturally by awake places (a lit hearth yields a little each dawn) — a *byproduct of a living village*, not a grind. Barter, meals and labour-share are first-class: an Arvale joiner may take a season of meals for a bridge; a boat family may trade passage for help replanting a paddy. New causeways create caravans, new goods and cultural negotiations.

### 4.3 Work Orders & Hired Hands
1. **Post a Work Order** on a physical community board (or Ledger UI): bridge, lantern tower, drying shed, nursery, bath-house, market stall, causeway, watch-bell, boat-dock, or a repair.
2. **Assign Workers** from a named roster with real skills, rates and preferences (*Iri of Surali: terraces +15%, dislikes wet work, wants a window facing the canal*).
3. **Set Compensation:** shells, meals, harvest share or a favour. Fair pay raises disposition; underpaying is remembered gently.
4. **Workers physically travel and build** across in-game days, visible in the world (stake-out → frame → roof → lamp lit).
5. **Completion changes mechanics:** bridges cross basins, lanterns push back Thinning, drying sheds unlock preserved goods, nurseries enable children and apprentices, watch-bells warn of surges.

### 4.4 Branching Social Decisions
Scarce resources and opposing philosophies produce visible, reversible consequences: which village receives the shared seed-store; whether to invite drifters in or settle them at the edge; whose festival gets the lantern-wood; how to settle a Surali–Niruna dispute over a paddy. Outcomes change *who lives where*, what gets built, whose children become apprentices, and which songs the Name-Keeper sings. No bad endings, no deleted content.

### 4.5 Village Revival = "Waking a Sleeping Place"
Settlements begin as unrepaired frames and one hearth. Waking them means restoring structures, attracting residents and linking them into the Hearth Network. A woken village produces goods and Lumen shells while you are away (cheap seeded daily deltas on return), offers work orders and hospitality, contributes lantern-light to regional defence, and becomes a place children grow up in and eventually inherit.

---

## 5. NPCs & Society

### 5.1 A Living Ecosystem
Every NPC has needs, a schedule, skills, temperament, memory of your deeds, and relationships with *other* NPCs. They wake, work, eat, rest, visit, argue, court, marry, travel between basins and grow old. The world continues without you.

### 5.2 Roles — Familiar Human Functions, Divine Invented Names
Roles cross cultural lines and blend Japan×Kerala materials with modern-inspired civic functions; no offices, suits, phones, real currencies or fantasy-trope classes.

| Role | Function | Dream-world expression |
| --- | --- | --- |
| **Paddy-Keeper** | Farmer / fisher | Tends floating paddies and canal reed-beds by moon-tide (Surali / Arvale) |
| **House-Joiner** | Builder / carpenter | Raises cedar eaves, laterite plinths and coir rope-bridges (Arvale / Surali) |
| **Lamp-Warden** | Watchman / public works | Keeps the lantern chain, guides travellers at dusk (Arvale) |
| **Moth-Herder** | Rancher | Flocks cloth-moths for silk and warmth (Vayara / Elyra) |
| **Warmth-Brewer** | Cook / innkeeper | Keeps the shared pot, composes meals from the season (Elyra / Surali) |
| **Name-Keeper** | Archivist / priest | Speaks names at dusk, maintains the Living Ledger (Surali / Niruna) |
| **Thing-Mender** | Shopkeeper / repairer | Repairs tools, trades salvaged fragments (Niruna / Vayara) |
| **Seed-Tender** | Botanist / herbalist | Keeps seeds across seasons, breeds dream-herbs (Surali) |
| **Route-Chartist** | Mapmaker / navigator | Maintains chime-maps and sky-cart routes (Vayara) |
| **Signal-Tender** | Telecom / network keeper | Tends the lantern-relay linking distant hearths (Arvale / Elyra) |
| **Shell-Broker** | Banker / broker | Holds Lumen shells, brokers work orders and debts of favour (Elyra) |
| **Note-Courier** | Messenger / postal | Carries letters by sky-cart and trained moth (Elyra / Vayara) |
| **Thread-Reader** | Counsellor / healer | Listens, tends Poise, mediates philosophical disputes (Niruna / Surali) |
| **Season-Bellringer** | Calendar / civic life | Calls seasons, weddings and lantern nights (Elyra / Surali) |
| **Drifter-Captain** | Reformed bandit / trader | Leads a sky-cart train, knows every frayed path (Vayara / Arvale) |

### 5.3 Relationships, Family, Generations
Disposition is a qualitative memory of shared days, meals, gifts, fights and promises — not a farmable affinity number. Relationship types: friendship, mentorship, romance, partnership, kinship, rivalry, debt-of-favour; NPCs form these with each other independently. **Courtship → partnership → household → children**: partners build a home together (often a joint Work Order); children inherit temperament, learn a trade from parents or the player, do small chores and eventually become adults who take over work orders. **Companions** (1–2 invited) offer non-scaling utilities — Lamp-Warden lights frayed paths, House-Joiner speeds builds, Moth-Herder calms wildlife, Drifter-Captain opens trade — growing through shared experience, not XP.

### 5.4 Hearth Network & Living Ledger
Lit **Hearths** unify safe rest, warm meals, social gathering, fast travel and regional defence against Thinning. **The Living Ledger** (extending the existing `DayJournal` / `GameDirector`) records real verbs — bridges built, meals shared, children named, places charted, shades relit — so NPCs reference actual events ("You were the one who carried timber in the Long Rain") and day/season summaries plus the melodic day-line become the emotional score of a life.

---

## 6. Technical & Visual Direction

### 6.1 Performance Contract (Hard 50+ FPS)
Current measured baseline on target hardware (Radeon iGPU, 1280×720, medium): **59.8 FPS static / 61.7 FPS moving**, 4 pooled point lights, merged 256 m cell, 0 frames >33 ms moving.

| Budget item | Hard cap | Enforcement |
| --- | --- | --- |
| Frame time | ≤20 ms (50 FPS); 16.7 ms target | `ResolutionScaler` steps 1.0 → 0.9 → 0.8 → 0.7 before effect drops |
| Gameplay sim (AI, economy, schedules) | ≤2.5 ms/frame | Fixed-tick slice, round-robin NPC updates, off-ring daily deltas |
| Draw calls | ≤350 visible | Merge static cell geometry per material; `InstancedMesh` for repeated props |
| Visible triangles | ≤180 k | LOD bands + frustum-culled 3×3 basin ring |
| Real point lights | **4** (existing `PointLightPool`) | Never add per-lantern real lights; emissive + pool |
| Active AI agents | ≤6 combatants, ≤24 simulated NPCs in ring | Cheap off-ring deltas |
| Particles | ≤600 GPU-instanced | No per-particle meshes or CPU transforms |
| Active VFX | ≤12 | Pooled emitters, no VFX shadow casters |
| Audio voices | ≤8 | No streaming audio; procedural voices only |
| Shadow casters | Player + nearest 12 structures/props | Medium shadow map; high has planar reflection, no Bokeh DOF |

**Instancing rule (verified against current Three.js docs):** after any `setMatrixAt()` on `InstancedMesh`, call `computeBoundingBox()` and `computeBoundingSphere()` for correct frustum culling and raycasting. Prefer one `InstancedMesh` or merged static geometry (1 draw call each) over per-object `Mesh`.

Every new mechanic ships with `bun run perf` (static + moving) and green `typecheck` / `test` / `build`. Medium stays the coherent default; low stays cheap.

### 6.2 Visual Style — "Dreamwoven Countryside"
- **Shared substrate:** laterite red earth and terracotta clay tiles under cedar hip-and-gable eaves; backwater canals beside hillside rice terraces; coir-rope bridges and stone steps; brass oil lamps and paper lanterns; indigo cloth with a kasavu-brass hem; coconut/rain-tree canopies beside maple, sakura and cedar; monsoon mist and golden hour.
- **Colour carries meaning:** indigo = shelter and cloth, kasavu gold = awake/safe/lit, laterite-ember = hearth and craft, cool blue-mist = unknown/Thinning.
- **Culture accent within the substrate** (same palette, different silhouette and proportion): Surali courtyard-and-paddy symmetry; Vayara open cliff porches; Niruna ash-white mist pavilions; Arvale heavy carved cedar halls; Elyra terraced colonnades and market steps.
- **Survival legibility through shape and light:** rain ribbons, wind-chime lines, lantern chains going dark, shade-motes gathering — no expensive volumetrics or horror jump-scares.

### 6.3 Asset & Poly Generation Overhaul
All existing procedural generators are updated in place — keeping the shared `MAT` registry, vertex-coloured toon materials, merge/instancing pipeline and rig-flattening budgets. No mismatched external GLBs.

| Area | Existing files | Overhaul |
| --- | --- | --- |
| **Ground & surface textures** | `procedural/textures.ts`, `procedural/materials.ts` | Laterite red soil, terracotta roof tile, cedar grain, limewashed plaster, indigo dyed cloth + 2 px kasavu-gold hem, brass lamp, coir weave, wet moss stone, shoji paper; keep 1024 px ground / 512 px surface maps and shared `MAT` keys |
| **Buildings** | `procedural/buildings/{house,ghibliCottage,eave,bridge,torii,shrine,mergeParts}.ts`, `world/VillageGenerator.ts` | Fuse laterite plinth + terracotta tile + cedar eaves + shoji lattice + veranda + brass lamps + coir rope bridge + stone lantern + torii-like gate; 5 culture variants and **4 construction-stage meshes** per structure (stake-out → frame → roof → lit) for Work Orders; keep `mergeParts` attribute normalization |
| **Vegetation** | `procedural/vegetation/{ghibliTree,pine,maple,sakura,foliage,planting}.ts`, `world/VegetationSystem.ts` | Coconut/rain-tree frond canopies, bamboo clusters, rice/paddy stalks, aerial-root shade trees alongside cedar/maple/sakura; hero canopy segments + leaf-cluster cards, per-tree merged draws, LOD bands, cheaper scatter |
| **Props** | `procedural/props.ts`, `world/InstancedProps.ts`, `world/WildernessSystem.ts` | Stone lanterns, brass oil lamps, clay ovens, water jars, drying racks, looms, chime-posts, moored boats, shrine bells, coir coils, veranda benches, woven fish traps; instanced with correct bounding spheres |
| **Terrain & water** | `world/TerrainSystem.ts`, `world/WaterSystem.ts`, `world/WorldManager.ts` | Backwater canals, paddy terraces, invented stone ghat-like steps, monsoon water-level variation, horizon skirt, layered hazy ridges with day/night tint, streaming basin grid + delta replay |
| **Characters & NPCs** | `entities/{CharacterFactory,Player,NPC,Cat,mergeRigMeshes}.ts` | Keep flattened vertex-coloured toon rigs (traveller 11 meshes, villagers 8, cat 4); add 5 culture garment silhouettes (wrapped mundu-like + haori-like layered cloth with kasavu hem, distinct headwear), **child / adult / elder** proportions for the generational loop, role-carried tools (lamp, joiner's mallet, herb satchel, chart-roll, courier pack), and work / courtship / grief / celebration poses and expressions |
| **Animals** | `gameplay/animals/meshes.ts`, `world/WildlifeFx.ts` | Rooters, glass deer, moth-herds, invented water-buffalo-like draft beasts, koi-like sky-fish, firefly nurseries; animated legs preserved |
| **Sky & weather** | `rendering/{CloudSystem,SkySystem,AtmosphereClock,Lighting}.ts` | Monsoon cloudbanks, golden-hour grade, two moons, Thinning dusk tint, sparse fluffy cloud puffs, sky dither, one-time PMREM IBL |
| **Audio & melody** | `game/systems/AudioSystem.ts`, new `MelodySystem` | Diegetic river/breeze/chime/bell layers + cultural instruments and Ledger-driven phrase memory; ≤8 voices, no streaming cost; mute/reduced-motion friendly |
| **UI** | `src/styles.css`, `components/gameplay/*`, `DIRECTION.md` successor | Extend Backwater Dusk opaque indigo leaves + kasavu hem into Work Order board, Life Web, Aspiration Board, Hearth Map and Living Ledger (with the hand-drawn melodic day-line); 5-way game UI taxonomy; reduced motion, keyboard/gamepad/touch |

Every asset change is measured against the §6.1 budget; new geometry uses the existing merge-by-cell / instancing helpers and never introduces new real lights.

### 6.4 Persistence & Save Migration
Dexie stores **deltas**, not full terrain: `{ cellId, edits[], buildingStates, workOrders, npcLedger, hearthNetwork, flags }`, replayed when a basin regenerates. Response layers:
1. **Physical** — structures, bridges, plantings, repaired lanterns, cleared thickets, construction stages.
2. **Ecological** — herds move to lit pastures, fish runs respond to replanting, glowmoss grows along maintained chains.
3. **Economic** — caravans reroute to new bridges, goods and brokers shift with regional specialization.
4. **Social** — NPCs migrate to woken villages, marriages and apprenticeships form, songs reference your deeds.
5. **Atmospheric** — regional Thinning weakens as hearths wake; sky and fog brighten in restored regions.

**Save migration (confirmed):** a one-time migration — following the existing `isLegacyBrokenLowGraphics` pattern — wraps each current cozy save into the new delta store **without wiping it**: player position, day/time/season, inventory, stats, friendships, family, day journal and existing built props map to the origin basin `(0,0)` as an already-woken home hearth with a seeded delta replay. Verification: load a pre-overhaul save, confirm position/time/inventory/relationships and existing structures survive intact, then walk out of the basin and back to confirm delta persistence.

### 6.5 UI & Interface Seam
Extends **Backwater Dusk** (`--gk-bg #0E1430`, `--gk-fg #F7EEDB`, kasavu brass `--gk-accent #F2B23C` as hem/thread only, never a fill; opaque cloth leaves, 1 px seams) across five layers: **diegetic** (work-order board, lantern brightness, hearth flame, speech glyphs), **spatial** (fading markers, chime-direction indicators, hearth beacons), **stylized non-diegetic** (Aspiration Board, Work Order Ledger, Life Web, readout plates, dialogue card), **clean utility non-diegetic** (settings/accessibility/keybinds). No XP bars, no damage-number spam, no coloured left-edge accent rails, no backdrop blur over the scene. WCAG 2.2 contrast, reduced motion, full keyboard focus, desktop/gamepad/touch.

---

## 7. Bridging Mechanics (Cozy ↔ Open-World Survival)

| # | Mechanic | Bridge |
| --- | --- | --- |
| 1 | **The Thinning** | Seasonal dusk hazard resolved by relighting the valley, not by a boss kill |
| 2 | **Work Orders & Hired Hands** | Calm gathering → collaborative infrastructure with mechanical rewards |
| 3 | **Aspirations, Not Quests** | Long-term direction without XP, levels or obligation |
| 4 | **Spirit Pulse & Mercy Combat** | ~15% real-time action whose best outcome is calm, not carnage |
| 5 | **Drifters → Neighbours** | Enemies become villagers, workers and partners through the same NPCs |
| 6 | **Hearth Network** | Rest, fast travel, economy, family and defence flow through one structure |
| 7 | **Re-dreaming Resources** | Harvesting and failure are reversible; pressure without scarcity anxiety |
| 8 | **Philosophical Tensions** | Surali / Vayara / Niruna / Arvale / Elyra disagreements drive real social choices |
| 9 | **Shared Labour Ceremonies** | Building bees and festivals fuse survival prep, economy and community |
| 10 | **Living Ledger** | Real verbs become memory, dialogue and inheritance instead of stats |
| 11 | **The Gentle Melody** | River, breeze, village and journey compose the world's living soundtrack and visual day-line — memory without a score |

---

## 8. Execution Plan (Streaming-First Open World)

Because Gitakure is an **open-world exploration and survival** game, the streaming horizon is foundational, not a late feature: every later system must already work across basins. Asset reskin and streaming are built concurrently by separate subagents against shared contracts; depth is layered onto the live world.

**Orchestrator / Analyst (`hy4.1 flash`):** architecture, contracts, performance gates, integration, verification.
**Contributors (`kilo/reflection/beam-contributor` subagents):** parallel, non-overlapping implementation slices against `src/game/gameplay/types.ts` and `GameplayContext`.
**Research:** `context7` for current Three.js APIs before renderer/geometry code; `three-ws` for identity/avatar context (`mito` avatar optional portrait layer).

| Phase | Workstream | Gate |
| --- | --- | --- |
| **1a** | **Streaming basin grid + biome/culture field + delta store + save migration** | Walk endlessly in any direction, no loading screens, no memory growth; old saves preserved |
| **1b** | **Survival backbone + weather + Hearths** (parallel to 1a) | Warmth/Nourishment/Rest/Poise, Long Rain/Glasswind/Thinning, hearth rest, Calm Mode |
| **2** | **Asset/poly reskin + 5 culture variants + character/NPC overhaul** (parallel) | Japan×Kerala substrate, ≤350 draws, rig budgets preserved |
| **3** | Action/mercy combat + capped AI + Drifters | ≤6 combatants, ≤2.5 ms sim, every encounter has a mercy path |
| **4** | Work Orders, hired labour, economy, Elyra assemblies | NPCs physically build; structures change mechanics across basins |
| **5** | Society: schedules, courtship, children, generations | Multi-generation continuity, cross-basin migration |
| **6** | The Gentle Melody + final UI seam | ≤8 voices, Ledger day-line, 5-way game UI, reduced motion |
| **7** | Full verification + perf tuning | typecheck, 550+ tests, build, ≥50 FPS static & moving on Radeon iGPU |

---

## Completeness Check
- [x] Locked name **Gitakure** + exact tagline, turned into the *Gentle Melody* system
- [x] Explicit Japan × Kerala blend, transmuted rather than copied
- [x] Five divine, fresh, singable culture names with Advaita/Hindu, Existentialist, Nihilist, Norse and Greek philosophy translated into mechanics
- [x] Streaming-first open world, infinite exploration, six climates, total livelihood freedom
- [x] Daily, seasonal and aspiration loops; non-punitive survival
- [x] ~15% mercy-first protective combat; natural/dream threats; drifter reconciliation; Calm Mode
- [x] Multi-use economy, Lumen shells, Work Orders & hired labour, branching social decisions, village revival
- [x] NPC roles (traditional + modern-inspired), schedules, family/generations, companions, Hearth Network, Living Ledger
- [x] Existing save migration, delta persistence, hard 50+ FPS budgets, full asset/poly/character/NPC overhaul plan
