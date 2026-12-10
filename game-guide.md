# Gitakure Game Guide

This is the gameplay and browser-product guide for Gitakure. `DESIGN.md` remains the visual and brand authority. This document defines how the existing countryside becomes a proper cozy browser game without losing its quiet tone.

## 1. Product decision

Gitakure is a cozy narrative life-sim adventure, not only a walking sandbox.

The player should be free to stop, sit, fish, or wander. Freedom is preserved by making purpose gentle rather than removing purpose entirely.

### Preserve

- Peaceful Japanese and Kerala countryside identity.
- Exploration, rituals, villagers, weather, seasons, the cat, and personal memories.
- No combat, rankings, forced productivity, permanent death, or save-destroying failure.
- Three.js for the world, Vue for interface, Pinia/Dexie for serializable state.

### Change

- Add one clear current intention instead of a blank world.
- Make existing actions feed one another.
- Make actions consume time, stamina, ingredients, attention, or opportunity.
- Make successful actions visibly change the village, a person, or the next day.
- Make every important action readable through animation, sound, visual response, and text.

Do not add another isolated system until the current loop is playable from beginning to end.

## 2. Game spine

### Design sentence

The player helps a living village prepare for changing days, and the cost is time, stamina, ingredients, and the choices made about who to help first.

### Loop

1. Receive one small need from the village.
2. Read the place and choose a route or activity.
3. Gather, grow, fish, cook, talk, or deliver.
4. Return the result to the person or place that needs it.
5. See a concrete response in dialogue, animation, inventory, relationship, or world state.
6. Rest or continue into the next part of the day.

### Pressure

Pressure is soft but real:

- The day has morning, afternoon, evening, and night phases.
- Weather can make a route or activity easier, slower, or more rewarding.
- Stamina limits how much running, swimming, and work fits into one day.
- Ingredients and gathered resources have sources and sinks.
- A request can be completed, delayed, or missed; missing it changes the response instead of ending the save.

### Feedback

Every meaningful action must answer immediately:

- The avatar begins the correct pose within 100 ms.
- The target reacts in the world.
- A small sound and visual effect confirm the action.
- The UI states the result in plain language.
- The world or a persistent state records the consequence.

### Mastery

There is no combat mastery. Mastery comes from:

- Choosing a useful route through the village.
- Reading weather and time before committing to an activity.
- Managing ingredients between food, gifts, and planting.
- Learning which villager, place, or ritual responds to which action.
- Timing fishing, cooking, and animal interactions rather than only pressing a button.

### Camera and scope

- Default camera: third-person chase camera with orbit and zoom.
- First-person camera remains optional, never required for essential actions.
- First implementation target: one complete village day, one request chain, one visible world change.
- Product scope after the slice proves itself: a small game with several village days and recurring characters.

## 3. The first ten minutes

The player must understand the game through play, not a control wall.

### 0:00-0:30 - arrival

- Start in the morning at the riverside bench, not near sunset.
- The player sees the village, river, one nearby villager, and one readable interaction prompt.
- A short caption says what is happening: `The rain is due by evening. Devan is short on paddy seed.`
- The first objective appears as a field-note card, not a generic quest log.

### 0:30-2:00 - first decision

- The player talks to the villager or follows the visible route to the terraces.
- The world marker points to the place, but the route remains readable without a permanent arrow.
- The player learns the single interaction key and receives one clear response.

### 2:00-6:00 - first action chain

- The player gathers or prepares the requested item using one existing system.
- The action has a visible pose, sound, effect, state change, and result message.
- The player spends a small amount of time or stamina, but cannot permanently ruin the journey.

### 6:00-10:00 - first consequence

- The item is delivered.
- The villager's dialogue changes and the environment responds: a planted bed appears, a lantern is lit, a path opens, a recipe is shared, or a keepsake is placed.
- The next intention is offered, but the player may ignore it and wander.

Acceptance test: a new player should know what the current need is, how to interact, and what changed after helping within ten minutes.

## 4. UI guide

The interface is a field notebook over a living scene. It should explain the current state without becoming a dashboard.

### HUD hierarchy

Keep the gameplay HUD to five responsibilities:

1. **Current note, top-left:** one short sentence, current request, progress, and optional collapse control.
2. **World state, top-right:** time phase, weather, season, and day.
3. **World prompt:** one projected prompt beside the actual target, for example `[F] Talk to Devan`.
4. **Transient result:** one toast or caption above the prompt, never overlapping it.
5. **Utility dock, bottom-right:** Inventory, Field Notes, Map, Pause, and camera controls.

Permanent stamina and vitality should only remain visible while those values have consequences. If health cannot cause a readable outcome, remove it from the default HUD and show stamina only while running, swimming, or working.

### Current note card

The note card is not a quest list. It contains:

- One current intention.
- One progress line, such as `Seed 2 of 3 beds`.
- One plain hint when the player asks for help.
- A small icon or mark for the related place or villager.

Field Notes remain the archive of discoveries. They should not be the only progression surface.

### Menus and panels

- World interactions are the primary path to fishing, farming, animals, cooking, family, and hunting.
- A panel opens only when the player is at the relevant station or when the player explicitly reopens the current activity.
- Opening an activity locks movement and gives the activity exclusive input focus.
- Closing the activity restores the exact world state and returns focus to the scene.
- Number keys must not be the primary player-facing route. They may remain behind a development/debug flag.
- Keep one primary button per panel. Use an outline button for cancel or close.
- Use the existing parchment, amber, leaf-green, and ink tokens from `DESIGN.md`; do not introduce a second card language.
- Every target is at least 44px on touch devices and has a visible keyboard focus state.

### Dialogue

- Dialogue freezes movement while open.
- The last line must never be silently overwritten by a new toast or interaction.
- Show the correct speaker name and portrait when a portrait exists.
- Support keyboard, pointer, gamepad, and touch dismissal.
- Important audio cues have a visual equivalent.
- Use choices sparingly: one choice should change the next line, item use, relationship response, or timing of the request.

### Loading, pause, and failure surfaces

- Show actual build progress with named phases: `terrain`, `village`, `plants`, `characters`, `weather`, `ready`.
- Disable Begin/Continue while the game is still building.
- Pause must stop simulation, NPC schedules, crop growth, audio progression, and minigame timers.
- WebGL failure gets a designed still frame from the same world and a clear recovery instruction.
- Asset failure names the failed phase and offers retry; it must not leave a blank canvas.

## 5. Input and action ownership

Use one context-aware input layer. The focused context gets first refusal; global shortcuts only run when no dialogue, modal, or activity owns the key.

| Input | Default action | Context rule |
|---|---|---|
| `WASD` / arrows | Move | Disabled while a modal, dialogue, or activity owns focus |
| `Shift` | Run | Only while movement is active and stamina is available |
| `F` | Interact / confirm | The prompt must show the same key; configurable later |
| `Space` | Jump / activity action | Activity action wins over jump while an activity owns focus |
| `Tab` / `I` | Inventory | Pauses the world |
| `J` | Field Notes | Pauses the world |
| `M` | World Map | Pauses the world |
| `Esc` | Close current context / pause | Closes dialogue or activity before opening settings |
| Gamepad A | Interact / confirm | Same priority as `F` |
| Gamepad B | Cancel / close | Same priority as `Esc` |
| Touch Use | Interact / confirm | Visible only when a target is available |

The interaction arbiter must support priority and hysteresis. The player should not lose a campfire prompt because a cooking or family anchor shares the same position.

## 6. Action design guide

Every action follows this contract:

`intent -> anticipation -> input -> resolution -> consequence -> recovery`

| Action | Player intent | Cost or risk | World feedback | Persistent result |
|---|---|---|---|---|
| Talk | Learn what someone needs | Time and attention | NPC turns, expression, voice/chime, caption | Relationship, topic, or request state |
| Gather | Take a useful resource | Node availability and time | Tool pose, contact particles, pickup sound | Resource removed, regrowth timer, inventory update |
| Fish | Read the float and land a catch | Timing and line tension | Cast arc, splash, bite motion, tension sound, catch beat | Fish/stone/keepsake and catch history |
| Farm | Prepare, sow, water, harvest | Seeds, water, day phases | Soil break, seed placement, droplets, growth silhouette | Crop state, harvest, request progress |
| Feed or pet | Care for an animal | Food, cooldown, attention | Animal approach, head motion, heart/affection cue | Affection, product timer, companion behavior |
| Cook | Turn ingredients into a meal | Ingredients, fuel, fire time | Ingredient drop, steam, flame change, completion sound | Dish, stamina/health effect, delivery item |
| Gift | Choose what to give | Consumes an item | Handoff pose, recipient reaction, relationship line | Friendship points, new response, future request |
| Rest | Recover and change the day phase | Time passes | Camera settles, fire/river audio, fade, wake card | Restored stats, crop growth, day summary |
| Explore | Find a place or memory | Travel time and weather | Landmark reveal, spatial prompt, ambient change | Field note, keepsake, route, or new activity |

Failure must be legible and gentle. Examples: the fish escapes, the dish is returned to ingredients, the request becomes delayed, or a villager gives a different response. Never silently consume a resource without showing why.

## 7. Progression and world consequences

### Three layers of progress

1. **Today:** one current village need with a clear result.
2. **This season:** relationship, home, farm, animal, and recipe improvements.
3. **Your record:** field notes, keepsakes, family memories, and personal discoveries.

Only one Today objective is active. Optional discoveries can be present, but they must not compete with it visually.

### Recommended progression order

- Begin with movement, talking, gathering, and one simple delivery.
- Introduce fishing, farming, cooking, animals, and family through requests rather than exposing six systems at once.
- Unlock a station or recipe when a character, place, or completed request gives it context.
- Keep the player's freedom: unlocked activities remain available and are never mandatory for every day.

### Resource policy

Every resource needs:

- A readable source.
- A readable inventory entry.
- At least one useful sink.
- A regrowth, restock, or daily reset rule.
- A visible reason to choose it over another use.

Landmarks must not be infinite item dispensers. Use one-shot discovery, a regrowth timer, or a changing seasonal state.

### Relationship policy

- Use one friendship scale everywhere.
- Limit routine talk and gifts per day so relationships are not a rapid-click counter.
- Thresholds must produce a world-facing response: changed dialogue, a visit, a new prop, a new recipe, a new route, or a person appearing in a new place.
- Spouse and children must exist in the village scene, not only in the family panel.

### Day rhythm

- Start new games in morning.
- Morning: receive the day's note and see routine changes.
- Afternoon: travel and act.
- Evening: deliver, cook, talk, or return home.
- Night: rest, review the day, and prepare for tomorrow.
- Seasons should advance on a coherent day-based schedule and influence crops, NPC lines, weather, and available discoveries.

## 8. Runtime architecture

The current `GameplayRuntime` is a module router. Add one small director above it instead of making every module responsible for progression.

### New ownership

- `GameDirector`: current objective, objective progress, soft outcomes, unlocks, day summaries, world-change events.
- `GameplayRuntime`: activity modules such as fishing, farming, cooking, animals, hunting, and family.
- `InteractionSystem`: one prioritized target and one active input prompt.
- `FeedbackSystem`: animation, sound, particles, camera response, and text event for an action.
- `GameBridge`: serializable commands and events only.
- `WorldManager`: applies durable world changes without owning objective logic.

### Suggested serializable state

```ts
interface GoalState {
  id: string;
  title: string;
  hint: string;
  progress: number;
  target: number;
  status: 'active' | 'complete' | 'delayed' | 'expired';
  placeId?: string;
  villagerId?: string;
}

interface ActionResult {
  action: string;
  success: boolean;
  text: string;
  changed: string[];
  nextGoalId?: string;
}
```

Add `goal`, `recentAction`, `unlocks`, and `worldChanges` to the serializable gameplay state. Do not place Three.js objects in Pinia or save files.

### Action event flow

```text
input
  -> focused input context
  -> interaction/activity command
  -> gameplay module resolves rules
  -> GameDirector records consequence
  -> FeedbackSystem plays the response
  -> GameBridge publishes serializable UI state
  -> world and next objective update
```

`GameplayContext` needs explicit feedback access. A module should not reach into `Game.ts` to play a sound or mutate a random HUD field.

## 9. Browser-game requirements

### Performance and loading

- First menu interaction should appear quickly and independently of the full world build.
- First playable scene should stream in named phases with real progress.
- Target 60fps on ordinary desktop hardware and stable 30fps on low-end supported hardware.
- Do not add a larger map, more NPCs, or another renderer until the moving gameplay profile remains stable.
- Keep simulation fixed-step and rendering variable-step.
- Dispose per-journey resources and verify `renderer.info.memory` after reloads.

### Platform support

- Keyboard and mouse are complete paths, not the only path.
- Touch controls use safe-area insets and 44px targets.
- Gamepad supports movement, interact, confirm, cancel, and pause.
- Inputs are configurable after the first vertical slice.
- Reduced motion disables camera drift, shake, and decorative transitions without disabling gameplay.

### Persistence and trust

- Version the Dexie save schema.
- Save on pause, `visibilitychange`, and explicit manual save.
- New Journey must never overwrite the only working save before the replacement world succeeds.
- Save objective, activity state, relationships, discovered pages, world changes, time, season, and weather.
- GitHub remains optional and must not block the offline core game.

## 10. Implementation order

### Phase 0 - contracts

- Add typed `GoalState`, `ActionResult`, `WorldChange`, and `GamePhase`.
- Add `GameDirector` with one hard-coded tutorial request.
- Add a context-aware input stack.
- Fix the interaction arbiter and duplicate station anchors.

Exit condition: the game can publish one current goal and one resolved action without a module writing directly into unrelated UI.

### Phase 1 - vertical slice

- Morning start.
- One villager request.
- One activity chain using existing gathering, farming, fishing, or cooking.
- One delivery interaction.
- One visible world change.
- One day summary and next-day note.

Exit condition: a new player completes the first loop without opening a debug panel or reading documentation.

### Phase 2 - action feel and UI

- Add the feedback system and action feedback table.
- Make dialogue and activity panels own focus and pause correctly.
- Replace global `Digit1`-`Digit6` access with station-led discovery.
- Unify the interaction key and remove duplicate prompts.
- Add keyboard/gamepad/touch equivalents for every activity action.

Exit condition: muted and keyboard-only play are both understandable, and every action has a visual response.

### Phase 3 - progression

- Add daily request rotation with soft outcomes.
- Add resource sources, sinks, and regrowth.
- Connect friendship thresholds to world-facing changes.
- Move family outcomes into the village scene.
- Make season and weather affect available actions and requests.

Exit condition: the player has a reason to return tomorrow and can see what their previous actions changed.

### Phase 4 - browser polish

- Stream loading and improve retry/fallback states.
- Test save safety across reload, tab hide, crash, and New Journey.
- Measure moving gameplay on supported hardware.
- Run Playwright flows for first input, first action, pause, save, reload, touch, and gamepad-facing commands.
- Remove debug-only hooks from production builds.

Exit condition: the game is reliable, readable, and repeatable in a normal browser session.

## 11. Acceptance checklist

- [ ] A new player receives one clear intention within 30 seconds.
- [ ] The first action is possible without opening a numbered panel.
- [ ] Every core action has anticipation, input, resolution, feedback, and recovery.
- [ ] At least one action changes the world visibly.
- [ ] The current goal, progress, and result are readable without relying on color or sound.
- [ ] Dialogue and activity panels pause movement and own their input.
- [ ] One interaction prompt is shown for one target, with no campfire/station conflict.
- [ ] Resources are not infinite dispensers and have meaningful sinks.
- [ ] A missed request produces a readable soft outcome.
- [ ] The player can finish a day, rest, and see a reason to continue.
- [ ] Keyboard, touch, and gamepad can complete the first loop.
- [ ] Reloading preserves the objective and world change.
- [ ] The first playable experience has real loading progress and a WebGL fallback.
- [ ] Moving gameplay meets the agreed frame budget on target hardware.

## 12. Decision trace

1. **Use a single gentle daily request instead of a large quest log.** This gives the player purpose while preserving the quiet, observant tone. The tradeoff is less content visible at once, but the world becomes easier to read.
2. **Keep existing gameplay modules and connect them through a director.** This preserves tested work and reduces architectural risk. The tradeoff is that module boundaries must become stricter.
3. **Use time, weather, stamina, and ingredients as soft pressure.** These create decisions without combat or hard failure. The tradeoff is that the game needs clear recovery and consequence messaging.
4. **Make stations the primary UI route.** This keeps actions grounded in the world and fixes the feeling of opening a developer toolbox. The tradeoff is slower access for experienced players; optional shortcuts can return after the first slice is stable.
5. **Make world changes the main reward.** A changed lantern, route, crop bed, routine, or dialogue is more on-brand than coins or XP. The tradeoff is more scene-state bookkeeping.

## 13. Anti-patterns

- Do not add a large quest log with dozens of simultaneous tasks.
- Do not add combat, XP levels, coins, or leaderboard pressure just to make the game feel more complete.
- Do not add more activities before one activity chain reaches a visible consequence.
- Do not use toasts as the only action feedback.
- Do not let hotkeys bypass the world as the primary interaction route.
- Do not keep health, stamina, or hunger on screen if the game does not make them matter.
- Do not make failure delete resources, reset a day, or damage the save.
- Do not expand the wilderness to hide a weak village loop.
- Do not use generic glowing HUD panels, decorative card grids, or vague objective copy.

