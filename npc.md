# Village NPCs — 1-to-1 Three.js Replication Blueprint (`refer/npc.jpg`)

This document is a **1-to-1 reconstruction guide** for the peaceful village NPCs shown in `refer/npc.jpg`, integrating directly with `src/game/entities/NPC.ts` (`NPCRole`, `NPCParams`, and the `NPC` class).

---

## 1. Visual Reference Breakdown (`refer/npc.jpg`)

The village is populated by 5 distinct, cozy anime villager archetypes (`NPCRole`), all sharing a warm, friendly `MeshToonMaterial` anime look, rounded `blob(0.26, 1, 12)` head geometry, curved face cap (`createFaceCap(0.266)`), and strapped straw/leather sandals (`#55402D`), plus a soft `createContactShadow(0.95, 0.42)` under their feet:

1. **Hiroshi — The Village Elder (`elder-man`)**
   - **Look**: Stooped slightly, kind demeanor, holding a wooden walking stick; thick white-silver hair (`#E8E4DC`) and a full white beard (`blob(0.15, 0.9, 8)` + 3 swept beard tufts).
   - **Attire**: Earthy dark-tan traditional kimono (`#7D6447`), wide **indigo-blue obi sash** (`#335F8A`), white inner collar panels, and dark charcoal trousers (`#34302C`).

2. **Yuki — The Village Grandmother (`elder-woman`)**
   - **Look**: Gentle smiling grandmother with silver-grey hair (`#4F565C`) tied in a neat round bun (`blob(0.13, 0.9, 8)` at `(0, 0.14, -0.26)`) and side hair rolls (`x = ±0.21`).
   - **Attire**: Muted **plum-purple kimono top** (`#6B3A58`), long **soft lavender-grey skirt** (`#98869A` flaring to `bottomRadius: 0.37`), cream collar trim (`#E8D9CC`), and sandals (`#55402D`).

3. **Haru — The Cheerful Village Child (`child`)**
   - **Look**: Playful, energetic child (`scale = 0.78`, height `~1.25m`), tousled dark brown hair (`#2A2220`) with 4 upward-swept fringe tufts (`blob(0.08, 0.7, 6)`).
   - **Attire**: Bright **teal-green tunic** (`#368E80`), brown shorts (`#6A513C`), and straw sandals (`#55402D`).

4. **Aoi — The Village Flower Maiden (`maiden`)**
   - **Look**: Cheerful young woman (`expr = 'happy'`) with long dark brown hair (`#2A2220`), center-parted fringe, two long side locks down past her shoulders, and a **pink Sakura flower ornament** (`blob(0.05, 0.6, 7)`, `#F2A2B8`) tucked above her right ear.
   - **Attire**: Cream-white blouse (`#F7EFE1`) with wide sleeves, **forest-green vest bodice** (`#3B7746`) with front lapels and back panel, flowing cream A-line skirt (`bottomRadius: 0.375`) with green hem trim, and sandals (`#55402D`).

5. **Devan — The Village Farmer (`farmer`)**
   - **Look**: Hardy, warm smile (`expr = 'smile'`), wearing a wide conical **straw `kasa` hat** (`cone(0.46, 0.22, 10)` in golden straw `#DDC491` with a wide `0.44m` brim at `y = +0.24`).
   - **Attire**: Earthy brown work vest (`#9D7B4D`) over a tan wrap top, **indigo-blue work trousers** (`#3F5573`), and holding a **wooden farming hoe** (`taperedCylinder` shaft `#5A3E28` + iron blade `#565A5C` angled over his shoulder at `x = 0.42`).

---

## 2. Technical Integration (`src/game/entities/NPC.ts`)

- **Base Rig Layout**:
  - `torso` at `(0, 1.00, 0)`
  - `head` at `(0, 1.55, 0)` with `blob(0.26, 1, 12)` (`skinMat = 0xfce4c8`) + `createFaceCap(0.266)`
  - `armL` at `(-0.30, 1.34, 0)`, `armR` at `(0.30, 1.34, 0)`
  - `legL` at `(-0.14, 0.66, 0)`, `legR` at `(0.14, 0.66, 0)`
  - `createContactShadow(0.95, 0.42)` attached to `this.group`
- **Placement & Wandering Behavior**:
  - Spawn each NPC at logical village coordinates (`elder-man` near the bridge/pagoda path, `elder-woman` near the tea house west road, `maiden` in the flower garden at `(8, 0.2, 4)`, `child` near the plaza/campfire at `(1, 0, 4)`, `farmer` near the rice/vegetable patch at `(-10, 0.2, -16)`).
  - Each NPC wanders within `wanderRadius` (`2.5m–5.0m`) at `speed = 0.85` (`0.95` for child), pausing 3–7s at targets, and turning smoothly (`lerp(..., dt * 5)`) toward the player when interacted with via `talkTo(playerPos)`.