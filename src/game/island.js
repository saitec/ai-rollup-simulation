import * as THREE from 'three/webgpu';
import { Piece } from '../piece.js';
import { fit } from '../assets.js';
import { toon } from '../world.js';
import { STUDIOS } from './sim.js';
import { CAMPS, CAMP_R, LAB } from './layout.js';
import { abs, float, fract, atan, mix, positionGeometry, sin, smoothstep, time as clock, uniform, uv, vec3 } from 'three/tsl';
import { bunting } from '../kit.js';
import { flagAt } from '../scenery.js';

// The pitch run's island: five studio camps around the Memory tree, the Lab at the front, and you, the player.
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

export { CAMPS };
const R = CAMP_R;
const SCOUT = V(1.5, -1.25); // the rival's spot, off everyone else's routes

export function createIsland({ scene, assets, fx, audio, director, stones = {}, glow = float(0.3) }) {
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
  // the way from a to b: straight, or bowed around the Memory tree if that stands in between
  function route(from, to) {
    const d = to.clone().sub(from);
    const t = THREE.MathUtils.clamp(-from.dot(d) / d.lengthSq(), 0, 1);
    const near = from.clone().addScaledVector(d, t);
    const room = 0.95;
    if (near.length() >= room || t < 0.08 || t > 0.92) return new THREE.LineCurve3(from, to);
    const out = near.lengthSq() > 1e-4 ? near.clone().normalize() : V(-d.z, d.x).normalize();
    const mid = out.multiplyScalar(room * 1.15);
    return new THREE.QuadraticBezierCurve3(from, mid.multiplyScalar(2).sub(from.clone().add(to).multiplyScalar(0.5)), to);
  }
  // resolves true on arrival, or false if the character was sent somewhere else on the way
  async function travel(p, to, { kind, speed } = {}) {
    const trip = (p.trip = (p.trip ?? 0) + 1);
    const from = p.root.position.clone();
    if (from.distanceTo(to) < 0.02) return true;
    const path = route(from, to);
    const dist = path.getLength();
    const tower = p.type === 'r';
    kind ??= tower ? 'roll' : p.type === 'n' ? 'gallop' : dist > 2.4 ? 'run' : 'walk';
    speed ??= kind === 'roll' ? ROLL : kind === 'walk' ? WALK : RUN;
    const heading = path.getTangentAt(0);
    await face(p, Math.atan2(heading.x, heading.z), 0.2);
    if (p.trip !== trip) return false;
    p.setMoving(true, kind);
    if (tower) p.lean = 0.12;
    let prev = 0;
    // eases off the mark and into the stop, steady in between
    const ramp = Math.min(0.3, 0.35 / dist);
    const steady = (t) => {
      const v = 1 / (1 - ramp);
      return t < ramp ? (v * t * t) / (2 * ramp) : t > 1 - ramp ? 1 - (v * (1 - t) ** 2) / (2 * ramp) : v * (t - ramp / 2);
    };
    await tween(dist / speed / (1 - ramp), (k, dt) => {
      if (p.trip !== trip) return;
      path.getPointAt(k, p.root.position);
      path.getTangentAt(k, heading);
      p.root.rotation.y = shortest(p.root.rotation.y, p.root.rotation.y + (shortest(p.root.rotation.y, Math.atan2(heading.x, heading.z)) - p.root.rotation.y) * Math.min(1, dt * 12));
      p.roll((k - prev) * dist);
      prev = k;
      stepFx(p, kind, dt);
    }, tower ? ease : steady);
    if (p.trip !== trip) return false;
    p.setMoving(false);
    if (tower) {
      p.lean = -0.08;
      wait(0.25).then(() => (p.lean = 0));
    }
    return true;
  }
  async function leap(p, to) {
    p.trip = (p.trip ?? 0) + 1;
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
  // back to your own spot without holding up the story
  const goHome = (p, at) => travel(p, at).then((arrived) => arrived && home(p));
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
  let player, scout, lender, tree, treeLevel = 0, labTent;
  const wizards = [];
  const brands = [];
  const mushrooms = [];

  // a flat gold ring under the player, with a light running round it, and a marker above
  function crown(p) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 48).rotateX(-Math.PI / 2), ringMat);
    ring.position.y = 0.07;
    ring.renderOrder = 2;
    const gem = new THREE.Mesh(gemGeo, gemMat);
    gem.position.y = 1.02;
    p.root.add(ring, gem);
    p.gem = gem;
  }
  const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  {
    const a = atan(positionGeometry.z, positionGeometry.x).div(Math.PI * 2);
    ringMat.colorNode = mix(vec3(0.95, 0.66, 0.16), vec3(2.1, 1.6, 0.7), smoothstep(0.6, 1, fract(a.sub(clock.mul(0.35)))));
    ringMat.opacityNode = smoothstep(0.235, 0.25, positionGeometry.length()).mul(smoothstep(0.315, 0.3, positionGeometry.length())).mul(0.95);
  }
  const gemGeo = new THREE.OctahedronGeometry(0.062).scale(1, 1.35, 1);
  const gemMat = toon({ color: '#f0c64a', emissive: new THREE.Color('#f0a820'), emissiveIntensity: 0.45 });

  // Memory's fruit: one for every brand memory, set into the crown where the camera can see them
  const fruitMat = new THREE.MeshBasicNodeMaterial();
  fruitMat.colorNode = mix(vec3(0.95, 0.42, 0.06), vec3(1.5, 0.98, 0.3), smoothstep(-0.6, 0.9, positionGeometry.y.mul(18))).mul(sin(clock.mul(1.8)).mul(0.1).add(1)).mul(glow.mul(0.45).add(0.8));
  const fruitGeo = new THREE.SphereGeometry(0.05, 18, 14);
  const FRUIT = [[-0.5, 0.05], [0.45, 0.3], [-0.05, 0.75], [1.0, -0.12], [-1.15, 0.38]];
  let fruits = [];
  function hangFruit() {
    tree.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const heart = new THREE.Vector3(0, 0.66, 0);
    fruits = FRUIT.map(([a, up]) => {
      const d = new THREE.Vector3(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up));
      ray.set(heart.clone().addScaledVector(d, 2), d.clone().negate());
      const hit = ray.intersectObject(tree, true)[0];
      const f = new THREE.Mesh(fruitGeo, fruitMat);
      f.position.copy(hit ? hit.point : heart.clone().addScaledVector(d, 0.36)).addScaledVector(d, 0.008);
      f.visible = false;
      return f;
    });
    tree.add(...fruits);
  }

  // the OS, drawn on the ground around a studio: rings and ticks of light that open out and stay
  function osRing(at) {
    const open = uniform(0);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const q = uv().sub(0.5).mul(2);
    const d = q.length(), a = atan(q.y, q.x).div(Math.PI * 2);
    const line = (r, w) => smoothstep(w, w * 0.4, abs(d.sub(r)));
    const ticks = smoothstep(0.32, 0.4, abs(fract(a.mul(24).add(clock.mul(0.25))).sub(0.5))).mul(line(0.86, 0.05));
    const dots = smoothstep(0.4, 0.45, abs(fract(a.mul(6).sub(clock.mul(0.12))).sub(0.5))).mul(line(0.7, 0.028));
    m.colorNode = vec3(0.5, 1.55, 1.8);
    m.opacityNode = line(0.95, 0.018).add(line(0.77, 0.012)).add(ticks).add(dots).clamp(0, 1).mul(smoothstep(open, open.sub(0.15), d)).mul(open.min(1).mul(0.75));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), m);
    mesh.position.copy(at).setY(0.1);
    mesh.renderOrder = 2;
    props.add(mesh);
    return tween(1.1, (k) => (open.value = k * 1.2));
  }

  // the trail paves itself, and pennants go up between the tent and its flagpole
  function dress(c, quick) {
    if (stones[c.id]) tween(quick ? 0.8 : 1.4, (k) => (stones[c.id].laid = k));
    const [fx1, fz1] = flagAt(c.id);
    const b = bunting(new THREE.Vector3(fx1, 0.86, fz1), c.tentAt.clone().setY(1.02), 0.16);
    props.add(b);
    tween(0.7, (k) => (b.userData.open.value = k));
  }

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
    hangFruit();
    for (const s of Object.values(stones)) s.laid = s.flow = 0;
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
        camp.rocks = [0.62, -0.74].map((o) => model('rock', 0.28, tentAt.clone().add(side.clone().multiplyScalar(o)).add(polar(a, -0.42)), o));
      }
      camps[id] = camp;
    }
    const labAt = polar(LAB, R + 2.0);
    labTent = model('tent_light', 1.0, labAt, angleTo(labAt, V(0, 0)));
    for (const s of [-1, 1]) wizards.push(spawn('b', 'w', polar(LAB + s * 0.17, R + 1.15)));
    player = spawn('p', 'w', V(0, 1.35));
    player.isPlayer = true;
    crown(player);
    scout = spawn('n', 'w', SCOUT);
  }

  async function setTree(level) {
    if (level === treeLevel) return;
    const up = level > treeLevel;
    treeLevel = level;
    if (up) {
      audio.play('magic');
      fx.swirl(V(0, 0).setY(0.1), 0.9 + level * 0.3, 0.7 + level * 0.1, '#ffe7a8', 44);
    }
    await grow(tree, 1 + level * 0.32, 0.7);
    // the new fruit ripens with a glint; a lost memory drops off
    for (let i = 0; i < fruits.length; i++) {
      const f = fruits[i], ripe = i < level;
      if (ripe === f.visible) continue;
      const at = f.getWorldPosition(new THREE.Vector3());
      if (ripe) {
        f.visible = true;
        f.scale.setScalar(0.01);
        grow(f, 1, 0.5);
        fx.sparkles(at, 10, '#ffe08a', 0.12);
        await wait(0.12);
      } else {
        f.visible = false;
        fx.petals(at.setY(at.y - 0.2), 0.2);
      }
    }
  }

  // a studio joins: light from above, the crew takes our colours, the founder keeps the crown (or leaves)
  async function join(id, { founderLeaves = false, quick = false, by: who = 'player' } = {}) {
    const by = who === 'scout' ? scout : player;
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
    await wait(quick ? 0.2 : 0.55);
    audio.play('promote');
    dress(c, quick);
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
    if (!founderLeaves) fx.coins(c.at.clone().setY(0.9), quick ? 8 : 18);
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
    await wait(quick ? 0.4 : 0.9);
    director.release();
    if (by !== scout) goHome(by, V(0, 1.35));
    else await leap(scout, SCOUT).then(() => home(scout));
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
      osRing(c.tentAt);
      fx.swirl(c.tentAt.clone().setY(0.05), 1.5, 0.75, '#a8f2ff', 46);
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
      director.dip?.();
      fx.shake = 0.25;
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
        fx.orb(c.tentAt.clone().setY(0.7), b.root.position.clone().setY(0.7), '#ffd34d', 0.45, fx.TEX.coin);
        await wait(0.18);
      }
      audio.play('lose');
    } else {
      fx.hearts(b.root.position.clone().setY(1.0), 10);
      fx.coins(b.root.position.clone().setY(0.9), 14);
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
        if (stones[c.id]) tween(0.8, (k) => (stones[c.id].flow = k));
        fx.orb(c.tentAt.clone().setY(0.8), V(0, 1.2), '#ffe7a8', 0.7, undefined);
        await wait(0.15);
      }
      audio.play('magic');
      await wait(0.6);
      director.release();
    } else {
      for (const c of Object.values(camps)) if (c.joined) fx.sparkles(c.tentAt.clone().setY(0.9), 16, '#ffd34d', 0.4);
      fx.exclaim(player.root.position.clone().setY(1.2));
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
    await face(lender, angleTo(lender.root.position, player.root.position));
    lender.hop = 1;
    audio.play('castle');
  }

  async function covenantTrips() {
    if (!lender) return;
    director.focus(lender.root.position.clone().lerp(player.root.position, 0.5), V(1, 0));
    lender.lean = -0.18;
    audio.play('charge');
    await wait(0.4);
    lender.lean = 0.2;
    audio.play('thud');
    fx.shockwave(player.root.position, '#ffd0c4', 1.6);
    fx.shake = 0.5;
    director.dip?.();
    player.react('hit', { speed: 1.2 });
    fx.exclaim(player.root.position.clone().setY(1.2));
    await wait(0.9);
    lender.lean = 0;
    director.release();
  }

  async function mistake(at = player.root.position) {
    audio.play('lose');
    director.dip?.();
    fx.exclaim(at.clone().setY(1.2));
    player.react('hit', { speed: 1.2 });
    await wait(0.8);
  }
  async function cheer() {
    audio.play('promote');
    player.react('cheer');
    fx.sparkles(player.root.position.clone().setY(1.0), 16, '#fff3c0', 0.4);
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
      else if (p === player) wait(0.4).then(() => p.react('kneel', { hold: true }));
    }
    if (!good) return;
    for (const c of Object.values(camps)) if (c.joined && stones[c.id]) tween(1.2, (k) => (stones[c.id].flow = k));
    fx.swirl(V(0, 0).setY(0.1), 2.8, 1.5, '#ffe7a8', 90);
    fx.confetti(V(0, 0).setY(2), 170, 6);
    for (const d of [1.2, 2.4]) wait(d).then(() => fx.confetti(V(0, 0).setY(2), 110, 6));
  }

  // people watch whoever comes by
  function glances() {
    const guests = [player, scout, lender, ...wizards, ...brands].filter(Boolean);
    for (const c of Object.values(camps)) {
      let who = null, close = 2.6;
      for (const g of guests) {
        const d = g.root.position.distanceTo(c.at);
        if (d < close) (close = d), (who = g);
      }
      for (const p of [c.founder, ...c.crew]) if (p) p.lookAt = who?.root.position ?? null;
    }
    // you watch whoever is on the move
    const mover = guests.find((g) => g !== player && g.moving);
    if (player) player.lookAt = mover?.root.position ?? null;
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
    treeSize: () => tree?.scale.x ?? 1,
    update(dt) {
      time += dt;
      glances();
      if (player?.gem) {
        player.gem.position.y = 1.0 + Math.sin(time * 2.4) * 0.035;
        player.gem.rotation.y = time * 1.4;
      }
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
