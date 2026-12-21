# AI Roll-up Simulation · ShopOS

![AI Roll-up Simulation: the deal scene, played in 3D](docs/media/loop-deal.webp)

A three-minute game that explains the ShopOS roll-up. You run the roll-up on a floating island with five creative studios. You make eight calls: what to own, who to buy, how to structure the deal, how to fund it, the first 90 days, how to price, where value sits, and how to grow. Two years later the island is priced like software, or it isn't.

**Play it:** https://saitec.github.io/ai-rollup-simulation/ · **How it works:** https://saitec.github.io/ai-rollup-simulation/explainer/ · **On Claude:** https://claude.ai/artifact/9wtPCFJ5XEZNuX6NsgUkaG

## Watch

Three full runs, recorded straight from the game and played through in one take. They also play inline on the [explainer page](https://saitec.github.io/ai-rollup-simulation/explainer/#watch).

| [![Real 3D, right calls](public/media/poster-desktop-3d.jpg)](public/media/desktop-3d.mp4) | [![Light version, wrong calls](public/media/poster-desktop-light.jpg)](public/media/desktop-light.mp4) | [![On a phone](public/media/poster-phone-3d.jpg)](public/media/phone-3d.mp4) |
| --- | --- | --- |
| [Real 3D, right calls](public/media/desktop-3d.mp4): every call goes the roll-up's way, The Collective at 17x. | [Light version, wrong calls](public/media/desktop-light.mp4): all cash, debt, a day-one mandate. The tents empty. | [On a phone](public/media/phone-3d.mp4): real 3D in portrait. |

It is built on [Little Kingdom Chess](https://github.com/banqinghe/little-kingdom-chess) by Qinghe Ban (MIT). That game supplies the hand-painted characters, their rigs and animations, the toon outline shader, the floating island, the effects, the music and the storybook UI. The board, the chess rules and the computer opponent are gone. In their place are a strategy simulation, eight scripted scenes and a light 2D version for screens that can't draw 3D.


## Screens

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

     trees · rocks · mushrooms on the rim, clouds below
```

- **Studios** (camps): Tidy Frame, North Copy, Loud Pixel, Reel Room, Shelf Light. Each has a founder (king or queen), a crew (soldiers) and a tent. The names are made up.
- **The Lab**: wizards (workflow engineers) who move into studios you buy.
- **Memory**: the tree in the centre. It grows a glowing fruit for each brand memory you build, five in all.
- **You**: the soldier with the gold ring, running the roll-up.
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

`npm run balance` plays seven fixed strategies through the simulation and checks that each lands on the ending it should:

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
index.html ── style.css (storybook UI: LXGW WenKai, paper/ink/teal tokens, grain + vignette)
   │
src/main.js ── boot: try 3D, fall back to 2D, hand over mid-game if the GPU is lost
   │            UI: chapter pill, stats with floating deltas, founder tray, deal log,
   │                banners, decision card, ending, "how the numbers work"
   ├── src/game/sim.js       the model: cash, revenue, margin, memory, multiple; 4 endings
   ├── src/game/content.js   every word on screen
   ├── src/game/island.js    3D director: spawns characters, walks, acts out each call
   ├── src/stage3d.js        WebGPURenderer (WebGL2 fallback), camera, toon outline pass
   │     └── world.js · scenery.js · piece.js · fx.js · assets.js   (from the source)
   ├── src/stage2d.js        Canvas 2D stage with the same API as the 3D one
   │     └── src/game/flat.js  loads the baked backdrop and sprite sheets
   └── src/audio.js          synthesized music and effects (from the source)

explainer/ ── index.html · explainer.css · main.js   the how-it-works page (reuses sim.js + content.js)
```

### The light version

Claude's own surfaces (the artifact preview, the in-app browser) often can't draw WebGL. Rather than a lesser look, the light version shows the same art: `tools/bake2d.*` renders the real 3D scene through the game's own orthographic camera in headless Chrome and saves the results.

- `public/flat/backdrop.webp`: the island with trees, rocks and mushrooms, lit and outlined like the 3D view.
- One sprite sheet per character: 8 headings × 8 frames (idle, two walk frames, act, cheer, bow, hit, kneel).
- Tents, trees, rocks and mushrooms as separate sprites, so characters can walk behind them.

Each image is rendered twice, on black and on white, to recover clean alpha with the outline intact. To re-bake after changing a model or the camera:

```bash
# needs Playwright's Chromium (or set CHROME=/path/to/chrome)
uv run -q --with playwright --with pillow python -I tools/bake2d.py            # everything
uv run -q --with playwright --with pillow python -I tools/bake2d.py pw tree    # just some keys
```

### Hosting

The page is a static site with relative paths. `.github/workflows/pages.yml` runs the balance check, builds, and deploys to GitHub Pages on every push to `main`. Everything it loads is in this repository, with no CDN. Models are stored as `.json` + `.webp`, not `.glb`, because Claude's public share review refuses `.glb` and `.wasm`. The original `.glb` sources are kept in `models-src/`, and `tools/glb-to-gltf.py` converts them.

## Running it

Node 20.19+ or 22.12+.

```bash
pnpm install      # or npm install
npm run dev       # dev server
npm run build     # static build in dist/
npm run balance   # strategy simulation check
```

In dev, `window.start()`, `choose(i, good)`, `finish()` and `switchTo2D()` let you drive a game from the console. Adding `#flat` to the URL forces the light version.

## The explainer page

| [![The explainer page](docs/screens/explainer-hero.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/) | [![Every possible game, charted](docs/screens/explainer-games.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/#games) | [![The eight calls](docs/screens/explainer-calls.webp)](https://saitec.github.io/ai-rollup-simulation/explainer/#calls) |
| --- | --- | --- |

`explainer/` is a second page in the same build, served at `/explainer/`. It imports the game's own `content.js` and `sim.js`, so its eight call cards and its charts (all 256 possible games, and the seven strategies) always match what the game says and does. The gameplay videos and posters live in `public/media/`.

## Keep improving it

- [docs/MATERIALS.md](docs/MATERIALS.md): the palette, type, characters, UI pieces and motion rules.
- [docs/ROADMAP.md](docs/ROADMAP.md): what to do next, in order.

## Credits

- Characters, rigs, animations, island, effects, music and UI language: [Little Kingdom Chess](https://github.com/banqinghe/little-kingdom-chess) by Qinghe Ban, MIT. See [LICENSE](LICENSE).
- Font: [LXGW WenKai](https://github.com/lxgw/LxgwWenKai), SIL Open Font License 1.1 (notice inside the font file).
- three.js (MIT), Vite (MIT).
- ShopOS name and marks belong to ShopOS.
