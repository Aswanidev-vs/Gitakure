# GITAKURE — Visual Style and Art Direction

## The Aesthetic Target

**Style:** Low-poly, hand-painted countryside — **NOT photorealistic, NOT anime, NOT fantasy**

The Gitakure aesthetic is:
- **Warm natural materials:** laterite stone, terracotta tiles, cedar wood, bamboo, brass, cotton, coir, wet soil
- **Restrained palette:** warm earth tones, moss green, indigo, kasavu gold, terracotta, amber
- **Simplified hand-painted forms:** soft bevels, restrained detail, no photorealism
- **No plastic appearance:** consistent material roughness, no glossy surfaces
- **Grounded and believable:** characters stand on y=0, props have correct pivots, no floating geometry
- **Strong readable silhouettes:** every asset recognizable from gameplay distance

## What to AVOID

- Photorealism
- Glossy plastic materials
- Excessive tiny details
- Neon colors
- Floating geometry
- Sharp razor edges everywhere
- Generic asset-store appearance
- Sexualized character design
- Visible logos or text
- Modern clothing (t-shirts, jeans, sneakers)
- Fantasy armor, weapons, magic effects
- Anime-style exaggerated proportions

## What to PREFER

- A small number of polished hero assets over many generic assets
- Hand-painted textures with subtle variation
- Natural asymmetry (no perfect symmetry)
- Believable wear and dirt
- Consistent proportions and material roughness
- Strong silhouettes at gameplay distance

## Poly Style Guidelines

### Characters
- Medium-brown skin (South Indian countryside)
- Dark wavy or loosely tied hair
- Expressive but simplified faces
- Practical cotton countryside clothing
- Indigo, muted terracotta, cream, and moss-green palette
- Simple sandals
- Small cloth shoulder bag
- Modest, comfortable clothing suitable for farming, walking, fishing, and rain
- One distinctive silhouette feature (braid, scarf, or shoulder bag)
- Calm, approachable posture
- Neutral A-pose for rigging
- Feet aligned to y=0
- Forward direction -Z

### Buildings
- Deep shaded veranda
- Red clay tile roof
- Laterite stone or lime-plastered walls
- Timber posts
- Small front steps
- Openable-looking windows and doors
- Rain gutters and signs of monsoon weather
- Hanging lantern
- Woven mat, clay pots, firewood, small plants
- Asymmetry and handmade imperfections
- Warm interior light visible from outside
- Clear front-facing silhouette recognizable from distance

### Props
- Clear purpose in the world
- Handmade and locally appropriate
- Warm earthy palette
- Strong silhouette at gameplay distance
- Believable wear and dirt
- No excessive micro-detail
- Origin at natural placement point
- Simple collision proxy if player can touch/block

### Vegetation
- Humid South Indian countryside plants
- Clear readable silhouette
- Hand-painted greens with subtle variation
- Natural asymmetry
- Grounded with roots or soil contact
- Work when instanced many times
- 2-3 seeded shape variations
- Low-cost material suitable for Three.js
- Suitable for seasonal color changes

### Materials
- Consistent roughness across all assets
- PBR metallic-roughness
- Base color textures in sRGB
- Metalness near zero except brass/metal accessories
- Toon shading with gradient map for cel-shaded look
- Vertex colors for cloth folds

### Scale
- 1 world unit = 1 metre
- Y-up coordinate system
- Ground contact at y=0
- Forward direction -Z
- Characters: ~1.7m tall
- Buildings: 3-5m tall
- Trees: 4-8m tall

### Animation Style
- Weight, intention, contact, emotion, and consequence
- Clear anticipation → contact → recovery phases
- No foot sliding at normal movement speeds
- Smooth start/stop, walk/run hysteresis
- Terrain-aware foot grounding
- Breathing, head/eye look-at, body lean while turning
- Carried-item sway, fatigue and weather reactions

### Target Immersion Level

The target is **Where Winds Meet / Ghost of Tsushima level of immersion** without copying either game:

- **Wind as a character** — bends grass, cloth, petals, hair
- **Weather as gameplay** — rain fills rivers, wind affects fishing, fog creates mystery
- **Guiding Wind** — diegetic navigation (wind points toward destination)
- **Hand-authored set pieces** — unique locations with bespoke geometry and interaction
- **Motion-captured animation** — weight, foot planting, cloth, facial expression
- **Voice + music** — character voices, adaptive score, foley
- **Photo mode** — freeze, free camera, DOF, filters
- **A world that remembers you** — structures persist, NPCs remember, relationships deepen

### The "Half-Bitten" Anti-Pattern

The old Gitakure was "half-bitten" because it had 25+ systems at 30% depth. The new approach:

- **5 core systems at 100% depth** instead of 25 at 30%
- **Real authored assets** instead of procedural geometry
- **Real animation clips** instead of procedural pose blending
- **Real audio** instead of procedural WebAudio
- **Hand-authored set pieces** instead of statistical generation

### Style Keywords

peaceful, warm, natural, hand-painted, low-poly, grounded, believable, lived-in, slightly imperfect, strong silhouettes, consistent proportions, South Indian countryside, Kerala, Japan, laterite, terracotta, cedar, bamboo, brass, cotton, coir, monsoon, golden hour, mist, fireflies, temple bells, river, paddy, veranda, lantern, coir bridge, stone steps, moss, fern, sakura, maple, coconut palm, banana plant, rice terrace, backwater, canal, ghat, chaya kada, shrine, torii, pagoda, charupadi, kavu, deepam, tōrō nagashi