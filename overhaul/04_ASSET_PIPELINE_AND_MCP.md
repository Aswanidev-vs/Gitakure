# GITAKURE — Asset Pipeline and MCP Integration

## Available MCPs (no new ones needed)

| MCP | Purpose | Relevance |
|---|---|---|
| `three-ws` | Free CC0 assets, animations, TTS, text-to-animation, image generation | **Primary asset source** |
| `threejsresources` | Three.js guides (particles, cloth, fire, god rays, etc.) | Visual effects reference |
| `context7` | Library docs (Three.js, Vue, etc.) | API reference |
| `playwright` | Browser testing | Verification |
| `wasmer` | Deployment hosting | Optional |

**No additional MCPs need to be added.** The current MCPs provide everything needed.

---

## three-ws MCP Asset Catalog

### Free CC0 Assets

| Type | Count | Source | License | How to use |
|---|---|---|---|---|
| Rigged characters | 107 | Mixamo | CC0 | `search_catalog({ query: "character", kind: "character" })` |
| Animation clips | 219 | Mixamo CC0 | CC0 1.0 | `list_animations()` + `apply_animation()` |
| Props/objects | 511 | Polyhaven | CC0 | `search_catalog({ query: "brass pot", kind: "object" })` |

### Paid Tools (small cost)

| Tool | Cost | Purpose |
|---|---|---|
| `image_generate` | $0.02/image | 2D images for textures, concept art |
| `tts` | $0.001/line | Voice lines for villagers |
| `apply_animation` | $0.02/call | Bake animation clips onto rigs |
| `validate_model` | $0.01/call | Validate GLB files |
| `optimize_model` | $0.05/call | Optimize GLB files |

### Asset Sourcing Workflow

1. **Search**: `three-ws.search_catalog({ query: "brass pot", limit: 10 })`
2. **Get source**: `three-ws.get_item_source({ id: "object:brass_pot_01" })`
3. **Download**: Use the returned `glb_url` or `url` to download the GLB
4. **Integrate**: Add to `asset-manifest.json`, load via `GLTFLoader`
5. **Bake animations**: `three-ws.apply_animation({ model_url, animations: ["idle","walk"], format: "clip" })`

### Style Filters for Asset Sourcing

When sourcing from the catalog, filter for:
- **Characters**: Mixamo characters with simple clothing (not armor/fantasy). Look for: "abe", "aj", "alex", "arissa", "amy"
- **Props**: Polyhaven items with "wooden", "brass", "ceramic", "stone", "natural", "rustic", "vintage" tags
- **Animations**: Locomotion, farming, gestures (not combat/dance for the core loop)
- **Avoid**: Modern props, fantasy weapons, sci-fi items, cartoonish characters

### Style Keywords for Searching

**Characters:**
- "simple clothing", "casual", "peasant", "villager", "farmer", "elder", "maiden", "child"
- Avoid: "soldier", "knight", "wizard", "sci-fi", "cyberpunk", "fantasy"

**Props:**
- "wooden", "brass", "ceramic", "stone", "natural", "rustic", "vintage", "aged"
- "pot", "vase", "lantern", "bench", "basket", "rope", "barrel", "crate"
- "plant", "flower", "tree", "bush", "fern", "grass"
- Avoid: "modern", "plastic", "metal", "industrial", "electronic"

**Animations:**
- "idle", "walk", "run", "wave", "nod", "bow", "celebrate", "sit", "stand"
- "farm", "dig", "plant", "water", "harvest", "pick", "carry"
- "talk", "gesture", "think", "shrug", "point"
- Avoid: "dance", "combat", "sport", "fitness" (for core loop)

---

## Asset Integration Pipeline

### 1. Download GLB

```bash
curl -L -o public/assets/models/characters/arissa.glb \
  "https://three.ws/cdn/avatars/mixamo/glb/arissa.glb"
```

### 2. Add to Asset Manifest

```json
{
  "models": {
    "arissa": {
      "path": "assets/models/characters/arissa.glb",
      "scale": 1.0,
      "clips": ["idle", "walk", "run", "wave"],
      "category": "character"
    }
  }
}
```

### 3. Load via GLTFLoader

```typescript
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.load('/assets/models/characters/arissa.glb', (gltf) => {
  scene.add(gltf.scene);
  // Play embedded or baked animations
  const mixer = new THREE.AnimationMixer(gltf.scene);
  if (gltf.animations.length > 0) {
    mixer.clipAction(gltf.animations[0]).play();
  }
});
```

### 4. Bake Animation Clips

```typescript
const result = await apply_animation({
  model_url: "https://three.ws/cdn/avatars/mixamo/glb/arissa.glb",
  animations: ["idle", "walk", "jog", "wave", "celebrate"],
  format: "clip",
});
// Save each clip as JSON in public/assets/animations/
for (const clip of result.clips) {
  // write to public/assets/animations/arissa_${clip.name}.json
}
```

### 5. Load Baked Clips

```typescript
import { AnimationClip } from 'three';
const clipJson = await fetch('/assets/animations/arissa_walk.json').then(r => r.json());
const clip = AnimationClip.parse(clipJson);
mixer.clipAction(clip).play();
```

---

## Asset Quality Checklist

Before integrating any asset, verify:

- [ ] GLB parses successfully
- [ ] World scale is correct (1 unit = 1 metre)
- [ ] Y-up orientation
- [ ] -Z forward direction
- [ ] Ground contact at y=0
- [ ] Pivot at natural placement point
- [ ] Material color space is sRGB
- [ ] Triangle count within budget
- [ ] No duplicate meshes
- [ ] Collision proxy (if applicable)
- [ ] Skeleton compatible (for characters)
- [ ] Animation compatible (for characters)
- [ ] LOD available (for repeated props)
- [ ] Asset manifest registered
- [ ] Placed in actual gameplay location
- [ ] Inspected from player camera distance
- [ ] Visually consistent with Gitakure style

---

## Replacing Procedural Placeholders

### Priority 1: Characters
- Replace `buildFemaleCharacter()` / `buildMaleCharacter()` with GLTF-loaded Mixamo characters
- Use `GltfCharacterLoader` to load and normalize
- Use embedded animation for idle, baked clips for other states

### Priority 2: Props
- Replace procedural props (houses, bridges, lanterns, etc.) with Polyhaven GLBs
- Use `InstancedMesh` for repeated props (trees, rocks, grass)
- Add collision proxies for interactive props

### Priority 3: Vegetation
- Replace procedural vegetation with Polyhaven GLBs
- Use instancing for performance
- Add seasonal color variations

### Priority 4: Buildings
- Replace procedural buildings with authored GLBs
- Use modular pieces for variety
- Add interior-facing pieces for windows/doors

---

## No New MCPs Needed

The current MCPs provide everything needed:
- `three-ws` — free CC0 assets, animations, apply_animation, image_generate, tts
- `threejsresources` — Three.js guides (particles, cloth, fire, god rays, etc.)
- `context7` — library docs
- `playwright` — browser testing

**Do not set up additional MCPs.** The existing ones are sufficient.

---

## Asset Style Guide for Sourcing

When searching the three-ws catalog, use these filters:

### Characters
```
search_catalog({ query: "simple clothing", limit: 20 })
search_catalog({ query: "casual villager", limit: 20 })
search_catalog({ query: "farmer", limit: 20 })
search_catalog({ query: "elder", limit: 20 })
```

### Props
```
search_catalog({ query: "brass pot", limit: 10 })
search_catalog({ query: "ceramic vase", limit: 10 })
search_catalog({ query: "wooden bench", limit: 10 })
search_catalog({ query: "stone lantern", limit: 10 })
search_catalog({ query: "basket", limit: 10 })
search_catalog({ query: "rope", limit: 10 })
search_catalog({ query: "barrel", limit: 10 })
search_catalog({ query: "crate", limit: 10 })
```

### Vegetation
```
search_catalog({ query: "plant", limit: 10 })
search_catalog({ query: "tree", limit: 10 })
search_catalog({ query: "flower", limit: 10 })
search_catalog({ query: "bush", limit: 10 })
search_catalog({ query: "fern", limit: 10 })
```

### Animations
```
list_animations({ category: "locomotion" })
list_animations({ category: "farming" })
list_animations({ category: "gesture" })
list_animations({ category: "idle" })
```