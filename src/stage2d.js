import { STUDIOS } from './game/sim.js';
import { CAMPS } from './game/layout.js';
import { TILT, COS, BACKDROP, outline } from './game/flat.js';

// The island drawn with Canvas 2D, for browsers with no WebGL or WebGPU (and as the fallback if 3D
// fails). Same layout and the same island API as the 3D stage, so the game cannot tell them apart.
// With `art` (tools/bake2d.py) it lays the real island and characters, rendered from the 3D models, over its
// own projection; without it, it falls back to the hand-drawn shapes below.

const R = 3.7;
const LAB = -1.65;
const WALK = 1.25;
const RUN = 2.8;
const INK = '#17161a';
const ease = (t) => t * t * (3 - 2 * t);
const polar = (a, r) => ({ x: Math.sin(a) * r, z: Math.cos(a) * r });
const add = (a, b) => ({ x: a.x + b.x, z: a.z + b.z });
const mul = (a, s) => ({ x: a.x * s, z: a.z * s });
const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
const rand = (a, b) => a + Math.random() * (b - a);
const CONFETTI = ['#ffffff', '#ffd34d', '#9fcfff', '#ffd1e0', '#7cc59b', '#5bb8cc', '#f6c27a', '#ff9d8a'];

// a fixed scatter of flowers and grass, so the island looks the same every visit
function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
const rnd = seeded(7);
const FLOWERS = [];
while (FLOWERS.length < 170) {
  const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 6.2;
  if (r > 1.6 && r < 2.5) continue;
  FLOWERS.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, c: ['#ffffff', '#ffffff', '#ffd6e4', '#fff0a8', '#cfe3ff'][Math.floor(rnd() * 5)], s: 0.5 + rnd() * 0.7 });
}
const TUFTS = Array.from({ length: 110 }, () => {
  const a = rnd() * Math.PI * 2, r = 0.6 + Math.sqrt(rnd()) * 5.8;
  return { x: Math.sin(a) * r, z: Math.cos(a) * r, s: 0.6 + rnd() * 0.6 };
});
const BUSHES = [0.42, -0.42, 1.62, 2.72, -2.72, -0.05].map((a, i) => ({ ...polar(a, i === 5 ? 6.15 : 5.85), s: 0.8 + (i % 3) * 0.18 }));

export function createStage2D({ audio, onFrame, art = null }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'flat';
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
  };
  resize();
  addEventListener('resize', resize);

  // ---------- view ----------
  const drag = { on: false, x: 0, y: 0 };
  const view = { yaw: 0, zoom: 1, attract: true, focus: null, fk: 0, fpt: { x: 0, z: 0 }, shake: 0, pan: { x: 0, y: 0 } };
  let S = 60, cx = 0, cy = 0, cosY = 1, sinY = 0;
  function layout(dt) {
    if (view.attract && !art) view.yaw += dt * 0.06;
    if (art) view.yaw = 0;
    if (!drag.on) (view.pan.x *= Math.exp(-dt * 3)), (view.pan.y *= Math.exp(-dt * 3));
    view.fk += ((view.focus ? 1 : 0) - view.fk) * (1 - Math.exp(-dt * 2.6));
    if (view.focus) view.fpt = lerp(view.fpt, view.focus, 1 - Math.exp(-dt * 4));
    const tall = W / H < 0.85;
    const base = Math.min(W / (2 * (tall ? 6.2 : 6.9)), (H * (tall ? 0.7 : 0.9)) / (2 * 6.9 * TILT + 2.6));
    const k = ease(Math.min(1, view.fk));
    S = base * view.zoom * (1 + k * (tall ? 0.4 : 0.3));
    if (art && view.attract) S *= 1 + Math.sin(time * 0.35) * 0.018;
    cosY = Math.cos(view.yaw);
    sinY = Math.sin(view.yaw);
    const f = rot(view.fpt);
    cx = W / 2 - f.x * S * k;
    cy = H * (tall ? 0.4 : 0.46) - f.z * S * TILT * k - (tall ? 0 : k * H * 0.04);
    cx += view.pan.x + (art && view.attract ? Math.sin(time * 0.21) * W * 0.008 : 0);
    cy += view.pan.y;
    if (view.shake > 0) {
      cx += (Math.random() - 0.5) * view.shake * 14;
      cy += (Math.random() - 0.5) * view.shake * 14;
      view.shake = Math.max(0, view.shake - dt * 1.6);
    }
  }
  const rot = (p) => ({ x: p.x * cosY - p.z * sinY, z: p.x * sinY + p.z * cosY });
  function proj(p, y = 0) {
    const r = rot(p);
    return { x: cx + r.x * S, y: cy + r.z * S * TILT - y * S * COS, d: r.z };
  }

  // ---------- tweens (a reset bumps the generation; old scenes stop at their next await) ----------
  const tasks = [];
  let generation = 0;
  const halt = new Promise(() => {});
  const tween = (dur, fn, curve = ease) => new Promise((res) => tasks.push({ t: 0, dur: Math.max(dur, 1e-4), fn, res, curve, gen: generation }));
  const wait = (s) => tween(s, null);
  const guard = (p) => {
    const gen = generation;
    return p.then((v) => (gen === generation ? v : halt));
  };

  // ---------- things on the island ----------
  let actors = [], props = [], parts = [], bubbles = [];
  const camps = {};
  let tree, janitor, scout, lender, labTent;
  let wizards = [], brands = [], mushrooms = [];
  let treeLevel = 0;
  let time = 0;

  function actor(kind, team, at) {
    const a = { kind, team, x: at.x, z: at.z, y: 0, scale: 1, head: { x: -at.x, z: -at.z }, anim: null, moving: null, phase: Math.random() * 6, blink: rand(1, 4), lean: 0 };
    actors.push(a);
    return a;
  }
  const removeActor = (a) => (actors = actors.filter((x) => x !== a));
  function prop(kind, at, extra = {}) {
    const p = { kind, x: at.x, z: at.z, scale: 1, ...extra };
    props.push(p);
    return p;
  }
  const removeProp = (p) => (props = props.filter((x) => x !== p));
  const face = (a, to) => (a.head = { x: to.x - a.x, z: to.z - a.z });
  function react(a, name, { hold = false, speed = 1 } = {}) {
    const dur = { cheer: 0.8, dance: 1.6, bow: 0.7, hit: 0.55, kneel: 0.5, cast: 0.6 }[name] / speed;
    a.anim = { name, t: 0, dur, hold };
  }

  async function travel(a, to, { kind = 'walk' } = {}) {
    const from = { x: a.x, z: a.z };
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (d < 0.01) return;
    face(a, to);
    a.moving = kind;
    let acc = 0;
    await guard(tween(d / (kind === 'run' ? RUN : WALK), (k, dt) => {
      a.x = from.x + (to.x - from.x) * k;
      a.z = from.z + (to.z - from.z) * k;
      acc += dt;
      if (acc > (kind === 'run' ? 0.17 : 0.28)) {
        acc = 0;
        audio.play('step');
      }
    }, (t) => (t < 0.1 ? (t * t) / 0.2 : t > 0.9 ? 1 - ((1 - t) * (1 - t)) / 0.2 : t - 0.05) / 0.9));
    a.moving = null;
  }
  async function leap(a, to) {
    const from = { x: a.x, z: a.z };
    face(a, to);
    audio.play('hoof');
    await guard(tween(0.7, (k) => {
      a.x = from.x + (to.x - from.x) * k;
      a.z = from.z + (to.z - from.z) * k;
      a.y = 4 * k * (1 - k) * 0.9;
    }));
    a.y = 0;
    audio.play('land');
    dust(a, 5);
  }
  const grow = (o, s1, dur = 0.45) => {
    const s0 = o.scale;
    return guard(tween(dur, (k) => (o.scale = s0 + (s1 - s0) * k), (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2));
  };
  async function shrinkAway(a, dur = 0.3) {
    const s0 = a.scale;
    await guard(tween(dur, (k) => (a.scale = Math.max(0.001, s0 * (1 - k)))));
    removeActor(a);
  }
  const home = (a) => face(a, { x: 0, z: 0 });

  // ---------- effects ----------
  const at3 = (p, y = 0) => ({ x: p.x, z: p.z, y });
  function sparkles(p, n, color = '#fff3c0', spread = 0.5) {
    for (let i = 0; i < n; i++) parts.push({ t: 'spark', x: p.x + rand(-spread, spread), z: p.z + rand(-spread, spread) * 0.6, y: (p.y ?? 0.8) + rand(-0.2, 0.4), vy: rand(0.4, 1.4), life: rand(0.5, 1.0), age: 0, color, size: rand(0.05, 0.1) });
  }
  function confetti(p, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(0.8, 2.6);
      parts.push({ t: 'confetti', x: p.x, z: p.z, y: p.y ?? 1.2, vx: Math.sin(a) * v, vz: Math.cos(a) * v * 0.7, vy: rand(2.5, 5.5), life: rand(1.6, 2.6), age: 0, color: CONFETTI[i % CONFETTI.length], spin: rand(-12, 12), r: rand(0, 6) });
    }
  }
  function petals(p, spread = 0.5) {
    for (let i = 0; i < 10; i++) parts.push({ t: 'petal', x: p.x + rand(-spread, spread), z: p.z + rand(-spread, spread) * 0.6, y: rand(0.6, 1.1), vx: rand(-0.4, 0.4), vy: rand(-0.2, 0.5), life: rand(0.8, 1.3), age: 0, r: rand(0, 6) });
  }
  function hearts(p, n) {
    for (let i = 0; i < n; i++) parts.push({ t: 'heart', x: p.x + rand(-0.4, 0.4), z: p.z + rand(-0.2, 0.2), y: (p.y ?? 1) + rand(0, 0.3), vy: rand(0.6, 1.2), life: rand(0.9, 1.4), age: 0, delay: i * 0.05 });
  }
  function dust(p, n) {
    for (let i = 0; i < n; i++) parts.push({ t: 'dust', x: p.x + rand(-0.25, 0.25), z: p.z + rand(-0.15, 0.15), y: 0.05, vy: rand(0.1, 0.4), life: rand(0.4, 0.7), age: 0 });
  }
  const pillar = (p) => parts.push({ t: 'pillar', x: p.x, z: p.z, y: 0, life: 1.1, age: 0 });
  const shockwave = (p, color) => parts.push({ t: 'ring', x: p.x, z: p.z, y: 0, life: 0.7, age: 0, color });
  function orb(from, to, color, dur = 0.6) {
    const o = { t: 'orb', x: from.x, z: from.z, y: from.y, life: 99, age: 0, color };
    parts.push(o);
    return guard(tween(dur, (k) => {
      o.x = from.x + (to.x - from.x) * k;
      o.z = from.z + (to.z - from.z) * k;
      o.y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * 0.9;
      if (Math.random() < 0.5) parts.push({ t: 'spark', x: o.x, z: o.z, y: o.y, vy: 0.1, life: 0.35, age: 0, color, size: 0.05 });
    })).then(() => {
      o.life = 0;
      sparkles(to, 8, color, 0.25);
    });
  }
  const exclaim = (p) => bubbles.push({ x: p.x, z: p.z, y: p.y ?? 1.3, age: 0, life: 1.5 });

  // ---------- director ----------
  const focusOn = (p) => (view.focus = { x: p.x, z: p.z });
  const release = () => (view.focus = null);

  // ---------- the island API ----------
  function build() {
    generation++;
    tasks.length = 0;
    actors = [];
    props = [];
    parts = [];
    bubbles = [];
    wizards = [];
    brands = [];
    mushrooms = [];
    lender = null;
    release();
    view.fk = 0;
    tree = prop('tree', { x: 0, z: 0 });
    treeLevel = 0;
    for (const [id, a] of Object.entries(CAMPS)) {
      const at = polar(a, R);
      const tentAt = polar(a, R + 1.2);
      const side = { x: Math.cos(a), z: -Math.sin(a) };
      const camp = {
        id, angle: a, at, tentAt, joined: false,
        tent: prop('tent', tentAt, { team: 'b', tone: STUDIOS[id].tone }),
        founder: actor(id === 'loud' || id === 'reel' ? 'king' : 'queen', 'b', at),
        crew: [-1, 1].map((s) => actor('pawn', 'b', add(add(at, mul(side, 0.62 * s)), polar(a, 0.35)))),
        rocks: [],
      };
      if (id === 'tidy') camp.rocks = [0.9, -0.9].map((o) => prop('rock', add(add(tentAt, mul(side, o)), polar(a, -0.1))));
      camps[id] = camp;
    }
    labTent = prop('tent', polar(LAB, R + 2.0), { team: 'w', tone: '#6f8cff', lab: true });
    for (const s of [-1, 1]) wizards.push(actor('wizard', 'w', polar(LAB + s * 0.17, R + 1.15)));
    janitor = actor('janitor', 'w', { x: 0, z: 1.35 });
    scout = actor('scout', 'w', { x: -1.2, z: 1.9 });
  }

  async function setTree(level) {
    if (level === treeLevel) return;
    const up = level > treeLevel;
    treeLevel = level;
    if (up) {
      audio.play('magic');
      sparkles(at3(tree, 1.1), 22, '#fff3c0', 0.8);
    }
    await grow(tree, 1 + level * 0.32, 0.7);
  }

  async function join(id, { founderLeaves = false, quick = false, by: who = 'janitor' } = {}) {
    const by = who === 'scout' ? scout : janitor;
    const c = camps[id];
    if (c.joined) return;
    c.joined = true;
    if (!quick) focusOn(mul(c.at, 0.9));
    if (by === scout) await leap(scout, mul(c.at, 0.7));
    else await travel(by, mul(c.at, 0.72));
    face(by, c.at);
    react(by, 'bow');
    react(c.founder, 'bow');
    await guard(wait(quick ? 0.25 : 0.6));
    audio.play('promote');
    pillar(c.tentAt);
    sparkles(at3(c.tentAt, 0.9), 26, '#fff3c0', 0.6);
    await guard(wait(0.35));
    // the tent turns over to our colours
    await guard(tween(0.25, (k) => (c.tent.scale = 1 - k)));
    c.tent.team = 'w';
    await grow(c.tent, 1, 0.4);
    for (let i = 0; i < c.crew.length; i++) {
      const p = c.crew[i];
      petals(p, 0.45);
      await shrinkAway(p, 0.2);
      const n = actor('pawn', 'w', p);
      n.scale = 0.01;
      c.crew[i] = n;
      grow(n, 1).then(() => react(n, 'cheer'));
      await guard(wait(0.12));
    }
    if (founderLeaves) {
      const f = c.founder;
      c.founder = null;
      await guard(wait(0.3));
      await travel(f, mul({ x: c.at.x, z: c.at.z }, 7.3 / R), { kind: 'run' });
      audio.play('poof');
      petals(f, 0.8);
      await shrinkAway(f);
    } else {
      const f = c.founder;
      sparkles(at3(f, 0.9), 14, '#ffe9a8', 0.4);
      await shrinkAway(f, 0.22);
      c.founder = actor(f.kind, 'w', f);
      c.founder.scale = 0.01;
      await grow(c.founder, 1);
      react(c.founder, f.kind === 'king' ? 'dance' : 'cheer');
    }
    audio.play('win');
    confetti(at3(c.tentAt, 1.2), quick ? 50 : 110);
    await guard(wait(quick ? 0.4 : 1.0));
    release();
    if (by !== scout) {
      await travel(by, { x: 0, z: 1.35 });
      home(by);
    } else {
      await leap(scout, { x: -1.2, z: 1.9 });
      home(scout);
    }
  }

  async function engineer(id, { proof = true, wizard = 0 } = {}) {
    const c = camps[id];
    const w = wizards[wizard];
    focusOn(mul(c.at, 0.85));
    await travel(w, mul(c.at, 0.66), { kind: 'run' });
    face(w, c.tentAt);
    react(w, 'cast');
    audio.play('charge');
    await guard(wait(0.35));
    const hand = at3(lerp(w, c.tentAt, 0.12), 0.95);
    sparkles(hand, 12, '#bff3ff', 0.2);
    audio.play('magic');
    await orb(hand, at3(c.tentAt, 0.6), '#8ff0ff', 0.5);
    audio.play('zap');
    sparkles(at3(c.tentAt, 0.7), 28, '#d8fbff', 0.7);
    if (proof) {
      for (const p of c.crew) p && react(p, 'cheer');
      // skills sprout where the crew asked for them
      for (const o of [-0.55, 0.55]) {
        const m = prop('mushroom', add(add(c.tentAt, polar(c.angle + Math.PI / 2, o)), polar(c.angle, -0.55)));
        m.scale = 0.01;
        grow(m, 1);
        mushrooms.push(m);
      }
      // messy data clears after a month of watching
      for (const r of c.rocks) {
        dust(r, 6);
        tween(0.4, (k) => (r.scale = Math.max(0.001, 1 - k))).then(() => removeProp(r));
      }
      c.rocks = [];
    } else {
      for (const p of c.crew) p && react(p, 'hit', { speed: 1.3 });
      exclaim(at3(c.founder ?? c.at, 1.35));
      audio.play('lose');
    }
    await guard(wait(0.9));
    release();
  }

  async function brandArrives(id, { cheap = false } = {}) {
    const c = camps[id];
    const b = actor('brand', 'w', polar(c.angle + 0.55, 7.0));
    brands.push(b);
    focusOn(mul(c.at, 0.9));
    await travel(b, add(mul(c.at, 0.62), polar(c.angle + Math.PI / 2, 0.6)));
    face(b, c.at);
    react(b, 'cheer');
    await guard(wait(0.4));
    if (cheap) {
      // margin rolls out of the tent and into the brand's pocket
      audio.play('charge');
      for (let i = 0; i < 3; i++) {
        orb(at3(c.tentAt, 0.7), at3(b, 0.7), '#ffd34d', 0.45);
        await guard(wait(0.18));
      }
      audio.play('lose');
    } else {
      hearts(at3(b, 1.0), 10);
      audio.play('promote');
    }
    await guard(wait(0.8));
    release();
    return b;
  }

  async function toCentre(central) {
    const b = brands[0];
    if (central) {
      focusOn({ x: 0, z: 0.4 });
      if (b) await travel(b, { x: 0.95, z: 0.4 });
      for (const c of Object.values(camps)) {
        if (!c.joined) continue;
        orb(at3(c.tentAt, 0.8), { x: 0, z: 0, y: 1.2 }, '#ffe7a8', 0.7);
        await guard(wait(0.15));
      }
      audio.play('magic');
      await guard(wait(0.8));
      release();
    } else {
      for (const c of Object.values(camps)) if (c.joined) sparkles(at3(c.tentAt, 0.9), 16, '#ffd34d', 0.4);
      exclaim(at3(janitor, 1.2));
      audio.play('draw');
      await guard(wait(1.0));
    }
  }

  async function crossSell(from, to) {
    const b = brands[0];
    if (!b) return;
    const c = camps[to];
    focusOn(lerp({ x: 0, z: 0.4 }, c.at, 0.5));
    await travel(b, add(mul(c.at, 0.62), polar(c.angle - Math.PI / 2, 0.6)));
    face(b, c.at);
    await orb({ x: 0, z: 0, y: 1.3 }, at3(b, 0.9), '#ffe7a8', 0.6);
    hearts(at3(b, 1.0), 12);
    audio.play('promote');
    for (const p of c.crew) p && react(p, 'cheer');
    await guard(wait(0.8));
    release();
  }

  async function lenderArrives() {
    lender = actor('lender', 'b', polar(0.5, 7.0));
    await travel(lender, { x: 1.2, z: 2.0 });
    face(lender, janitor);
    react(lender, 'cheer');
    audio.play('castle');
  }

  async function covenantTrips() {
    if (!lender) return;
    focusOn(lerp(lender, janitor, 0.5));
    lender.lean = -0.18;
    audio.play('charge');
    await guard(wait(0.4));
    lender.lean = 0.25;
    audio.play('thud');
    shockwave(janitor, '#ffd0c4');
    view.shake = 0.6;
    react(janitor, 'hit', { speed: 1.2 });
    exclaim(at3(janitor, 1.2));
    await guard(wait(0.9));
    lender.lean = 0;
    release();
  }

  async function mistake() {
    audio.play('lose');
    exclaim(at3(janitor, 1.2));
    react(janitor, 'hit', { speed: 1.2 });
    await guard(wait(0.8));
  }
  async function cheer() {
    audio.play('promote');
    react(janitor, 'cheer');
    sparkles(at3(janitor, 1.0), 18, '#fff3c0', 0.4);
    await guard(wait(0.8));
  }

  async function finale(good) {
    mushrooms.forEach((m, i) => i % 2 === 0 && tween(0.6, (k) => (m.scale = Math.max(0.001, 1 - k))));
    await guard(wait(0.6));
    actors.forEach((a, i) => {
      if (a.team !== 'w') return;
      if (good) wait(0.06 * i).then(() => react(a, a.kind === 'king' || a.kind === 'queen' ? 'dance' : 'cheer'));
      else if (a === janitor) wait(0.4).then(() => react(a, 'kneel', { hold: true }));
    });
    if (good) confetti({ x: 0, z: 0, y: 2 }, 170);
  }

  // ---------- drawing ----------
  function ellipse(x, y, rx, ry, fill, stroke, lw = 1.6) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2);
    if (fill) (ctx.fillStyle = fill), ctx.fill();
    if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = lw), ctx.stroke();
  }

  const clouds = Array.from({ length: 6 }, (_, i) => ({ x: Math.random(), y: 0.08 + (i % 3) * 0.3 + Math.random() * 0.1, s: 0.6 + Math.random() * 0.8, v: 0.006 + Math.random() * 0.01 }));
  function drawSky(dt) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#79bde8');
    g.addColorStop(0.55, '#cbe8f4');
    g.addColorStop(1, '#e4f4f8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const c of clouds) {
      c.x += c.v * dt;
      if (c.x > 1.25) c.x = -0.25;
      const x = c.x * W, y = c.y * H, s = c.s * Math.min(W, H) * 0.09;
      cloud(x, y, s, 0.92);
    }
  }
  const PUFFS = [[0, 0, 1], [0.9, 0.15, 0.75], [-0.9, 0.2, 0.7], [0.4, -0.45, 0.7], [-0.35, -0.35, 0.62]];
  function cloud(x, y, s, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const [ox, oy, r] of PUFFS) ctx.moveTo(x + ox * s + r * s, y + oy * s), ctx.arc(x + ox * s, y + oy * s, r * s, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(43,69,82,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#d6e9f3';
    ctx.fill();
    ctx.beginPath();
    for (const [ox, oy, r] of PUFFS) ctx.moveTo(x + ox * s + r * s * 0.94, y + oy * s - s * 0.1), ctx.arc(x + ox * s, y + oy * s - s * 0.1, r * s * 0.94, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // clouds drifting below the island, behind its roots
  const lowClouds = Array.from({ length: 4 }, (_, i) => ({ x: i / 4 + Math.random() * 0.1, y: 3.2 + Math.random() * 1.6, s: 0.9 + Math.random() * 0.6, v: 0.004 + Math.random() * 0.004 }));

  // ---------- baked art ----------
  const tintCanvas = document.createElement('canvas');
  const tctx = tintCanvas.getContext('2d');
  // draws one cell of a sprite sheet with its ground anchor at (x, y); f = screen px per sheet px
  function blit(key, col, row, x, y, f, tint = null) {
    const sp = art.sprites[key], im = art.img[key];
    const sx = col * sp.cw, sy = row * sp.ch;
    const dx = x - sp.ax * f, dy = y - sp.ay * f, dw = sp.cw * f, dh = sp.ch * f;
    if (!tint) return ctx.drawImage(im, sx, sy, sp.cw, sp.ch, dx, dy, dw, dh);
    tintCanvas.width = sp.cw;
    tintCanvas.height = sp.ch;
    tctx.drawImage(im, sx, sy, sp.cw, sp.ch, 0, 0, sp.cw, sp.ch);
    tctx.globalCompositeOperation = 'source-atop';
    tctx.fillStyle = tint;
    tctx.fillRect(0, 0, sp.cw, sp.ch);
    tctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(tintCanvas, dx, dy, dw, dh);
  }
  // the nearest of the 8 baked headings for a direction on the ground
  const heading = (h) => (((Math.round(Math.atan2(h.x, h.z) / (Math.PI / 4)) % 8) + 8) % 8);
  const SHEET = { janitor: () => 'pw', pawn: (t) => `p${t}`, king: (t) => `k${t}`, queen: (t) => `q${t}`, wizard: () => 'bw', scout: () => 'nw', brand: () => 'rw', lender: () => 'rb' };
  const FOOT = { scout: 0.42, brand: 0.42, lender: 0.42, king: 0.3, queen: 0.3 };

  function drawActorSprite(a) {
    if (a.scale < 0.02) return;
    const key = SHEET[a.kind]?.(a.team) ?? 'pw';
    const sp = art.sprites[key];
    const p = proj(a);
    const f = (S / art.ppu) * a.scale;
    let lift = a.y, tilt = a.lean * 0.5, sx = 1, sy = 1, tint = null, fr = 'idle';
    if (a.moving) {
      const run = a.moving === 'run';
      lift += Math.abs(Math.sin(time * (run ? 16 : 11) + a.phase)) * 0.05;
      fr = Math.sin(time * (run ? 8 : 5.5) + a.phase) > 0 ? 'walk1' : 'walk2';
    } else sy = 1 + Math.sin(time * 2.2 + a.phase) * 0.014;
    if (a.anim) {
      const k = Math.min(1, a.anim.t / a.anim.dur), n = a.anim.name, mid = k > 0.08 && k < 0.92;
      if (n === 'cheer') (lift += Math.abs(Math.sin(k * Math.PI * 2)) * 0.22), mid && (fr = 'cheer');
      if (n === 'dance') (tilt += Math.sin(k * Math.PI * 6) * 0.12), (lift += Math.abs(Math.sin(k * Math.PI * 3)) * 0.16), (fr = Math.sin(k * Math.PI * 6) > 0 ? 'cheer' : 'idle');
      if (n === 'bow' && mid) fr = 'bow';
      if (n === 'cast') (lift += Math.sin(k * Math.PI) * 0.1), mid && (fr = 'act');
      if (n === 'hit') (fr = k < 0.75 ? 'hit' : 'idle'), (tint = `rgba(255,96,80,${(0.55 * Math.sin(k * Math.PI)).toFixed(3)})`), (tilt -= Math.sin(k * Math.PI) * 0.1);
      if (n === 'kneel') fr = k > 0.25 ? 'kneel' : 'idle';
      // a landing squash at the end of a hop
      if (n === 'cheer' || n === 'dance') sy *= 1 - Math.max(0, Math.sin(k * Math.PI * 4)) * 0.04;
    }
    // newcomers pop in white and settle into their colours
    if (!tint && a.scale < 0.999) tint = `rgba(255,255,255,${((1 - a.scale) * 0.85).toFixed(3)})`;
    const row = Math.max(0, sp.frames.indexOf(fr));
    const w = (FOOT[a.kind] ?? 0.26) * S * a.scale;
    ellipse(p.x, p.y, w * (1 - lift * 0.8), w * TILT * (1 - lift * 0.8), 'rgba(28,58,40,0.26)');
    // the player's janitor stands in a soft golden ring
    if (a.kind === 'janitor') {
      const k = 0.5 + Math.sin(time * 3) * 0.5;
      ellipse(p.x, p.y, S * (0.36 + k * 0.05), S * (0.36 + k * 0.05) * TILT, null, `rgba(255,214,90,${0.55 + k * 0.35})`, 2.2);
    }
    ctx.save();
    ctx.translate(p.x, p.y - lift * S * COS);
    ctx.rotate(tilt);
    ctx.scale(sx, sy);
    blit(key, heading(a.head), row, 0, 0, f, tint);
    ctx.restore();
  }

  function drawPropSprite(q) {
    if (q.scale < 0.02) return;
    const p = proj(q);
    let key, base, col = 0;
    if (q.kind === 'tent') {
      key = q.team === 'w' ? 'tent_light' : 'tent_dark';
      base = q.lab ? 1 / 1.15 : 1;
      col = heading({ x: -q.x, z: -q.z });
      ellipse(p.x, p.y + S * 0.04, S * 0.62 * base * q.scale, S * 0.62 * base * q.scale * TILT, 'rgba(28,58,40,0.2)');
    } else if (q.kind === 'tree') {
      key = 'tree';
      base = 0.6;
    } else if (q.kind === 'rock') {
      key = 'rock';
      base = 0.7;
      col = Math.abs(Math.round(q.x * 7 + q.z * 3)) % 4;
    } else {
      key = 'mushrooms';
      base = 0.71;
      col = Math.abs(Math.round(q.x * 5 + q.z * 11)) % 4;
    }
    const f = (S / art.ppu) * base * q.scale;
    blit(key, col, 0, p.x, p.y, f, q.scale < 0.999 && q.kind !== 'tree' ? `rgba(255,255,255,${((1 - q.scale) * 0.85).toFixed(3)})` : null);
    if (q.kind === 'tree') drawFruit(q, p);
  }
  // the Memory tree carries one glowing fruit per level
  const FRUIT = [[-0.3, 0.78], [0.28, 0.9], [-0.05, 1.08], [0.36, 0.66], [-0.4, 0.98]];
  function drawFruit(q, p) {
    const h = 1.2 * q.scale;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < Math.min(treeLevel, FRUIT.length); i++) {
      const [ox, oy] = FRUIT[i];
      const x = p.x + ox * h * S * 0.5, y = p.y - oy * h * S * COS;
      const r = S * (0.09 + Math.sin(time * 3 + i) * 0.015) * q.scale;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
      g.addColorStop(0, 'rgba(255,240,170,0.95)');
      g.addColorStop(0.35, 'rgba(255,214,90,0.55)');
      g.addColorStop(1, 'rgba(255,214,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < Math.min(treeLevel, FRUIT.length); i++) {
      const [ox, oy] = FRUIT[i];
      ellipse(p.x + ox * h * S * 0.5, p.y - oy * h * S * COS, S * 0.05 * q.scale, S * 0.05 * q.scale, '#ffd65a', 'rgba(43,69,82,0.8)', 1.2);
    }
  }

  // the island's outline at height y, as screen points, starting at angle a0 for n steps over span
  function rim(y, a0 = 0, span = Math.PI * 2, n = 96, inset = 1) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (span * i) / n, r = outline(a) * inset;
      pts.push(proj({ x: Math.cos(a) * r, z: Math.sin(a) * r }, y));
    }
    return pts;
  }
  function drawUnderside() {
    // front half of the rim, from the right edge round the front to the left edge
    const top = rim(-0.16, 0, Math.PI, 64, 1.0);
    const tipY = proj({ x: 0, z: 7.2 }, -4.1).y;
    const l = top[top.length - 1].x, r = top[0].x;
    // the hanging rock: every front rim point drops by a depth that peaks in the middle, so the rock
    // follows the island's rounded-square edge and tapers to a knuckled point
    const under = top.map((q) => {
      const t = (q.x - l) / (r - l);
      const w = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 1.6);
      const knuckle = 1 + Math.sin(t * 13.0) * 0.06 + Math.sin(t * 29 + 1) * 0.035;
      return { x: cx + (q.x - cx) * (1 - 0.1 * w), y: q.y + S * COS * (0.45 + 3.7 * w * knuckle) };
    }).reverse();
    const shape = new Path2D();
    shape.moveTo(top[0].x, top[0].y);
    for (const q of top) shape.lineTo(q.x, q.y);
    shape.lineTo(under[0].x, under[0].y);
    for (let i = 1; i < under.length - 1; i++) {
      const a = under[i], b = under[i + 1];
      shape.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    shape.lineTo(under[under.length - 1].x, under[under.length - 1].y);
    shape.closePath();
    const g = ctx.createLinearGradient(0, cy, 0, tipY + S);
    g.addColorStop(0, '#9c7350');
    g.addColorStop(0.3, '#8a6446');
    g.addColorStop(0.55, '#7d6a5c');
    g.addColorStop(1, '#5d5149');
    ctx.fillStyle = g;
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    // strata and pebbles
    ctx.strokeStyle = 'rgba(70,46,30,0.28)';
    ctx.lineWidth = Math.max(1, S * 0.03);
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      const y0 = cy + S * TILT * 4.4 + i * S * 0.55;
      ctx.moveTo(l, y0);
      for (let x = l; x <= r; x += S * 0.5) ctx.lineTo(x, y0 + Math.sin(x * 0.03 + i) * S * 0.12);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,240,220,0.12)';
    for (let i = 0; i < 26; i++) {
      const x = l + ((i * 0.618) % 1) * (r - l), y = cy + S * TILT * 4.2 + ((i * 0.37) % 1) * S * 3.2;
      ctx.beginPath();
      ctx.ellipse(x, y, S * 0.16, S * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#2b4552';
    ctx.lineWidth = 1.6;
    ctx.stroke(shape);
    // roots dangling off the rim
    ctx.strokeStyle = 'rgba(70,52,36,0.75)';
    ctx.lineWidth = Math.max(1, S * 0.022);
    for (let i = 3; i < top.length - 3; i += 5) {
      const q = top[i], len = S * (0.35 + ((i * 7) % 5) * 0.12), sway = Math.sin(time * 0.8 + i) * S * 0.05;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y + S * 0.15);
      ctx.quadraticCurveTo(q.x + sway, q.y + len * 0.6, q.x + sway * 1.6, q.y + len);
      ctx.stroke();
    }
    // two little rocks floating beneath
    for (const [ox, oy, s] of [[-5.7, 8.0, 0.3], [5.3, 7.4, 0.22]]) {
      const x = cx + ox * S, y = cy + oy * S * COS + Math.sin(time * 0.9 + ox) * S * 0.08, w = S * s;
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w * 0.3, y + w * 1.3);
      ctx.lineTo(x - w * 0.4, y + w * 0.9);
      ctx.closePath();
      ctx.fillStyle = '#8a6446';
      ctx.fill();
      ctx.strokeStyle = '#2b4552';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ellipse(x, y, w, w * TILT * 0.8, '#7fbf5a', '#2b4552', 1.4);
    }
  }
  // slow cloud shadows sliding over the meadow
  const SHADOWS = [[-0.3, -0.1, 2.6], [0.45, 0.3, 2.1], [0.1, 0.6, 1.7]];
  function drawCloudShadows() {
    const edge = rim(0, 0, Math.PI * 2, 72, 0.99);
    ctx.save();
    ctx.beginPath();
    edge.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.clip();
    for (const [ox, oz, r] of SHADOWS) {
      const t = ((time * 0.018 + ox + 1) % 2) - 1;
      const p = proj({ x: t * 9, z: oz * 7 });
      const rx = r * S;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, TILT);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(30,70,60,0.13)');
      g.addColorStop(1, 'rgba(30,70,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    }
    ctx.restore();
  }
  function drawIslandArt(dt) {
    for (const c of lowClouds) {
      c.x += c.v * dt;
      if (c.x > 1.3) c.x = -0.3;
      cloud(c.x * W, cy + c.y * S * COS, c.s * S * 0.9, 0.95);
    }
    const [l, r, u, d] = BACKDROP;
    ctx.drawImage(art.img.backdrop, cx + l * S, cy - u * S, (r - l) * S, (u + d) * S);
    // over the baked island's shaded side, starting at the grass lip
    drawUnderside();
    drawCloudShadows();
  }

  function drawGround() {
    const c = proj({ x: 0, z: 0 });
    const rx = 6.6 * S, ry = rx * TILT;
    // the underside: a floating island of earth and roots
    ctx.beginPath();
    ctx.moveTo(c.x - rx, c.y);
    ctx.bezierCurveTo(c.x - rx * 0.8, c.y + ry * 1.3, c.x - rx * 0.25, c.y + ry * 2.1, c.x, c.y + ry * 2.3);
    ctx.bezierCurveTo(c.x + rx * 0.25, c.y + ry * 2.1, c.x + rx * 0.8, c.y + ry * 1.3, c.x + rx, c.y);
    const g = ctx.createLinearGradient(0, c.y, 0, c.y + ry * 2.3);
    g.addColorStop(0, '#a07850');
    g.addColorStop(1, '#6e5038');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(c.x + i * rx * 0.22, c.y + ry * 0.9);
      ctx.quadraticCurveTo(c.x + i * rx * 0.18, c.y + ry * (1.4 + 0.1 * Math.abs(i)), c.x + i * rx * 0.1, c.y + ry * (1.7 - 0.12 * Math.abs(i)));
      ctx.strokeStyle = 'rgba(60,40,25,0.35)';
      ctx.stroke();
    }
    // a lip of soil, then the meadow
    ellipse(c.x, c.y + S * 0.3, rx, ry, '#8a6a45', INK);
    const m = ctx.createRadialGradient(c.x, c.y - ry * 0.3, ry * 0.2, c.x, c.y, rx);
    m.addColorStop(0, '#a6dd74');
    m.addColorStop(1, '#79c255');
    ellipse(c.x, c.y, rx, ry, m, INK);
    // the path around the tree
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 2.35 * S, 2.35 * S * TILT, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x, c.y, 1.75 * S, 1.75 * S * TILT, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = '#ecd8a0';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(160,130,70,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#5ea446';
    ctx.lineWidth = Math.max(1, S * 0.025);
    for (const t of TUFTS) {
      const p = proj(t);
      const h = S * 0.09 * t.s;
      ctx.beginPath();
      ctx.moveTo(p.x - h * 0.6, p.y - h);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(p.x + h * 0.6, p.y - h);
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + h * 0.05, p.y - h * 1.2);
      ctx.stroke();
    }
    for (const f of FLOWERS) {
      const p = proj(f);
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, S * 0.035 * f.s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBush(b) {
    const p = proj(b), s = S * 0.42 * b.s;
    ellipse(p.x, p.y, s * 0.9, s * 0.3, 'rgba(30,60,30,0.18)');
    for (const [ox, oy, r, col] of [[-0.45, -0.5, 0.55, '#5fae46'], [0.45, -0.55, 0.55, '#5fae46'], [0, -0.9, 0.62, '#7cc556']]) {
      ctx.beginPath();
      ctx.arc(p.x + ox * s, p.y + oy * s, r * s, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function drawTent(t) {
    const p = proj(t);
    const s = t.scale;
    if (s < 0.02) return;
    const h = 1.15 * S * s, w = 0.6 * S * s, ry = w * TILT * 0.55;
    const [c1, c2] = t.team === 'w' ? ['#fbf7ee', '#d4e5ec'] : ['#2f4952', '#46707c'];
    ellipse(p.x, p.y + ry * 0.3, w * 1.15, ry * 1.2, 'rgba(20,40,30,0.2)');
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w * 0.8, -h * 0.5, 0, -h);
    ctx.quadraticCurveTo(w * 0.8, -h * 0.5, w, 0);
    ctx.ellipse(0, 0, w, ry, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = c1;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = c2;
    for (let i = -4; i <= 4; i += 2) {
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo((i / 4.5) * w * 1.1, ry);
      ctx.lineTo(((i + 1) / 4.5) * w * 1.1, ry);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // door
    ctx.beginPath();
    ctx.moveTo(-w * 0.22, ry * 0.95);
    ctx.quadraticCurveTo(0, -h * 0.42, w * 0.22, ry * 0.95);
    ctx.fillStyle = t.team === 'w' ? '#7a8f99' : '#14232a';
    ctx.fill();
    ctx.stroke();
    // pole and flag in the studio's colour
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(0, -h - h * 0.28);
    ctx.stroke();
    const wave = Math.sin(time * 4 + t.x) * h * 0.03;
    ctx.beginPath();
    ctx.moveTo(0, -h - h * 0.28);
    ctx.quadraticCurveTo(h * 0.14, -h - h * 0.26 + wave, h * 0.26, -h - h * 0.2 + wave);
    ctx.lineTo(0, -h - h * 0.12);
    ctx.closePath();
    ctx.fillStyle = t.tone;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawTree(t) {
    const p = proj(t);
    const s = S * 0.62 * t.scale;
    ellipse(p.x, p.y, s * 0.9, s * 0.32, 'rgba(20,50,20,0.22)');
    ctx.fillStyle = '#8a5a35';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-s * 0.12 + p.x, p.y);
    ctx.lineTo(-s * 0.08 + p.x, p.y - s * 0.9);
    ctx.lineTo(s * 0.08 + p.x, p.y - s * 0.9);
    ctx.lineTo(s * 0.12 + p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const sway = Math.sin(time * 1.3) * s * 0.02;
    for (const [ox, oy, r, col] of [[-0.5, -1.05, 0.5, '#5fae46'], [0.5, -1.05, 0.5, '#5fae46'], [0, -1.15, 0.58, '#6dba4e'], [-0.25, -1.55, 0.5, '#7cc556'], [0.28, -1.5, 0.48, '#86cd5d']]) {
      ctx.beginPath();
      ctx.arc(p.x + ox * s + sway, p.y + oy * s, r * s, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.stroke();
    }
    // memory: one glowing fruit per level
    for (let i = 0; i < treeLevel; i++) {
      const a = i * 2.4 + 0.6;
      const fx = p.x + Math.cos(a) * s * 0.42 + sway, fy = p.y - s * 1.25 + Math.sin(a) * s * 0.3;
      const glow = 0.6 + 0.4 * Math.sin(time * 3 + i);
      ctx.fillStyle = `rgba(255,236,150,${0.35 * glow})`;
      ctx.beginPath();
      ctx.arc(fx, fy, s * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ellipse(fx, fy, s * 0.08, s * 0.08, '#ffd34d', INK, 1.2);
    }
  }

  function drawRock(r) {
    const p = proj(r), s = S * 0.26 * r.scale;
    if (s < 0.5) return;
    ellipse(p.x, p.y, s * 1.1, s * 0.35, 'rgba(0,0,0,0.15)');
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y);
    ctx.quadraticCurveTo(p.x - s, p.y - s * 1.1, p.x - s * 0.1, p.y - s * 1.0);
    ctx.quadraticCurveTo(p.x + s * 1.0, p.y - s * 0.9, p.x + s, p.y);
    ctx.closePath();
    ctx.fillStyle = '#a3abae';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function drawMushroom(m) {
    const p = proj(m), s = S * 0.2 * m.scale;
    if (s < 0.5) return;
    for (const [ox, k] of [[-0.45, 0.8], [0.4, 1]]) {
      const x = p.x + ox * s, hs = s * k;
      ctx.fillStyle = '#fff6e6';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.fillRect(x - hs * 0.15, p.y - hs * 0.8, hs * 0.3, hs * 0.8);
      ctx.strokeRect(x - hs * 0.15, p.y - hs * 0.8, hs * 0.3, hs * 0.8);
      ctx.beginPath();
      ctx.ellipse(x, p.y - hs * 0.8, hs * 0.5, hs * 0.38, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#ff6f61';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const [dx, dy] of [[-0.2, -0.95], [0.18, -1.0], [0, -1.1]]) {
        ctx.beginPath();
        ctx.arc(x + dx * hs, p.y + dy * hs, hs * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawActor(a) {
    if (a.scale < 0.02) return;
    const p = proj(a);
    const h = S * 0.82 * a.scale;
    const dark = a.team === 'b';
    // facing in screen space, from the heading turned by the view
    const hr = rot(a.head);
    const flip = hr.x < -0.05 ? -1 : 1;
    let lift = a.y, tilt = a.lean, sx = 1, sy = 1, tint = null;
    if (a.moving) lift += Math.abs(Math.sin(time * (a.moving === 'run' ? 16 : 11) + a.phase)) * 0.07;
    else lift += Math.sin(time * 2 + a.phase) * 0.012;
    if (a.anim) {
      const k = Math.min(1, a.anim.t / a.anim.dur);
      const n = a.anim.name;
      if (n === 'cheer') lift += Math.abs(Math.sin(k * Math.PI * 2)) * 0.28;
      if (n === 'dance') (tilt += Math.sin(k * Math.PI * 6) * 0.25), (lift += Math.abs(Math.sin(k * Math.PI * 3)) * 0.18);
      if (n === 'bow') tilt += Math.sin(k * Math.PI) * 0.45 * flip;
      if (n === 'cast') (lift += Math.sin(k * Math.PI) * 0.15), (sy = 1 + Math.sin(k * Math.PI) * 0.08);
      if (n === 'hit') (tilt -= Math.sin(k * Math.PI) * 0.35 * flip), (tint = `rgba(255,90,70,${0.45 * Math.sin(k * Math.PI)})`);
      if (n === 'kneel') (sy = 1 - 0.28 * k), (sx = 1 + 0.08 * k), (tilt += 0.12 * k * flip);
    }
    ellipse(p.x, p.y, h * 0.32, h * 0.1, 'rgba(20,40,30,0.22)');
    ctx.save();
    ctx.translate(p.x, p.y - lift * S * 0.95);
    ctx.rotate(tilt);
    ctx.scale(sx * flip, sy);
    const body = a.kind === 'brand' ? '#ffd0a8' : dark ? '#34505a' : '#f7f3ea';
    const w0 = h * 0.3, w1 = h * 0.15, bh = a.kind === 'wizard' ? h * 0.62 : h * 0.55;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = INK;
    // body: a chess-pawn bell
    ctx.beginPath();
    ctx.moveTo(-w0, 0);
    ctx.quadraticCurveTo(-w0, -bh * 0.45, -w1, -bh);
    ctx.lineTo(w1, -bh);
    ctx.quadraticCurveTo(w0, -bh * 0.45, w0, 0);
    ctx.quadraticCurveTo(0, h * 0.07, -w0, 0);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.stroke();
    if (a.kind === 'wizard') {
      ctx.beginPath();
      ctx.moveTo(-w0 * 0.7, -bh * 0.35);
      ctx.lineTo(w0 * 0.7, -bh * 0.35);
      ctx.strokeStyle = '#6f8cff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
    }
    // head
    const r = h * 0.19, hy = -bh - r * 0.8;
    ctx.beginPath();
    ctx.arc(0, hy, r, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.stroke();
    const blink = a.blink < 0.12;
    ctx.fillStyle = dark ? '#ffffff' : INK;
    for (const ex of [-0.32, 0.38]) {
      if (blink) ctx.fillRect(ex * r - r * 0.12, hy - r * 0.05, r * 0.24, r * 0.08);
      else {
        ctx.beginPath();
        ctx.arc(ex * r + r * 0.15, hy - r * 0.05, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!dark) {
      ctx.fillStyle = 'rgba(255,140,140,0.45)';
      ctx.beginPath();
      ctx.arc(r * 0.7, hy + r * 0.3, r * 0.17, 0, Math.PI * 2);
      ctx.fill();
    }
    const top = hy - r;
    ctx.lineWidth = 1.4;
    if (a.kind === 'king' || a.kind === 'queen') {
      ctx.beginPath();
      if (a.kind === 'king') {
        ctx.moveTo(-r * 0.75, top + r * 0.35);
        ctx.lineTo(-r * 0.75, top - r * 0.45);
        ctx.lineTo(-r * 0.35, top - r * 0.05);
        ctx.lineTo(0, top - r * 0.6);
        ctx.lineTo(r * 0.35, top - r * 0.05);
        ctx.lineTo(r * 0.75, top - r * 0.45);
        ctx.lineTo(r * 0.75, top + r * 0.35);
      } else {
        ctx.moveTo(-r * 0.7, top + r * 0.4);
        ctx.quadraticCurveTo(0, top - r * 0.7, r * 0.7, top + r * 0.4);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffd34d';
      ctx.fill();
      ctx.stroke();
      if (a.kind === 'queen') ellipse(0, top - r * 0.05, r * 0.16, r * 0.16, '#ff8fb1', INK, 1.2);
    }
    if (a.kind === 'wizard') {
      ctx.beginPath();
      ctx.moveTo(-r * 1.0, top + r * 0.5);
      ctx.lineTo(r * 1.0, top + r * 0.5);
      ctx.lineTo(r * 0.15, top - r * 1.5);
      ctx.closePath();
      ctx.fillStyle = '#6f8cff';
      ctx.fill();
      ctx.stroke();
      ellipse(r * 0.1, top - r * 0.3, r * 0.14, r * 0.14, '#ffe27a');
      // staff with a glowing tip
      ctx.beginPath();
      ctx.moveTo(w0 * 1.15, 0);
      ctx.lineTo(w0 * 1.15, -h * 1.05);
      ctx.strokeStyle = '#8a5a35';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = INK;
      const glow = 0.6 + 0.4 * Math.sin(time * 5 + a.phase);
      ellipse(w0 * 1.15, -h * 1.08, h * 0.08 * (1 + glow * 0.4), h * 0.08 * (1 + glow * 0.4), `rgba(143,240,255,${0.5 * glow})`);
      ellipse(w0 * 1.15, -h * 1.08, h * 0.05, h * 0.05, '#8ff0ff', INK, 1.2);
    }
    if (a.kind === 'janitor') {
      // the Chief Janitor's cap and broom
      ctx.beginPath();
      ctx.ellipse(0, top + r * 0.35, r * 0.95, r * 0.7, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#6f8cff';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(r * 0.6, top + r * 0.35, r * 0.55, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#5672e6';
      ctx.fill();
      ctx.stroke();
      const sweep = a.moving ? 0 : Math.sin(time * 2.2 + a.phase) * 0.12;
      ctx.save();
      ctx.translate(w0 * 1.1, -h * 0.15);
      ctx.rotate(-0.25 + sweep);
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.75);
      ctx.lineTo(0, h * 0.1);
      ctx.strokeStyle = '#8a5a35';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-h * 0.1, h * 0.08);
      ctx.lineTo(h * 0.1, h * 0.08);
      ctx.lineTo(h * 0.14, h * 0.26);
      ctx.lineTo(-h * 0.14, h * 0.26);
      ctx.closePath();
      ctx.fillStyle = '#ffdc4f';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (a.kind === 'scout') {
      ctx.beginPath();
      ctx.ellipse(0, top + r * 0.3, r * 1.0, r * 0.5, -0.15, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#ff8176';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, top + r * 0.05);
      ctx.quadraticCurveTo(-r * 1.4, top - r * 1.0, -r * 0.4, top - r * 1.1);
      ctx.strokeStyle = '#ffdc4f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
    }
    if (a.kind === 'brand') {
      // a client with a shopping bag
      ctx.fillStyle = '#6f8cff';
      ctx.fillRect(w0 * 0.75, -bh * 0.5, h * 0.22, h * 0.24);
      ctx.strokeRect(w0 * 0.75, -bh * 0.5, h * 0.22, h * 0.24);
      ctx.beginPath();
      ctx.arc(w0 * 0.75 + h * 0.11, -bh * 0.5, h * 0.06, Math.PI, 0);
      ctx.stroke();
    }
    if (a.kind === 'lender') {
      ctx.fillStyle = INK;
      ctx.fillRect(-r * 0.6, top - r * 0.9, r * 1.2, r * 1.1);
      ctx.fillRect(-r * 1.0, top + r * 0.15, r * 2.0, r * 0.22);
      // a fat coin purse
      ellipse(w0 * 1.0, -bh * 0.3, h * 0.13, h * 0.13, '#ffd34d', INK, 1.4);
      ctx.beginPath();
      ctx.moveTo(w0 * 1.0 - h * 0.05, -bh * 0.3);
      ctx.lineTo(w0 * 1.0 + h * 0.05, -bh * 0.3);
      ctx.stroke();
    }
    if (tint) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = tint;
      ctx.fillRect(-h, -h * 1.6, h * 2, h * 1.8);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  function star(x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.35 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  function heart(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.4, y - s, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.4, y - s, x + s, y - s * 0.3, x, y + s * 0.35);
    ctx.fill();
  }

  function drawParts(dt) {
    for (const q of parts) {
      if (q.delay > 0) {
        q.delay -= dt;
        continue;
      }
      q.age += dt;
      if (q.t === 'confetti') {
        q.vy -= 6.5 * dt;
        q.x += q.vx * dt;
        q.z += q.vz * dt;
        q.y = Math.max(0.02, q.y + q.vy * dt);
        q.vx *= 0.985;
        q.vz *= 0.985;
        q.r += q.spin * dt;
      } else if (q.vy !== undefined) {
        q.y += q.vy * dt;
        if (q.vx) q.x += q.vx * dt;
      }
      if (q.age > q.life) continue;
      const p = proj(q, q.y);
      const k = q.age / q.life;
      const fade = q.t === 'orb' ? 1 : Math.max(0, 1 - k);
      ctx.globalAlpha = fade;
      if (q.t === 'spark') {
        ctx.fillStyle = q.color;
        star(p.x, p.y, S * q.size * (1 + Math.sin(q.age * 20) * 0.3));
      } else if (q.t === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(q.r);
        ctx.scale(1, Math.cos(q.r * 1.7));
        ctx.fillStyle = q.color;
        ctx.fillRect(-S * 0.045, -S * 0.025, S * 0.09, S * 0.05);
        ctx.restore();
      } else if (q.t === 'petal') {
        ellipse(p.x, p.y, S * 0.05, S * 0.025, '#ffc2d6');
      } else if (q.t === 'heart') {
        ctx.fillStyle = '#ff6f91';
        heart(p.x, p.y, S * 0.11);
      } else if (q.t === 'dust') {
        ellipse(p.x, p.y, S * (0.06 + k * 0.12), S * (0.04 + k * 0.08), 'rgba(170,150,120,0.6)');
      } else if (q.t === 'pillar') {
        const b = proj(q, 0), top = proj(q, 4);
        const w = S * 0.5 * (1 - k * 0.5);
        const g = ctx.createLinearGradient(0, top.y, 0, b.y);
        g.addColorStop(0, 'rgba(255,250,220,0)');
        g.addColorStop(1, 'rgba(255,246,200,0.85)');
        ctx.fillStyle = g;
        ctx.fillRect(b.x - w / 2, top.y, w, b.y - top.y);
        ellipse(b.x, b.y, w * 0.7, w * 0.7 * TILT, 'rgba(255,246,200,0.6)');
      } else if (q.t === 'ring') {
        ellipse(p.x, p.y, S * (0.2 + k * 1.6), S * (0.2 + k * 1.6) * TILT, null, q.color, 4 * (1 - k));
      } else if (q.t === 'orb') {
        ellipse(p.x, p.y, S * 0.16, S * 0.16, `${q.color}55`);
        ellipse(p.x, p.y, S * 0.08, S * 0.08, q.color, INK, 1.2);
      }
      ctx.globalAlpha = 1;
    }
    parts = parts.filter((q) => q.age <= q.life || q.delay > 0);
  }

  function drawBubbles(dt) {
    for (const b of bubbles) {
      b.age += dt;
      const p = proj(b, b.y);
      const pop = Math.min(1, b.age / 0.15) * (b.age > b.life - 0.25 ? Math.max(0, (b.life - b.age) / 0.25) : 1);
      const r = S * 0.2 * pop;
      if (r < 0.5) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.moveTo(p.x - r * 0.35, p.y + r * 0.8);
      ctx.lineTo(p.x, p.y + r * 1.45);
      ctx.lineTo(p.x + r * 0.35, p.y + r * 0.8);
      ctx.fillStyle = '#ff6f61';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `800 ${Math.round(r * 1.3)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', p.x, p.y + r * 0.05);
    }
    bubbles = bubbles.filter((b) => b.age < b.life);
  }

  function frame(dt) {
    time += dt;
    for (let i = tasks.length - 1; i >= 0; i--) {
      const t = tasks[i];
      if (t.gen !== generation) {
        tasks.splice(i, 1);
        continue;
      }
      t.t += dt;
      const k = Math.min(1, t.t / t.dur);
      t.fn?.(t.curve(k), dt);
      if (k >= 1) {
        tasks.splice(i, 1);
        t.res();
      }
    }
    for (const a of actors) {
      a.blink -= dt;
      if (a.blink < 0) a.blink = rand(2, 5);
      if (a.anim) {
        a.anim.t += dt;
        if (a.anim.t > a.anim.dur && !a.anim.hold) a.anim = null;
        else if (a.anim.hold) a.anim.t = Math.min(a.anim.t, a.anim.dur);
      }
    }
    layout(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(dt);
    if (art) drawIslandArt(dt);
    else drawGround();
    // everything standing on the island, back to front
    const items = [
      ...(art ? [] : BUSHES.map((b) => ({ d: proj(b).d, draw: () => drawBush(b) }))),
      ...props.map((p) => ({ d: proj(p).d, draw: () => (art ? drawPropSprite(p) : p.kind === 'tent' ? drawTent(p) : p.kind === 'tree' ? drawTree(p) : p.kind === 'rock' ? drawRock(p) : drawMushroom(p)) })),
      ...actors.map((a) => ({ d: proj(a).d, draw: () => (art ? drawActorSprite(a) : drawActor(a)) })),
    ].sort((a, b) => a.d - b.d);
    for (const it of items) it.draw();
    drawParts(dt);
    drawBubbles(dt);
  }

  // ---------- input: drag to turn the island, wheel to zoom ----------
  canvas.addEventListener('pointerdown', (e) => {
    drag.on = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', () => (drag.on = false));
  canvas.addEventListener('pointercancel', () => (drag.on = false));
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.on) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (art) {
      view.pan.x = Math.max(-W * 0.3, Math.min(W * 0.3, view.pan.x + dx));
      view.pan.y = Math.max(-H * 0.2, Math.min(H * 0.2, view.pan.y + dy * 0.6));
      return;
    }
    if (Math.abs(dx) > 0) view.attract = false;
    view.yaw -= dx * 0.006;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom = Math.min(1.5, Math.max(0.6, view.zoom * Math.exp(e.deltaY * 0.001)));
  }, { passive: false });

  let last = performance.now();
  let running = true;
  const loop = (now) => {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    frame(dt);
    onFrame?.();
    requestAnimationFrame(loop);
  };
  build();
  requestAnimationFrame(loop);

  const points = { lab: () => [polar(LAB, R + 2.0), 1.35], tree: (y) => [{ x: 0, z: 0 }, y] };
  function screenPos(key, y0) {
    const [p, y] = points[key] ? points[key](y0) : camps[key] ? [camps[key].tentAt, 1.55] : [null];
    if (!p) return null;
    const s = proj(p, y);
    if (s.x < -40 || s.x > W + 40 || s.y < -40 || s.y > H + 40) return null;
    return s;
  }

  // rebuild the island to match a game in progress (after a switch from 3D)
  function sync(state, step) {
    build();
    for (const st of state.studios) {
      const c = camps[st.id];
      if (!c) continue;
      c.joined = true;
      c.tent.team = 'w';
      c.crew = c.crew.map((p) => {
        removeActor(p);
        return actor('pawn', 'w', p);
      });
      const f = c.founder;
      removeActor(f);
      c.founder = state.founderLeft && st.id === state.target ? null : actor(f.kind, 'w', f);
      if (step >= 4) {
        c.rocks.forEach(removeProp);
        c.rocks = [];
      }
    }
    if (state.debt) {
      lender = actor('lender', 'b', { x: 1.2, z: 2.0 });
      face(lender, janitor);
    }
    if (step >= 5 && state.studios[0]) {
      const c = camps[state.studios[0].id];
      const b = actor('brand', 'w', add(mul(c.at, 0.62), polar(c.angle + Math.PI / 2, 0.6)));
      face(b, c.at);
      brands.push(b);
    }
    treeLevel = state.memory;
    tree.scale = 1 + state.memory * 0.32;
  }

  const island = {
    build, sync, camps, join, engineer, brandArrives, toCentre, crossSell, lenderArrives, covenantTrips,
    mistake, cheer, finale, setTree, wait: (s) => guard(wait(s)),
  };
  return {
    kind: '2D',
    dispose() {
      running = false;
      canvas.remove();
      removeEventListener('resize', resize);
    },
    island,
    screenPos,
    set attract(v) {
      view.attract = v;
      if (!v) view.yaw = 0;
    },
  };
}
