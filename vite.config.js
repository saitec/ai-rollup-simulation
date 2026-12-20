import { defineConfig } from 'vite';

// relative asset paths, so the build runs from any sub-path; three.js alone is about 1 MB.
// Two pages: the game (index.html) and the explainer (explainer/index.html), which reuses the game's copy and simulation.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: { main: 'index.html', explainer: 'explainer/index.html' } },
  },
});
