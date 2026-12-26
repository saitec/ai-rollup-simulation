import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionGeometry, positionLocal, sin, smoothstep, time, uniform, vec3, vertexColor } from 'three/tsl';
import { fit } from './assets.js';
import { noInk, onIsland, onPath, toon } from './world.js';
import { CAMPS, LAB, LAB_R, POND, RING, TENT_R, groundY, polarXZ, rng } from './game/layout.js';
import { STUDIOS } from './game/sim.js';
import { bushGeometry, bushMaterial, flag, lantern, studioProp } from './kit.js';

// [height, x, z, yaw]
const TREES = [
  [1.95, -6.1, -5.5, 0], [1.35, -4.9, -6.5, 2.2], [1.75, 6.2, -5.1, 1], [1.25, 5.0, -6.3, 4.4], [1.45, 6.5, 2.7, 3], [1.4, -6.0, 5.6, 4], [1.05, -6.7, 4.6, 1.4], [1.6, 6.0, 5.8, 5], [1.1, 6.9, 4.7, 0.6],
];
// [size, x, z, yaw]
const BUSHES = [
  [0.75, -5.2, -5.6, 0], [0.6, -6.8, -4.4, 2], [0.7, 6.9, -4.1, 1], [0.55, 5.4, -4.9, 3], [0.62, 6.9, 1.7, 4], [0.7, -5.2, 6.2, 2], [0.5, -6.9, 3.6, 1], [0.68, 5.2, 6.4, 5], [0.5, 6.7, 6.4, 3], [0.55, -7.0, -2.6, 5], [0.45, 1.9, -7.0, 1], [0.5, -2.2, -7.0, 2], [0.45, 2.6, 7.0, 4],
];
const SCATTER = { mushrooms: [12, 0.3], rock: [11, 0.34] };

// which side of the tent each studio's kit stands on, so neighbours and routes stay clear
const SIDE = { tidy: 1, copy: -1, loud: -1, reel: 1, shelf: 1 };

function flowers() {
  // daisies, forget-me-nots and poppies in drifts, one merged mesh that nods in the wind
  const pos = [], col = [], root = [];
  const r = rng(7);
  const c = new THREE.Color();
  const kinds = [['#ffffff', '#ffd34d'], ['#8fc4ff', '#fff3a0'], ['#ffc4d8', '#ffe28a'], ['#ff9d7e', '#fff0b0'], ['#d8c4ff', '#ffe28a']];
  const drifts = Array.from({ length: 46 }, () => {
    const a = r() * Math.PI * 2, d = 5.4 + r() * 3.2;
    return [Math.cos(a) * d, Math.sin(a) * d, 0.35 + r() * 0.5, r() < 0.42 ? 0 : Math.floor(r() * kinds.length)];
  });
  let placed = 0;
  for (let tries = 0; placed < 720 && tries < 20000; tries++) {
    const f = drifts[Math.floor(r() * drifts.length)];
    const a = r() * 6.283, d = Math.sqrt(r()) * f[2] * (r() < 0.15 ? 2 : 1);
    const x = f[0] + Math.cos(a) * d, z = f[1] + Math.sin(a) * d;
    if (Math.hypot(x, z) < 5.2 || !onIsland(x, z, 0.12) || onPath(x, z, 0.05)) continue;
    placed++;
    const y0 = groundY(x, z);
    const [petal, heart] = kinds[r() < 0.85 ? f[3] : 0];
    const y = 0.11 + r() * 0.11, s = 0.034 + r() * 0.024, a0 = r() * Math.PI, tiltX = (r() - 0.5) * 0.5, tiltZ = (r() - 0.2) * 0.6;
    const tri = (pts, hex, shade = [1, 1, 1]) => {
      pts.forEach(([px, py, pz], i) => {
        pos.push(x + px, y0 + y + py + px * tiltX - pz * tiltZ, z + pz);
        c.set(hex).multiplyScalar(shade[i]);
        col.push(c.r, c.g, c.b);
        root.push(y);
      });
    };
    const n = 6;
    for (let i = 0; i < n; i++) {
      const b0 = a0 + (i / n) * 6.283, m = b0 + 0.36, b1 = b0 + 0.72;
      const at = (q, k, h = 0) => [Math.cos(q) * s * k, h, Math.sin(q) * s * k];
      tri([[0, 0, 0], at(b0, 0.95, 0.004), at(b1, 0.95, 0.004)], petal, [0.8, 1, 1]);
      tri([at(b0, 0.95, 0.004), at(m, 1.5, -0.003), at(b1, 0.95, 0.004)], petal);
      tri([[0, 0.012, 0], at(b0, 0.42, 0.004), at(b0 + 6.283 / n, 0.42, 0.004)], heart, [1, 0.88, 0.88]);
    }
    c.set('#5a9444');
    const stem = (pts, t) => pts.forEach(([px, py, pz], i) => { pos.push(x + px, y0 + py, z + pz); col.push(c.r, c.g, c.b); root.push(t[i]); });
    stem([[-0.004, 0, 0], [0.004, 0, 0], [0, y, 0]], [0, 0, y]);
    stem([[0, y * 0.2, 0], [0.03, y * 0.55, 0.012], [0.012, y * 0.5, 0.02]], [0, y * 0.5, y * 0.5]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('root', new THREE.Float32BufferAttribute(root, 1));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mat = noInk(toon({ side: THREE.DoubleSide }));
  const p = positionGeometry, k = attribute('root', 'float');
  mat.colorNode = vertexColor();
  mat.positionNode = p.add(vec3(sin(p.x.mul(0.55).add(p.z.mul(0.35)).sub(time.mul(1.25))).mul(0.22).add(sin(time.mul(2.4).add(p.x.mul(5))).mul(0.08)).mul(k), 0, sin(time.mul(1.6).add(p.z.mul(4))).mul(0.12).mul(k)));
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

// foliage breathes: leaves shift with the wind, more the higher they are
function swaying(mat, amount = 0.02) {
  // positionLocal already carries each copy's own place, so neighbours sway out of step
  const h = positionGeometry.y;
  const w = time.mul(1.4).add(h.mul(2.4)).add(positionLocal.x.mul(0.9)).add(positionLocal.z.mul(0.7));
  mat.positionNode = positionLocal.add(vec3(sin(w).mul(amount), sin(w.mul(1.7)).mul(amount * 0.35), sin(w.mul(0.8)).mul(amount * 0.7)).mul(h.max(0)));
  return mat;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
const matrix = (x, y, z, yaw, s, tilt = 0) => M.compose(P.set(x, y, z), Q.setFromEuler(E.set(tilt, yaw, 0)), S.setScalar(s)).clone();

// many copies of one loaded model in a single draw
function instanced(asset, list) {
  const proto = fit(asset.scene.clone(), 1);
  const group = new THREE.Group();
  proto.updateMatrixWorld(true);
  proto.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.InstancedMesh(o.geometry, o.material, list.length);
    list.forEach((mat, i) => m.setMatrixAt(i, mat.clone().multiply(o.matrixWorld)));
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
  });
  return group;
}

// The fixed little garden: same layout every visit. Also dresses the camps with each studio's own kit.
export function addScenery(scene, assets, { mood, world } = {}) {
  const group = new THREE.Group();
  const glow = mood?.uniforms.glow ?? float(0.3);
  const still = []; // [x, z, radius] for contact shade

  const trees = TREES.map(([h, x, z, yaw]) => matrix(x, groundY(x, z) - 0.03, z, yaw, h));
  // the little islands get a tree each, riding along with their rock
  for (const { group: g, size } of world?.islets ?? []) {
    const t = fit(assets.tree.scene.clone(), size * 0.95);
    t.traverse((o) => (o.castShadow = false));
    const holder = new THREE.Group().add(t);
    holder.position.set(-size * 0.12, 0.17, 0);
    g.add(holder);
  }
  group.add(instanced(assets.tree, trees));

  const r = rng(42);
  const bush = new THREE.InstancedMesh(bushGeometry(r), swaying(bushMaterial(), 0.05), BUSHES.length);
  BUSHES.forEach(([s, x, z, yaw], i) => bush.setMatrixAt(i, matrix(x, groundY(x, z) - 0.04, z, yaw, s)));
  bush.castShadow = bush.receiveShadow = true;
  bush.frustumCulled = false;
  group.add(bush);

  const taken = [...TREES.map(([h, x, z]) => [x, z, h * 0.4]), ...BUSHES.map(([s, x, z]) => [x, z, s * 0.5])];
  for (const [name, [count, size]] of Object.entries(SCATTER)) {
    const list = [];
    for (let tries = 0; list.length < count && tries < 900; tries++) {
      const x = (r() - 0.5) * 15.2, z = (r() - 0.5) * 15.2;
      if (Math.hypot(x, z) < 6.1 || !onIsland(x, z, 0.45) || onPath(x, z, 0.3)) continue;
      if (taken.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr + size)) continue;
      const h = size * (0.7 + r() * 0.6);
      list.push(matrix(x, groundY(x, z) - 0.02, z, r() * 6.28, h));
      taken.push([x, z, h]);
    }
    if (name === 'rock') {
      // stones around the pond and either side of the stream
      for (let i = 0; i < 13; i++) {
        const a = 0.5 + (i / 13) * 5.4 + (r() - 0.5) * 0.12, d = POND.r + 0.13 + r() * 0.09;
        list.push(matrix(POND.x + Math.cos(a) * d, -0.035, POND.z + Math.sin(a) * d, r() * 6.28, 0.12 + r() * 0.13));
      }
      for (const s of [-1, 1]) for (const [dx, h] of [[1.05, 0.17], [1.36, 0.25]]) list.push(matrix(POND.x + dx, -0.04, POND.z + s * (0.42 + r() * 0.05), r() * 6.28, h));
    }
    group.add(instanced(assets[name], list));
  }
  group.add(flowers());

  // each camp's kit, flag and lanterns; the Lab's crystals
  const put = (obj, x, z, yaw, s = 1) => {
    obj.position.set(x, groundY(x, z), z);
    obj.rotation.y = yaw;
    obj.scale.setScalar(s);
    group.add(obj);
  };
  const camps = [...Object.entries(CAMPS).map(([id, a]) => [id, a, TENT_R, SIDE[id]]), ['lab', LAB, LAB_R, -1]];
  for (const [id, a, R, side] of camps) {
    const [x, z] = polarXZ(a, R - 0.3);
    const tx = Math.cos(a) * side, tz = -Math.sin(a) * side; // along the rim
    // facing the tree, but the two front camps turn theirs to the camera
    const inward = id === 'tidy' ? 0.35 : id === 'copy' ? -0.35 : a + Math.PI;
    if (id === 'lab') {
      put(studioProp('lab', null, glow), x + tx * 0.95, z + tz * 0.95, inward, 1.25);
      still.push([x + tx * 0.95, z + tz * 0.95, 0.36]);
    } else {
      put(studioProp(id, STUDIOS[id].tone, glow), x + tx * 1.08, z + tz * 1.08, inward, 1.18);
      still.push([x + tx * 1.08, z + tz * 1.08, 0.34]);
      const [fx, fz] = flagAt(id);
      put(flag(STUDIOS[id].tone), fx, fz, -0.35);
    }
    const [lx, lz] = polarXZ(a, id === 'lab' ? 4.0 : 2.95);
    // on the far side of the trail, so it never stands between the camera and a handshake
    const off = id === 'tidy' || id === 'copy' ? -0.6 : 0.6;
    put(lantern(glow), lx + tx * off, lz + tz * off, inward + (side > 0 ? 0 : Math.PI));
  }
  scene.add(group);
  return { group, still, stones: steppingStones(scene, r) };
}

// where a camp's flagpole stands: on the far side of the tent from its kit
export function flagAt(id) {
  const a = CAMPS[id], [x, z] = polarXZ(a, TENT_R + 0.35);
  return [x - Math.cos(a) * SIDE[id] * 0.85, z + Math.sin(a) * SIDE[id] * 0.85];
}

// Flat stones that pave a studio's trail once it joins. `laid` runs 0 to 1 from the tree outwards; `flow` sends
// light along them towards the tree once every studio works from one centre.
function steppingStones(scene, r) {
  const out = {};
  const slab = new THREE.CylinderGeometry(0.1, 0.115, 0.05, 9, 1).toNonIndexed();
  slab.computeVertexNormals();
  for (const [id, a] of Object.entries(CAMPS)) {
    const n = 10;
    const laid = uniform(0), flow = uniform(0);
    const mat = toon({ color: '#e9e2cf' });
    const step = [], spot = [];
    const geo = slab.clone();
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const [x, z] = polarXZ(a, RING.r + 0.02 + (i / (n - 1)) * 1.42);
      const j = (i % 2 ? 1 : -1) * (0.045 + r() * 0.03);
      mesh.setMatrixAt(i, matrix(x + Math.cos(a) * j, 0.004, z - Math.sin(a) * j, r() * 6.28, 0.78 + r() * 0.4));
      step.push(i / n);
      spot.push(x + Math.cos(a) * j, -0.02, z - Math.sin(a) * j);
    }
    geo.setAttribute('step', new THREE.InstancedBufferAttribute(new Float32Array(step), 1));
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spot), 3));
    const s = attribute('step', 'float'), c = attribute('spot', 'vec3');
    const k = smoothstep(s, s.add(0.16), laid.mul(1.17));
    mat.positionNode = positionLocal.sub(c).mul(vec3(k, k.mul(k), k)).add(c);
    const pulse = smoothstep(0.72, 1, sin(s.mul(5).add(time.mul(2.6))));
    mat.emissiveNode = mix(vec3(0), vec3(1.5, 1.05, 0.42), pulse.mul(flow));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    out[id] = {
      set laid(v) { laid.value = v; mesh.visible = v > 0; },
      set flow(v) { flow.value = v; },
    };
  }
  return out;
}

