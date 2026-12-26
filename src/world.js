import * as THREE from 'three/webgpu';
import {
  Fn, Loop, attribute, cameraPosition, cameraViewMatrix, color, cos, float, max, min, mix, mx_noise_float, normalWorld, positionGeometry, positionLocal, positionWorld,
  sin, smoothstep, texture, time, uniformArray, uv, varying, vec2, vec3, vec4, vertexColor,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMPS, HILLS, LAB, LAB_R, POND, RING, TENT_R, groundY, polarXZ, rng } from './game/layout.js';

export const ISLAND = 7.4;

// toon light in three soft-edged steps: the steps stay, their edges are smooth instead of pixelated
const RAMP = 64;
const steps = new Uint8Array(RAMP * 4);
for (let i = 0; i < RAMP; i++) {
  const x = (i + 0.5) / RAMP;
  const s = (a, w = 0.03) => THREE.MathUtils.smoothstep(x, a - w, a + w);
  const g = 0.58 + 0.24 * s(0.36) + 0.18 * s(0.68);
  steps.set([g * 255, g * 255, g * 255, 255], i * 4);
}
export const ramp = new THREE.DataTexture(steps, RAMP, 1);
ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
ramp.needsUpdate = true;

export const toon = (opts = {}) => new THREE.MeshToonNodeMaterial({ gradientMap: ramp, ...opts });
// toonOutlinePass inks every toon material; call this on ones that should have no ink line
export function noInk(mat) {
  mat.isMeshToonNodeMaterial = mat.isMeshToonMaterial = false;
  return mat;
}

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// rounded-square island outline: radius in direction angle
const outline = (a, size) => size / Math.pow(Math.abs(Math.cos(a)) ** 4 + Math.abs(Math.sin(a)) ** 4, 0.25) * (1 + (noise(Math.cos(a) * 3, Math.sin(a) * 3) - 0.5) * 0.08);
export const onIsland = (x, z, margin = 0) => Math.hypot(x, z) < outline(Math.atan2(z, x), ISLAND) - margin;

// ---------- paths ----------
// a trail from the round path to every camp and to the Lab: [x0, z0, x1, z1]
const TRAILS = [...Object.values(CAMPS).map((a) => [a, 3.75]), [LAB, 4.7]].map(([a, r]) => [...polarXZ(a, RING.r), ...polarXZ(a, r)]);
const CLEARINGS = [...Object.values(CAMPS).map((a) => polarXZ(a, TENT_R - 0.1)), polarXZ(LAB, LAB_R - 0.1)];
const segDist = (x, z, [ax, az, bx, bz]) => {
  const dx = bx - ax, dz = bz - az;
  const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const pondEdge = (x, z) => Math.min(Math.hypot(x - POND.x, z - POND.z) - POND.r, segDist(x, z, [POND.x, POND.z, 9, POND.z]) - 0.3);
export function onPath(x, z, pad = 0) {
  if (Math.abs(Math.hypot(x, z) - RING.r) < RING.half + pad) return true;
  if (pondEdge(x, z) < 0.08 + pad) return true;
  return TRAILS.some((t) => segDist(x, z, t) < 0.17 + pad);
}

// ---------- the painted meadow, as a function of ground position, so grass can pick up the colour under it ----------
const sdSeg = (p, [ax, az, bx, bz]) => {
  const a = vec2(ax, az), b = vec2(bx - ax, bz - az);
  const t = p.sub(a).dot(b).div(bx * bx - 2 * bx * ax + ax * ax + bz * bz - 2 * bz * az + az * az).clamp(0, 1);
  return p.sub(a).sub(b.mul(t)).length();
};
const sdPond = (p) => min(p.sub(vec2(POND.x, POND.z)).length().sub(POND.r), sdSeg(p, [POND.x, POND.z, 9, POND.z]).sub(0.3));
// soft shadows of passing clouds, 0 (none) to 1
const cloudShadow = (p) => smoothstep(0.08, 0.5, mx_noise_float(vec3(p.mul(0.17).add(vec2(time.mul(0.035), time.mul(0.012))), time.mul(0.01))));
const painted = Fn(([p]) => {
  const big = mx_noise_float(p.mul(0.42));
  const mid = mx_noise_float(p.mul(1.25).add(11));
  const tone = big.add(mid.mul(0.55));
  const c = mix(color('#5fa450'), color('#85c062'), smoothstep(-0.5, 0.05, tone)).toVar();
  c.assign(mix(c, color('#b3d77d'), smoothstep(0.12, 0.62, tone).mul(0.85)));
  c.mulAssign(mx_noise_float(p.mul(6)).mul(0.07).add(1));
  const rough = mid.mul(0.09).add(mx_noise_float(p.mul(4.2)).mul(0.05)).toVar();
  // worn earth: the round path, the trails, a patch in front of every tent, sand at the water
  let d = p.length().sub(RING.r).abs().sub(RING.half);
  for (const t of TRAILS) d = min(d, sdSeg(p, t).sub(0.13));
  const trail = d.add(rough).toVar();
  let camp = float(9);
  for (const [x, z] of CLEARINGS) camp = min(camp, p.sub(vec2(x, z)).length().sub(0.72));
  const patch = camp.add(rough.mul(2.2));
  const shore = sdPond(p).sub(0.17).add(rough);
  const pebble = mx_noise_float(p.mul(9)).mul(0.5).add(0.5);
  const earth = mix(color('#c9a871'), color('#e4cd9a'), pebble);
  c.assign(mix(c, c.mul(vec3(0.8, 0.86, 0.74)), smoothstep(0.2, 0.02, trail)));
  c.assign(mix(c, earth, smoothstep(0.3, -0.35, patch).mul(0.62)));
  c.assign(mix(c, earth, smoothstep(0.05, -0.03, trail)));
  c.assign(mix(c, color('#ecdcae'), smoothstep(0.04, -0.04, shore)));
  return c;
});
// Painted once into a texture at startup, so a frame costs one lookup instead of a dozen layers of noise.
const SPAN = 18.8;
function paintMeadow(renderer, size) {
  const target = new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mat = new THREE.NodeMaterial();
  mat.fragmentNode = vec4(painted(uv().sub(0.5).mul(SPAN)), 1);
  const quad = new THREE.QuadMesh(mat);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(before);
  mat.dispose();
  target.texture.anisotropy = 8;
  return target.texture;
}
const shaded = (c, p) => c.mul(cloudShadow(p).mul(-0.2).add(1));
let canvas;
const onCanvas = (p) => p.div(SPAN).add(0.5);
const meadow = (p) => shaded(texture(canvas, onCanvas(p)).rgb, p);
// plain turf for the little islands, which have no paths
const turfTone = (p) => mix(color('#5fa450'), color('#a4cf6e'), smoothstep(-0.5, 0.6, mx_noise_float(p.mul(1.1))));

// ---------- rock ----------
// A floating rock: a grassy cap, a lip of turf hanging over the edge, and a cliff of rounded columns that tapers
// to a point underneath. Used for the island and for the small ones drifting around it.
function rock({ size, depth, seed = 0, segs = 256, columns = 44, height = groundY, shape = outline }) {
  const at = (a) => shape(a, size);
  const cap = [], lip = [], cliff = [];
  const build = (rows, wrap) => {
    // rows: arrays of [x, y, z, r, g, b]
    const pos = [], col = [], idx = [];
    for (const row of rows) for (const v of row) { pos.push(v[0], v[1], v[2]); col.push(v[3] ?? 1, v[4] ?? 1, v[5] ?? 1); }
    const n = rows[0].length;
    for (let r = 0; r < rows.length - 1; r++) {
      for (let i = 0; i < n; i++) {
        const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n;
        wrap ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const angle = (i) => (i / segs) * Math.PI * 2;
  const R = Math.round(6 + size * 4);
  for (let r = 0; r <= R; r++) {
    const s = (r / R) ** 0.85;
    cap.push(Array.from({ length: segs }, (_, i) => {
      const a = angle(i), d = at(a) * s, x = Math.cos(a) * d, z = Math.sin(a) * d;
      return [x, height(x, z) - (s > 0.985 ? 0.02 : 0), z];
    }));
  }
  const edge = (i) => {
    const a = angle(i), d = at(a);
    return { a, d, y: height(Math.cos(a) * d, Math.sin(a) * d) - 0.02 };
  };
  const k = Math.min(1, size / 4);
  for (const [out, drop, shade] of [[0, 0, 1], [0.07, 0.05, 0.97], [0.1, 0.13, 0.88], [0.07, 1, 0.66]]) {
    lip.push(Array.from({ length: segs }, (_, i) => {
      const { a, d, y } = edge(i);
      // turf hangs in uneven tongues
      const t = noise(a * 9 + seed, 3.3), t2 = noise(a * 31 + seed, 8.1);
      const hang = drop === 1 ? 0.17 + t * t * 0.4 + t2 * 0.13 : drop;
      const r = d + out * k;
      return [Math.cos(a) * r, y - hang * k, Math.sin(a) * r, shade, shade, shade * 0.94];
    }));
  }
  const strata = ['#a98560', '#b8946a', '#94714f', '#ab8a68', '#866650', '#9a7a62', '#77604f', '#6d5a50', '#5f5350'].map((h) => new THREE.Color(h));
  const moss = new THREE.Color('#6d9a4c'), haze = new THREE.Color('#7f93a8'), c = new THREE.Color();
  const rows = 30;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    cliff.push(Array.from({ length: segs }, (_, i) => {
      const { a, d, y } = edge(i);
      const u = (a / (Math.PI * 2)) * columns + Math.sin(a * 5 + seed) * 0.35 + Math.sin(a * 11 + seed) * 0.2;
      const id = ((Math.floor(u) % columns) + columns) % columns, f = u - Math.floor(u);
      const bump = Math.sqrt(Math.sin(Math.PI * f));
      const h1 = hash(id + seed, 1.7), h2 = hash(id + seed, 5.1);
      // straight for the first third, then drawn in to a ragged point
      const taper = t < 0.22 ? 1 - t * 0.12 : (1 - 0.0264) * Math.pow(1 - (t - 0.22) / 0.78, 0.72);
      const ledge = 0.05 * Math.sin(t * 34 + h1 * 6) + (h2 - 0.5) * 0.34 * Math.min(1, t * 5) * (1 - t);
      let radius = Math.max(0.02, d * taper - 0.42 * k + (bump * 0.44 + ledge) * k * (1 - t * 0.6));
      // tucked under the turf, so no ink shows past it from above
      if (t < 0.14) radius = Math.min(radius, d - 0.1 * k);
      const fall = depth * (t + (h1 - 0.5) * 0.2 * t * t);
      const band = strata[Math.min(strata.length - 1, Math.floor((t + (noise(a * 6, t * 6 + seed) - 0.5) * 0.1) * strata.length))] ?? strata[0];
      c.copy(band).multiplyScalar((0.42 + 0.66 * bump) * (0.92 + h2 * 0.2) * (0.9 + 0.14 * Math.sin(t * 60 + h1 * 9)));
      c.lerp(moss, THREE.MathUtils.clamp((0.05 + h2 * 0.12 - t + noise(a * 20, t * 9) * 0.06) * 7, 0, 0.7));
      c.lerp(haze, t * 0.4);
      return [Math.cos(a) * radius, y - 0.03 - fall, Math.sin(a) * radius, c.r, c.g, c.b];
    }));
  }
  return { cap: build(cap, true), lip: build(lip, true), cliff: build(cliff, true) };
}
let stoneMat;
function rockMeshes(geo) {
  const turf = (() => {
    const m = toon({ side: THREE.DoubleSide });
    m.colorNode = (geo === mainRock ? meadow(positionWorld.xz) : turfTone(positionLocal.xz)).mul(vertexColor());
    return noInk(m);
  })();
  stoneMat ??= (() => {
    // light bounced up from the clouds keeps the underside from going black
    const m = toon({ vertexColors: true });
    m.emissiveNode = vertexColor().rgb.mul(vec3(0.3, 0.33, 0.42));
    return m;
  })();
  const g = new THREE.Group();
  for (const [key, mat] of [['cliff', stoneMat], ['lip', turf], ['cap', turf]]) {
    const m = new THREE.Mesh(geo[key], mat);
    m.receiveShadow = true;
    m.castShadow = key === 'cap' && geo === mainRock;
    g.add(m);
  }
  return g;
}
let mainRock;

// ---------- grass ----------
// Instanced blades that take the meadow's colour at their root, sway in the wind and lean away from whoever stands there.
export const MAX_PUSHERS = 40;
function grassMesh(count) {
  const r = rng(91);
  const at = [], form = [];
  for (let n = 0; n < count; n++) {
    const x = (r() - 0.5) * ISLAND * 2.36, z = (r() - 0.5) * ISLAND * 2.36;
    const h0 = r(), a = r(), w = r();
    if (!onIsland(x, z, 0.03) || onPath(x, z, -0.01) || pondEdge(x, z) < 0.2) continue;
    const clump = noise(x * 0.9 + 40, z * 0.9 + 40);
    const rim = onIsland(x, z, 0.5) ? 0 : 1;
    const nearPond = pondEdge(x, z) < 0.45 ? 1 : 0;
    const camp = CLEARINGS.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 0.8);
    if (camp && h0 > 0.35) continue;
    at.push(x, groundY(x, z) - 0.005, z);
    const h = 0.05 + h0 * 0.055 + clump * clump * 0.13 + rim * h0 * 0.1 + nearPond * h0 * 0.12;
    form.push(camp ? h * 0.6 : h, a * Math.PI * 2, 0.015 + w * 0.012 + h * 0.03, w);
  }
  const blade = new THREE.InstancedBufferGeometry();
  // [side, height]: a tapered strip of five points
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.72, 0.5, 0, 0.72, 0.5, 0, 0, 1, 0], 3));
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  blade.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
  blade.setAttribute('form', new THREE.InstancedBufferAttribute(new Float32Array(form), 4));
  blade.instanceCount = at.length / 3;

  const pushers = uniformArray(Array.from({ length: MAX_PUSHERS }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4');
  const mat = noInk(toon({ side: THREE.DoubleSide }));
  const root = attribute('at', 'vec3'), form4 = attribute('form', 'vec4');
  const shade = varying(float(1), 'vShade');
  mat.positionNode = Fn(() => {
    const t = attribute('position', 'vec3').y;
    const side = attribute('position', 'vec3').x.mul(form4.z);
    const k = t.mul(t);
    const h = form4.x;
    const q = root.xz;
    const gust = sin(q.x.mul(0.55).add(q.y.mul(0.35)).sub(time.mul(1.25))).mul(0.5).add(sin(q.x.mul(1.9).sub(time.mul(2.3)).add(form4.w.mul(3))).mul(0.22)).add(0.25);
    const push = vec2(0).toVar();
    const dark = float(0).toVar();
    Loop(MAX_PUSHERS, ({ i }) => {
      const pp = pushers.element(i);
      const d = q.sub(pp.xy);
      const dist = max(d.length(), 0.001);
      const f = smoothstep(pp.z, pp.z.mul(0.3), dist).mul(pp.w);
      push.addAssign(d.div(dist).mul(f));
      dark.addAssign(smoothstep(pp.z.mul(1.25), pp.z.mul(0.2), dist).mul(pp.w));
    });
    const flat = min(push.length(), 1);
    shade.assign(dark.min(1).mul(-0.34).add(1));
    const lean = vec2(cos(form4.y.mul(2.7)), sin(form4.y.mul(2.7))).mul(h.mul(0.45));
    const bend = lean.add(vec2(gust, gust.mul(0.6)).mul(h.mul(0.55))).add(push.mul(0.13)).mul(k);
    return root.add(vec3(cos(form4.y).mul(side).add(bend.x), h.mul(t).mul(flat.mul(-0.55).add(1)), sin(form4.y).mul(side).add(bend.y)));
  })();
  mat.normalNode = vec3(0, 1, 0).transformDirection(cameraViewMatrix);
  const under = varying(shaded(texture(canvas, onCanvas(root.xz)).level(0).rgb, root.xz), 'vUnder');
  const tipness = varying(attribute('position', 'vec3').y, 'vTip');
  const tint = varying(form4.w, 'vTint');
  mat.colorNode = mix(under.mul(0.8), under.mul(vec3(1.17, 1.13, 0.88)), tipness).mul(tint.mul(0.24).add(0.88)).mul(shade);
  const mesh = new THREE.Mesh(blade, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.pushers = pushers;
  return mesh;
}

// ---------- water ----------
function water(mood) {
  const group = new THREE.Group();
  const foam = color('#f4fcff'), light = color('#7fd6de'), deep = color('#3a9bb4');
  // the pond and its stream, cut out of a flat sheet by distance to the bank
  const rimX = outline(Math.atan2(POND.z, 7.4), ISLAND);
  const w = rimX + 0.06 - (POND.x - 1.1);
  const sheet = new THREE.PlaneGeometry(w, 2.2, 1, 1).rotateX(-Math.PI / 2).translate(POND.x - 1.1 + w / 2, 0.016, POND.z);
  const pm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const p = positionWorld.xz;
  const wob = mx_noise_float(vec3(p.mul(3.2), time.mul(0.35))).mul(0.045);
  const d = sdPond(p).add(wob);
  const drift = p.sub(vec2(time.mul(0.28), 0));
  const ripple = sin(d.mul(26).add(time.mul(1.6)).add(mx_noise_float(p.mul(2.5)).mul(3))).mul(0.5).add(0.5);
  const glint = smoothstep(0.5, 0.62, mx_noise_float(vec3(drift.mul(vec2(3, 7)), time.mul(0.25))));
  let wc = mix(light, deep, smoothstep(-0.05, -0.5, d));
  wc = mix(wc, foam, smoothstep(-0.085, -0.055, d).mul(0.9));
  wc = mix(wc, light.mul(1.15), smoothstep(0.86, 0.95, ripple).mul(smoothstep(-0.5, -0.1, d)).mul(0.5));
  wc = mix(wc, foam, glint.mul(0.75));
  const lit = mood.uniforms.sunColor.mul(0.35).add(0.7);
  pm.colorNode = wc.mul(lit);
  pm.opacityNode = smoothstep(0.012, -0.012, d);
  const pond = new THREE.Mesh(sheet, pm);
  pond.renderOrder = 1;
  group.add(pond);

  // the fall: a strip that leaves the lip, arcs out and thins into mist
  const N = 40, pos = [], uvs = [], idx = [], DROP = 6.4;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = rimX + 0.04 + 0.42 * Math.min(1, t * 5) ** 0.6 + t * 0.22;
    const y = 0.018 - DROP * t ** 1.5;
    const half = 0.29 + t * 0.34;
    for (const [s, j] of [[-1, 0], [-0.33, 1], [0.33, 2], [1, 3]]) {
      pos.push(x + (1 - s * s) * 0.09, y, POND.z + s * half);
      uvs.push((s + 1) / 2, t);
      if (i < N && j < 3) { const a = i * 4 + j; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  fg.setIndex(idx);
  const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const q = uv();
  const run = q.y.sqrt().mul(5).sub(time.mul(1.5));
  const streak = mx_noise_float(vec2(q.x.mul(7), run.mul(0.9)));
  const fine = mx_noise_float(vec2(q.x.mul(17), run.mul(2.2)));
  let fc = mix(deep.mul(1.12), light, smoothstep(-0.35, 0.05, streak));
  fc = mix(fc, foam, smoothstep(0.12, 0.3, streak.add(fine.mul(0.35)).add(q.y.mul(0.35))));
  fm.colorNode = fc.mul(lit);
  const edge = smoothstep(0, 0.1, q.x).mul(smoothstep(1, 0.9, q.x));
  fm.opacityNode = smoothstep(q.y.mul(0.9).sub(0.25), q.y.mul(0.9), fine.mul(0.5).add(0.5)).mul(edge).mul(smoothstep(1, 0.55, q.y)).mul(0.95);
  const fall = new THREE.Mesh(fg, fm);
  fall.renderOrder = 1;
  group.add(fall);
  return group;
}

// ---------- sky ----------
function skyDome(u) {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const dir = positionLocal.normalize();
  const h = dir.y;
  let c = mix(mix(u.low, u.mid, smoothstep(-0.55, 0.02, h)), u.top, smoothstep(0.02, 0.6, h));
  // washes of thin painted cloud, and the sun's halo
  const wash = mx_noise_float(vec3(dir.x.mul(2.2), h.mul(7), dir.z.mul(2.2)).add(vec3(time.mul(0.008), 0, 0))).add(mx_noise_float(dir.mul(6)).mul(0.4));
  c = mix(c, u.cloudLit, smoothstep(0.1, 0.75, wash).mul(0.42));
  const s = max(dir.dot(u.sunDir), 0);
  c = c.add(u.sunColor.mul(s.pow(12).mul(0.16).add(smoothstep(0.9965, 0.9975, s).mul(0.9))));
  mat.colorNode = c;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 20), mat);
  mesh.renderOrder = -10;
  return mesh;
}

// cumulus: heaped puffs on a flat base, shaded from the sun's side to a cool underside
function cloudGeometry(r) {
  const parts = [];
  const n = 13 + Math.floor(r() * 5);
  const puffs = [];
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) - 0.5) * 2;
    const s = (0.36 + r() * 0.36) * (1.2 - x * x * 0.7);
    const g = new THREE.IcosahedronGeometry(s, 5);
    g.deleteAttribute('uv');
    const p = g.attributes.position;
    const ox = x * 1.9 + (r() - 0.5) * 0.4, oy = s * 0.5 + r() * 0.5 * (1 - x * x), oz = (r() - 0.5) * 1.7 * (1 - x * x * 0.6);
    puffs.push([ox, oy, oz, s]);
    for (let k = 0; k < p.count; k++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, k);
      // cauliflower edge
      const b = 1 + 0.09 * Math.sin(v.x * 7 / s + i) * Math.sin(v.y * 7 / s) * Math.sin(v.z * 7 / s + i * 2);
      v.multiplyScalar(b);
      p.setXYZ(k, v.x + ox, Math.max(-0.12 + v.y * 0.12, v.y + oy), v.z + oz);
    }
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  // folds between puffs are shaded: how near each point is to sinking into a neighbour
  const p = g.attributes.position, fold = new Float32Array(p.count), per = p.count / n;
  for (let k = 0; k < p.count; k++) {
    let near = 1;
    puffs.forEach(([x, y, z, s], j) => {
      if (j !== Math.floor(k / per)) near = Math.min(near, (Math.hypot(p.getX(k) - x, p.getY(k) - y, p.getZ(k) - z) - s) / 0.32);
    });
    fold[k] = THREE.MathUtils.clamp(near, 0, 1);
  }
  g.setAttribute('fold', new THREE.BufferAttribute(fold, 1));
  return g;
}
function cloudMaterial(u) {
  const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
  const sunny = normalWorld.dot(u.sunDir).mul(0.5).add(0.5);
  const up = smoothstep(-0.1, 1.1, positionGeometry.y);
  const l = sunny.mul(0.5).add(up.mul(0.22)).add(attribute('fold', 'float').mul(0.3)).sub(0.06).add(mx_noise_float(positionWorld.mul(0.7)).mul(0.07));
  let c = mix(u.cloudShade, mix(u.cloudShade, u.cloudLit, 0.6), smoothstep(0.42, 0.5, l));
  c = mix(c, u.cloudLit, smoothstep(0.66, 0.76, l));
  // rims melt into the sky, more so further away
  const view = cameraPosition.sub(positionWorld);
  const rim = view.normalize().dot(normalWorld).max(0).oneMinus().pow(2.5);
  const far = smoothstep(24, 95, view.length());
  mat.colorNode = mix(c, mix(u.low, u.mid, 0.5), max(rim.mul(0.4), far.mul(0.62)));
  return mat;
}

export function createWorld(scene, { renderer, mood, grass = 52000, sky = true, paint = 1536 }) {
  canvas = paintMeadow(renderer, paint);
  mainRock ??= rock({ size: ISLAND, depth: 5.6 });
  scene.add(rockMeshes(mainRock));
  const blades = grassMesh(grass);
  scene.add(blades, water(mood));

  // soft contact shade under everyone and everything that stands on the grass
  const blobMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: '#24452f', polygonOffset: true, polygonOffsetFactor: -2 });
  blobMat.opacityNode = smoothstep(1, 0.1, uv().sub(0.5).length().mul(2)).mul(0.42);
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobMat, MAX_PUSHERS);
  blobs.frustumCulled = false;
  blobs.renderOrder = 1;
  scene.add(blobs);

  const movers = [];
  const islets = [];
  if (sky) {
    const u = mood.uniforms;
    scene.add(skyDome(u));
    const r = rng(23);
    const mat = cloudMaterial(u);
    // [how many, nearest, furthest, lowest, highest, size]: a sea of cloud below, and banks on the horizon.
    // None come between the camera and the island.
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const LAYERS = [[16, 11, 26, -11, -6.5, 1.5], [26, 14, 48, -24, -13, 3.4], [16, 74, 100, -16, 22, 7]];
    for (let kind = 0; kind < 3; kind++) {
      const list = [];
      for (const [n, r0, r1, y0, y1, size] of LAYERS) {
        for (let i = kind; i < n; i += 3) {
          const s = size * (0.7 + r() * 0.7);
          list.push({ a: (i / n) * Math.PI * 2 + r() * 0.5, d: r0 + r() * (r1 - r0), y: y0 + r() * (y1 - y0), s: [s * (1 + r() * 0.4), s * (0.75 + r() * 0.3), s], turn: r() * 6.28, speed: (0.006 + r() * 0.008) * (r0 < 60 ? 1.5 : 0.6) });
        }
      }
      const mesh = new THREE.InstancedMesh(cloudGeometry(r), mat, list.length);
      mesh.frustumCulled = false;
      scene.add(mesh);
      movers.push((dt) => {
        list.forEach((c, i) => {
          c.a += c.speed * dt;
          pos.set(Math.cos(c.a) * c.d, c.y, Math.sin(c.a) * c.d);
          mesh.setMatrixAt(i, m4.compose(pos, q4.setFromAxisAngle(Y, c.turn - c.a), scl.set(...c.s)));
        });
        mesh.instanceMatrix.needsUpdate = true;
      });
    }
    // small islands that keep the big one company: [angle, distance, height, size, depth]
    const round = (a, size) => size * (1 + (noise(Math.cos(a) * 2 + size * 9, Math.sin(a) * 2) - 0.5) * 0.35);
    for (const [i, [a, d, y, size, depth]] of [[2.55, 17, -2.2, 1.5, 2.6], [3.75, 19, -3.6, 2.1, 3.2], [-0.45, 13.5, -5.6, 1.15, 1.9], [0.75, 14.5, -6.4, 1.4, 2.2], [1.7, 16, -4.4, 1.0, 1.7]].entries()) {
      const g = new THREE.Group().add(rockMeshes(rock({ size, depth, seed: 7 + i * 13, segs: 72, columns: 13, height: (x, z) => 0.22 * Math.exp(-(x * x + z * z) / (size * size * 0.4)), shape: round })));
      g.position.set(Math.sin(a) * d, y, Math.cos(a) * d);
      g.traverse((o) => (o.receiveShadow = false));
      scene.add(g);
      islets.push({ group: g, size });
      movers.push((dt, t) => (g.position.y = y + Math.sin(t * 0.35 + i * 2) * 0.16));
    }
  }

  const pushers = blades.userData.pushers.array;
  const m = new THREE.Matrix4();
  let clock = 0;
  for (const f of movers) f(0, 0);
  return {
    islets,
    // everyone standing on the island: [x, z, radius, strength, height]
    setPushers(list) {
      for (let i = 0; i < MAX_PUSHERS; i++) {
        const p = list[i];
        if (p) {
          pushers[i].set(p[0], p[1], p[2], p[3]);
          const s = p[2] * 1.15;
          m.makeScale(s, 1, s).setPosition(p[0], 0.02 + groundY(p[0], p[1]), p[1]);
        } else {
          pushers[i].set(0, 0, 0.001, 0);
          m.makeScale(0, 0, 0);
        }
        blobs.setMatrixAt(i, m);
      }
      blobs.instanceMatrix.needsUpdate = true;
    },
    update(dt) {
      clock += dt;
      for (const f of movers) f(dt, clock);
    },
  };
}
export { HILLS, groundY };
