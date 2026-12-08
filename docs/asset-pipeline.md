# 3D Asset Pipeline & Sourcing Record

Date: 2026-12-08 · Tooling: three-ws MCP (148 tools), context7 (Three.js docs)
No source files were changed for this work. Everything here lives under
`public/assets/` plus this document and `asset-manifest.json`.

## 1. What this three-ws deployment actually exposes

Verified against the live tool catalog (not assumed):

| Capability | Tool(s) present | Status |
| --- | --- | --- |
| CC0 object / character / animation catalog | `search_catalog`, `get_catalog_item`, `get_item_source` | Available, free |
| Animation preset library (113 clips) | `list_animations`, `apply_animation` | Available |
| Text-to-motion | `text_to_animation` | **Unconfigured** — `GCP_TEXT2MOTION_URL unset` |
| Model inspection / optimization / validation | `inspect_model`, `optimize_model`, `validate_model`, `diff_models` | Available |
| Avatar listing / rendering | `list_my_avatars`, `render_avatar`, `render_avatar_image` | Available |
| Mesh generation, rigging, avatar forging | `mesh_forge`, `rig_mesh`, `forge_avatar` | **Not exposed in this deployment** |

The last row is the important limit: this session cannot manufacture a new
mesh or rig. The three.ws platform documents Forge (text/image → 3D) and
auto-rigging, but those MCP tools are simply not in this server's catalog, and
their exact call signatures must not be guessed. When they are enabled, read
them from the live catalog or `search_docs` first.

## 2. Sourced assets (downloaded, ready to load)

All paths are relative to the served `public/` root.

| Manifest id | File | three-ws source | License | Notes |
| --- | --- | --- | --- | --- |
| `player_mito` | `assets/models/characters/player_mito.glb` | Avatar `2edc801e-f82d-40e4-af1e-3a5cd71b6806` ("mito", owned by this account) | User-owned | Ready Player Me rig: 145 nodes, 10 skinned meshes, 67 joints, 12,166 tris, 1.16 MB, no embedded clips. RPM bone names are Mixamo-style (`Hips`, `Spine`, …), so Mixamo clips bind by name |
| `npc_peasant` | `assets/models/characters/npc_peasant.glb` | `character:peasant-man` | Mixamo | 1 skinned mesh, 43 joints, embedded clip `mixamo.com`, ~2.05 m tall. Bones are prefixed `mixamorig:` |
| `kerala_diya_lantern` | `assets/models/props/kerala_diya_lantern.glb` | `object:brass_diya_lantern` | CC0 | Brass hanging diya, 0.12 × 0.29 × 0.12 m |
| `oil_lamp` | `assets/models/props/oil_lamp.glb` | `object:vintage_oil_lamp` | CC0 | 0.22 × 0.80 × 0.22 m |
| `brass_pot` | `assets/models/props/brass_pot.glb` | `object:brass_pot_01` | CC0 | 0.30 m across; cooking prop |
| `fishermans_hat` | `assets/models/props/fishermans_hat.glb` | `object:fishermans_hat` | CC0 | 0.35 m wide |
| `fish_knife` | `assets/models/props/fish_knife.glb` | `object:fish_knife` | CC0 | 0.17 m long |
| `bananas` | `assets/models/crops/bananas.glb` | `object:bananas` | CC0 | 0.26 m bunch; Kerala crop prop |

A full-body portrait rendered by three-ws (`render_avatar_image`) is saved at
`public/assets/portraits/player_mito.png`.

## 2b. Where the animals, crops and NPC models actually live

Most of these were never GLB assets, so `bananas.glb` being the only crop GLB
is not a gap:

- **Animals are procedural meshes.** `src/game/gameplay/animals/meshes.ts`
  builds chicken, goat, cow, deer, boar and pheasant from Three.js primitives;
  `rules.ts` defines the farm/wild kinds and `AnimalSystem.ts` /
  `HuntingSystem.ts` drive them. The three-ws catalog has no animal models
  (searches for cow, chicken, dog, boar and deer returned nothing suitable), so
  there is nothing to source.
- **Crops are procedural plots.** `src/game/gameplay/farming/FarmingSystem.ts`
  grows rice, banana and green chilli from shared stem/leaf geometry with a
  per-crop fruit material; `plotLogic.ts` maps `seed_rice`/`seed_banana`/
  `seed_chili` to their crops. `bananas.glb` is a decorative fruit prop, not
  the farming system.
- **NPCs are procedural rigs** built in `src/game/entities/NPC.ts` (maiden,
  elder man, elder woman, child, farmer). `npc_peasant.glb` is an optional
  rigged GLB alternative.
- **The player characters already match the reference art** in
  `CharacterFactory.ts`: Mika (female) is the red kimono with cream floral
  skirt, olive obi, sakura motifs and blossom hairpin; the Traveler (male) is
  the cream open shirt over a dark inner top, patterned brown sash, dark baggy
  trousers and sandals with tousled dark hair. The `characterModel` setting now
  persists the choice and re-applies it at boot.

Optional higher-fidelity GLB bases from the three-ws public gallery (not
shipped because gallery avatars have no explicit redistribution licence):
"Woman In A Layered Japanese Kimono With An Obi Sash" (avatar
`c1ac3329-7c5e-4e99-9aaf-ea825334d14d`) and "Cel-Shaded Anime Swordsman With
Spiky Hair" (`54b63d21-8ab8-4ea3-b10a-ad802dcd5816`).

### Model validation of the player avatar (three-ws `validate_model` / `optimize_model`)

- Khronos validator: **0 errors**, 12 warnings (runtime-generated tangent space
  on 5 primitives, 8 skinned meshes that are not scene roots, empty nodes).
- `optimize_model`: "Model looks well-optimized for web delivery."
- Required GLTF extensions: `EXT_meshopt_compression`, `EXT_texture_webp`,
  `KHR_mesh_quantization`. **The existing `AssetManager` uses a bare
  `GLTFLoader`, so it will reject this GLB until `MeshoptDecoder` is wired in**
  (`three/addons/libs/meshopt_decoder.module.js`).

## 3. Animation clips (CC0, saved under `public/assets/animations/`)

Each file is a Three.js `AnimationClip` JSON (156 tracks, Mixamo bone names,
first track `Hips.position`).

| File | three-ws catalog id | Duration | Game use |
| --- | --- | --- | --- |
| `idle.json` | `animation:m2m-base-idle-lantern` | 2.50 s | idle |
| `walk.json` | `animation:m2m-base-walk` | 1.67 s | walk |
| `swim.json` | `animation:m2m-base-swim-fwd` | 1.67 s | swim |
| `swim_idle.json` | `animation:m2m-base-swim-idle` | 4.17 s | tread water |
| `fish_cast.json` | `animation:m2m-mocap-fishing-cast` | 2.95 s | fish_cast |
| `fish_reel.json` | `animation:m2m-mocap-fishing-reel` | 1.45 s | fish_reel |
| `fish_catch.json` | `animation:m2m-mocap-fishing-catch` | 2.05 s | fish_catch |
| `farm_harvest.json` | `animation:m2m-base-farm-harvest` | 2.33 s | harvest |
| `farm_plant.json` | `animation:m2m-base-farm-plantseed` | 2.79 s | plant seeds |

### Retargeted player clips (`public/assets/animations/player/`)

Generated with three-ws `apply_animation` against the player avatar URL. Each
file is a wrapper whose `.clip` is the retargeted `AnimationClip` JSON; every
file matched **53/53** tracks with **0 unmapped bones**.

| File | three-ws preset | Duration | Loop | Size |
| --- | --- | --- | --- | --- |
| `idle.json` | `idle` | 15.80 s | yes | 2.49 MB |
| `walk.json` | `walk` | 0.97 s | yes | 0.16 MB |
| `run.json` | `jog` | 0.83 s | yes | 0.13 MB |
| `jump.json` | `jump` | 1.87 s | no | 0.29 MB |
| `farm_till.json` | `digging` | 4.83 s | yes | 0.66 MB |
| `farm_water.json` | `farm-watering` | 5.58 s | no | 1.75 MB |

### Requested clip → best available source

| Requested | Source | Status |
| --- | --- | --- |
| `idle` | preset `idle` / catalog `m2m-base-idle-lantern` | Sourced |
| `walk` | preset `walk` / catalog `m2m-base-walk` | Sourced |
| `run` | preset `jog` | Retargeted (`player/run.json`) |
| `jump` | preset `jump` | Retargeted (`player/jump.json`) |
| `swim` | catalog `m2m-base-swim-fwd` | Sourced |
| `fish_cast` | catalog `m2m-mocap-fishing-cast` | Sourced |
| `fish_reel` | catalog `m2m-mocap-fishing-reel` | Sourced |
| `farm_till` | preset `digging` | Retargeted (`player/farm_till.json`) |
| `farm_water` | preset `farm-watering` | Retargeted (`player/farm_water.json`) |
| `pet` | none — searched `pet`, `stir`, `knead` | Needs text-to-motion (unconfigured) |
| `cook` | none — same search | Needs text-to-motion (unconfigured) |

The 113 preset names are real library entries (`list_animations`), so
`apply_animation` can be used later with an exact name.

## 4. Rig compatibility (read before wiring clips)

Verified by matching every clip track's bone name against each GLB's node names:

- `player_mito` (Ready Player Me) uses unprefixed Mixamo bone names (`Hips`,
  `Spine`, `LeftArm`, …). **All 9 catalog clips match 50/50 bones and all 6
  retargeted clips match 53/53**, so they bind by name. The retargeted files
  additionally carry a hip-scale correction from three-ws.
- `npc_peasant` uses the `mixamorig:` prefix (`mixamorig:Hips`, …), so the same
  clips match **0/50** until the prefix is stripped (or the model is retargeted).
  This is a one-line normalisation, not a rig incompatibility.
- Use `SkeletonUtils.clone()` for skinned instances; `Object3D.clone()` shares
  the skeleton and breaks independent playback.
- `text_to_animation` would cover `pet`/`cook`, but it is unconfigured in this
  deployment.

## 5. Clip loading convention for the code agent

`asset-manifest.json` lists logical clip names per model. Resolve them as:

1. an embedded `gltf.animations` clip with that name, else
2. `assets/animations/player/<name>.json` (retargeted player clips; read
   `wrapper.clip`), else
3. `assets/animations/<name>.json` (canonical Mixamo clips).

## 6. Missing assets and how to unblock them

The catalog is a Polyhaven/Mixamo library; it has no game-ready torii, bamboo,
terraced paddy, Kerala house, kominka, backwater boat, farm animals, rice or
spice crops, cooking hearth, or fishing rod. Searches for `torii`, `bamboo`,
`palm`, `rice`, `cow`, `chicken`, `boar`, `deer`, `hearth`, `fishing rod`,
`shrine` and `temple` returned no suitable items (the "palm"/"boar" hits were
unrelated objects).

These must come from three.ws Forge / rigging (tools not exposed here), or
from the repo's existing procedural generators. The game already creates:

- coconut palms: `src/game/procedural/vegetation/palm.ts`
- torii, kominka-style buildings, stone lanterns: `src/game/world/VillageGenerator.ts`
- wild boar/deer-adjacent wildlife behaviour: `src/game/world/WildernessSystem.ts`
- cat companion: `src/game/entities/Cat.ts`

When Forge/rig tools are enabled, follow the live catalog signatures rather
than guessing them; the three.ws docs describe the Forge and auto-rig flows at
`https://three.ws/docs` (sections `mcp-studio`, `agent-abilities/chapters/01-the-body`,
`3d-asset-pipeline`).

## 7. Licenses

- Polyhaven objects and `m2m-*` animation clips: CC0.
- Mixamo characters: Adobe Mixamo license (free for game use, no raw-asset
  redistribution); keep attribution and do not republish the GLB standalone.
- `player_mito.glb`: the account owner's own avatar.
- Quaternius nature pack already in `public/glb/`: CC0 (see `README.md`).
