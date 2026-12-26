# Materials

Everything that makes AI Roll-up Simulation look and feel the way it does, in one place. Most of it comes from Little Kingdom Chess. Keep to it when adding new pieces.

## Look

A storybook diorama: a grassy island floating in a pale sky, toon-lit characters with a thin dark-teal outline, soft shadows, and paper UI over the top. It should look like a model on a table that someone lit with care.

| | 3D | Light version |
| --- | --- | --- |
| Lighting | One sun and one sky light, set per chapter in `src/mood.js`. 3072 shadow map, 1536 on phones | Baked from the 3D, in the first quarter's morning light |
| Shading | Three soft steps (`ramp` in `world.js`), a thin rim light on characters | Baked |
| Outline | `toonOutlinePass`, ink `#2b4552`, about 1 css px, same thickness on every screen shape | Baked into every sprite |
| Sky | Three-colour dome, a sea of toon clouds below, five small islands | `#79bde8` → `#cbe8f4` → `#e4f4f8`, puffy clouds with shaded undersides |
| Camera | Perspective. Drag to orbit, drops in close for each scene and finds an angle with nothing in the way | Orthographic, tilt sin 0.58, fixed yaw, drag pans and springs back |
| Finish | `src/grade.js`: glow above 1.08, soft focus above and below the action in close-ups (not on phones), warm light, cool shade | None |
| Over both | CSS `#grade`: vignette plus `grain.webp` paper grain, multiply blend | Same |

### The day

| Chapter | Light |
| --- | --- |
| Prologue | Early, low sun, pale peach horizon |
| Q1 | Clear morning |
| Q2 | High noon, the bluest sky |
| Q3 | Afternoon, a little gold |
| Q4 | Long shadows, lanterns coming on |
| The Collective | Dusk. Lanterns, fruit and fireflies all lit |
| A family of businesses | A fair, ordinary evening |
| Covenant | Cold and blue-grey |
| Empty tents | Flat and overcast, nothing lit |

### What each studio keeps outside

Tidy Frame has an easel, North Copy a quill and ink, Loud Pixel a megaphone, Reel Room a camera, Shelf Light a shelf of products. The Lab has crystals. Flags carry the studio's colour. A studio that joins gets bunting and a paved trail to the tree.

## Palette (CSS tokens in `style.css`)

```
paper    #fbfdf8   cards, buttons            ink      #23485a   text, outlines
paper-2  #eaf4ee   ghost buttons, rows       ink-2    #5b7d88   secondary text
line     #b9d6d0   borders, 3px drop edges   line-2   #8fb9b3
accent   #3f9fb5   primary buttons, chips    accent-2 #2b7a8e   their edges, title strokes
gold     #f0c64a   the player's ring, coins good     #3f9a6b   ✓, stat up
bad      #c0605a   ✗, stat down, warnings    pale     #cfe9f4   chips
```

Colour means something. Teal is ShopOS and you. Gold is value. Green and red are only used for good and bad.

## Type

LXGW WenKai (OFL) for everything, from `public/fonts/lxgw-wenkai.woff2`. Titles are white with a 2px teal stroke and a hard 4px teal drop, like the source's logo. Numbers use tabular figures.

## Characters (`public/icons/*.webp` portraits, `public/flat/*.webp` sheets)

| Key | Model | Plays |
| --- | --- | --- |
| `pw` | pale soldier | the player (gold ring), studio crews |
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
