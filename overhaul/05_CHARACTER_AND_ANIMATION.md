# GITAKURE — Character and Animation Specification

## Character Requirements

### Female Protagonist (Mika style)
- Medium-brown skin
- Dark wavy or loosely tied hair
- Expressive but simplified face
- Practical cotton countryside clothing
- Indigo, muted terracotta, cream, and moss-green palette
- Simple sandals
- Small cloth shoulder bag
- Modest, comfortable clothing suitable for farming, walking, fishing, and rain
- One distinctive silhouette feature (braid, scarf, or shoulder bag)
- Calm, approachable posture
- Neutral A-pose
- Feet aligned to y=0
- Forward direction -Z
- Compatible with existing Gitakure humanoid skeleton

### Male Protagonist (Traveler style)
- Medium-brown skin
- Thick dark hair
- Expressive but simplified face
- Cream cotton shirt
- Muted teal or moss-green mundu-inspired lower garment or loose trousers
- Rust-colored shoulder cloth
- Simple sandals
- Small tool or travel satchel
- Practical, modest clothing suitable for farming, fishing, walking, and rain
- One distinctive silhouette feature (shoulder cloth, rolled sleeves, or satchel)
- Relaxed and friendly posture
- Neutral A-pose
- Feet aligned to y=0
- Forward direction -Z
- Compatible with existing Gitakure humanoid skeleton

### NPC Characters
Each NPC must have:
- One strong silhouette feature
- One recognizable prop
- Practical South Indian countryside clothing
- Natural posture matching their personality
- Believable age and body proportions
- Simple expressive face
- Hands suitable for interaction
- Same humanoid skeleton as protagonists
- Same scale and forward direction
- Neutral A-pose
- Feet aligned to y=0
- GLB export with clean topology

### NPC Roles
- Fisher: basket, fishing rod, weathered hat
- Carpenter: tool belt, saw, wood shavings
- Farmer: hoe, straw hat, muddy boots
- Cook: apron, cooking pot, ladle
- Boatman: oar, rope, bare feet
- Shrine keeper: prayer beads, incense, white cloth

---

## Animation Requirements

### Required Clips (23 total)

| Clip | Description | Duration | Loop |
|---|---|---|---|
| idle | Standing idle with breathing | 2-4s | Yes |
| walk | Walking cycle | 0.8-1.2s | Yes |
| run | Running cycle | 0.6-0.9s | Yes |
| turn_left | Turn in place left | 0.5-0.8s | No |
| turn_right | Turn in place right | 0.5-0.8s | No |
| jump | Jump up | 0.5-0.8s | No |
| fall | Falling | 0.3-0.5s | Yes |
| land | Landing | 0.2-0.4s | No |
| sit | Sitting down | 1-2s | Yes |
| stand | Standing up from sit | 0.5-0.8s | No |
| fish_cast | Casting fishing line | 0.8-1.2s | No |
| fish_reel | Reeling in | 1-2s | Yes |
| plant | Planting seed | 1-1.5s | No |
| harvest | Harvesting crop | 1-1.5s | No |
| cook | Cooking/stirring | 1-2s | Yes |
| repair | Hammering | 0.8-1.2s | No |
| carry | Carrying item (walk) | 0.8-1.2s | Yes |
| gift | Giving gift | 1-1.5s | No |
| talk | Talking/gesturing | 1-2s | Yes |
| wave | Waving hello | 1-1.5s | No |
| hurt | Taking hit | 0.5-0.8s | No |
| tired | Tired/exhausted | 1-2s | Yes |
| celebrate | Celebration | 1-2s | No |

### Animation Phases

Every action animation must have:
1. **Anticipation** (0-30%): Wind-up, preparation
2. **Contact** (30-50%): The moment of impact/action
3. **Recovery** (50-100%): Follow-through, return to idle

### Contact Events

Gameplay effects must trigger at the contact phase:
- `hand_contact`: seed appears when hand reaches soil
- `tool_contact`: hammer impact, fishing line release
- `footstep_left` / `footstep_right`: footstep sounds
- `cast_release`: fishing line releases at cast contact
- `action_complete`: animation finished

### Animation Quality Requirements

- **No foot sliding** at normal movement speeds
- **Smooth start/stop** with acceleration/deceleration
- **Walk/run hysteresis** (no flickering at threshold)
- **Turn-in-place** behavior
- **Jump/fall/land transitions** with squash and stretch
- **Terrain-aware foot grounding**
- **Breathing** (subtle chest movement)
- **Head/eye look-at** (toward player or target)
- **Body lean** while turning
- **Carried-item sway**
- **Fatigue** (slower movements when tired)
- **Weather reactions** (shivering in cold, shielding eyes in sun)

### Animation Sourcing

1. **Mixamo CC0 clips** (free, 219 available):
   - `idle`, `walk`, `run`, `jump`, `wave`, `celebrate`
   - `farm-dig-plant`, `farm-watering`, `farm-pick-fruit`
   - `digging`, `nod`, `bow`, `shrug`, `think`

2. **Bake via apply_animation**:
   ```
   apply_animation({
     model_url: "https://three.ws/cdn/avatars/mixamo/glb/arissa.glb",
     animations: ["idle", "walk", "run", "wave"],
     format: "clip"
   })
   ```

3. **Text-to-animation** (when worker is available):
   ```
   text_to_animation({
     model_url: "https://three.ws/cdn/avatars/mixamo/glb/arissa.glb",
     prompt: "picking tea leaves from a bush",
     duration_seconds: 3,
     format: "clip"
   })
   ```

4. **Save as JSON** in `public/assets/animations/` for the existing clipLoader pipeline

### Facial Animation

- Canvas-based face texture (already implemented in createAnimeFaceTexture)
- Expressions: neutral, happy, smile, side, sad, surprised
- Eye tracking (look at player)
- Blink animation
- Mouth movement during speech
- Blush (gender-dependent)

### Animation State Machine

```
ANIM_STATES = [
  'idle', 'walk', 'run', 'jump', 'glide', 'swim', 'sit',
  'fish_cast', 'fish_reel', 'farm_till', 'farm_water', 'pet', 'cook',
  'combat_strike', 'combat_heavy', 'combat_dodge', 'combat_dash',
  'combat_parry', 'combat_pulse'
]
```

- **Locomotion states**: idle, walk, run, swim (chosen by speed)
- **One-shot states**: jump, fish_cast, etc. (play once, return to locomotion)
- **Held poses**: sit, fish_reel, farm_till (loop until released)
- **Layered**: base locomotion + action one-shots + additive reactions + look-at/grounding

### Animation Quality Checklist

- [ ] No foot sliding at normal movement speeds
- [ ] Smooth start/stop with acceleration/deceleration
- [ ] Walk/run hysteresis (no flickering at threshold)
- [ ] Turn-in-place behavior
- [ ] Jump/fall/land transitions with squash and stretch
- [ ] Terrain-aware foot grounding
- [ ] Breathing (subtle chest movement)
- [ ] Head/eye look-at (toward player or target)
- [ ] Body lean while turning
- [ ] Carried-item sway
- [ ] Fatigue (slower movements when tired)
- [ ] Weather reactions (shivering in cold, shielding eyes in sun)
- [ ] Contact events fire exactly once
- [ ] No soft-lock after interruption
- [ ] Disposal and reset behavior correct