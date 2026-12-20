import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ramp } from './world.js';

const TEAMS = ['light', 'dark'];
const box = new THREE.Box3();
const v = new THREE.Vector3();
const FILES = [
  ...TEAMS.flatMap((t) => ['pawn', 'bishop', 'queen', 'king', 'rider', 'horse', 'tower'].map((p) => `${p}_${t}`)),
  'prop_staff', 'prop_scepter', 'prop_sword', 'anims', 'ride',
  'tree', 'mushrooms', 'rock', 'tent_light', 'tent_dark',
];

function toToon(root) {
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
    o.material = new THREE.MeshToonNodeMaterial({ map: o.material.map, gradientMap: ramp });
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
      out[f] = { scene: toToon(g.scene), clips: Object.fromEntries(g.animations.map((c) => [c.name, c])) };
    }
  });
  return out;
}
