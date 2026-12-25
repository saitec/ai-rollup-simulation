# For agents

A static three.js game. Plain JavaScript, Vite, no framework, no server. Pushing to `main` publishes it.

## Commands

```bash
pnpm install
pnpm dev --port 5193     # the tools below expect this port
pnpm balance             # the numbers still tell the truth
pnpm build && pnpm check # opens dist/ in Chromium and plays two games
node tools/look.mjs <dir> <scene,...|all> [w] [h] [#high|#lite]   # pictures of the 3D
node tools/film.mjs check good|bad|01011111 [w] [h] [hash]        # play a game, any calls
```

No GPU needed. The README has the folder map.

## Never

- Add a CDN, a remote font or any request to another site. Paths stay relative.
- Put a `.glb` or `.wasm` in `public/`. Claude's public share refuses them.
- Put `url(...)` for a file from `public/` in `style.css`. It breaks once built. Set it in `index.html`.
- Change words anywhere but `src/game/content.js`, or numbers anywhere but `src/game/sim.js`.
- Edit `public/flat/` by hand. `tools/bake2d.py` makes it.
- Remove the Little Kingdom Chess credit or `LICENSE`.

## How the tricky parts behave

- **Three ways to draw.** WebGPU, then WebGL2, then the 2D stage. `stage3d.js` and `stage2d.js` offer the same `island` API. Add a method to one, add it to the other.
- **Positions** come from `src/game/layout.js`. Both stages read it. After moving anything, bake: `uv run -q --with playwright --with pillow python tools/bake2d.py`.
- **Instanced meshes:** a `positionNode` must build on `positionLocal`. With `positionGeometry` every copy lands at the origin.
- **Outlines:** every toon material gets inked. Wrap a material in `noInk()` for grass, petals and other small things.
- **Glow:** anything brighter than about 1.08 blooms. Keep emissive colours near 1 to 1.5, or they turn into white blobs.
- **Fog** starts beyond the camera, so it scales with distance. A fixed fog range washes out the phone view.
- **Scenes can be cut short.** Await tweens through the helpers in `island.js`. A reset or a swap to 2D must not leave anything behind.
- **Shadows:** three.js 0.187 has no `PCFSoftShadowMap`. Use `PCFShadowMap`.
- **Headless Chromium** loses its WebGPU device right after the first frame, even with a bare cube. You will see WebGL2 there. That's the sandbox, not the game.

## Done means

1. `pnpm balance`, `pnpm build` and `pnpm check` pass.
2. You looked at pictures of what you changed, at 1280x800 and 390x844.
3. If it changed the look of the island: the light version is baked again, and the pictures in `docs/screens/` still tell the truth.
4. Words are short and plain. No em dashes.
