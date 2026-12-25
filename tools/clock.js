// A clock you wind by hand, injected into the page before the game loads (tools/look.mjs and tools/film.mjs).
// It lets a slow software renderer draw a smooth film, or jump straight to a moment in a scene.
(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window), ct: clearTimeout.bind(window), si: setInterval.bind(window), ci: clearInterval.bind(window) };
  let held = false, t = 0, id = 1e6;
  const frames = new Map(), timers = new Map();
  performance.now = () => (held ? t : real.now());
  const D = Date.now.bind(Date);
  let d0 = 0;
  Date.now = () => (held ? d0 + t : D());
  window.requestAnimationFrame = (f) => {
    if (!held) return real.raf((n) => (held ? frames.set(++id, f) : f(n)));
    frames.set(++id, f);
    return id;
  };
  const cancel = window.cancelAnimationFrame.bind(window);
  window.cancelAnimationFrame = (i) => (frames.delete(i) ? undefined : cancel(i));
  window.setTimeout = (f, ms = 0, ...a) => (held ? (timers.set(++id, { at: t + ms, f: () => f(...a) }), id) : real.st(f, ms, ...a));
  window.setInterval = (f, ms, ...a) => (held ? (timers.set(++id, { at: t + ms, every: ms, f: () => f(...a) }), id) : real.si(f, ms, ...a));
  window.clearTimeout = window.clearInterval = (i) => (timers.delete(i) ? undefined : real.ct(i));
  const css = new WeakMap();
  window.clock = {
    hold() {
      t = real.now();
      d0 = D() - t;
      held = true;
    },
    async tick(ms) {
      t += ms;
      for (const [i, x] of [...timers]) {
        if (x.at > t) continue;
        x.every ? (x.at += x.every) : timers.delete(i);
        x.f();
      }
      const now = [...frames.values()];
      frames.clear();
      for (const f of now) f(t);
      for (const a of document.getAnimations()) {
        if (!css.has(a)) (a.pause(), css.set(a, a.currentTime ?? 0));
        else {
          css.set(a, css.get(a) + ms);
          const end = a.effect?.getComputedTiming().endTime ?? Infinity;
          if (css.get(a) >= end) a.finish();
          else a.currentTime = css.get(a);
        }
      }
      // let promises and the renderer settle
      await new Promise((r) => real.st(r, 0));
    },
  };
})();
