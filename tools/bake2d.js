// Bakes the light version's art from the real 3D island: one backdrop of the island and sprite sheets of every
// character and prop, all through the same orthographic camera the 2D stage projects with. Driven by
// tools/bake2d.py (headless Chrome); each window.bake* call returns a PNG data URL with a real alpha channel.
import * as THREE from 'three/webgpu';
import { toonOutlinePass } from 'three/tsl';
import { loadAssets, fit } from '../src/assets.js';
import { Piece } from '../src/piece.js';
import { createWorld } from '../src/world.js';
import { addScenery } from '../src/scenery.js';
import { TILT } from '../src/game/flat.js';

// a fixed seed, so every bake gives the same poses and the same scatter
let seed = 11;
Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const SIN = TILT, COS = Math.sqrt(1 - TILT * TILT);
const DIR = new THREE.Vector3(0, SIN, COS);
// the 2D stage draws at about this many css px per world unit on a laptop; outlines are sized for it
const SCREEN_PPU = 93;
const INK = new THREE.Color('#2b4552');

const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
await renderer.init();

function lights(scene) {
  scene.add(new THREE.HemisphereLight('#fff6e0', '#8fb0c8', 1.35));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.5);
  sun.position.set(-5, 11, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 1, far: 30 });
  scene.add(sun);
}

// one orthographic shot: frame is [left, right, up, down] in world units around the anchor on the ground
function camera(frame, at = new THREE.Vector3()) {
  const [l, r, u, d] = frame;
  const cam = new THREE.OrthographicCamera(l, r, u, -d, 0.1, 200);
  cam.position.copy(DIR).multiplyScalar(60).add(at);
  cam.lookAt(at);
  return cam;
}

// render twice, on black and on white, and recover colour and alpha from the difference
const scratch = document.createElement('canvas');
const sctx = scratch.getContext('2d', { willReadFrequently: true });
const frameDone = () => new Promise((r) => requestAnimationFrame(() => r()));
async function grab(scene, cam, w, h, ppu) {
  renderer.setSize(w, h, false);
  await frameDone();
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = toonOutlinePass(scene, cam, INK, (2.3 * ppu) / (SCREEN_PPU * h), 1);
  const shots = [];
  scratch.width = w;
  scratch.height = h;
  for (const bg of [0x000000, 0xffffff]) {
    scene.background = new THREE.Color(bg);
    pipeline.render();
    await frameDone();
    pipeline.render();
    sctx.clearRect(0, 0, w, h);
    sctx.drawImage(renderer.domElement, 0, 0);
    shots.push(sctx.getImageData(0, 0, w, h).data);
  }
  pipeline.dispose?.();
  const [b, wh] = shots;
  const out = sctx.createImageData(w, h);
  const o = out.data;
  for (let i = 0; i < o.length; i += 4) {
    const a = 1 - (wh[i] - b[i] + wh[i + 1] - b[i + 1] + wh[i + 2] - b[i + 2]) / 765;
    if (a < 0.004) continue;
    o[i] = Math.min(255, b[i] / a);
    o[i + 1] = Math.min(255, b[i + 1] / a);
    o[i + 2] = Math.min(255, b[i + 2] / a);
    o[i + 3] = Math.round(a * 255);
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  return c;
}

const assets = await loadAssets(() => {});

// ---------- the island itself, with its garden, minus sky and clouds (the 2D stage paints those) ----------
window.bakeBackdrop = async (ppu, frame) => {
  const scene = new THREE.Scene();
  lights(scene);
  const before = scene.children.length;
  createWorld(scene);
  const added = scene.children.slice(before);
  // createWorld adds sky, island, grass, then clouds
  for (const o of added) if (o !== added[1] && o !== added[2]) scene.remove(o);
  addScenery(scene, assets);
  scene.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  const [l, r, u, d] = frame;
  const c = await grab(scene, camera(frame), Math.round((r - l) * ppu), Math.round((u + d) * ppu), ppu);
  return c.toDataURL('image/png');
};

// ---------- characters: 8 headings x the poses the 2D stage plays ----------
const FRAMES = ['idle', 'walk1', 'walk2', 'act', 'cheer', 'bow', 'hit', 'kneel'];
let clock = 0;
const run = (p, s) => {
  for (let t = 0; t < s - 1e-6; t += 1 / 60) p.update(1 / 60, (clock += 1 / 60));
};
function pose(p, name) {
  p.restore();
  run(p, 0.7);
  if (name === 'idle' || p.type === 'r') return;
  if (name === 'walk1' || name === 'walk2') {
    p.setMoving(true, p.type === 'n' ? 'gallop' : 'walk');
    run(p, 0.5);
    const k = name === 'walk1' ? 0.25 : 0.75;
    for (const r of p.rigs) r.current.time = k * r.current.getClip().duration;
    run(p, 1 / 60);
    return;
  }
  if (name === 'act') return run(p, p.strike().hit);
  if (p.type === 'n' && (name === 'bow' || name === 'hit')) return;
  const d = p.react(name, name === 'kneel' ? { hold: true } : undefined);
  run(p, d * ({ cheer: 0.42, bow: 0.5, hit: 0.35, kneel: 1 }[name] ?? 0.5));
}

const CELL = { l: -0.9, r: 0.9, u: 1.28, d: 0.42 };
window.bakePiece = async (type, color, ppu) => {
  const scene = new THREE.Scene();
  lights(scene);
  const p = new Piece(assets, type, color);
  p.root.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  scene.add(p.root);
  const frame = [CELL.l, CELL.r, CELL.u, CELL.d];
  const cw = Math.round((CELL.r - CELL.l) * ppu), ch = Math.round((CELL.u + CELL.d) * ppu);
  const rows = type === 'r' ? 1 : FRAMES.length;
  const atlas = document.createElement('canvas');
  atlas.width = cw * 8;
  atlas.height = ch * rows;
  const ax = atlas.getContext('2d');
  for (let f = 0; f < rows; f++) {
    for (let i = 0; i < 8; i++) {
      pose(p, FRAMES[f]);
      p.root.rotation.y = (i * Math.PI) / 4;
      p.root.updateMatrixWorld(true);
      ax.drawImage(await grab(scene, camera(frame), cw, ch, ppu), i * cw, f * ch);
    }
  }
  return { png: atlas.toDataURL('image/png'), cw, ch, ax: -CELL.l * ppu, ay: CELL.u * ppu, frames: rows === 1 ? ['idle'] : FRAMES };
};

// ---------- props: tents turn to face the tree, so they get 8 headings too ----------
window.bakeProp = async (name, height, ppu, cell, yaws = 8) => {
  const scene = new THREE.Scene();
  lights(scene);
  const holder = new THREE.Group().add(fit(assets[name].scene.clone(), height));
  holder.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  scene.add(holder);
  const [l, r, u, d] = cell;
  const cw = Math.round((r - l) * ppu), ch = Math.round((u + d) * ppu);
  const atlas = document.createElement('canvas');
  atlas.width = cw * yaws;
  atlas.height = ch;
  const ax = atlas.getContext('2d');
  for (let i = 0; i < yaws; i++) {
    holder.rotation.y = (i * Math.PI * 2) / yaws;
    holder.updateMatrixWorld(true);
    ax.drawImage(await grab(scene, camera(cell), cw, ch, ppu), i * cw, 0);
  }
  return { png: atlas.toDataURL('image/png'), cw, ch, ax: -l * ppu, ay: u * ppu, yaws, height };
};

document.title = 'ready';
