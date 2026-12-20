import * as THREE from 'three/webgpu';
import { toonOutlinePass } from 'three/tsl';
import { createWorld } from './world.js';
import { loadAssets } from './assets.js';
import { addScenery } from './scenery.js';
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

const timeout = (p, s, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} took longer than ${s}s`)), s * 1000))]);

// The storybook island in three.js. Resolves once the first frame has drawn; rejects (and cleans up)
// if anything on the way fails, so the caller can fall back to the 2D island.
export async function createStage3D({ audio, onProgress, onPhase, onFrame, onLost, signal = {} }) {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  let alive = true;
  const teardown = () => {
    alive = false;
    try { renderer.setAnimationLoop(null); } catch {}
    renderer.domElement.remove();
    try { renderer.dispose(); } catch {}
  };
  try {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.visibility = 'hidden';
    document.body.prepend(renderer.domElement);
    onPhase('Waking up the graphics card…');
    await timeout(renderer.init(), 15, 'Starting 3D');
    if (signal.aborted) throw new Error('cancelled');
    const kind = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#d8eef7', 34, 80);
    const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 400);
    scene.add(new THREE.HemisphereLight('#fff6e0', '#8fb0c8', 1.35));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.5);
    sun.position.set(-5, 11, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    scene.add(sun);

    const world = createWorld(scene);
    const fx = createFx(scene, camera);
    onPhase('Loading the island…');
    const assets = await timeout(loadAssets(onProgress), 90, 'Loading the models');
    if (signal.aborted) throw new Error('cancelled');
    onPhase('Planting the Memory tree…');
    addScenery(scene, assets);

    // ---------- camera ----------
    const VIEW = { yaw: 0, pitch: 0.78, zoom: 1 };
    const portrait = () => camera.aspect < 0.85;
    const PITCH = [0.45, 1.35];
    const ZOOM = [0.55, 1.5];
    const focus = { on: false, point: new THREE.Vector3(), yaw: 0, k: 0, id: 0 };
    const director = {
      focus(point, dir) {
        focus.on = true;
        focus.id++;
        focus.point.copy(point);
        const side = Math.atan2(dir.x, dir.z) + Math.PI / 2;
        const near = (a) => Math.abs(Math.atan2(Math.sin(a - VIEW.yaw), Math.cos(a - VIEW.yaw)));
        focus.yaw = (near(side) < near(side + Math.PI) ? side : side + Math.PI) + 0.35 * Math.sign(Math.sin(VIEW.yaw - side) || 1);
        return focus.id;
      },
      release(token) {
        if (token === undefined || token === focus.id) focus.on = false;
      },
    };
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
    function updateCamera(dt) {
      if (attract) VIEW.yaw += dt * 0.06;
      focus.k += ((focus.on ? 1 : 0) - focus.k) * (1 - Math.exp(-dt * 2.6));
      const k = focus.k * focus.k * (3 - 2 * focus.k);
      const dist = frameDistance() * VIEW.zoom;
      const pitch = portrait() ? Math.max(VIEW.pitch, 1.05) : VIEW.pitch;
      camPos.set(Math.sin(VIEW.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(VIEW.yaw) * Math.cos(pitch)).multiplyScalar(dist);
      // the card covers the bottom of the screen, so the view looks a little below the centre
      lookAt.set(0, 0.2, portrait() ? 1.2 : 0.9);
      if (k > 0.001) {
        cineLook.copy(focus.point).setY(0.45);
        const tall = portrait();
        const lift = tall ? 0.62 : 0.42;
        cinePos.set(Math.sin(focus.yaw) * Math.cos(lift), Math.sin(lift), Math.cos(focus.yaw) * Math.cos(lift)).multiplyScalar(tall ? 8.6 : 5.6).add(cineLook);
        camPos.lerp(cinePos, k);
        // look below the action so it sits above the card, which covers more of a tall screen
        lookAt.lerp(cineLook.clone().add(new THREE.Vector3(0, tall ? -1.6 : -0.35, 0)), k);
      }
      if (fx.shake > 0) camPos.add(new THREE.Vector3((Math.random() - 0.5) * fx.shake * 0.12, (Math.random() - 0.5) * fx.shake * 0.12, 0));
      camera.position.copy(camPos);
      camera.lookAt(lookAt);
    }

    const island = createIsland({ scene, assets, fx, audio, director });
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
      VIEW.pitch = THREE.MathUtils.clamp(VIEW.pitch + dy * 0.004, ...PITCH);
    });
    addEventListener('gesturestart', (e) => e.preventDefault());

    // ---------- loop ----------
    const pipeline = new THREE.RenderPipeline(renderer);
    pipeline.outputNode = toonOutlinePass(scene, camera, new THREE.Color('#2b4552'), 0.0028, 1);
    fx.warm(new THREE.Vector3(0, 0.5, 2));

    const tmp = new THREE.Vector3();
    const point = { lab: () => island.labPoint(), tree: (y) => new THREE.Vector3(0, y, 0) };
    function screenPos(key, y) {
      const p = point[key] ? point[key](y) : island.labelPoint(key);
      if (!p) return null;
      tmp.copy(p).project(camera);
      if (!(tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1)) return null;
      return { x: ((tmp.x + 1) / 2) * innerWidth, y: ((1 - tmp.y) / 2) * innerHeight };
    }

    const pushers = [];
    const timer = new THREE.Timer();
    let frames = 0;
    let firstFrame, firstFail;
    const drawn = new Promise((res, rej) => ((firstFrame = res), (firstFail = rej)));
    renderer.setAnimationLoop((now) => {
      if (!alive) return;
      try {
        timer.update(now);
        const dt = Math.min(timer.getDelta(), 0.1);
        island.update(dt);
        fx.update(dt);
        world.update(dt);
        updateCamera(dt);
        pushers.length = 0;
        for (const p of island.pieces()) if (p.root.position.y < 0.2) pushers.push([p.root.position.x, p.root.position.z, p.pushRadius * p.root.scale.x, 1]);
        world.setPushers(pushers);
        pipeline.render();
        onFrame?.();
        if (++frames === 2) firstFrame();
      } catch (err) {
        if (frames < 2) firstFail(err);
        else console.error(err);
      }
    });
    await timeout(drawn, 30, 'Drawing the first frame');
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
    });

    return {
      kind,
      dispose: teardown,
      island,
      screenPos,
      set attract(v) {
        attract = v;
        if (!v) VIEW.yaw = 0;
      },
      debug: { VIEW },
    };
  } catch (err) {
    teardown();
    throw err;
  }
}
