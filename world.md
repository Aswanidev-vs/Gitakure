# World Visual & Technical Blueprint (`refer/s1.jpg` – `refer/s4.jpg`)

This document is a **1-to-1 reconstruction guide** for transforming the Three.js world in Gitakure to match the exact visual style, composition, lighting, and atmosphere shown in `refer/s1.jpg`, `refer/s2.jpg`, `refer/s3.jpg`, and `refer/s4.jpg`.

---

## 1. Visual Identity & Golden-Hour Atmosphere

The reference scenes depict a **cozy, Ghibli/anime-inspired rural Japanese village** in **late-afternoon spring golden hour (17:24 – 17:42)**. Everything feels warm, tactile, and lived-in—never flat, sterile, or procedural-looking.

### 1.1 Color Palette
| Element | Hex / Tone | Notes |
| :--- | :--- | :--- |
| **Sunlight (Key)** | `#FFCC88` → `#FFB066` | Warm amber-gold, low-angle directional light |
| **Sky Zenith** | `#6B9ED9` | Soft cerulean blue |
| **Sky Horizon** | `#FFD7A8` → `#FFE8C2` | Warm peachy-gold haze |
| **Ambient / Shadow Fill** | `#7E8EC2` (sky) / `#4A5240` (ground) | Cool lavender-blue in shadows, never pure black |
| **Distance Fog** | `#D8C7B8` | Warm misty haze blending distant mountains |
| **Dirt Road** | `#C89D6C` (center) / `#9E7850` (edges) | Warm sandy-ochre, compacted earth |
| **Grass** | `#6B8E3D` (lit) / `#436129` (shaded) | Rich olive-emerald, never neon green |
| **Sakura Blossoms** | `#FFB7C5` (highlight) / `#E87A90` (mid) / `#B84A62` (shadow) | Multi-tone pink clusters |
| **Timber / Wood** | `#5C3D28` (dark) / `#7A5236` (weathered) | Warm cedar/cypress |
| **Plaster Walls** | `#F2E8D5` | Warm cream `shikkui`, not pure `#FFFFFF` |
| **Roof Tiles (`Kawara`)** | `#3A3D45` with `#5A606E` specular rim | Dark slate-charcoal |
| **Torii Vermilion** | `#C83E2B` | Deep weathered vermilion red |
| **Shoji / Lantern Glow** | `#FFAA44` (emissive) / `#FF8822` (point light) | Cozy interior warmth |

### 1.2 Renderer & Post-Processing (`src/game/rendering/Renderer.ts`)
- **Tone Mapping**: `THREE.ACESFilmicToneMapping` with `toneMappingExposure = 1.05`–`1.15`.
- **Color Space**: `THREE.SRGBColorSpace`.
- **Shadows**: `THREE.PCFSoftShadowMap`, 2048×2048 shadow map on the sun directional light, tight shadow frustum around the player/village center with `shadow.bias = -0.0005` and `shadow.normalBias = 0.02`.
- **Bloom (Subtle)**: UnrealBloomPass (or selective emissive bloom) with high threshold (`0.85`), low strength (`0.25`–`0.35`), radius (`0.4`) so only shoji windows, stone lanterns, and sun-kissed highlights softly glow.

### 1.3 Lighting & Sky (`src/game/rendering/Lighting.ts`, `SkySystem.ts`)
- **Sun DirectionalLight**:
  - Elevation: **16°–22° above horizon** (5:24–5:42 PM).
  - Azimuth: Back-left or side-back so buildings, trees, and the player cast long, soft diagonal shadows across the dirt road.
  - Intensity: `2.4`–`2.8`.
- **HemisphereLight**:
  - Sky: `#8FAADC`, Ground: `#5E5240`, Intensity: `0.85`–`1.0`.
- **Fog**:
  - `THREE.FogExp2(0xd8c7b8, 0.0045)` (or tuned to world scale) so the distant mountains fade into atmospheric perspective.

---

## 2. Terrain, Roads & Stonework (`src/game/world/TerrainSystem.ts`)

In the references, the ground is **never** a flat green plane with a sharp-edged brown rectangle.

### 2.1 Winding Dirt Road & Splat Blending
- **Path Geometry**: A gentle, winding S-curve main road (`4.5m–6m` wide) branching toward the wooden bridge (`s1.jpg`), the Torii gate (`s2.jpg`), and between rows of houses (`s3.jpg`).
- **Soft Edge Blending**:
  - Use vertex colors or a custom terrain splat-map shader blending **compacted ochre dirt** (`#C89D6C`), **worn path edge** (`#8F744F`), and **lush grass** (`#6B8E3D`).
  - Add subtle wheel-rut/footpath noise (`0.05m`–`0.12m` micro-relief) along the road.
  - Scatter small **pebbles** and **flat stepping stones** along the road edges (`s1.jpg` bottom-left).

### 2.2 Raised Grass Banks & Stone Retaining Walls
- **Elevation**: Houses and yards sit slightly raised (`0.3m–0.6m`) above the main dirt road or stream, supported by **mossy stone retaining walls** (`s2.jpg`, `s3.jpg`).
- **Stonework**: Irregular stacked river-stone blocks (varied scale/rotation, `#7A766E` with `#4E6338` moss tint on top faces).

---

## 3. Water & Bridge (`src/game/world/WaterSystem.ts`, `src/game/procedural/buildings/bridge.ts`)

Visible in `s1.jpg` (right side) and `s2.jpg` (background):
- **Stream / Canal**:
  - Carved `0.6m–1.0m` below the road level, lined with **river boulders**, **mossy stones**, and **reeds/flowers** along the banks.
  - **Water Material**: Semi-transparent (`opacity: 0.82`), cool teal-blue (`#3E6B7A`) with animated dual-scrolling normal maps for gentle ripples, fresnel sky reflection, and subtle white foam/edge darkening where it meets the stones.
- **Curved Wooden Arch Bridge**:
  - Traditional Japanese arched timber bridge (`taiko-bashi` style, gentle curve).
  - Dark weathered wood planks, curved side beams, vertical posts with `giboshi`-style caps, and horizontal railings.
  - Positioned to connect the main village road across the stream toward the Sakura grove (`s1.jpg`).

---

## 4. Architecture (`src/game/procedural/buildings/`)

### 4.1 Village Houses (`Minka` / `Machiya`)
- **Proportions**: 1 to 1.5 stories, grounded on a stone foundation (`0.25m` high) with a **raised wooden veranda (`engawa`)** and 2–3 wooden steps.
- **Walls**: Cream `shikkui` plaster (`#F2E8D5`) framed by dark-brown exposed timber posts and horizontal beams (`#4E3524`).
- **Windows & Doors**:
  - Sliding wooden lattice (`koshi` / `shoji`) windows.
  - **Crucial detail**: Interior shoji panels must use an **emissive warm amber material** (`#FFAA44`, `emissiveIntensity: 1.4`) paired with a low-range `PointLight` (`#FF8822`, distance `6m`, decay `2`) spilling warm light onto the veranda and nearby grass.
- **Roofs**:
  - Dark slate-grey `kawara` tiled gabled roofs with **overhanging eaves** (`0.8m` overhang), exposed underside rafters, and a prominent ridge beam.

### 4.2 Vermilion Torii Gate (`torii.ts`)
- Placed as a major focal landmark (`s1.jpg` center-back, `s2.jpg` right-midground) straddling a stone-stepped path.
- **Colors**: Deep vermilion red (`#C83E2B`) with black stone/wood base pedestals (`kamebara`) and a dark-capped top lintel (`kasagi`).

### 4.3 Distant Multi-Tiered Pagoda (`s1.jpg` center-back)
- 3-to-5-tiered traditional wooden pagoda silhouettes rising above the trees behind the Torii gate, giving the village a clear **skyline anchor**.

---

## 5. Foliage, Sakura & Props (`src/game/world/VegetationSystem.ts`, `src/game/procedural/vegetation/`, `props.ts`)

### 5.1 Sakura (Cherry Blossom) Trees (`sakura.ts`)
- **Trunk & Branches**: Gnarled, dark-brown bark (`#4A352A`) splitting into organic forks.
- **Canopy**: Layered, billowy foliage clusters (not single spheres) using alpha-tested leaf/blossom cards or stylized low-poly puff clusters with **vertex-color gradients** (bright `#FFB7C5` on sun-facing tops, `#B84A62` in undersides).
- **Falling Petals**: Lightweight GPU/instanced particle system drifting gently downward and diagonally in the breeze.

### 5.2 Pines, Deciduous Trees & Bushes
- **Evergreens (`pine.ts`)**: Tall Japanese cedar/pine trees framing the village perimeter and dotting the distant hills.
- **Flowering Bushes & Wildflowers**: Clustered along fences, house foundations, and stream banks—white, soft pink, and yellow blossoms (`#FFF4D6`, `#FFB7C5`, `#FFE066`).
- **Instanced Grass Tufts**: Dense, wind-swaying grass blades/tufts (`InstancedMesh` with custom vertex-shader wind sway) concentrated along road edges, fences, and tree bases—never uniformly covering the dirt road.

### 5.3 Village Props (`props.ts`)
- **Wooden Post-and-Rail Fences**: Low, rustic timber fences (`0.8m` tall) bordering yards and the road (`s2.jpg`, `s3.jpg`, `s4.jpg`).
- **Stone Lanterns (`Tōrō`)**: Carved mossy stone lanterns (`s3.jpg` left foreground) with a warm glowing paper/flame core (`PointLight` + emissive) placed at road intersections and near the Torii gate.

---

## 6. Distant Backdrop & Composition

- **Layered Mountains**:
  - Surround the village valley with 2–3 rings of rolling hills/mountains (`TerrainSystem` outer ring or distant backdrop meshes).
  - Textured with dark pine-green slopes that **desaturate into misty blue-lavender** via `FogExp2`.
- **Camera & Framing (`CameraController.ts`)**:
  - Third-person follow camera (`FOV: 45°–50°`, slightly low-angle over-the-shoulder/back-center) so the player sees the **road leading lines**, **midground architecture/Torii**, and **distant mountains/sky** simultaneously.

---

---

## 7. Exact Spatial Layout & Coordinate Map

Use a right-handed Three.js coordinate system (`+Y` up, `1 unit = 1 meter`).
- **Player Spawn / Village Center**: `(0, 0, 0)` facing `-Z` (north) toward the Torii gate and distant pagoda.
- **Playable Village Core**: `120m × 120m` (`X: [-60, 60]`, `Z: [-60, 60]`), surrounded by a `300m × 300m` outer mountain/hill ring.

### 7.1 Main Dirt Road (`CatmullRomCurve3`, width `5.0m`)
Control points `(x, y, z)`:
1. `(0, 0, 38)` — South entrance
2. `(2, 0, 18)` — Foreground gentle curve
3. `(0, 0, 0)` — Village center (`s3.jpg` / `s2.jpg` view)
4. `(-4, 0, -18)` — Curves slightly left past the main house
5. `(-2, 0, -36)` — Approaches the Vermilion Torii Gate
6. `(0, 0.4, -52)` — Rises slightly through the Torii toward the shrine/pagoda

**Branching Path (to Bridge, `s1.jpg`)**:
- Starts at `(2, 0, 6)` → curves east to `(12, 0, 2)` → crosses bridge at `(18, 0.8, -2)` → continues to `(28, 0.2, -8)` (Sakura grove).

### 7.2 Stream / Canal (`CatmullRomCurve3`, width `4.5m`, bed depth `-0.9m`, water level `y = -0.25m`)
Control points `(x, y, z)`:
1. `(22, -0.9, 35)`
2. `(18, -0.9, 14)`
3. `(18, -0.9, -2)` — Passes directly under the **Curved Wooden Arch Bridge**
4. `(14, -0.9, -20)`
5. `(8, -0.9, -40)`

### 7.3 Key Landmarks & Building Footprints
| Structure | Position `(x, y, z)` | Rotation `Y` | Dimensions / Notes |
| :--- | :--- | :--- | :--- |
| **House 1 (West Foreground, `s1.jpg`/`s2.jpg`)** | `(-11, 0.35, 8)` | `+0.25 rad` | `9m × 7m`, raised on `0.35m` stone pad, veranda facing road |
| **House 2 (East Foreground, `s3.jpg`)** | `(10, 0.35, 16)` | `-0.35 rad` | `8m × 6.5m`, fenced yard |
| **House 3 (West Midground, `s2.jpg`)** | `(-13, 0.35, -14)` | `+0.15 rad` | `10m × 7.5m`, glowing shoji windows |
| **House 4 (East Midground, `s3.jpg`)** | `(11, 0.35, -18)` | `-0.20 rad` | `8.5m × 6.5m` |
| **Curved Wooden Bridge (`bridge.ts`)** | `(18, 0.0, -2)` | `0.0 rad` (spans X) | `6.5m` span, `2.6m` wide, `0.85m` arch apex |
| **Vermilion Torii Gate (`torii.ts`)** | `(-1, 0.2, -38)` | `0.05 rad` | `5.2m` wide, `4.8m` tall, straddles main road |
| **Distant Pagoda (`s1.jpg`)** | `(0, 2.5, -72)` | `0.0 rad` | 4-tiered silhouette, `14m` tall, framed behind Torii |
| **Hero Sakura Trees (`sakura.ts`)** | `(22, 0.2, -10)`, `(-18, 0.3, -26)`, `(16, 0.2, -32)` | Random | `7m–9m` tall, `6m–8m` canopy spread |
| **Stone Lanterns (`tōrō`)** | `(-3.5, 0, 6)`, `(3.5, 0, -10)`, `(-4.5, 0.2, -35)`, `(2.5, 0.2, -35)` | Facing road | `1.6m` tall, warm `PointLight` (`#FF8822`, `intensity: 2.5`, `distance: 7`) |

---

## 8. Concrete Three.js Shader & Material Recipes

### 8.1 Sky Dome (`SkySystem.ts`)
Use a `THREE.SphereGeometry(280, 32, 24)` with `THREE.BackSide` and a custom `ShaderMaterial`:
- **Uniforms**: `uTopColor` (`#6B9ED9`), `uHorizonColor` (`#FFD7A8`), `uSunDir` (`normalize(vec3(-0.45, 0.32, -0.83))`), `uSunColor` (`#FFF3D6`).
- **Fragment**:
  - `float h = normalize(vWorldPos).y;`
  - `vec3 sky = mix(uHorizonColor, uTopColor, pow(max(h, 0.0), 0.55));`
  - Add sun disc + soft Mie halo: `float sunDot = max(dot(normalize(vWorldPos), uSunDir), 0.0);`
  - `sky += uSunColor * (smoothstep(0.9985, 0.9995, sunDot) * 2.0 + pow(sunDot, 24.0) * 0.45);`

### 8.2 Terrain Splat / Vertex-Color Blending (`TerrainSystem.ts`)
- Subdivide terrain mesh (`160 × 160` segments over `160m × 160m`).
- Compute per-vertex `roadWeight` (distance to road/branch `CatmullRomCurve3` with `smoothstep(2.2, 3.8, dist)` + simplex noise `±0.4m` for organic ragged edges).
- **Vertex Color Attributes**:
  - `roadWeight = 0` → Dirt `#C89D6C` (center) to `#9E7850` (edge).
  - `roadWeight = 1` → Grass `#6B8E3D` with subtle macro-noise variation (`#587A30` to `#789B46`).
- Use `MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 })`.

### 8.3 Stream Water Shader (`WaterSystem.ts`)
- Plane/ribbon mesh following the stream spline at `y = -0.25m`.
- `ShaderMaterial` (transparent: `true`):
  - **Ripples**: Two scrolling sine/noise wave normals (`uTime * 0.4` and `uTime * -0.25`).
  - **Fresnel**: `float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);`
  - **Color**: `mix(vec3(0.18, 0.38, 0.44), uHorizonColor * 0.85, fresnel * 0.65)`.
  - **Opacity**: `0.78 + fresnel * 0.18`.

### 8.4 Instanced Grass Wind Sway (`VegetationSystem.ts`)
- Use `THREE.InstancedMesh` (3,000–5,000 tufts) placed **only** where `roadWeight > 0.65` and `y > -0.1` (never on the dirt road or underwater).
- Inject `onBeforeCompile` into `MeshStandardMaterial`:
  - In vertex shader: `float sway = sin(uTime * 1.8 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.5) * 0.12 * position.y;`
  - `transformed.x += sway; transformed.z += sway * 0.5;`

---

## 9. Existing `glb/` Asset Mapping & Procedural Integration

Combine your existing `glb/` models with procedural architecture to avoid flat primitives:
- **Rocks & Retaining Walls**: `glb/Rock Medium*.glb`, `glb/Rocks.glb` (scale `0.6–1.4`, random Y-rotation) along the stream banks and house foundation edges.
- **Stepping Stones & Pebbles**: `glb/Rock Path Round*.glb`, `glb/Pebble Round*.glb` scattered along road edges.
- **Bushes & Wildflowers**: `glb/Bush with Flowers.glb`, `glb/Flower Group*.glb`, `glb/Fern.glb` clustered around wooden fences (`props.ts`), house verandas, and bridge approaches.
- **Evergreens**: `glb/Pine*.glb` placed in rings around `radius > 28m` and on the outer hills.
- **Grass Tufts**: `glb/Grass*.glb` (or instanced crossed-quad blades) for dense road-edge greenery.

---

## 10. Implementation Checklist for Three.js

1. **Lighting & Sky First**: Set `Renderer` to `ACESFilmicToneMapping`, add `SkySystem` golden-hour gradient + `FogExp2(0xd8c7b8, 0.0045)`, and tune `DirectionalLight` (18° elevation, `#FFCC88`) + `HemisphereLight`.
2. **Terrain & Road**: Build heightmap with vertex-color/splat-blended winding dirt road (`CatmullRomCurve3`), raised house pads (`+0.35m`), and mossy stone retaining walls.
3. **Water & Bridge**: Carve the stream channel (`y = -0.9m`), add animated reflective water shader (`y = -0.25m`), boulder banks, and the curved wooden arch bridge at `(18, 0, -2)`.
4. **Village Layout (`VillageGenerator.ts`)**: Place the 4 `minka` houses at the exact coordinates above with glowing amber shoji windows (`#FFAA44` emissive + `PointLight`), the vermilion Torii gate at `(-1, 0.2, -38)`, and the distant pagoda at `(0, 2.5, -72)`.
5. **Foliage & Props**: Populate Sakura trees with drifting petal particles, `glb/` pines/bushes/flowers, instanced wind-swaying grass along road edges, wooden fences, and glowing stone `tōrō` lanterns.
6. **Performance**: Use `THREE.InstancedMesh` for grass, flowers, pebbles, fence posts, and distant pines; merge static house sub-meshes where possible.
