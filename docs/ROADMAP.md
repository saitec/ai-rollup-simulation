# Roadmap

What's next, roughly in order. Each item is small enough to do in one sitting.

## Polish

1. **Shorten the deal scene.** It takes about 15 s on a real GPU, the longest in the game. Aim for 8.
2. **Close-up camera on key moments.** The source has a close-up for captures and checks. Use it for the founder's handshake, the lender's arrival and the final reveal.
3. **3D colour grade in TSL.** The CSS grain and vignette cover both stages. A warm split-tone and bloom on the Memory fruit, done in the render pipeline, would lift the 3D view further.
4. **Sound per banner.** A short sting when a banner lands, which differs for right and wrong calls.
5. **Light version: more frames.** Add a second act frame and a run cycle to the sprite sheets (`tools/bake2d.js`, `FRAMES`).
6. **Crop the backdrop.** `BACKDROP` in `tools/bake2d.py` and `src/game/flat.js` reaches 8.2 units down, which leaves empty space at the bottom of the image. About 5.6 is enough, and the file would be about 30% smaller.

## Game

7. **Audience modes.** Separate runs for investors, studio founders, brands and the team, each with its own words and stakes (see the plan doc). The investor version is the only one that shows ARR targets.
8. **A replay summary card** to share: your eight calls as portraits, with the ending.
9. **Regenerate our own characters** before anything goes properly public, so the game has its own look rather than the source's.

## Tooling

10. **A play-through in CI.** The Pages workflow already runs `pnpm run balance` on every push. Add a headless play-through of the light version.
