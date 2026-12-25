import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mix, normalView, normalWorld, positionViewDirection, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { toon } from './world.js';

const TEAMS = ['light', 'dark'];
const box = new THREE.Box3();
const v = new THREE.Vector3();
const FILES = [
  ...TEAMS.flatMap((t) => ['pawn', 'bishop', 'queen', 'king', 'rider', 'horse', 'tower'].map((p) => `${p}_${t}`)),
  'prop_staff', 'prop_scepter', 'prop_sword', 'anims', 'ride',
  'tree', 'mushrooms', 'rock', 'tent_light', 'tent_dark',
];

// the colour of the light that catches an edge; the mood keeps it in step with the sun
export const rimLight = uniform(new THREE.Color('#fff1d6'));

// Vertices split along texture seams carry different normals, and the ink line cracks open there. Give every
// vertex that shares a position the same normal; `puff` also leans them away from the centre, for foliage.
function weld(geo, puff = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const sum = new Map(), key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    if (!sum.has(k)) sum.set(k, new THREE.Vector3());
    sum.get(k).add(v.fromBufferAttribute(n, i));
  }
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3());
  const out = new Float32Array(p.count * 3), dir = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.copy(sum.get(key(i))).normalize();
    if (puff) v.lerp(dir.fromBufferAttribute(p, i).sub(c).normalize(), puff).normalize();
    v.toArray(out, i * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

function toToon(root, name) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.geometry.attributes.normal;
    // Meshy smart-topology exports some zero/NaN normals, which render as black triangles
    for (let i = 0; i < n.count; i++) {
      if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) {
        o.geometry.computeVertexNormals();
        break;
      }
    }
    if (name === 'tree') weld(o.geometry, 0.55);
    const map = o.material.map;
    map.anisotropy = 8;
    const mat = toon({ map });
    // a painted edge light from above, and a little lift for the teal side, whose navy cloth sinks into black
    const facing = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus();
    const rim = smoothstep(0.5, 0.72, facing).mul(normalWorld.y.mul(0.6).add(0.5).clamp(0, 1));
    const paint = texture(map).rgb;
    const lift = /dark/.test(name) ? 0.3 : 0.04;
    mat.emissiveNode = mix(paint.mul(lift), paint.mul(0.75).add(vec3(0.07)).mul(rimLight), rim.mul(name === 'tree' ? 0.35 : 0.8));
    o.material = mat;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
  return root;
}

// scales a model to a height, centred on the origin and standing on y = 0
export function fit(root, height) {
  root.updateMatrixWorld(true);
  box.setFromObject(root, true);
  const s = height / (box.max.y - box.min.y);
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  box.setFromObject(root, true);
  const c = box.getCenter(v);
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= box.min.y;
  return root;
}

// models/<name>.json is a glTF document with its binary chunk as base64 under "bin" (see
// tools/glb-to-gltf.py). We rebuild a GLB in memory so nothing fetches a data: URL, which the
// artifact host's content security policy blocks. Textures stay as .webp files beside it.
function toGlb(doc) {
  const bin = Uint8Array.from(atob(doc.bin), (c) => c.charCodeAt(0));
  delete doc.bin;
  const enc = new TextEncoder().encode(JSON.stringify(doc));
  const jsonLen = Math.ceil(enc.length / 4) * 4;
  const binLen = Math.ceil(bin.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + binLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(enc, 20);
  out.fill(0x20, 20 + enc.length, 20 + jsonLen);
  dv.setUint32(20 + jsonLen, binLen, true);
  dv.setUint32(24 + jsonLen, 0x004e4942, true); // "BIN"
  out.set(bin, 28 + jsonLen);
  return out.buffer;
}

async function fetchModel(loader, name) {
  const res = await fetch(`models/${name}.json`);
  if (!res.ok) throw new Error(`models/${name}.json: HTTP ${res.status}`);
  return loader.parseAsync(toGlb(await res.json()), 'models/');
}

// Resolves with every model and clip once loaded; onProgress(fraction) as the files arrive.
export async function loadAssets(onProgress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const gltfs = await Promise.all(FILES.map((f) => fetchModel(loader, f).then((g) => (onProgress(++done / FILES.length), g))));
  const out = {};
  FILES.forEach((f, i) => {
    const g = gltfs[i];
    if (f === 'anims' || f === 'ride') {
      out[f] = { clips: Object.fromEntries(g.animations.map((c) => [c.name, c])), hips: g.scene.getObjectByName('Hips').position.clone() };
    } else {
      out[f] = { scene: toToon(g.scene, f), clips: Object.fromEntries(g.animations.map((c) => [c.name, c])) };
    }
  });
  return out;
}
