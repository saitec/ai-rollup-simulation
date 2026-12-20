# Materials

Everything that makes Chief Janitor look and feel the way it does, in one place. Most of it comes from Little Kingdom Chess. Keep to it when adding new pieces.

## Look

A storybook diorama: a grassy island floating in a pale sky, toon-lit characters with a thin dark-teal outline, soft shadows, and paper UI over the top.

| | 3D | Light version |
| --- | --- | --- |
| Lighting | Hemisphere `#fff6e0` / `#8fb0c8` at 1.35, sun `#fff1d6` at 2.5 from (-5, 11, 6), 4096 shadow map | Baked from the 3D lights |
| Outline | `toonOutlinePass`, ink `#2b4552`, about 1 css px | Baked into every sprite |
| Sky | Gradient sky dome plus toon clouds | `#79bde8` → `#cbe8f4` → `#e4f4f8`, puffy clouds with shaded undersides |
| Camera | Perspective, orbit on drag | Orthographic, tilt sin 0.58, fixed yaw, drag pans and springs back |
| Grade | CSS `#grade`: vignette plus `grain.webp` paper grain, multiply blend | Same overlay |

## Palette (CSS tokens in `style.css`)

```
paper    #fbfdf8   cards, buttons            ink      #23485a   text, outlines
paper-2  #eaf4ee   ghost buttons, rows       ink-2    #5b7d88   secondary text
line     #b9d6d0   borders, 3px drop edges   line-2   #8fb9b3
accent   #3f9fb5   primary buttons, chips    accent-2 #2b7a8e   their edges, title strokes
gold     #f0c64a   the janitor's ring, coins good     #3f9a6b   ✓, stat up
bad      #c0605a   ✗, stat down, warnings    pale     #cfe9f4   chips
```

Colour means something. Teal is ShopOS and you. Gold is value. Green and red are only used for good and bad.

## Type

LXGW WenKai (OFL) for everything, from `public/fonts/lxgw-wenkai.woff2`. Titles are white with a 2px teal stroke and a hard 4px teal drop, like the source's logo. Numbers use tabular figures.

## Characters (`public/icons/*.webp` portraits, `public/flat/*.webp` sheets)

| Key | Model | Plays |
| --- | --- | --- |
| `pw` | pale soldier | the Chief Janitor (gold ring), studio crews |
| `pb` | teal soldier | crews of studios you don't own yet |
| `kw` / `kb` | king | founders of the louder studios (Loud Pixel, Reel Room) |
| `qw` / `qb` | queen | founders of the others |
| `bw` | wizard | Lab workflow engineers |
| `nw` | pony rider | the rival scout |
| `rw` / `rb` | siege tower | the brand (rw) and the lender (rb) |

Pale versions mean "with us"; teal versions mean "not yet".

## UI pieces

- **Pill** (`.pill`): the chapter and step, with a bobbing dot. It does a little swap when the quarter changes.
- **Stat chips** (`#stats`): cash, revenue, margin, memory (five dots), "priced at". The value bumps when it changes, and a `.delta` (+$0.8M, −5 pts) floats up out of it.
- **Founder tray** (`#trays`): portraits of the founders you've bought. A founder who walked turns grey.
- **Deal log** (`#log`): one row per call, with a number, a portrait, your choice and a ✓ or ✗. It opens for each new row, then tucks itself away unless you opened it.
- **Banner** (`#banner`): a big outlined word when a call lands ("Deal signed!", or a red "The founder walked").
- **Decision card** (`#card`): a kicker chip, the question, two options with `1`/`2` key hints. The picked option stays lit while the others dim, and the result shows with a round ✓ or ✗ badge.
- **Tags** (`.tag`): studio names over each camp. They pop when a studio joins and glow when it's the focus.
- **Loading** (`#loading`): a parade of hopping portraits, a progress bar, rotating tips.

## Motion

- Buttons lift 2px on hover and press 1px down. The drop edge grows and shrinks with them.
- Cards rise in (`rise`), and their children stagger in 50 ms apart. The intro's verbs come in 120 ms apart.
- Each scene moves the camera, then the characters (walk 1.25 u/s, run 2.8, roll 1.8, eased with smoothstep), then the numbers. The banner comes last.
- With `prefers-reduced-motion`, every animation and transition is cut to an instant change.

## Sound

`src/audio.js` from the source: synthesized music and effects (select, click, magic, zap, charge, neigh, thud, land, poof, promote, castle, win, lose, draw). There are no audio files.
