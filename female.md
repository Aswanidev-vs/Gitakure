# Female Protagonist ("Mika") — 1-to-1 Three.js Replication Blueprint (`refer/mc-and-fmc.jpg`, `refer/Sakura Kimono Girl with Olive Obi.png`)

This document is a **1-to-1 reconstruction guide** for the female player character in `refer/mc-and-fmc.jpg` and `refer/Sakura Kimono Girl with Olive Obi.png`, integrating directly with `src/game/entities/CharacterFactory.ts` (`buildFemaleCharacter`), `src/game/entities/RiggedCharacter.ts`, and `src/game/entities/Player.ts`.

---

## 1. Visual Reference Breakdown (`refer/mc-and-fmc.jpg` & `refer/Sakura Kimono Girl with Olive Obi.png`)

- **Archetype**: Graceful anime heroine (`Mika`), wearing a traditional crimson floral kimono or olive-obi Sakura kimono variant.
- **Silhouette & Proportions**: `1.62m` height, soft 6.2-head anime proportions; slender waist, flowing A-line kimono skirt, graceful posture.
- **Skin Tone**: Soft warm porcelain-peach (`#F6CBA8` base, subtle warm jaw shading `rgba(150,88,56,0.22)`, rosy cheek blush `rgba(236,120,136,0.40)`).
- **Hairstyle**: Glossy dark chestnut-black hair (`#2B2223` with `#3D2E2E` sheen), soft rounded crown, staggered wispy fringe (`bangs`), long face-framing side locks down past the jaw, tied into a **low side ponytail** over the right shoulder with a crimson tie (`#852631`) and a **pink five-petal Sakura blossom hairpin** (`#F2A2B8` petals, `#F2C85A` gold center).
- **Facial Features** (`createAnimeFaceTexture('female', ...)`):
  - Large, bright expressive anime eyes (`#FDF7EF` sclera, amber-brown gradient iris, double specular catchlights, delicate dark upper lashes).
  - Soft arched eyebrows, small nose dot, gentle curved smile.
- **Outfit**:
  - **Kimono Top & Sleeves**: Deep cherry-crimson kimono (`#A83443` with dark trim `#852631`), wide elbow-length `furisode`-style flared sleeves, and layered cream inner collar panels (`#F4E7D0`) crossed left-over-right at the neckline.
  - **Obi Belt**: Dark olive-charcoal obi sash (`#3A3634` at waist `y = 0.96`) tied at the back (`z = -0.26`) in a traditional compact knot with looped ends and short hanging tails.
  - **Skirt (`susohiki` / A-line)**: Flowing crimson A-line skirt (`#9B2D3C` with hem trim `#7A2130`) flaring from the waist to `y = 0.19`, featuring subtle vertical fabric pleat lines.
  - **Feet**: Bare feet or low wooden `geta`/`zori` sandals (`#5A3F2B`) with crossing toe straps.

---

## 2. Skeleton, Rigging & Animation Contract (`CharacterFactory.ts` & `Player.ts`)

Must implement the `CharacterRig` interface in `src/game/entities/CharacterFactory.ts`:

| Node Property | Type | Local Pivot Position `(x, y, z)` | Scale & Geometry Spec |
| :--- | :--- | :--- | :--- |
| `root` | `THREE.Group` | `(0, 0, 0)` | Ground plane at `y = 0`; soles sit on `y = 0`. |
| `torso` | `THREE.Group` | `(0, 1.16, 0)` | Tapered 10-sided kimono torso (`topRadius: 0.22, bottomRadius: 0.27, height: 0.46`), obi sash at `y = -0.20`, A-line skirt at `y = -0.80`. |
| `head` | `THREE.Group` | `(0, 0.56, 0)` (rel. to `torso` → `y = 1.72`) | `scale = 0.70` on a `0.285` radius sphere (`blob(0.285, 1, 12)`). |
| `armL` | `THREE.Group` | `(-0.285, 0.22, 0)` (rel. to `torso`) | Left flared crimson kimono sleeve + hand. |
| `armR` | `THREE.Group` | `(0.285, 0.22, 0)` (rel. to `torso`) | Right flared crimson kimono sleeve + hand. |
| `legL` | `THREE.Group` | `(-0.13, 0.60, 0)` (rel. to `root`) | Left bare leg + strapped wooden/sandal foot. |
| `legR` | `THREE.Group` | `(0.13, 0.60, 0)` (rel. to `root`) | Right bare leg + strapped wooden/sandal foot. |
| `hairExtra` | `THREE.Object3D` | `ponytail` (`(0.14, -0.02, -0.25)` on `head`) | Low side ponytail group for secondary hair swing/bob motion. |

---

## 3. Step-by-Step Procedural Geometry & Material Recipe (`CharacterFactory.ts`)

1. **Materials (`MeshToonMaterial`)**:
   - `skin = toon(0xf6cba8)` — face, neck, hands, lower legs.
   - `red = toon(0xa83443)` — kimono top, flared sleeves, rounded shoulders.
   - `redDark = toon(0x852631)` — sleeve cuff trim, ponytail ribbon tie.
   - `cream = toon(0xf4e7d0)` — crossed collar panels at the neckline.
   - `obi = toon(0x3a3634)` — olive-charcoal waist belt, back knot, and tails.
   - `skirtRed = toon(0x9b2d3c)` & `skirtDark = toon(0x7a2130)` — pleated A-line skirt and vertical pleat strips.
   - `hair = toon(0x2b2223)` & `hairLight = toon(0x3d2e2e)` — glossy dark hair.
   - `pink = toon(0xf2a2b8)` & `gold = toon(0xf2c85a)` — 5-petal blossom hairpin (`blossom()`).
   - `sandal = toon(0x5a3f2b)` — sandal soles and toe thong straps.

2. **Skirt Geometry & Motion**:
   - Pleated A-line skirt `taperedCylinder(0.41, 0.22, 0.68, 12)` at `y = -0.80` relative to `torso`, with 4 dark vertical pleat ribs at `x = [-0.24, -0.12, 0.12, 0.24], z = 0.30`.

3. **Hair & Blossom Hairpin**:
   - Rounded crown `blob(0.305, 0.74, 12)`, back volume `blob(0.26, 0.95, 10)`, and nape coverage `blob(0.16, 0.90, 9)`.
   - 5 staggered rounded fringe strands (`bangs`) across the forehead.
   - Two long face-framing side locks (`taperedCylinder(0.062, 0.028, 0.4, 7)`) at `x = ±0.235, y = -0.30, z = 0.12`.
   - Low side ponytail (`ponytail` group) over the right shoulder tied with `redDark` ribbons and accented with a `blossom()` Sakura hairpin.

---

## 4. Lighting & Toon Shading Behavior

- Casts clean golden-hour shadows (`skinned.castShadow = true`) and pairs with `contactShadow.ts` at `y = 0.02`.
- Warm rim highlights on hair and kimono shoulders when facing the low afternoon sun.