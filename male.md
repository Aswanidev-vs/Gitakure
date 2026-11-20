# Male Protagonist ("Traveler") — 1-to-1 Three.js Replication Blueprint (`refer/mc-and-fmc.jpg`)

This document is a **1-to-1 reconstruction guide** for the male player character in `refer/mc-and-fmc.jpg`, integrating directly with `src/game/entities/CharacterFactory.ts` (`CharacterRig`), `src/game/entities/RiggedCharacter.ts`, and `src/game/entities/Player.ts`.

---

## 1. Visual Reference Breakdown (`refer/mc-and-fmc.jpg`)

- **Archetype**: Young Japanese anime wanderer (`Traveler` / `tabibito`).
- **Silhouette & Proportions**: `1.72m` total height, 6.5-head anime proportions; slender but athletic build, relaxed upright posture.
- **Skin Tone**: Warm fair peach (`#F2C4A0` base, soft cheek warmth `#EAA888`).
- **Hairstyle**: Short, tousled dark brown-black layered hair (`#2A2321` with `#3E312C` warm-brown highlight strands), side-swept fringe falling softly over the forehead, slight ear-covering side tufts, and natural nape layers.
- **Facial Features** (`createAnimeFaceTexture('male', ...)`):
  - Soft, tapered jawline.
  - Expressive large anime eyes (`#FDF7EF` sclera, dark-to-honey-brown gradient iris `#2C1F1C` → `#B07A4C`, bright double catchlights) with soft dark upper lash lines and slightly straighter, masculine eyebrows (`rgba(48,34,26,0.85)`).
  - Subtle nose line, warm gentle smile.
- **Outfit**:
  - **Top**: Loose, warm ivory/linen long-sleeve tunic (`#E8D6B2` with shadow folds `#D4BD96`) featuring an open **dark V-neck collar** (`#38332F` inner shirt beneath) and folded lapels.
  - **Waist**: Warm tan leather/cloth sash belt (`#C9985F`) tied at the left hip with two short hanging sash tails.
  - **Bottoms**: Cropped, slightly baggy dark umber-brown trousers (`#4D3D30`) ending mid-calf, paired with straw/leather sandals (`#4A3829`).

---

## 2. Skeleton, Rigging & Animation Contract (`CharacterFactory.ts` & `Player.ts`)

Must implement the `CharacterRig` interface in `src/game/entities/CharacterFactory.ts` so `Player.ts` drives it seamlessly:

| Node Property | Type | Local Pivot Position `(x, y, z)` | Scale & Geometry Spec |
| :--- | :--- | :--- | :--- |
| `root` | `THREE.Group` | `(0, 0, 0)` | Ground plane at `y = 0`; soles sit on `y = 0`. |
| `torso` | `THREE.Group` | `(0, 1.20, 0)` | Tapered 10-sided cylinder `topRadius: 0.24, bottomRadius: 0.28, height: 0.50` (`#E8D6B2`). |
| `head` | `THREE.Group` | `(0, 0.62, 0)` (rel. to `torso` → `y = 1.82`) | `scale = 0.70` on a `0.275` radius sphere (`blob(0.275, 1, 12)`). |
| `armL` | `THREE.Group` | `(-0.32, 0.27, 0)` (rel. to `torso`) | Left sleeve + forearm + hand; pivots at shoulder for swing. |
| `armR` | `THREE.Group` | `(0.32, 0.27, 0)` (rel. to `torso`) | Right sleeve + forearm + hand; pivots at shoulder for swing. |
| `legL` | `THREE.Group` | `(-0.15, 0.82, 0)` (rel. to `root`) | Left trouser leg + bare shin + strapped sandal. |
| `legR` | `THREE.Group` | `(0.15, 0.82, 0)` (rel. to `root`) | Right trouser leg + bare shin + strapped sandal. |

---

## 3. Step-by-Step Procedural Geometry & Material Recipe (`CharacterFactory.ts`)

1. **Materials (`MeshToonMaterial`)**:
   - `skin = toon(0xf2c4a0)` — face, neck, forearms, lower calves.
   - `cream = toon(0xe8d6b2)` — tunic main body, upper sleeves, collar lapels.
   - `creamShade = toon(0xd4bd96)` — folded collar edge / fabric accent.
   - `inner = toon(0x38332f)` — inner V-neck chest panel.
   - `sash = toon(0xc9985f)` — waist obi/sash belt and left-hip hanging tie.
   - `pants = toon(0x4d3d30)` — cropped trousers.
   - `hair = toon(0x2a2321)` & `hairLight = toon(0x3e312c)` — layered tousled hair.
   - `sandal = toon(0x4a3829)` — flat soles and crossing sandal straps.

2. **Face Texture (`createAnimeFaceTexture('male', 'neutral', '#f2c4a0')`)**:
   - Mapped onto `createFaceCap(0.281)` on a `MeshToonMaterial({ map: faceTex })`.
   - Supports runtime expression swaps via `setExpression('neutral' | 'happy' | 'smile' | 'side')`.

3. **Hair Geometry**:
   - Back/crown volume: `blob(0.29, 0.78, 12)` at `(0, 0.11, -0.04)` and nape `blob(0.20, 0.90, 10)` at `(0, -0.02, -0.14)`.
   - 5 layered wave locks across the fringe (`waveSpots`) alternating `hair` and `hairLight` with `rz` rotations (`-0.55` to `+0.55`).
   - Two tapered side-burn locks framing the ears at `x = ±0.24, y = -0.24, z = 0.11`.

---

## 4. Lighting & Toon Shading Behavior

- Responds to the golden-hour `DirectionalLight` (`#FFCC88`) and cool `HemisphereLight` shadows defined in `world.md`.
- `skinned.castShadow = true` on all meshes (`contactShadow.ts` beneath feet for soft grounding occlusion).