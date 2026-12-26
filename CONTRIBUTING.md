# Changing things

You don't need permission to try something. Open a pull request, and the checks will tell you if it works.

## Change some words, no installing

1. Open [`src/game/content.js`](src/game/content.js) on GitHub and press the pencil.
2. Change the text between the quotes. Leave the quotes and commas alone.
3. Press **Commit changes**, pick **Create a new branch**, then **Create pull request**.
4. Wait for the green tick, then merge. It's live a few minutes later.

## The proper way

```bash
git clone https://github.com/saitec/ai-rollup-simulation.git
```

```bash
cd ai-rollup-simulation && pnpm install
```

```bash
pnpm dev --port 5193
```

Make a branch, change one thing, look at it, then:

```bash
pnpm balance && pnpm build && pnpm check
```

The first time, `pnpm exec playwright install chromium` fetches the browser the checks use.

## Common jobs

**Change the light in a chapter.** Open `src/mood.js`. Each chapter is one line: sky colours, sun (colour, strength, compass angle, height), clouds, and how lit the lanterns are. Look at it with `node tools/look.mjs shots q3`.

**Change a studio's props.** They're built in code in `src/kit.js`, one function per studio. Then bake the light version.

**Move a camp.** Change its angle in `src/game/layout.js`. The trail, the props, the flag and the camera follow. Then bake.

**Add or change a call.** Words in `content.js`, effect in `sim.js`, what you see in `play()` in `src/main.js` and in `src/game/island.js` and `src/stage2d.js`. Run `pnpm balance`. Every wrong call has to cost something.

**Bake the light version.** With `pnpm dev --port 5193` running:

```bash
uv run -q --with playwright --with pillow python tools/bake2d.py
```

**Make new videos.** `node tools/film.mjs out.mp4 good 1280 800 '#high'`. Slow without a graphics card, about a second a frame. They go in `public/media/` and have no sound.

## Reviewing

- Open the change on a laptop and on a phone. Play at least one call.
- Look at the picture before you read the code.
- Ask: does it still explain one idea at a time? Is it still calm to look at?

## You see this, do that

| You see | Do |
| --- | --- |
| "Light version" in the corner on a computer that should do 3D | Turn on hardware acceleration in the browser, then reload |
| The 3D is slow | Add `#lite` to the address. If that fixes it, tell us the device |
| The light version looks different from the 3D | Someone forgot to bake. Run `tools/bake2d.py` |
| Check says a file is missing | A path isn't relative, or a picture is named in `style.css` instead of `index.html` |
| Balance check fails | A wrong call got too good. Look at the last change to `sim.js` |
| The site didn't change after a merge | Look at the Actions tab. If it's green, reload without the cache |
| "Pages isn't enabled" in a fork | Settings, Pages, Source: GitHub Actions |
