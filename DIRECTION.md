# DIRECTION.md — Gitakure

Replaces the old parchment/ink/amber system. Direction name: **Backwater Dusk** — a palette revision of the first Backwater Kasavu pass: the same indigo cloth, but saturated and stepped so surfaces separate, with warm cloth white, brighter kasavu brass and laterite vermilion as threads. The main menu is a translucent vignette that thins into the scene, not an opaque slab.

## 1. Five lines

- **Product** — A place to spend days: a riverside village and its paddies, groves and shrine, where you fish, farm, cook, court and build a family only because you feel like it.
- **Character** — Damp, dyed, unhurried, quietly made. Cloth and water, not paper and wood.
- **World** — Kerala backwater and a Japanese eave in one frame: indigo dyed in both places, laterite and terracotta under a cedar hip roof, kasavu gold on a hem, brass lamps and paper shoji in the same dusk.
- **Moments** — The readout plate inside each panel, and the dialogue card. Those two carry type at size, the field step and the gold thread; nothing else in the chrome does.
- **Signature** — The **kasavu hem**: a 2px brass rule over a 1px laterite rule, always on a bottom edge, never a fill. Every panel leaf and every primary button wears one, and nothing else in the interface is gold.

## 2. Direction frame

**Organizing principle** — *The interface is dyed cloth cut into leaves*: three steps of one indigo dye lot, hairline seams between them, and colour entering only as thread (a 2px brass hem or a 3px laterite thread). Not paper, not glass, not cards. Indigo is the one material both halves of the world already own — Kerala's mundu and Japan's ai-zome noren — which is why the fusion shows up in the chrome instead of in a logo.

**Register** — *Instrument*, borrowing one behaviour from *Catalogue*: figures first, grouped by operation, one status colour on a neutral ground; the borrowed behaviour is the fixed row height and the one-number-per-row discipline of a ledger. Proof it needs: live values and state.

**Engine** — *Two-thread indigo.* A viewer can reverse-engineer it: one dye (three steps), one weave (1px seams), one metal (brass) used only as thread or hem. No fills of accent, no gradients, no texture overlay, no backdrop blur. Every surface is opaque, so contrast never depends on what the camera is pointing at.

**Dial, 1–5** — **3.** *Spending the budget here*: the two rich moments (§5 plate, §6 dialogue) and the world's roofs and planting. *Keeping it quiet here*: every control, every list, every HUD chip — flat, hairline, no motion beyond a state change. A player must learn nothing to use this chrome; the novelty is in the place, not the controls.

**Move check** — The three concepts sketched and rejected before this one: (a) *washi ledger* — cream paper sheets pinned over the scene; rejected: lands on the cream + serif + terracotta default. (b) *Monsoon mirror* — dark glass panels with reflection; rejected: blur over a moving scene cannot hold 4.5:1 and glow-on-black is the second default. (c) **backwater cloth** — opaque indigo leaves with a woven hem; chosen: it is the only one whose material comes from both cultures in the ground, and it makes the contrast floor structural rather than a promise. Move used: **artifact as page** (the cloth is the page), with the world as the page's surroundings, not its wallpaper.

**Engine check** — This is *System* (one dye, one metal, one weight pairing) applied to a material vocabulary taken from the subject. The engine's rule is "gold is a thread or a hem, never a fill", which is checkable on any screen.

## 3. Tokens — rewrite `:root` in `src/styles.css`, keep every existing property name

| Existing name | New value | Job |
| --- | --- | --- |
| `--gk-bg` | `#0E1430` | App shell / behind canvas |
| `--gk-fg` | `#F7EEDB` | Cloth white, default text |
| `--gk-accent` | `#F2B23C` | Kasavu brass; focus ring, hem, thread |
| `--n-950` | `#0E1430` | **Surface 0** — menu field base, modal rail, silhouette fill |
| `--n-800` | `#1A2450` | **Surface 1** — everything opaque that sits over the scene: panels, HUD chips, toast, modal body |
| `--n-600` | `#283A78` | **Surface 2** — selected row, readout plate, keycap field; also the decorative 1px separator inside a surface |
| `--n-400` | `#ADB0D8` | Text 3, muted (captions, meta, disabled). 7.07:1 on surface 1; 5.07:1 on surface 2 |
| `--n-200` | `#D2CCBE` | Text 2, secondary (9.29:1 on S1, 6.67:1 on S2) |
| `--n-100` | `#E6DCC5` | Hover text, unselected tab label |
| `--n-50` | `#F7EEDB` | Text 1, primary cloth white (12.89:1 on S1, 9.26:1 on S2) |
| `--accent-primary` | `#F2B23C` | Brass — hem, thread, focus ring, the one live figure. Never a fill |
| `--accent-secondary` | `#E06046` | Laterite vermilion — the 1px underrule of a hem, the "attention" thread |
| `--parchment` | `#F7EEDB` | Cloth-white **surface**: dialogue card, primary button fill |
| `--parchment-border` | `#5C6FC0` | Text 4 / the only 1px boundary token (3.18:1 on S1) |
| `--ink` | `#101838` | Text on cloth white (15.05:1) |
| `--font-display` | `'Shippori Mincho', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', ui-serif, serif` | Words |
| `--font-body` | `'Zen Kaku Gothic New', 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Noto Sans', system-ui, sans-serif` | Everything else, and all figures |

Add these: `--gk-hem: #F2B23C`, `--gk-hem-under: #E06046`, `--gk-shadow: 0 10px 28px rgba(6, 9, 28, 0.5)`, `--gk-focus: #F2B23C`, `--gk-scrim: rgba(14, 20, 48, 0.78)`, `--gk-status-*`.

Status (text and thread only, always paired with a word): success `#82CE8C` (7.9:1), warning `#F2A457` (7.2:1), error `#F27D6A` (5.6:1), info `#6FC9E4` (7.9:1) — all measured on `--n-800`.

**Spacing** — 4 / 8 / 12 / 16 / 20 / 24 / 32 / 48. Screen gutter 16px (12px under 640px). Panel padding 16. Row height 44px when interactive, 40px when read-only. Gaps inside a group < gaps between groups.

**Radius** — 4px: chips, keycaps, toast, thread ends, buttons. 6px: panel leaves, HUD chips, dialogue card, minimap. 12px: modals only. **No `999px` anywhere**; the only circles are the 8px minimap player dot and the 6px status dot.

**Elevation** — One shadow token, used by floating panels, modal and dialogue. HUD chips use the 1px boundary only, no shadow. **No `backdrop-filter`, no `rgba()` surfaces, no inner glows, no inset rings on any DOM surface.** Opacity is always 1.

**Motion** — 120ms state change, 180ms panel/toast enter-leave, 260ms modal. One curve for all of it: `cubic-bezier(0.2, 0, 0, 1)`. `transform` and `opacity` only — bars animate with `scaleX`, never `width`. `prefers-reduced-motion: reduce` sets every duration to 1ms and kills every keyframe animation. **No infinite or looping animation in the DOM**, at any setting.

**Contrast contract** — Measured against `--n-800` on the brightest frame: primary 11.7:1, secondary 8.0:1, muted 5.15:1, brass 6.4:1, boundaries 3.06:1. No surface may be made translucent to "blend in".

## 4. Type scale

**The mechanism: Mincho speaks, Zen counts.** `--font-display` (Shippori Mincho) is used for words only — never a numeral. Every digit on screen is Zen Kaku Gothic New with `font-variant-numeric: tabular-nums`. This is what keeps the two families distinct instead of decorative.

| Role | Family | px / weight / line-height |
| --- | --- | --- |
| Wordmark (main menu only) | Shippori Mincho | `clamp(36px, 3.6vw, 44px)` / 600 / 1.05, tracking 0.01em |
| Modal title | Shippori Mincho | 24 / 600 / 1.2 |
| Panel title | Shippori Mincho | 17 / 600 / 1.25 (never above 17 inside a panel) |
| Dialogue speaker | Shippori Mincho | 17 / 600 / 1.25, colour `#8E3F2F` (5.9:1 on cloth white) |
| Readout figure | Zen | 28 / 500 / 1.1, tabular |
| Dialogue body | Zen | 16 / 400 / 1.6, max 60ch |
| Body / row name | Zen | 14 / 400 / 1.45, max 68ch; row names 500 |
| Section label, status word | Zen | 12 / 500 / 1.3, sentence case, tracking 0.02em, `--n-400` |
| Inline figure | Zen | 13 / 500 / 1.2, tabular |
| Caption / meta / kicker | Zen | 12 / 400 / 1.35, `--n-400` |
| Keycap | Zen | 11 / 500 / 1, tabular, in a 20px box |

Weights allowed: 400, 500 for Zen; 500, 600 for Mincho. Nothing at 700 or above. **No uppercase labels, no tracked eyebrows, no italic, no letter-spacing below 0, no text-shadow, no gradient text.**

## 5. Interface grammar — the Leaf

One archetype for fishing, farming, animals, hunting, cooking, family. Six agents build from this and the result is one family.

**Frame** — A leaf of indigo cloth, `width: 400px` (`min(400px, calc(100vw - 32px))`), anchored `left: 20px; bottom: 20px` (12px under 640px), `position: absolute` over the live scene. `background: var(--n-800)`, `border: 1px solid var(--parchment-border)`, `border-radius: 6px`, `box-shadow: var(--gk-shadow)`. The **kasavu hem** runs the full bottom edge, inside the border: `border-bottom: 2px solid var(--gk-hem)` with a `1px solid var(--gk-hem-under)` rule directly above it. Nothing else on the leaf is gold except the two threads described below.

**Exactly four bands, always in this order, no others:**

1. **Header** (48px, padding 12px 16px) — panel title in Mincho 17/600, and at the right one text button `Close` (min 44×44px, Zen 12/500, `--n-200`, transparent, boundary on hover only). No icon, no kicker on the same line.
2. **Status row** (20px) — one sentence-case word for the current state (`Waiting`, `Ripe`, `Hungry`) in Zen 12/500 `--n-400`, plus, only if the panel has one, a single sentence of hint in Zen 12/400 `--n-400` capped at 2 lines. This is where the old uppercase `.status` and `.kicker` blocks go.
3. **Readout plate** (64px, `background: var(--n-600)`, `border-radius: 4px`, margins flush to the leaf padding) — **the one moment of richness.** A 3px laterite thread on its left edge, the panel's one big figure in Zen 28/500 tabular, and one sentence of `--n-200` beside it naming what the figure is. Nothing but the plate may use type above 17px.
4. **List** (the only scrollable region) — rows of 44px (40px read-only), 1px `--n-600` rules between, name Zen 14/500 `--n-50`, detail Zen 12/400 `--n-400` on a second line or right-aligned, inline figures Zen 13/500 tabular. **Max 6 rows visible**; the 7th scrolls inside the list with `overscroll-behavior: contain`. Header, plate and footer never scroll.

**Footer action bar** (min-height 48px, padding 12px 16px, `border-top: 1px solid var(--n-600)`) — at most **one** primary and **one** quiet action, never two primaries, never a third. Primary: cloth-white fill `var(--parchment)`, `var(--ink)` text, Zen 14/500, radius 4px, min-height 44px, and its own 2px brass hem on the bottom edge. Quiet: transparent, 1px `--parchment-border`, `--n-50` text. Both flex to share the row. If a panel has no action available, the footer holds one sentence, not an empty bar.

**States** — *Selected row*: `var(--n-600)` field + a 3px brass thread on the left edge + name in `--n-50` + `aria-selected`/`aria-current`. *Hover*: field steps to `--n-600` on an unselected row, boundary strengthens on a button; **no translate, no scale, no colour flash**. *Disabled*: `aria-disabled`, name in `--n-400`, a leading `—` and the detail line says why (`needs a rod`); never opacity alone, never hue alone. *Empty*: one sentence in `--n-400` inside the list area, at 44px row height, **no illustration, no grey box, no "Nothing here yet" cheerfulness**. *Focus*: `outline: 2px solid var(--gk-focus); outline-offset: 2px` on every focusable element, always visible over the scene.

**What every panel must NOT do** — no local colour variables (`--amber`, `--leaf`, `--clay`, `--line`, `--hair` all die); no second accent; no filled area other than the plate and the primary button; no icon set of its own; no emoji; no progress bar outside the plate; no drop shadow on a child element; no backdrop blur; no centred layout; no full-width tab strip; no panels above 400px; no panel that opens anywhere other than bottom-left; no timers, counters of things the player was never asked to do, or completion ticks.

```
┌──────────────────────────────────────────────────┐ 400px · --n-800 · 1px --parchment-border · r6
│  Fishing                                  Close  │ header 48
│  Waiting  ·  the river runs slow here           │ status 20
│  ▎ 42 %            Line held · 6 landed          │ plate 64, --n-600, 3px laterite thread
│ ▏Tension                          42% · drawing  │ row 44 — selected: thread + --n-600 field
│  Reel in                                        │ row 44
│  Cast again          — needs a rod              │ row 44 — disabled: dash + muted
│ ─────────────────────────────────────────────── │ 1px --n-600
│ [ Hold to reel            ]  [  Reel in  ]      │ footer 48 · cloth-white + hem / quiet
└══════════════════════════════════════════════════╝ 2px --gk-hem over 1px --gk-hem-under
```

**Checklist for the six agents** — (1) leaf is 400px bottom-left, opaque `--n-800`; (2) four bands, in order; (3) one title, Mincho 17/600; (4) plate holds the panel's single most important figure at 28px and nothing else is that large; (5) rows are 44px with 1px `--n-600` rules and 6 visible max; (6) one primary action maximum, cloth-white, 44px, hemmed; (7) every state is worded as well as coloured; (8) focus ring 2px `--gk-focus` at 2px offset; (9) no colour outside the token set; (10) render it over the brightest scene frame and confirm the muted line still reads.

## 6. HUD and chrome

**Interaction prompt** — The world-anchored CSS2D label (`.world-prompt` in `src/styles.css`). Becomes a **ticket**: `background: var(--n-800)`, 1px `--parchment-border`, `border-radius: 4px`, height 36px (44px under `pointer: coarse`), padding 0 12px, a 2px brass thread on its left edge, the keycap `F` in `--n-50` on `--n-600` (20px box, radius 3px) then the verb in Zen 13/500 `--n-50`. Still `pointer-events: auto` and still the only interaction prompt. **Must never become** a bottom-centre bar, a pill, a pulsing ring, a floating icon bubble, an emoji, or more than one at a time.

**Vitals** — Bottom-left chip, 16px inset, `--n-800`, 1px boundary, radius 6px, padding 10px 14px. Two rows: label Zen 12/500 `--n-200`, a 4px-thick thread track (`--n-600`, radius 2px, fill by `scaleX`, brass for stamina, `#6FB0B8` for vitality), value Zen 13/500 tabular `--n-50`. Below each track the state is also a word — `steady` / `low` — because this game has no energy gate and the readout must not read as one. **Must never become** a heart, an orb, a percentage ring, a flashing low state, or anything that looks like a budget.

**Clock and season** — Top-right chip. Sun, dusk and moon glyphs redrawn at 1.75px stroke in `--n-200`; the time in Zen 15/500 tabular `--n-50`; the period word (`Morning`, `Dusk`, `Night`) in Zen 12/400 `--n-400` beneath. **The chip colour does not change with time of day** — the old hue shift is a hue-only state change and it goes. Season and day live top-left with the almanac: `Day 3` (tabular, `--n-50`) then `· Spring` (`--n-200`), weather as a sentence (`Monsoon rain`).

**Minimap** — 160px square, radius 6px, 1px boundary, `--n-800` backing, kasavu hem on the bottom edge, a 12px `M` keycap under it. Player dot 8px `--n-50`, markers 12px in `--accent-primary` only for fixed places. **Must never become** a circle, a radar sweep, a rotating view cone, or a place where a goal gets a pin.

**Toast** — One line, bottom-centre at 96px, `--n-800`, 1px boundary, radius 4px, a 2px vertical thread on the left carrying the status colour and the sentence carrying the meaning; Zen 13/400 `--n-50`, max 2 lines, 3.4s, exits by fade only. No icon, no emoji, no stacking.

**The errand affordance (sandbox framing)** — `GameDirector`'s goal and the daily summary are rendered as a **margin note inside the almanac chip, and nowhere else**: a 2px brass thread, then `goal.title` as a plain sentence in Zen 12/400 `--n-200`, and — only after dusk — `daySummary` as a second line in `--n-400`. **The progress numbers, the `note-progress` track, the `0/2` counter, the done/now state label, the pin dot and the parchment card are all deleted.** The `A hint` disclosure stays, restyled: Zen 12/500 `--n-400`, 44px tall, 1px `--n-600` underline, and its text opens in place as a third muted line. There is no quest tracker, no waypoint, no minimap pin, no sound, no auto-open, no count of finished goals, and no place in the interface where a goal is called complete. If the player never reads it, nothing is lost.

**Main menu** — A **vignette**, not a slab (user override of the opaque field): a `460px` full-height strip (`100%` under 640px) of deep indigo cloth that is dense behind the wordmark and the rows (`rgba(10, 15, 42, 0.95)` at the left, still `0.93` across the row width) and thins to fully transparent over its last quarter, so the world runs under the cloth's edge. No seam line, no hem on the edge. Rows stay ≤ 320px wide and selected/hover use translucent indigo (`rgba(88, 112, 200, 0.42)` / `0.26`) with the 3px brass thread at left; the footer rule fades out with `border-image`. Wordmark in Mincho 600 cloth white, no text-shadow. The sun/mountain/cloud mark redrawn flat in three colours: `--n-50` line, `#D9A441` sun, laterite `#A9543C` ridge; drop its `drop-shadow` filter. Under the wordmark, one line in Zen 14/400 `--n-200`: `A quiet countryside. Wander, or don't.` — the old tagline is deleted, and it contains a word the brand refuses. Menu items are **rows, not pills**: 44px min-height, Zen 16/500 `--n-50`, radius 4px; the current row gets a 3px brass thread at left and a `--n-600` field; hover steps the field, never translates. Footer: version and save status in Zen 12/400 `--n-400`. **Must never become** a centred stack, a gradient over the scene, an amber pill, or a five-item button bar.

**Pause and settings** — The Leaf at modal scale: `width: min(720px, 94vw)`, `--n-800`, radius 12px, 1px boundary, `--gk-shadow`, scrim `#0F1A20` at 78% (a scrim may be translucent; no surface may). Title in Mincho 24/600; a left rail of section rows at 44px with the brass thread on the active one; the right column holds controls, not cards. Switch is a 44×24 track (`--n-600`) with an `--n-50` knob and the word `On` / `Off` in Zen 12/400 beside it. Slider is a 4px thread track with a 14px brass knob and a 2px `--n-800` ring; its value is a tabular readout, not a tooltip. `accent-color: #D9A441`. Close is the header text button. **Must never become** a cream sheet, a pill button, a card grid, or a control without a visible focus ring.

**Dialogue** — Bottom-centre, `min(760px, 92vw)`, 32px from the bottom. The card is **cloth white**: `--parchment` fill, `--ink` text, radius 6px, 1px `--parchment-border`, `--gk-shadow`, and a 3px kasavu hem along its bottom edge — the one place the hem appears at display scale. Speaker in Mincho 17/600 `#8E3F2F`, body Zen 16/400 lh 1.6 capped at 60ch. The decorative `Dialogue` label, its leaf and the bouncing chevron are deleted: the advance cue is a keycap `E` plus the words `continue` in Zen 12/500 `--n-400`, static. The speaker bust stays, sitting on the card's left with a 1px seam and no drop-shadow; the player-back silhouette stays, flattened to a solid `--n-950` fill with its filter removed. **Must never become** a narrated caption bar, an auto-advancing line, a portrait bubble, or animated.

## 7. World art brief

**Palette, by name (target hex values for the new material set).** Roofs: terracotta `#B25B3C`, sun-bleached tile `#C97A50`, laterite maroon `#8E3F2F`, ridge cap `#6E3524`. Walls: lime plaster `#E8DFC9`, ochre wash `#D9C49A`, laterite block `#9C5F42` with darker courses `#7E4730`. Timber: pale cedar `#8A6440`, structural `#5C3F28`, exposed rafter end `#3E2A1C`, shoji paper `#F0E6CF` with kumiko lattice `#4A3324`. Iron and brass: `#D9A441`, `#B4872F`, iron `#3E4A50`. Ground: paddy green `#7C9A45`, young paddy `#A8BE62`, wet earth `#6B4A32`, laterite path `#A55B3E`, backwater `#3E6E74`, deep channel `#2A5158`, sand `#D6C293`.

**Toon ramp and tone.** Replace the 8-band ramp with a **5-band ramp floored at 128/255** (`128,160,192,224,255`) so the shadow side keeps half of its local colour and form reads without a black terminator. Switch the renderer from `ACESFilmicToneMapping` at 0.85 to `NeutralToneMapping` at 1.0: ACES is what is greying the sakura, browning the terracotta and flattening the paddy green. Nothing else in the post stack.

**Fill and occlusion.** No SSAO pass. Fake it: a baked `#2A3A3E` vertex-colour darkening in the lower 0.4m of every wall, roof eave underside and trunk base, plus a `#26363A` contact patch disc (0.06 opacity) under buildings, tree trunks, props and NPCs. Hemisphere light sky `#CFE0E2` / ground `#5E4A38` at 0.55, one directional key at 0.9 with `PCFShadowMap`, shadow map snapped to a 12m grid, `shadow.bias -0.0006`, `normalBias 0.02`, soft radius 3. Shadowed faces must never fall below 45% of local colour.

**Signatures and directions for the geometry agent.**
1. **Chamfer, do not smooth.** Every box gets a 3–4cm 45° chamfer on its top edges only (roof fascia, wall top, plinth, beam ends, bench slats). Extrude with `bevelEnabled: true, bevelSize: 0.03, bevelSegments: 1`. Flat shading stays.
2. **One eave silhouette.** Kerala's `padippura` flare and the Japanese irimoya both turn up: every roof overhang lifts 0.12–0.18m at the corner, with **6–10 exposed rafters** under the eave (`#3E2A1C`, 0.06×0.09m) and a continuous `#8E3F2F` fascia board. This single feature makes roofs read as fused rather than swapped.
3. **Three roof materials, one grammar.** Terracotta tile, laterite slate and weathered thatch are chosen by a seeded hash of the building's region key — never hand-assigned, never more than two per hamlet.
4. **Interleave planting, never cluster it.** Within any 20m radius: at least one palm, one banana, one areca and one elephant-ear (broad 1.8m leaves in `#3E7F5E`) mixed into the sakura, momiji and bamboo. Palms 7–11m with a 4°–9° lean by seed; areca 5–8m thin; bamboo in runs of 5–9 culms at 8–14m, `#8FB34A` with `#6B7F3A` nodes. Species choice per slot must be a hash of world position so a return visit gives the same grove.
5. **Colour variation by seed, always two axes.** Every instance shifts hue ±6° and value ±7% around its base hex, keyed on `(worldSeed, x, z, partIndex)`. Wood and laterite additionally get one of three weathering tints (`#8E8A7E`, `#6E6A5E`, `#A08C6A`) at 12–18% mix — an old and a young building must be readable in greyscale.
6. **Silhouette rules.** Player 1.65m, NPCs 1.5–1.75m, houses 3.2–4.5m to the ridge, torii 3.2m, stone lantern 1.4m, palm 7–11m, bamboo 8–14m. Nothing in the world is between 5m and 7m tall — that band belongs to palms and bamboo alone, so the horizon stays readable.
7. **Props, dressed not scattered.** Clay kalash (`#A55B3E` with an `#EDE7D6` mouth), brass lamps (`#D9A441`, emissive 0.2), coir rope coils (`#C0A574`), a teashop counter, country boats (`#4A4036` hull, `#8E3F2F` trim), chappals at a door, tarp and net stacked in a yard. Props cluster in threes at a threshold, never evenly spaced.
8. **NPC clothing palette.** Base cream `#E8DFC9`, terracotta `#B25B3C`, olive `#5F6B3E`; kasavu off-white and gold `#EDE7D6` with a `#D9A441` border on a wrap or hem; indigo `#2E4A6E` and deep maroon `#7A3B34` for waist and shawl. Reserve saturated red `#C83E2B` for the player's companion alone.
9. **Water.** One colour, two states: backwater `#3E6E74` at roughness 0.2 with a slow `#6FA0A0` sheen strip, shifting toward `#2A5158` under monsoon light. No planar reflection; no orbiting specular. Canals are laterite-banked, not stone-lined.
10. **Sky mood, one fog colour.** Fog `#C8D8D6` at 0.0036 in the day, `#D9B79A` at dusk, `#20303A` at night, all lerped on a single clock sign. No second post effect, no bloom pass, no colour grading layer.

## 8. Suspensions

- **One accent covering a few percent of the screen** — kept as written, but note the accent is thread-only; the "few percent" is measured in linear pixels, not in features.
- **Quiet chrome, richness in one moment** — being read strictly: the plate and the dialogue card are the *only* rich moments. Every other DOM surface is flat. This is a narrowing, not a suspension.
- **An empty list would be valid here.** No other craft-floor rule is suspended: contrast, focus, 44px targets, reduced motion, one number format, no emoji, no glow, no pulse, no gradient text, and no hue-only state all hold on every DOM surface without exception.

## 9. Do-not list — the eight things that would make this build generic

1. Cream, parchment or warm-tinted off-white as the panel ground. It is the single fastest way back to the default this direction replaces.
2. A serif display face as the adjective for the whole product — Mincho here is a voice for words at two sizes, not a mood applied to every heading.
3. Glass: any translucent panel, blur, or `rgba()` surface over the scene.
4. Amber or terracotta as a **fill** — a filled accent button, an accent badge, an accent tab bar. Gold is thread or hem only.
5. Repeated rounded cards of one radius inside a panel; six panels that each invent their own header, status block and footer.
6. Progress bars, counters, checkmarks, "0 of 2", or a goal card in the corner. This is a sandbox; the moment a panel looks like a to-do list the whole premise is gone.
7. Pills and pills-in-pills: `999px` radius on buttons, chips, prompts or the interaction label.
8. Emoji, glow, gradient text, an infinite pulse, or a bounce on any DOM element.

## 10. Handover

- **Dial 3, and why:** the world may be expressive and the chrome may not. A player learns nothing to operate the Leaf, so the novelty budget goes entirely into the fused place and the two rich moments.
- **The one bold bet:** opaque indigo cloth instead of parchment, with brass used only as thread — which makes the contrast floor structural and drops every glass surface in the project.
- **Assumptions:** `Shippori Mincho` + `Zen Kaku Gothic New` stay the only fonts (no `index.html` change); all six panels move to the one Leaf with no new runtime dependency; the goal card is deleted rather than restyled.
- **What the user can push on:** the indigo ground if a warmer daylight chrome is wanted, the plate size (64px), and whether the almanac margin note shows at all.
- **Divergence ledger:** `surface: game chrome + scene | dial: 3 | register: instrument w/ catalogue borrow | engine: two-thread indigo | organizing principle: dyed-cloth leaves, gold as thread only | fresh direction, user-requested — previous row was cream/ink/amber parchment with Georgia serif`.
