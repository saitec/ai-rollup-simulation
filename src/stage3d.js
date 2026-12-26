import * as THREE from 'three/webgpu';
import { createWorld } from './world.js';
import { createMood } from './mood.js';
import { createGrade } from './grade.js';
import { loadAssets, rimLight } from './assets.js';
import { addScenery } from './scenery.js';
import { addLife } from './life.js';
import { LAB, LAB_R, POND, CAMPS, TENT_R, polarXZ } from './game/layout.js';
import { createFx } from './fx.js';
import { createIsland } from './game/island.js';

// True when this browser can draw the 3D island at all (WebGL2, or WebGPU with an adapter).
export async function can3D() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return true;
    }
  } catch {}
  try {
    if (!navigator.gpu) return false;
    const adapter = await Promise.race([navigator.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 2500))]);
    return !!adapter;
  } catch {
    return false;
  }
}

// Phones get less grass, smaller shadows and no lens blur; `#high` and `#lite` in the URL pick a side.
const lite = () => (location.hash === '#high' ? false : location.hash === '#lite' || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const timeout = (p, s, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} took longer than ${s}s`)), s * 1000))]);

// The storybook island in three.js. Resolves once the first frame has drawn; rejects (and cleans up)
// if anything on the way fails, so the caller can fall back: first to WebGL2 (`webgl: true`), then to the 2D
// island. `err.backend` says which graphics API it got as far as starting.
export async function createStage3D({ audio, onProgress, onPhase, onFrame, onLost, signal = {}, webgl = false }) {
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: webgl });
  let alive = true;
  let backend = webgl ? 'WebGL2' : '';
  const teardown = () => {
    alive = false;
    try { renderer.setAnimationLoop(null); } catch {}
    renderer.domElement.remove();
    try { renderer.dispose(); } catch {}
  };
  try {
    const small = lite();
    let ratio = Math.min(devicePixelRatio, small ? 1.75 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.visibility = 'hidden';
    document.body.prepend(renderer.domElement);
    onPhase('Waking up the graphics card…');
    await timeout(renderer.init(), 15, 'Starting 3D');
    if (signal.aborted) throw new Error('cancelled');
    const kind = (backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2');

    // a WebGPU device can vanish while the island is still loading; don't sit out the timeouts
    const gone = new Promise((_, no) => renderer.backend.device?.lost?.then((i) => no(new Error(`WebGPU device lost: ${i.message}`))));
    gone.catch(() => {});

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.3, 320);
    const mood = createMood(scene, { shadowMap: small ? 1536 : 3072 });
    const world = createWorld(scene, { renderer, mood, grass: small ? 24000 : 56000, paint: small ? 1024 : 1536 });
    const fx = createFx(scene);
    onPhase('Loading the island…');
    const assets = await timeout(Promise.race([loadAssets(onProgress), gone]), 90, 'Loading the models');
    if (signal.aborted) throw new Error('cancelled');
    onPhase('Planting the Memory tree…');
    const scenery = addScenery(scene, assets, { mood, world });
    const life = addLife(scene, mood);

    // ---------- camera ----------
    const VIEW = { yaw: 0, pitch: 0.78, zoom: 1 };
    const portrait = () => camera.aspect < 0.85;
    const PITCH = [0.45, 1.35];
    const ZOOM = [0.55, 1.5];
    // what can stand between the camera and the action: [x, z, radius, height]
    const blockers = [
      ...Object.values(CAMPS).map((a) => [...polarXZ(a, TENT_R), 0.55, 1.2]),
      [...polarXZ(LAB, LAB_R), 0.5, 1.0],
      [-6.1, -5.5, 0.8, 2.4], [6.2, -5.1, 0.8, 2.2], [6.5, 2.7, 0.7, 1.5], [6.0, 5.8, 0.75, 2], [-6.0, 5.6, 0.7, 1.7],
    ];
    const LIFT = 0.36;
    // The best compass angle to film a point from: close to square-on to the action, close to where the camera
    // already is, and with no tent or tree in the way.
    function vantage(point, dir) {
      const side = Math.atan2(dir.x, dir.z) + Math.PI / 2;
      const tree = [0, 0, 0.3 + island.treeSize() * 0.3, island.treeSize()];
      // a tall screen has no room side by side, so there one person stands a little behind the other
      const across = portrait() ? 0.7 : 0;
      let best = 0, low = Infinity;
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const dx = Math.sin(a), dz = Math.cos(a);
        let cost = Math.abs(wrap(a - cam.yaw)) * 0.55 + Math.abs(Math.abs(Math.sin(a - side)) - across) * 0.8;
        for (const [x, z, r, h] of [...blockers, tree]) {
          const rx = x - point.x, rz = z - point.z;
          const along = rx * dx + rz * dz;
          if (along < 0.35 || along > 7) continue;
          const clear = Math.abs(rx * dz - rz * dx) - r;
          const above = 0.4 + along * Math.tan(LIFT) - h;
          if (clear < 0.35 && above < 0.25) cost += 2.2 * Math.min(1, (0.35 - clear) / 0.5);
        }
        if (cost < low) (low = cost), (best = a);
      }
      return best;
    }
    const focus = { on: false, point: new THREE.Vector3(), yaw: 0, k: 0, id: 0, t: 0, near: 1, turn: 1 };
    const cam = { yaw: 0, pitch: VIEW.pitch, zoom: 1 };
    const director = {
      // near: 1 is the usual close-up, smaller is closer
      focus(point, dir, { near = 1 } = {}) {
        focus.yaw = vantage(point, dir);
        // from the wide view the camera drops straight in; from another close-up it glides over
        if (focus.k < 0.02) shot.yaw = focus.yaw, shot.point.copy(point), (shot.near = near);
        Object.assign(focus, { on: true, id: focus.id + 1, t: 0, near, turn: -Math.sign(wrap(focus.yaw - cam.yaw)) || 1 });
        focus.point.copy(point);
        return focus.id;
      },
      release(token) {
        if (token === undefined || token === focus.id) focus.on = false;
      },
      dip: () => mood.dip(),
    };
    const shot = { yaw: 0, near: 1, point: new THREE.Vector3() };
    let attract = true;
    function frameDistance() {
      // fit the five camps plus a margin across the narrower screen dimension
      const vfov = THREE.MathUtils.degToRad(camera.fov);
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      return Math.max(5.6 / Math.tan(vfov / 2), 6.1 / Math.tan(hfov / 2));
    }
    const camPos = new THREE.Vector3();
    const lookAt = new THREE.Vector3();
    const cinePos = new THREE.Vector3();
    const cineLook = new THREE.Vector3();
    const below = new THREE.Vector3();
    // the opening: the camera rises from the clouds and settles over the island
    let arrival = calm.matches ? 1 : 0;
    let clock = 0;
    function updateCamera(dt) {
      clock += dt;
      if (attract && !calm.matches) VIEW.yaw += dt * 0.06;
      else if (!fingers.size && spin.v) {
        VIEW.yaw += spin.v * dt;
        spin.v *= Math.exp(-dt * 3.2);
        if (Math.abs(spin.v) < 0.01) spin.v = 0;
      }
      const glide = 1 - Math.exp(-dt * (fingers.size ? 18 : 4));
      cam.yaw += (VIEW.yaw - cam.yaw) * glide;
      cam.pitch += (VIEW.pitch - cam.pitch) * glide;
      cam.zoom += (VIEW.zoom - cam.zoom) * glide;
      if (arrival < 1) arrival = Math.min(1, arrival + dt / 4.2);
      const rise = 1 - (1 - arrival) ** 3;

      focus.k += ((focus.on ? 1 : 0) - focus.k) * (1 - Math.exp(-dt * (focus.on ? 2.9 : 2.2)));
      const k = focus.k * focus.k * (3 - 2 * focus.k);
      const dist = frameDistance() * cam.zoom * (1.5 - 0.5 * rise);
      const base = portrait() ? Math.max(cam.pitch, 1.05) : cam.pitch;
      const pitch = THREE.MathUtils.lerp(0.12, base, rise);
      const yaw = cam.yaw - (1 - rise) * 0.7;
      camPos.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
      // the card covers the bottom of the screen, so the view looks a little below the centre
      lookAt.set(0, 0.2, portrait() ? 1.2 : 0.9).applyAxisAngle(UP, yaw);
      if (k > 0.001) {
        focus.t += dt;
        const g = 1 - Math.exp(-dt * 3.2);
        shot.yaw += wrap(focus.yaw - shot.yaw) * g;
        shot.near += (focus.near - shot.near) * g;
        shot.point.lerp(focus.point, g);
        const tall = portrait();
        const lift = tall ? 0.58 : LIFT;
        // a slow push in and round, so a held shot never freezes
        const creep = calm.matches ? 0 : Math.min(focus.t, 9);
        const a = shot.yaw + focus.turn * creep * 0.022;
        const d = (tall ? 11.5 : 5.5) * shot.near * (1.05 - creep * 0.014);
        cineLook.copy(shot.point).setY(0.45);
        cinePos.set(Math.sin(a) * Math.cos(lift), Math.sin(lift), Math.cos(a) * Math.cos(lift)).multiplyScalar(d).add(cineLook);
        // swing round the island rather than cutting through it
        const r0 = camPos.length(), y0 = camPos.y;
        const ang = Math.atan2(camPos.x, camPos.z), ang1 = Math.atan2(cinePos.x, cinePos.z);
        const flat = THREE.MathUtils.lerp(Math.hypot(camPos.x, camPos.z), Math.hypot(cinePos.x, cinePos.z), k);
        const turned = ang + wrap(ang1 - ang) * k;
        if (r0 > 0) camPos.set(Math.sin(turned) * flat, THREE.MathUtils.lerp(y0, cinePos.y, k), Math.cos(turned) * flat);
        // look below the action so it sits above the card, which covers more of a tall screen
        lookAt.lerp(below.copy(cineLook).add(DOWN.set(0, tall ? -1.85 : -0.3, 0)), k);
      }
      if (!calm.matches) {
        // the breath of a hand-held camera
        const b = 0.012 + 0.012 * k;
        camPos.x += Math.sin(clock * 0.7) * b;
        camPos.y += Math.sin(clock * 0.9 + 1) * b;
        if (fx.shake > 0) camPos.add(DOWN.set((Math.random() - 0.5) * fx.shake * 0.12, (Math.random() - 0.5) * fx.shake * 0.12, 0));
      }
      // haze belongs to the distance beyond the island, however far back a narrow screen puts the camera
      const reach = camPos.length();
      scene.fog.near = Math.max(16, reach + 7);
      scene.fog.far = scene.fog.near + 56;
      camera.position.copy(camPos);
      camera.lookAt(lookAt);
      camera.updateMatrixWorld();
      const y = k > 0.001 ? (1 - below.copy(cineLook).project(camera).y) / 2 : 0.45;
      grade.closeUp(0.28 + 0.72 * k, THREE.MathUtils.lerp(0.45, THREE.MathUtils.clamp(y, 0.2, 0.8), k));
    }
    const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3();
    const spin = { v: 0, at: 0 };
    const grade = createGrade(renderer, scene, camera, { lite: small });
    grade.resize(innerWidth, innerHeight);

    const island = createIsland({ scene, assets, fx, audio, director, stones: scenery.stones, glow: mood.uniforms.glow });
    island.build();

    // ---------- pointer: drag to orbit, wheel or pinch to zoom ----------
    const canvas = renderer.domElement;
    const fingers = new Map();
    const drag = { moved: false, x: 0, y: 0 };
    let pinch = null;
    const spread = () => {
      const [a, b] = fingers.values();
      return Math.hypot(a.x - b.x, a.y - b.y) || 1;
    };
    canvas.addEventListener('pointerdown', (e) => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      if (fingers.size === 2) pinch = { spread: spread(), zoom: VIEW.zoom };
      else Object.assign(drag, { moved: false, x: e.clientX, y: e.clientY });
    });
    const lift = (e) => {
      fingers.delete(e.pointerId);
      if (fingers.size < 2) pinch = null;
      if (performance.now() - spin.at > 80) spin.v = 0;
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      VIEW.zoom = THREE.MathUtils.clamp(VIEW.zoom * Math.exp(e.deltaY * 0.001), ...ZOOM);
    }, { passive: false });
    canvas.addEventListener('pointermove', (e) => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) {
        VIEW.zoom = THREE.MathUtils.clamp((pinch.zoom * pinch.spread) / spread(), ...ZOOM);
        return;
      }
      if (fingers.size !== 1) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 7) return;
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      attract = false;
      VIEW.yaw -= dx * 0.006;
      // let go mid-swipe and the island keeps turning for a moment
      const t = performance.now();
      spin.v = THREE.MathUtils.clamp((-dx * 0.006) / Math.max(0.008, (t - spin.at) / 1000), -2.5, 2.5) * (calm.matches ? 0 : 1);
      spin.at = t;
      VIEW.pitch = THREE.MathUtils.clamp(VIEW.pitch + dy * 0.004, ...PITCH);
    });
    addEventListener('gesturestart', (e) => e.preventDefault());

    // ---------- loop ----------
    fx.warm(new THREE.Vector3(0, 0.5, 2));

    const tmp = new THREE.Vector3();
    const point = { lab: () => island.labPoint(), tree: (y) => new THREE.Vector3(0, y, 0) };
    function screenPos(key, y) {
      // in a close-up only the studios keep their names
      if (point[key] && focus.k > 0.35) return null;
      const p = point[key] ? point[key](y) : island.labelPoint(key);
      if (!p) return null;
      tmp.copy(p).project(camera);
      if (!(tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1)) return null;
      return { x: ((tmp.x + 1) / 2) * innerWidth, y: ((1 - tmp.y) / 2) * innerHeight };
    }

    const debug = { VIEW, cam, focus, director, mood, renderer, blind: false, skipArrival: () => (arrival = 1) };
    const pushers = [];
    const MIST = new THREE.Vector3(8.05, -5.2, POND.z);
    let misty = 0;
    // Hold a steady frame rate: if a second and a half goes by with slow frames, draw fewer pixels.
    const beat = { t: 0, n: 0 };
    function pace(dt) {
      if (dt > 0.5 || document.hidden || location.hash === '#high') return Object.assign(beat, { t: 0, n: 0 });
      beat.t += dt;
      if (++beat.n < 20 || beat.t < 1.5) return;
      const slow = beat.t / beat.n > 1 / 36;
      Object.assign(beat, { t: 0, n: 0 });
      if (!slow || ratio <= 0.85) return;
      ratio = Math.max(0.85, ratio * 0.82);
      renderer.setPixelRatio(ratio);
    }
    const timer = new THREE.Timer();
    let frames = 0;
    let firstFrame, firstFail;
    const drawn = new Promise((res, rej) => ((firstFrame = res), (firstFail = rej)));
    renderer.setAnimationLoop((now) => {
      if (!alive) return;
      try {
        timer.update(now);
        const dt = Math.min(timer.getDelta(), 0.1);
        pace(timer.getDelta());
        island.update(dt);
        fx.update(dt);
        world.update(dt);
        life.update(dt);
        mood.update(dt);
        rimLight.value.copy(mood.uniforms.sunColor.value);
        misty -= dt;
        if (misty < 0) {
          misty = 0.16;
          fx.mist(MIST);
        }
        updateCamera(dt);
        pushers.length = 0;
        for (const p of island.pieces()) if (p.root.position.y < 0.2) pushers.push([p.root.position.x, p.root.position.z, p.pushRadius * p.root.scale.x, 1]);
        for (const [x, z, r] of scenery.still) pushers.push([x, z, r, 1]);
        for (const [x, z, r] of blockers.slice(0, 6)) pushers.push([x, z, r * 1.25, 1]);
        const size = island.treeSize();
        pushers.push([0, 0, 0.3 + size * 0.24, 1]);
        world.setPushers(pushers);
        if (!debug.blind) grade.render();
        onFrame?.();
        if (++frames === 2) firstFrame();
      } catch (err) {
        if (frames < 2) firstFail(err);
        else console.error(err);
      }
    });
    await timeout(Promise.race([drawn, gone]), 30, 'Drawing the first frame');
    if (signal.aborted) throw new Error('cancelled');
    renderer.domElement.style.visibility = '';

    // phones (and busy machines) can drop the GPU context mid-game: hand over to the 2D island
    let lost = false;
    const lose = () => {
      if (lost || !alive) return;
      lost = true;
      teardown();
      onLost?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      lose();
    });
    renderer.backend.device?.lost?.then(lose);

    addEventListener('resize', () => {
      if (!alive) return;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
      grade.resize(innerWidth, innerHeight);
    });

    return {
      kind,
      dispose: teardown,
      island,
      screenPos,
      set attract(v) {
        attract = v;
        if (v) return;
        // turn back to the front the short way round
        spin.v = 0;
        cam.yaw = wrap(cam.yaw);
        VIEW.yaw = 0;
      },
      // the light follows the story: a chapter or an ending from src/mood.js
      mood: (name, opts) => mood.set(name, opts),
      debug,
    };
  } catch (err) {
    teardown();
    throw Object.assign(err, { backend });
  }
}
