import * as THREE from 'three/webgpu';
import { Piece } from '../piece.js';
import { fit } from '../assets.js';
import { STUDIOS } from './sim.js';

// The pitch run's island: five studio camps around the Memory tree, the Lab at the front, and the Chief Janitor.
// Movement and timing reuse the chess game's tween clock: a reset bumps the generation, so a scene still
// playing out stops at its next await instead of touching the new game.

const WALK = 1.25;
const RUN = 2.8;
const ROLL = 1.8;
const ease = (t) => t * t * (3 - 2 * t);
const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const shortest = (a, b) => a + ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
const V = (x, z) => new THREE.Vector3(x, 0, z);
const polar = (a, r) => V(Math.sin(a) * r, Math.cos(a) * r);

import { CAMPS } from './layout.js';
export { CAMPS };
const LAB = -1.65;
const R = 3.7;

export function createIsland({ scene, assets, fx, audio, director }) {
  const tasks = [];
  const all = new Set();
  const props = new THREE.Group();
  scene.add(props);
  let time = 0;
  let fidgetIn = 3;
  let generation = 0;
  const halt = new Promise(() => {});
  const tween = (dur, fn, curve = ease) => new Promise((res) => tasks.push({ t: 0, dur: Math.max(dur, 1e-4), fn, res, curve, gen: generation }));
  const wait = (s) => tween(s, null);
  const guard = (p) => {
    const gen = generation;
    return p.then((v) => (gen === generation ? v : halt));
  };

  function spawn(type, color, at, faceTo = V(0, 0)) {
    const p = new Piece(assets, type, color);
    p.root.position.copy(at);
    p.homeYaw = angleTo(at, faceTo);
    p.restore();
    scene.add(p.root);
    all.add(p);
    return p;
  }
  function remove(p) {
    scene.remove(p.root);
    all.delete(p);
  }
  function model(name, height, at, yaw = 0) {
    const holder = new THREE.Group().add(fit(assets[name].scene.clone(), height));
    holder.position.copy(at);
    holder.rotation.y = yaw;
    props.add(holder);
    return holder;
  }

  async function face(p, yaw, dur = 0.28) {
    const from = p.root.rotation.y;
    const to = shortest(from, yaw);
    if (Math.abs(to - from) < 0.02) return;
    await tween(dur, (k) => (p.root.rotation.y = from + (to - from) * k));
  }
  function stepFx(p, kind, dt) {
    p.stepClock = (p.stepClock ?? 0) + dt;
    const gap = kind === 'run' ? 0.17 : kind === 'gallop' ? 0.11 : kind === 'roll' ? 0.18 : 0.29;
    if (p.stepClock < gap) return;
    p.stepClock = 0;
    audio.play(kind === 'gallop' ? 'hoof' : kind === 'roll' ? 'rumble' : 'step');
    if (kind !== 'walk' || Math.random() < 0.4) fx.dust(p.root.position, kind === 'walk' ? 1 : 2);
  }
  async function travel(p, to, { kind, speed } = {}) {
    const from = p.root.position.clone();
    const dist = from.distanceTo(to);
    if (dist < 0.02) return;
    const tower = p.type === 'r';
    kind ??= tower ? 'roll' : p.type === 'n' ? 'gallop' : dist > 2.4 ? 'run' : 'walk';
    speed ??= kind === 'roll' ? ROLL : kind === 'walk' ? WALK : RUN;
    await face(p, angleTo(from, to));
    p.setMoving(true, kind);
    if (tower) p.lean = 0.12;
    let prev = 0;
    await tween(dist / speed, (k, dt) => {
      p.root.position.lerpVectors(from, to, k);
      p.roll((k - prev) * dist);
      prev = k;
      stepFx(p, kind, dt);
    }, tower ? ease : (t) => t);
    p.setMoving(false);
    if (tower) {
      p.lean = -0.08;
      wait(0.25).then(() => (p.lean = 0));
    }
  }
  async function leap(p, to) {
    const from = p.root.position.clone();
    await face(p, angleTo(from, to), 0.22);
    audio.play('neigh');
    p.horse.once('jump', { speed: 0.9 });
    p.rider.once('ride_gallop', { speed: 1.4 });
    await wait(0.15);
    fx.dust(from, 4);
    const dist = from.distanceTo(to);
    await tween(0.5 + dist * 0.05, (k) => {
      p.root.position.lerpVectors(from, to, k);
      p.root.position.y = Math.sin(k * Math.PI) * (0.35 + dist * 0.1);
    }, (t) => t);
    p.root.position.y = 0;
    audio.play('land');
    fx.dust(to, 6);
  }
  const home = (p) => face(p, p.homeYaw, 0.3);
  async function grow(obj, s1, dur = 0.45) {
    const s0 = obj.scale.x;
    await tween(dur, (k) => obj.scale.setScalar(Math.max(0.001, s0 + (s1 - s0) * k)), (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2);
  }
  async function shrinkAway(p, dur = 0.3) {
    const s0 = p.root.scale.x;
    await tween(dur, (k) => p.root.scale.setScalar(Math.max(0.001, s0 * (1 - k))));
    remove(p);
  }

  // ---------- the cast ----------
  const camps = {};
  let janitor, scout, lender, tree, treeLevel = 0, labTent;
  const wizards = [];
  const brands = [];
  const mushrooms = [];

  function build() {
    generation++;
    director.release();
    for (const p of [...all]) remove(p);
    props.clear();
    tasks.length = 0;
    brands.length = wizards.length = mushrooms.length = 0;
    lender = null;

    tree = model('tree', 1.0, V(0, 0));
    treeLevel = 0;
    for (const [id, a] of Object.entries(CAMPS)) {
      const at = polar(a, R);
      const tentAt = polar(a, R + 1.2);
      const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      const camp = {
        id,
        angle: a,
        at,
        tentAt,
        joined: false,
        tent: model('tent_dark', 1.15, tentAt, angleTo(tentAt, V(0, 0))),
        founder: spawn(id === 'loud' || id === 'reel' ? 'k' : 'q', 'b', at),
        crew: [-1, 1].map((s) => spawn('p', 'b', at.clone().add(side.clone().multiplyScalar(0.62 * s)).add(polar(a, 0.35)))),
        rocks: [],
      };
      if (id === 'tidy') {
        // messy data: fine, it clears once we watch a month
        camp.rocks = [0.9, -0.9].map((o) => model('rock', 0.28, tentAt.clone().add(side.clone().multiplyScalar(o)).add(polar(a, -0.1)), o));
      }
      camps[id] = camp;
    }
    const labAt = polar(LAB, R + 2.0);
    labTent = model('tent_light', 1.0, labAt, angleTo(labAt, V(0, 0)));
    for (const s of [-1, 1]) wizards.push(spawn('b', 'w', polar(LAB + s * 0.17, R + 1.15)));
    janitor = spawn('p', 'w', V(0, 1.35));
    janitor.isJanitor = true;
    scout = spawn('n', 'w', V(-1.2, 1.9));
  }

  async function setTree(level) {
    if (level === treeLevel) return;
    const up = level > treeLevel;
    treeLevel = level;
    if (up) {
      audio.play('magic');
      fx.sparkles(V(0, 0).setY(1.1), 20, '#fff3c0', 0.8);
    }
    await grow(tree, 1 + level * 0.32, 0.7);
  }

  // a studio joins: light from above, the crew takes our colours, the founder keeps the crown (or leaves)
  async function join(id, { founderLeaves = false, quick = false, by: who = 'janitor' } = {}) {
    const by = who === 'scout' ? scout : janitor;
    const c = camps[id];
    if (c.joined) return;
    c.joined = true;
    const dir = c.at.clone().normalize();
    if (!quick) director.focus(c.at.clone().multiplyScalar(0.9), new THREE.Vector3(-dir.z, 0, dir.x));
    if (by === scout) await leap(scout, c.at.clone().multiplyScalar(0.7));
    else await travel(by, c.at.clone().multiplyScalar(0.72));
    await face(by, angleTo(by.root.position, c.at));
    if (by.rig) by.react('bow');
    c.founder.react('bow');
    await wait(quick ? 0.25 : 0.6);
    audio.play('promote');
    fx.pillar(c.tentAt);
    fx.sparkles(c.tentAt.clone().setY(0.9), 24, '#fff3c0', 0.6);
    await wait(0.35);
    // the tent turns over to our colours
    const old = c.tent;
    await tween(0.25, (k) => old.scale.setScalar(1 - k));
    props.remove(old);
    c.tent = model('tent_light', 1.15, c.tentAt, angleTo(c.tentAt, V(0, 0)));
    c.tent.scale.setScalar(0.01);
    grow(c.tent, 1);
    // the crew swap one by one
    for (let i = 0; i < c.crew.length; i++) {
      const p = c.crew[i];
      const at = p.root.position.clone();
      fx.petals(at, 0.45);
      await shrinkAway(p, 0.2);
      const n = spawn('p', 'w', at);
      n.root.scale.setScalar(0.01);
      c.crew[i] = n;
      grow(n.root, 1).then(() => n.react('cheer'));
      await wait(0.12);
    }
    if (founderLeaves) {
      const f = c.founder;
      c.founder = null;
      await wait(0.3);
      const out = c.at.clone().normalize().multiplyScalar(7.3);
      await travel(f, out, { kind: 'run' });
      audio.play('poof');
      fx.petals(f.root.position, 0.8);
      await shrinkAway(f);
    } else {
      const f = c.founder;
      const at = f.root.position.clone();
      fx.sparkles(at.clone().setY(0.9), 14, '#ffe9a8', 0.4);
      await shrinkAway(f, 0.22);
      c.founder = spawn(f.type, 'w', at);
      c.founder.root.scale.setScalar(0.01);
      await grow(c.founder.root, 1);
      c.founder.react(f.type === 'k' ? 'dance' : 'cheer');
    }
    audio.play('win');
    fx.confetti(c.tentAt.clone().setY(1.2), quick ? 50 : 110);
    await wait(quick ? 0.4 : 1.0);
    director.release();
    if (by !== scout) {
      await travel(by, V(0, 1.35));
      await home(by);
    } else await leap(scout, V(-1.2, 1.9)).then(() => home(scout));
  }

  // a workflow engineer walks from the Lab, casts the OS over the studio, busywork flies off as sparkles
  async function engineer(id, { proof = true, wizard = 0 } = {}) {
    const c = camps[id];
    const w = wizards[wizard];
    const dir = c.at.clone().normalize();
    director.focus(c.at.clone().multiplyScalar(0.85), new THREE.Vector3(-dir.z, 0, dir.x));
    await travel(w, c.at.clone().multiplyScalar(0.66), { kind: 'run' });
    await face(w, angleTo(w.root.position, c.tentAt));
    const s = w.strike();
    audio.play('charge');
    await wait(s.hit * 0.75);
    const hand = w.root.position.clone().add(dir.clone().multiplyScalar(0.25)).setY(0.85);
    fx.sparkles(hand, 12, '#bff3ff', 0.2);
    audio.play('magic');
    await guard(fx.orb(hand, c.tentAt.clone().setY(0.6), '#8ff0ff', 0.5));
    audio.play('zap');
    fx.sparkles(c.tentAt.clone().setY(0.7), 26, '#d8fbff', 0.7);
    if (proof) {
      for (const p of c.crew) p?.react('cheer');
      // skills sprout where the crew asked for them
      for (const o of [-0.55, 0.55]) {
        const m = model('mushrooms', 0.32, c.tentAt.clone().add(polar(c.angle + Math.PI / 2, o)).add(polar(c.angle, -0.55)), Math.random() * 6);
        m.scale.setScalar(0.01);
        grow(m, 1);
        mushrooms.push(m);
      }
      // messy data clears after a month of watching
      for (const r of c.rocks) {
        fx.dust(r.position, 5);
        tween(0.4, (k) => r.scale.setScalar(Math.max(0.001, 1 - k)));
      }
      c.rocks = [];
    } else {
      for (const p of c.crew) p?.react('hit', { speed: 1.3 });
      fx.exclaim(c.founder?.root.position.clone().setY(1.35) ?? c.at.clone().setY(1.3));
      audio.play('lose');
    }
    await wait(0.9);
    director.release();
  }

  async function brandArrives(id, { cheap = false } = {}) {
    const c = camps[id];
    const start = polar(c.angle + 0.55, 7.0);
    const b = spawn('r', 'w', start);
    brands.push(b);
    b.root.scale.setScalar(0.85);
    director.focus(c.at.clone().multiplyScalar(0.9), c.at.clone().normalize());
    await travel(b, c.at.clone().multiplyScalar(0.62).add(polar(c.angle + Math.PI / 2, 0.6)));
    await face(b, angleTo(b.root.position, c.at));
    b.hop = 1;
    await wait(0.4);
    if (cheap) {
      // margin rolls out of the tent and into the brand's pocket
      audio.play('charge');
      for (let i = 0; i < 3; i++) {
        fx.orb(c.tentAt.clone().setY(0.7), b.root.position.clone().setY(0.7), '#ffd34d', 0.45);
        await wait(0.18);
      }
      audio.play('lose');
    } else {
      fx.hearts(b.root.position.clone().setY(1.0), 10);
      audio.play('promote');
    }
    await wait(0.8);
    director.release();
    return b;
  }

  // journals fly from every joined tent into the tree; the brand rolls to the centre (one front)
  async function toCentre(central) {
    const b = brands[0];
    if (central) {
      director.focus(V(0, 0.4), V(1, 0));
      if (b) await travel(b, V(0.95, 0.4));
      for (const c of Object.values(camps)) {
        if (!c.joined) continue;
        fx.orb(c.tentAt.clone().setY(0.8), V(0, 1.2), '#ffe7a8', 0.7, undefined);
        await wait(0.15);
      }
      audio.play('magic');
      await wait(0.6);
      director.release();
    } else {
      for (const c of Object.values(camps)) if (c.joined) fx.sparkles(c.tentAt.clone().setY(0.9), 16, '#ffd34d', 0.4);
      fx.exclaim(janitor.root.position.clone().setY(1.2));
      audio.play('draw');
      await wait(1.0);
    }
  }

  async function crossSell(from, to) {
    const b = brands[0];
    if (!b) return;
    const c = camps[to];
    director.focus(V(0, 0.4).lerp(c.at, 0.5), c.at.clone().normalize());
    await travel(b, c.at.clone().multiplyScalar(0.62).add(polar(c.angle - Math.PI / 2, 0.6)));
    await face(b, angleTo(b.root.position, c.at));
    fx.orb(V(0, 1.3), b.root.position.clone().setY(0.9), '#ffe7a8', 0.6);
    await wait(0.6);
    fx.hearts(b.root.position.clone().setY(1.0), 12);
    audio.play('promote');
    for (const p of camps[to].crew) p?.react('cheer');
    await wait(0.8);
    director.release();
  }

  async function lenderArrives() {
    const start = polar(0.5, 7.0);
    lender = spawn('r', 'b', start);
    await travel(lender, V(1.2, 2.0));
    await face(lender, angleTo(lender.root.position, janitor.root.position));
    lender.hop = 1;
    audio.play('castle');
  }

  async function covenantTrips() {
    if (!lender) return;
    director.focus(lender.root.position.clone().lerp(janitor.root.position, 0.5), V(1, 0));
    lender.lean = -0.18;
    audio.play('charge');
    await wait(0.4);
    lender.lean = 0.2;
    audio.play('thud');
    fx.shockwave(janitor.root.position, '#ffd0c4', 1.6);
    fx.shake = 0.5;
    janitor.react('hit', { speed: 1.2 });
    fx.exclaim(janitor.root.position.clone().setY(1.2));
    await wait(0.9);
    lender.lean = 0;
    director.release();
  }

  async function mistake(at = janitor.root.position) {
    audio.play('lose');
    fx.exclaim(at.clone().setY(1.2));
    janitor.react('hit', { speed: 1.2 });
    await wait(0.8);
  }
  async function cheer() {
    audio.play('promote');
    janitor.react('cheer');
    fx.sparkles(janitor.root.position.clone().setY(1.0), 16, '#fff3c0', 0.4);
    await wait(0.8);
  }

  async function finale(good) {
    // two years pass: cost wins fade, so half the skills wilt
    mushrooms.forEach((m, i) => i % 2 === 0 && tween(0.6, (k) => m.scale.setScalar(Math.max(0.001, 1 - k))));
    await wait(0.6);
    let i = 0;
    for (const p of all) {
      const d = 0.06 * i++;
      if (p.color !== 'w') continue;
      if (good) wait(d).then(() => p.react(p.type === 'k' || p.type === 'q' ? 'dance' : 'cheer'));
      else if (p === janitor) wait(0.4).then(() => p.react('kneel', { hold: true }));
    }
    if (good) fx.confetti(V(0, 0).setY(2), 160);
  }

  // where each camp's floating label sits, for the HUD
  const labelPoint = (id) => camps[id]?.tentAt.clone().setY(1.55);

  return {
    build,
    camps,
    join,
    engineer,
    brandArrives,
    toCentre,
    crossSell,
    lenderArrives,
    covenantTrips,
    mistake,
    cheer,
    finale,
    setTree,
    labelPoint,
    labPoint: () => polar(LAB, R + 2.0).setY(1.35),
    wait,
    pieces: () => all,
    update(dt) {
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
      for (const p of all) p.update(dt, time);
      fidgetIn -= dt;
      if (fidgetIn <= 0) {
        fidgetIn = 2 + Math.random() * 3;
        const list = [...all];
        list[Math.floor(Math.random() * list.length)]?.fidget?.();
      }
    },
  };
}

export { STUDIOS };
