# AI Roll-up Simulation · ShopOS

![AI Roll-up Simulation: the deal scene, played in 3D](docs/media/loop-deal.webp)

A three-minute game that explains the ShopOS roll-up. You run the roll-up on a floating island with five creative studios. You make eight calls: what to own, who to buy, how to structure the deal, how to fund it, the first 90 days, how to price, where value sits, and how to grow. Two years later the island is priced like software, or it isn't.

**Hosted version:** https://saitec.github.io/ai-rollup-simulation/ · **Cloud artifact version:** https://claude.ai/artifact/9wtPCFJ5XEZNuX6NsgUkaG · **How it works:** https://saitec.github.io/ai-rollup-simulation/explainer/

## Start here

You need Node 20.19 or newer and pnpm.

```bash
pnpm install
```

```bash
pnpm dev
```

Open the address it prints. That's the whole game, updating as you edit.

## Watch

Three full runs, recorded straight from the game and played through in one take. They also play inline on the [explainer page](https://saitec.github.io/ai-rollup-simulation/explainer/#watch).

| [![Real 3D, right calls](public/media/poster-desktop-3d.jpg)](public/media/desktop-3d.mp4) | [![Light version, wrong calls](public/media/poster-desktop-light.jpg)](public/media/desktop-light.mp4) | [![On a phone](public/media/poster-phone-3d.jpg)](public/media/phone-3d.mp4) |
| --- | --- | --- |
| [Real 3D, right calls](public/media/desktop-3d.mp4): every call goes the roll-up's way, The Collective at 17x. | [Light version, wrong calls](public/media/desktop-light.mp4): all cash, debt, a day-one mandate. The tents empty. | [On a phone](public/media/phone-3d.mp4): real 3D in portrait. |

It is built on [Little Kingdom Chess](https://github.com/banqinghe/little-kingdom-chess) by Qinghe Ban (MIT). That game supplies the hand-painted characters, their rigs and animations, the toon outline shader, the floating island, the effects, the music and the storybook UI. The board, the chess rules and the computer opponent are gone. In their place are a strategy simulation, eight scripted scenes, an island that changes with the time of day and a light 2D version for screens that can't draw 3D.


## Screens

More in the [picture tour](docs/tour.md).

| 3D (WebGPU, WebGL2 fallback) | Light version (Canvas 2D, baked from the same models) | Phone |
| --- | --- | --- |
| ![](docs/screens/3d-intro.webp) | ![](docs/screens/light-banner.webp) | ![](docs/screens/phone-play.webp) |
| ![](docs/screens/3d-end.webp) | ![](docs/screens/light-island.webp) | ![](docs/screens/phone-end.webp) |

## The island

```
                         Shelf Light (queen)
                             ▲  tent
        Loud Pixel                          Reel Room
        king · tent                         king · tent
                     .-~~~~~~~~~~~~~-.
                   /    the round path  \
   The Lab        |      ( Memory )      |         
   wizards · ⛺   |        tree 🌳       |
                   \   ⚔️ you      🐴    /
        Tidy Frame   '-~~~~~~~~~~~~~-'     North Copy
        queen · tent                       queen · tent

     trees · rocks · mushrooms on the rim, a pond that spills off the edge, small islands and clouds below
```

- **Studios** (camps): Tidy Frame, North Copy, Loud Pixel, Reel Room, Shelf Light. Each has a founder (king or queen), a crew (soldiers) and a tent. The names are made up.
- **The Lab**: wizards (workflow engineers) who move into studios you buy.
- **Memory**: the tree in the centre. It grows a glowing fruit for each brand memory you build, five in all.
- **You**: the soldier with the gold ring, running the roll-up.
- **The day**: morning in the prologue, gold by the last quarter. The evening depends on how you played.
- **The rival**: a pony rider who scouts the same studios. It is a nod to Long Lake, not a portrait of it.

## The eight calls

| # | Idea | Right call | Wrong call |
| - | --- | --- | --- |
| 1 | The staircase | Own the work instead | Build a better tool |
| 2 | The five filters | Tidy Frame: smaller, steady, same workflows | Loud Pixel: the biggest |
| 3 | The deal | 75%, the founder keeps equity | All cash, 100% |
| 4 | Equity first | Stay on equity | Take the debt (covenant) |
| 5 | The first 90 days | The founder meets every client, then the engineer moves in | Engineer in, OS mandated |
| 6 | Revenue over cost | Faster, more, we own the number | 30% cheaper |
| 7 | Value in the centre | Brands buy from ShopOS | Each studio signs its own |
| 8 | Cross-sell | Cross-sell the brand | Buy three more now |

There are four endings: **The Collective** (priced like software), **A family of businesses** (priced like services), **Covenant** (the lender owns the downside) and **Empty tents** (the founders walked). The numbers are game numbers, not a forecast. They use only public ranges: studios bought at 1.1 to 1.35x revenue, services margins of 10 to 20%, AI roll-ups priced at 15 to 21x.

`pnpm balance` plays seven fixed strategies through the simulation and checks that each lands on the ending it should:

```
ok   good operator          collective ARR $4.5M · margin 35% · 17.0x · $76M
ok   cost-cutter            collective ARR $3.9M · margin 15% · 11.6x · $45M
ok   buy-everything         family     ARR $8.5M · margin 35% · 7.2x · $61M
ok   debt-first             covenant   ARR $4.5M · margin 35% · 10.8x · $49M
ok   size over filters      family     ARR $2.8M · margin 35% · 7.8x · $22M
ok   cash-out and mandate   empty      ARR $4.2M · margin 29% · 10.9x · $46M
ok   every mistake          empty      ARR $4.5M · margin 9% · 1.4x · $6M
```

## How it fits together

```
index.html ── style.css        storybook UI: LXGW WenKai, paper, ink and teal
   │
src/main.js                    boot, UI, and the hand-over between the three ways to draw
   ├── src/game/sim.js         the model: cash, revenue, margin, memory, multiple, 4 endings
   ├── src/game/content.js     every word on screen
   ├── src/game/layout.js      where everything stands on the island
   ├── src/game/island.js      3D director: walks the characters, acts out each call
   ├── src/stage3d.js          the renderer, the camera, the frame loop
   │     ├── mood.js           light and sky for each chapter and ending
   │     ├── world.js          ground, cliff, grass, pond, waterfall, clouds
   │     ├── scenery.js        trees, flowers, camps, lanterns, paved trails
   │     ├── kit.js            the studio props, all built in code
   │     ├── life.js           butterflies, birds, fireflies, the balloon
   │     ├── grade.js          ink outline, glow, soft focus, colour
   │     └── piece.js · fx.js · assets.js    characters, effects, models
   ├── src/stage2d.js          the light version, same API as the 3D one
   └── src/audio.js            music and effects, made in code

explainer/                     the how-it-works page, reuses sim.js and content.js
sim/balance.mjs                plays seven strategies and all 256 games
tools/                         checks, pictures, films and baking (below)
```

The game tries to draw itself three ways, in this order: **WebGPU**, then **WebGL2** with the same island, then the **light version**. If the graphics card gives up halfway through a game, the light version takes over and the game carries on.

Phones get less grass, smaller shadows and no soft focus. Add `#lite` or `#high` to the address to pick a side, or `#flat` for the light version.

## I want to change...

| This | Go here |
| --- | --- |
| Any words in the game | `src/game/content.js` |
| The numbers | `src/game/sim.js`, then `pnpm balance` |
| The light, the sky, the endings' colours | `src/mood.js` |
| Where a camp, the pond or a trail sits | `src/game/layout.js`, then bake the light version |
| A studio's props | `src/kit.js` |
| What happens on the island during a call | `src/game/island.js` |
| How close the camera gets | `src/stage3d.js`, `director.focus` |
| Outline, glow, blur, colour | `src/grade.js` |
| Buttons, cards, colours of the UI | `style.css` |
| The explainer page | `explainer/` |

Step by step versions of the common ones are in [CONTRIBUTING.md](CONTRIBUTING.md).

## How it goes live

Push to `main`. That's it. `.github/workflows/pages.yml` runs the balance check, builds the site, opens it in a real browser, plays two whole games, and only then publishes to GitHub Pages. It takes a few minutes. Pull requests get the same checks, without the publishing.

**To undo a change:** open the pull request on GitHub, press **Revert**, merge the new one. The old site is back a few minutes later.

**If you fork this:** in the new repository go to Settings, Pages, and set Source to **GitHub Actions**. The published site is public, even if the repository isn't.

Everything the page loads is in this repository, with relative paths and no CDN. Models are stored as `.json` and `.webp`, not `.glb`, because Claude's public share refuses `.glb` and `.wasm`. The `.glb` originals are in `models-src/`, and `tools/glb-to-gltf.py` converts them.

## What the checks protect

```bash
pnpm build && pnpm check
```

It opens the built site like a visitor would, under the same sub-path GitHub uses, and fails with one plain sentence if:

- 3D doesn't start, or draws a blank picture
- a computer with no 3D doesn't get the light version
- a file is missing, too heavy, or comes from another site
- a page scrolls sideways on a small phone, or the choices fall off the screen
- the good game doesn't end as The Collective, or the bad one as Empty tents, to the exact dollar

## Pictures, films and baking

These work without a graphics card, just slowly. Run `pnpm dev --port 5193` in another window first.

```bash
node tools/look.mjs shots deal,q4,collective
```

```bash
node tools/film.mjs game.mp4 good 1280 800 '#high'
```

`look` takes pictures of any moment (`all` for every scene). `film` plays a whole game by pressing its real buttons and records it at a steady 25 frames a second.

**The light version is a photograph of the 3D one.** `tools/bake2d.py` renders the real island and every character through the game's own camera into `public/flat/`. So after you change a model, the ground, the props or the layout, bake it again:

```bash
uv run -q --with playwright --with pillow python tools/bake2d.py
```

Add names at the end to do just some of them, like `backdrop` or `qw`.

## How agents read it

Agents start at [AGENTS.md](AGENTS.md): the commands, where things are, what never to do, and the 3D traps that already cost someone an afternoon. `CLAUDE.md` points to the same file. If you use an agent here, tell it what you want to see, not which file to edit. Ask it for pictures from `tools/look.mjs` before you merge anything visual.

## How people treat it

- Small changes, one idea each, through a pull request.
- Anything visual comes with a before and an after picture.
- Words are short and plain. The game explains one idea per call, never two.
- The game stays honest. If a wrong call starts paying off, fix the numbers, not the story.

## Keep in mind

- It has only been drawn by software renderers in testing. The frame rate on real phones and laptops still needs a person to look.
- The characters come from someone else's game (MIT). Keep the credit. Our own cast is on the roadmap.
- The numbers are made up from public ranges. Nobody should read them as a forecast.
- The [copy on Claude](https://claude.ai/artifact/9wtPCFJ5XEZNuX6NsgUkaG) is published by hand. Pushing here doesn't change it.

**Once a month:** open the live game on a phone and play it through. Look at the last run in the Actions tab. Update three.js only on its own, with pictures before and after, because it changes how light looks between versions.

## The explainer page

| [![The explainer page](docs/screens/explainer-hero.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/) | [![Every possible game, charted](docs/screens/explainer-games.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/#games) | [![The eight calls](docs/screens/explainer-calls.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/#calls) |
| --- | --- | --- |

A second page in the same build, at `/explainer/`. It imports the game's own words and simulation, so its cards and charts always match the game.

## More

- [docs/tour.md](docs/tour.md): every screen, laptop and phone.
- [docs/MATERIALS.md](docs/MATERIALS.md): palette, light, type, characters and motion rules.
- [docs/ROADMAP.md](docs/ROADMAP.md): what to do next, in order.
- [THIRD-PARTY.md](THIRD-PARTY.md): whose work is in here. Most of all, [Little Kingdom Chess](https://github.com/banqinghe/little-kingdom-chess) by Qinghe Ban.
