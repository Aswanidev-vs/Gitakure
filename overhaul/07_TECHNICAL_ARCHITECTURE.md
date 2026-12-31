# GITAKURE — Technical Architecture

## Technology Stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| Language | TypeScript |
| Build tool | Vite |
| UI | Vue 3 Composition API |
| 3D engine | Three.js 0.187+ |
| State management | Pinia |
| Local database | Dexie.js (IndexedDB) |
| Physics | Rapier 3D (if needed) |
| Asset format | GLB / glTF |
| Rendering | WebGL (WebGPU optional) |
| Testing | Vitest |
| Deployment | Static hosting (Wasmer) |

## Performance Contract

- ≥50 FPS on AMD Radeon iGPU at 1280×720, medium preset
- Draw calls ≤350 visible
- Visible triangles ≤180k
- Real point lights = 4 (pooled)
- Active AI agents ≤6 combatants, ≤24 simulated NPCs
- Particles ≤600 GPU-instanced
- Active VFX ≤12
- Audio voices ≤8
- Shadow casters = player + nearest 12 props

## Architecture Principles

1. **Three.js + Vue/Pinia/Dexie** (not a full engine) — direct control, small dependency list
2. **Pure TypeScript gameplay modules** — testable without WebGL
3. **Typed GameBridge** — typed message contract between Vue and engine (never pass Three.js objects)
4. **Fixed 1/60 timestep** — deterministic across refresh rates
5. **Streaming-first** — 3×3 basins at full detail, 5×5 metadata ring
6. **Delta store** — edits + flags, not full geometry
7. **Merge per material** — collapse draws per shared material
8. **InstancedMesh** — one draw call per prototype
9. **Pooled lights** — constant shader light count
10. **Adaptive resolution** — 1.0 → 0.7 before effect drops

## Rendering Pipeline

```
Scene → RenderPass → UnrealBloomPass (medium/high) →
Painterly grade + vignette → OutputPass (tone-map + sRGB) →
FXAA (if not MSAA)
```

- Tone mapping: NeutralToneMapping (exposure 1.0)
- Output color space: SRGBColorSpace
- Shadow map: PCFShadowMap (soft, radius 3)
- Shadow auto-update: false (manual, on movement)

## Asset Pipeline

1. **Source**: three-ws MCP catalog (CC0 Mixamo + Polyhaven)
2. **Download**: curl GLBs to `public/assets/models/`
3. **Manifest**: Add entries to `asset-manifest.json`
4. **Load**: GLTFLoader with MeshoptDecoder + KTX2Loader
5. **Bake animations**: apply_animation → save as JSON in `public/assets/animations/`
6. **Load clips**: AnimationClip.parse(json) → AnimationMixer

## Save System

- Dexie (IndexedDB) with delta store
- Migrate existing cozy saves
- Delta-based persistence (edits + flags)
- Idempotent migrations
- Never store full geometry

## Testing Strategy

- Vitest for unit tests (pure TypeScript modules)
- Playwright MCP for browser smoke tests
- Perf harness for FPS verification
- Typecheck before every commit
- Build verification before every commit

## Key Files

| File | Purpose |
|---|---|
| `src/game/core/Game.ts` | Central integration, update loop, commands, feedback |
| `src/game/core/GameBridge.ts` | Typed GameEvent/GameCommand contract |
| `src/game/core/GameConfig.ts` | Quality presets, settings |
| `src/game/core/GameLoop.ts` | Fixed 1/60 timestep with accumulator |
| `src/game/world/WorldManager.ts` | World coordination |
| `src/game/world/BasinSystem.ts` | Infinite basin streaming |
| `src/game/world/DeltaStore.ts` | Delta-based persistence |
| `src/game/entities/Player.ts` | Player entity (procedural → GLTF) |
| `src/game/entities/GltfPlayer.ts` | GLTF character adapter |
| `src/game/entities/GltfCharacterLoader.ts` | GLTF character loader |
| `src/game/animations/AnimationStateMachine.ts` | Animation state authority |
| `src/game/animations/clipLoader.ts` | Animation clip loading |
| `src/game/rendering/Renderer.ts` | WebGL renderer + context loss |
| `src/game/rendering/CameraController.ts` | Camera (third-person, survey, orbit) |
| `src/game/rendering/SceneManager.ts` | Scene + fog |
| `src/game/systems/AudioSystem.ts` | Procedural audio + effects |
| `src/app/App.vue` | UI composition |

## Error Handling

- WebGL context loss: listeners in Renderer.ts, "Restoring…" overlay
- Audio autoplay: resume on first gesture
- IndexedDB: idempotent migrations, never wipe data
- Bundle size: compileAsync behind loading screen
- Tab visibility: stop loop, save state

## Accessibility

- Keyboard navigation, focus management
- Screen-reader labels (aria-label, aria-hidden)
- Reduced motion propagation
- WCAG contrast tokens
- Colour-blind safety (shape differentiation for states)
- Touch controls for mobile

## Mobile

- Memory is the killer, not frame rate
- Cap DPR at 1.5 on mobile
- KTX2 for textures (quarter-eighth memory)
- Touch input (virtual stick + combat buttons)
- Audio autoplay (resume on gesture)