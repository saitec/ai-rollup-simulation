# Roadmap

What's next, roughly in order. Each item is small enough to do in one sitting.

## Polish

1. **Try it on real phones and laptops.** Everything so far was drawn in software. Note the device, the frame rate and whether `#lite` or `#high` was picked, and tune the two tiers from that.
2. **Sound per banner.** A short sting when a banner lands, which differs for right and wrong calls.
3. **Light version: more frames.** Add a second act frame and a run cycle to the sprite sheets (`tools/bake2d.js`, `FRAMES`).
4. **Light version: the time of day.** It is always the first quarter there. A tint per chapter would carry the story.

## Game

5. **Audience modes.** Separate runs for investors, studio founders, brands and the team, each with its own words and stakes (see the plan doc). The investor version is the only one that shows ARR targets.
6. **A replay summary card** to share: your eight calls as portraits, with the ending.
7. **Regenerate our own characters** before anything goes properly public, so the game has its own look rather than the source's.

## Tooling

8. **Compare pictures in CI.** `tools/look.mjs` gives the same picture every time, so a pull request could show what changed.
